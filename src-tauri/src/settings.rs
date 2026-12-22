//! Settings of the app itself, not of the account: running in the background and at login.
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_autostart::ManagerExt;

#[derive(Deserialize, Serialize)]
struct File {
    background: bool,
}

pub struct Settings {
    /// Closing the window leaves the app in the tray, so reminders still arrive.
    background: AtomicBool,
}

pub fn path(app: &AppHandle) -> tauri::Result<PathBuf> {
    Ok(app.path().app_config_dir()?.join("settings.json"))
}

impl Settings {
    pub fn read(app: &AppHandle) -> Self {
        let file = path(app).ok().and_then(|p| fs::read(p).ok()).and_then(|b| serde_json::from_slice::<File>(&b).ok());
        Self { background: file.is_none_or(|f| f.background).into() }
    }

    pub fn background(&self) -> bool {
        self.background.load(Ordering::Relaxed)
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Shown {
    background: bool,
    open_at_login: bool,
    notifications: bool,
    platform: &'static str,
}

#[tauri::command]
pub fn get_settings(app: AppHandle, settings: State<'_, Settings>) -> Shown {
    Shown {
        background: settings.background(),
        open_at_login: app.autolaunch().is_enabled().unwrap_or(false),
        notifications: true,
        platform: std::env::consts::OS,
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Patch {
    background: Option<bool>,
    open_at_login: Option<bool>,
}

#[tauri::command]
pub fn set_settings(app: AppHandle, settings: State<'_, Settings>, patch: Patch) -> Result<bool, String> {
    if let Some(background) = patch.background {
        settings.background.store(background, Ordering::Relaxed);
        let file = path(&app).map_err(|e| e.to_string())?;
        file.parent().map_or(Ok(()), fs::create_dir_all).map_err(|e| e.to_string())?;
        fs::write(file, serde_json::json!(File { background }).to_string()).map_err(|e| e.to_string())?;
    }
    if let Some(open) = patch.open_at_login {
        let login = app.autolaunch();
        // Turning off what is already off is an error on some systems.
        if login.is_enabled().unwrap_or(!open) != open {
            if open { login.enable() } else { login.disable() }.map_err(|e| e.to_string())?;
        }
    }
    Ok(true)
}
