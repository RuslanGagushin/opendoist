//! HTTP for the page: no CORS, no Origin or Sec-Fetch-* headers (the server refuses the sign-in
//! writes that carry a foreign one), redirects not followed, so the bearer token never travels
//! to another host.
use std::collections::{BTreeMap, HashMap};
use std::time::Duration;

pub use reqwest::{Client, Result as BuildResult};
use reqwest::{header, redirect, ClientBuilder, Method, RequestBuilder};
use serde::{Deserialize, Serialize};

#[derive(Deserialize)]
pub struct Request {
    pub url: String,
    pub method: String,
    #[serde(default)]
    pub headers: HashMap<String, String>,
    pub body: Option<String>,
}

#[derive(Serialize)]
pub struct Response {
    pub status: u16,
    /// Lower-case names; set-cookie joined with \n, other repeated headers with a comma.
    pub headers: BTreeMap<String, String>,
    pub body: String,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum StreamMessage {
    Open {
        status: u16,
    },
    Text {
        text: String,
    },
    End {
        #[serde(skip_serializing_if = "Option::is_none")]
        error: Option<String>,
    },
}

pub(crate) fn builder() -> ClientBuilder {
    tls(Client::builder()).user_agent("OpenDoist").connect_timeout(Duration::from_secs(30))
}

pub fn client() -> reqwest::Result<Client> {
    builder()
        .redirect(redirect::Policy::none())
        // Between two pieces of a response, so it also ends a live channel gone silent.
        .read_timeout(Duration::from_secs(300))
        .build()
}

#[cfg(not(target_os = "android"))]
fn tls(builder: ClientBuilder) -> ClientBuilder {
    builder
}

#[cfg(target_os = "android")]
fn tls(builder: ClientBuilder) -> ClientBuilder {
    // An error means it is installed already.
    let _ = rustls::crypto::ring::default_provider().install_default();
    let roots = webpki_root_certs::TLS_SERVER_ROOT_CERTS;
    builder.tls_certs_only(roots.iter().filter_map(|der| reqwest::Certificate::from_der(der).ok()))
}

fn prepare(client: &Client, env: Request) -> Result<RequestBuilder, String> {
    let method = Method::from_bytes(env.method.as_bytes()).map_err(|e| e.to_string())?;
    let mut req = client.request(method, env.url);
    for (name, value) in env.headers {
        req = req.header(name, value);
    }
    Ok(match env.body {
        Some(body) => req.body(body),
        None => req,
    })
}

/// The whole chain of causes: reqwest's own message says only that sending failed.
fn explain(error: reqwest::Error) -> String {
    let error = error.without_url();
    let mut text = error.to_string();
    let mut cause = std::error::Error::source(&error);
    while let Some(e) = cause {
        text += &format!(": {e}");
        cause = e.source();
    }
    text
}

/// One request; the whole body comes back as text.
pub async fn request(client: &Client, env: Request) -> Result<Response, String> {
    let res = prepare(client, env)?.send().await.map_err(explain)?;
    let status = res.status().as_u16();
    let mut headers = BTreeMap::<String, String>::new();
    for (name, value) in res.headers() {
        let value = String::from_utf8_lossy(value.as_bytes());
        let separator = if name == header::SET_COOKIE { "\n" } else { ", " };
        headers
            .entry(name.as_str().to_owned())
            .and_modify(|all| {
                all.push_str(separator);
                all.push_str(&value);
            })
            .or_insert_with(|| value.into_owned());
    }
    let bytes = res.bytes().await.map_err(explain)?;
    let body = String::from_utf8_lossy(&bytes).into_owned();
    Ok(Response { status, headers, body })
}

/// A response that keeps coming (the server's live channel): Open, then Text as it arrives, and
/// finally End. Dropping the future closes the connection.
pub async fn stream(client: &Client, env: Request, send: impl Fn(StreamMessage)) {
    let error = read_stream(client, env, &send).await.err();
    send(StreamMessage::End { error });
}

async fn read_stream(client: &Client, env: Request, send: &impl Fn(StreamMessage)) -> Result<(), String> {
    let mut res = prepare(client, env)?.send().await.map_err(explain)?;
    let status = res.status().as_u16();
    send(StreamMessage::Open { status });
    if status != 200 {
        return Ok(());
    }
    let mut pending = Vec::new();
    while let Some(chunk) = res.chunk().await.map_err(explain)? {
        pending.extend_from_slice(&chunk);
        let text = take_text(&mut pending);
        if !text.is_empty() {
            send(StreamMessage::Text { text });
        }
    }
    Ok(())
}

/// Takes the text received so far; a character cut in half stays until its other half arrives.
fn take_text(pending: &mut Vec<u8>) -> String {
    let mut end = pending.len();
    if let Some(last) = pending.utf8_chunks().last() {
        let tail = last.invalid();
        // Only an unfinished character may wait; bytes that can never become one are replaced.
        let unfinished = std::str::from_utf8(tail).is_err_and(|e| e.error_len().is_none());
        if unfinished {
            end -= tail.len();
        }
    }
    let rest = pending.split_off(end);
    let text = String::from_utf8_lossy(pending).into_owned();
    *pending = rest;
    text
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    #[test]
    fn a_character_cut_between_chunks_is_kept_whole() {
        let mut pending = Vec::new();
        let mut text = String::new();
        for byte in "Дела 📌 ok".bytes() {
            pending.push(byte);
            text += &take_text(&mut pending);
        }
        assert_eq!(text, "Дела 📌 ok");
        let mut broken = vec![b'a', 0xff, b'b', 0xff];
        assert_eq!(take_text(&mut broken), "a\u{fffd}b\u{fffd}");
        assert!(broken.is_empty());
    }

    /// Answers one connection with `answer`; gives back its address and what it was sent.
    async fn serve(answer: &'static str) -> (String, tokio::task::JoinHandle<String>) {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}/", listener.local_addr().unwrap());
        let received = tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut buf = vec![0; 4096];
            let n = socket.read(&mut buf).await.unwrap();
            socket.write_all(answer.as_bytes()).await.unwrap();
            String::from_utf8_lossy(&buf[..n]).to_lowercase()
        });
        (url, received)
    }

    fn get(url: String) -> Request {
        let headers = HashMap::from([("authorization".into(), "Bearer secret".into())]);
        Request { url, method: "GET".into(), headers, body: None }
    }

    #[tokio::test]
    async fn redirects_are_returned_and_cookies_kept_apart() {
        let (url, received) = serve(
            "HTTP/1.1 302 Found\r\nLocation: http://127.0.0.1:1/\r\nSet-Cookie: a=1\r\nSet-Cookie: b=2\r\nContent-Length: 0\r\n\r\n",
        )
        .await;
        let res = request(&client().unwrap(), get(url)).await.unwrap();
        assert_eq!(res.status, 302);
        assert_eq!(res.headers["set-cookie"], "a=1\nb=2");
        let sent = received.await.unwrap();
        assert!(sent.contains("authorization: bearer secret"));
        assert!(!sent.contains("\r\norigin:") && !sent.contains("sec-fetch"));
    }

    #[tokio::test]
    async fn a_stream_opens_delivers_and_ends() {
        let (url, _received) = serve("HTTP/1.1 200 OK\r\nContent-Length: 5\r\n\r\nhello").await;
        let got = Mutex::new(Vec::new());
        stream(&client().unwrap(), get(url), |m| got.lock().unwrap().push(m)).await;
        let got = got.into_inner().unwrap();
        assert_eq!(got.first(), Some(&StreamMessage::Open { status: 200 }));
        assert_eq!(got.last(), Some(&StreamMessage::End { error: None }));
        let text: String = got.iter().filter_map(|m| if let StreamMessage::Text { text } = m { Some(text.as_str()) } else { None }).collect();
        assert_eq!(text, "hello");
    }
}
