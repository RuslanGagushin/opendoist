//! The desktop app's HTTP over stdin and stdout, one JSON message a line, for the contract tests:
//! {id, op: "request" | "stream", env} or {id, op: "close"} (tests/contract/rust-http.mjs).
use std::collections::HashMap;

use opendoist_core::http;
use serde_json::{json, Value};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::sync::mpsc::unbounded_channel;

#[tokio::main]
async fn main() {
    let client = http::client().expect("HTTP client");
    let (out, mut lines) = unbounded_channel::<Value>();
    tokio::spawn(async move {
        let mut stdout = tokio::io::stdout();
        while let Some(line) = lines.recv().await {
            stdout.write_all(format!("{line}\n").as_bytes()).await.expect("stdout");
            stdout.flush().await.expect("stdout");
        }
    });
    let mut streams = HashMap::new();
    let mut input = BufReader::new(tokio::io::stdin()).lines();
    while let Some(line) = input.next_line().await.expect("stdin") {
        let mut m: Value = serde_json::from_str(&line).expect("JSON");
        let id = m["id"].take();
        let key = id.to_string();
        if m["op"] == "close" {
            if let Some(task) = streams.remove(&key) {
                tokio::task::JoinHandle::abort(&task);
            }
            continue;
        }
        let env: http::Request = serde_json::from_value(m["env"].take()).expect("request");
        let (client, out) = (client.clone(), out.clone());
        if m["op"] == "stream" {
            let task = tokio::spawn(async move {
                http::stream(&client, env, |message| {
                    let _ = out.send(json!({ "id": id, "message": message }));
                })
                .await;
            });
            streams.insert(key, task);
        } else {
            tokio::spawn(async move {
                let _ = out.send(match http::request(&client, env).await {
                    Ok(response) => json!({ "id": id, "response": response }),
                    Err(error) => json!({ "id": id, "error": error }),
                });
            });
        }
    }
}
