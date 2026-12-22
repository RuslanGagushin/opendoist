//! Updates from the project's GitHub releases, signed with the project's key (scripts/release.mjs).
//! Builds without the public key, such as local ones, do not update themselves.
use std::sync::Mutex;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::window::MAIN;

#[derive(Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Status {
    Idle,
    Checking,
    Available,
    Downloading,
    Ready,
    Current,
    Error,
    Unsupported,
}

/// What Settings shows (UpdateState in src/api/transport.ts).
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Shown {
    status: Status,
    current_version: String,
    version: Option<String>,
    percent: u8,
    error: Option<String>,
}

pub struct Updates {
    shown: Mutex<Shown>,
    /// The version found, and its verified installer once downloaded.
    found: Mutex<Option<(Update, Vec<u8>)>>,
}

impl Updates {
    pub fn new(app: &AppHandle) -> Self {
        let key = app.config().plugins.0.get("updater").and_then(|u| u["pubkey"].as_str());
        let supported = !tauri::is_dev() && key.is_some_and(|k| !k.is_empty());
        let shown = Shown {
            status: if supported { Status::Idle } else { Status::Unsupported },
            current_version: app.package_info().version.to_string(),
            version: None,
            percent: 0,
            error: None,
        };
        Self { shown: Mutex::new(shown), found: Mutex::default() }
    }

    fn status(&self) -> Status {
        self.shown.lock().unwrap().status
    }

    /// Moves from one of `from` to `to`; false when something else is going on.
    fn begin(&self, app: &AppHandle, from: &[Status], to: Status) -> bool {
        let mut shown = self.shown.lock().unwrap();
        if !from.contains(&shown.status) {
            return false;
        }
        shown.status = to;
        shown.percent = 0;
        shown.error = None;
        let _ = app.emit_to(MAIN, "update", &*shown);
        true
    }

    fn change(&self, app: &AppHandle, change: impl FnOnce(&mut Shown)) {
        let mut shown = self.shown.lock().unwrap();
        change(&mut shown);
        let _ = app.emit_to(MAIN, "update", &*shown);
    }

    fn fail(&self, app: &AppHandle, error: impl ToString) {
        self.change(app, |s| {
            s.status = Status::Error;
            s.error = Some(error.to_string());
        });
    }
}

#[tauri::command]
pub fn update_state(updates: State<'_, Updates>) -> Shown {
    updates.shown.lock().unwrap().clone()
}

#[tauri::command]
pub async fn check_update(app: AppHandle, updates: State<'_, Updates>) -> Result<Shown, ()> {
    if updates.begin(&app, &[Status::Idle, Status::Current, Status::Available, Status::Error], Status::Checking) {
        let found = match app.updater_builder().timeout(Duration::from_secs(30)).build() {
            Ok(updater) => updater.check().await,
            Err(e) => Err(e),
        };
        match found {
            Ok(Some(mut update)) => {
                // The time for the check would also end the download.
                update.timeout = Some(Duration::from_secs(15 * 60));
                let version = update.version.clone();
                *updates.found.lock().unwrap() = Some((update, Vec::new()));
                updates.change(&app, |s| {
                    s.status = Status::Available;
                    s.version = Some(version);
                });
            }
            Ok(None) => updates.change(&app, |s| {
                s.status = Status::Current;
                s.version = None;
            }),
            Err(e) => updates.fail(&app, e),
        }
    }
    Ok(update_state(updates))
}

#[tauri::command]
pub async fn download_update(app: AppHandle, updates: State<'_, Updates>) -> Result<(), ()> {
    let Some(update) = updates.found.lock().unwrap().as_ref().map(|(update, _)| update.clone()) else { return Ok(()) };
    if !updates.begin(&app, &[Status::Available], Status::Downloading) {
        return Ok(());
    }
    let mut received = 0;
    let progress = |chunk: usize, total: Option<u64>| {
        received += chunk as u64;
        let percent = total.filter(|t| *t > 0).map_or(0, |t| (received * 100 / t).min(99) as u8);
        if percent > updates.shown.lock().unwrap().percent {
            updates.change(&app, |s| s.percent = percent);
        }
    };
    // Checks the signature before it answers.
    match update.download(progress, || {}).await {
        Ok(bytes) => {
            *updates.found.lock().unwrap() = Some((update, bytes));
            updates.change(&app, |s| {
                s.status = Status::Ready;
                s.percent = 100;
            });
        }
        Err(e) => updates.fail(&app, e),
    }
    Ok(())
}

/// Installs the downloaded version and starts it.
#[tauri::command(async)]
pub fn install_update(app: AppHandle, updates: State<'_, Updates>) {
    if updates.status() != Status::Ready {
        return;
    }
    let Some((update, bytes)) = updates.found.lock().unwrap().take() else { return };
    // On Windows this ends the app: the installer replaces it and starts it again.
    match update.install(bytes) {
        Ok(()) => app.restart(),
        Err(e) => updates.fail(&app, e),
    }
}

/// Not during the first seconds: opening the window matters more than a check.
pub fn check_soon(app: AppHandle) {
    if app.state::<Updates>().status() == Status::Unsupported {
        return;
    }
    tauri::async_runtime::spawn(async move {
        let _ = tauri::async_runtime::spawn_blocking(|| std::thread::sleep(Duration::from_secs(20))).await;
        let _ = check_update(app.clone(), app.state()).await;
    });
}
