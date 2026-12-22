//! The page's requests and its live channel, made from here (opendoist_core::http).
use std::collections::HashMap;
use std::sync::Mutex;

use opendoist_core::http::{self, Request, Response, StreamMessage};
use serde::Serialize;
use tauri::async_runtime::{spawn, JoinHandle};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::window::MAIN;

pub struct Net {
    client: http::Client,
    streams: Mutex<HashMap<String, JoinHandle<()>>>,
}

impl Net {
    pub fn new() -> http::BuildResult<Self> {
        Ok(Self { client: http::client()?, streams: Mutex::default() })
    }

    /// The page is loaded anew: nobody listens to the streams it had opened.
    pub fn close_all(&self) {
        for (_, task) in self.streams.lock().unwrap().drain() {
            task.abort();
        }
    }
}

#[derive(Clone, Serialize)]
struct Tagged {
    id: String,
    #[serde(flatten)]
    message: StreamMessage,
}

#[tauri::command]
pub async fn request(net: State<'_, Net>, env: Request) -> Result<Response, String> {
    http::request(&net.client, env).await
}

#[tauri::command]
pub fn stream_open(app: AppHandle, net: State<'_, Net>, id: String, env: Request) {
    let client = net.client.clone();
    // Held until the task is stored, so that one ending at once still finds itself to remove.
    let mut streams = net.streams.lock().unwrap();
    let task = spawn({
        let id = id.clone();
        async move {
            http::stream(&client, env, |message| {
                let _ = app.emit_to(MAIN, "stream", Tagged { id: id.clone(), message });
            })
            .await;
            app.state::<Net>().streams.lock().unwrap().remove(&id);
        }
    });
    streams.insert(id, task);
}

#[tauri::command]
pub fn stream_close(net: State<'_, Net>, id: String) {
    if let Some(task) = net.streams.lock().unwrap().remove(&id) {
        task.abort();
    }
}
