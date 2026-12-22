//! The latest release's APK, for updates inside the Android app: the updater of Tauri has no
//! Android. Whether the APK is ours is for Android to check: it only installs one signed with the
//! same key as the app it replaces.
use std::fs::{self, File};
use std::io::Write;
use std::path::Path;
use std::time::Duration;

use reqwest::redirect;
use semver::Version;
use serde::Deserialize;

/// The part of latest.json (scripts/release.mjs) for Android.
#[derive(Clone, Debug, Deserialize)]
pub struct Release {
    pub version: Version,
    /// Where the APK is; a release may have none.
    pub android: Option<String>,
}

/// Unlike the page's requests these follow redirects: GitHub keeps the files on another host.
fn client() -> reqwest::Result<reqwest::Client> {
    crate::http::builder()
        .redirect(redirect::Policy::limited(5))
        .read_timeout(Duration::from_secs(30))
        .build()
}

/// For Settings: the address is long and says nothing to the user.
fn plain(error: reqwest::Error) -> String {
    error.without_url().to_string()
}

/// The release at `feed`, when it has an APK newer than `current`.
pub async fn newer(feed: &str, current: &Version) -> Result<Option<Release>, String> {
    let text = async { client()?.get(feed).send().await?.error_for_status()?.text().await };
    let release: Release = serde_json::from_str(&text.await.map_err(plain)?).map_err(|e| e.to_string())?;
    Ok(Some(release).filter(|r| r.android.is_some() && r.version > *current))
}

/// Saves `url` as `file`, which appears only when it is complete.
pub async fn download(url: &str, file: &Path, mut progress: impl FnMut(usize, Option<u64>)) -> Result<(), String> {
    let mut response = async { client()?.get(url).send().await?.error_for_status() }.await.map_err(plain)?;
    let part = file.with_extension("part");
    let mut out = File::create(&part).map_err(|e| e.to_string())?;
    let total = response.content_length();
    while let Some(chunk) = response.chunk().await.map_err(plain)? {
        out.write_all(&chunk).map_err(|e| e.to_string())?;
        progress(chunk.len(), total);
    }
    out.sync_all().and_then(|()| fs::rename(&part, file)).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    /// Answers one request after another with the given responses.
    async fn server(responses: Vec<String>) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = format!("http://{}", listener.local_addr().unwrap());
        tokio::spawn(async move {
            for response in responses {
                let (mut socket, _) = listener.accept().await.unwrap();
                let _ = socket.read(&mut [0; 4096]).await;
                socket.write_all(response.as_bytes()).await.unwrap();
            }
        });
        address
    }

    fn ok(body: &str, length: usize) -> String {
        format!("HTTP/1.1 200 OK\r\ncontent-length: {length}\r\nconnection: close\r\n\r\n{body}")
    }

    #[tokio::test]
    async fn only_a_newer_release_with_an_apk_is_an_update() {
        let feed = |version: &str, rest: &str| {
            let body = format!(r#"{{"version":"{version}","platforms":{{}}{rest}}}"#);
            ok(&body, body.len())
        };
        let apk = r#","android":"https://example.test/a.apk""#;
        let gone = "HTTP/1.1 404 Not Found\r\ncontent-length: 0\r\nconnection: close\r\n\r\n".to_string();
        let url = server(vec![feed("0.12.0", apk), feed("0.9.9", apk), feed("0.11.15", apk), feed("0.12.0", ""), gone]).await;
        let current = Version::new(0, 11, 15);
        assert_eq!(newer(&url, &current).await.unwrap().unwrap().version, Version::new(0, 12, 0));
        for _ in 0..3 {
            assert!(newer(&url, &current).await.unwrap().is_none());
        }
        assert_eq!(newer(&url, &current).await.unwrap_err(), "HTTP status client error (404 Not Found)");
    }

    #[tokio::test]
    async fn a_download_cut_short_leaves_no_file() {
        let url = server(vec![ok("half", 8), ok("complete", 8)]).await;
        let file = std::env::temp_dir().join(format!("opendoist-release-test-{}.apk", std::process::id()));
        assert!(download(&url, &file, |_, _| {}).await.is_err());
        assert!(!file.exists());
        let mut received = 0;
        download(&url, &file, |n, total| {
            received += n;
            assert_eq!(total, Some(8));
        })
        .await
        .unwrap();
        assert_eq!((received, fs::read(&file).unwrap().as_slice()), (8, b"complete".as_slice()));
        fs::remove_file(&file).unwrap();
        fs::remove_file(file.with_extension("part")).unwrap_err();
    }
}
