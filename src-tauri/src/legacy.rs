//! Moving over from the versions before Tauri: Electron on the desktop, Capacitor on Android.
//! Nothing there is changed or deleted, but the login item on Windows.
use std::collections::BTreeMap;
use std::path::PathBuf;

use opendoist_core::legacy::local_storage;
use tauri::{AppHandle, Manager};

/// The WebView's own folder: the Capacitor app had the same one, for another address.
#[cfg(target_os = "android")]
fn storage(app: &AppHandle) -> tauri::Result<(PathBuf, &'static str)> {
    Ok((app.path().app_data_dir()?.join("app_webview/Default"), "https://localhost"))
}

#[cfg(not(target_os = "android"))]
fn storage(app: &AppHandle) -> tauri::Result<(PathBuf, &'static str)> {
    Ok((electron(app)?, "file://"))
}

/// Electron's profile: %APPDATA%\OpenDoist, ~/Library/Application Support/OpenDoist.
#[cfg(not(target_os = "android"))]
pub fn electron(app: &AppHandle) -> tauri::Result<PathBuf> {
    Ok(app.path().config_dir()?.join("OpenDoist"))
}

/// What the earlier version kept in localStorage: changes not sent yet, preferences and, where it
/// was not encrypted, the session. Empty when there was none.
#[tauri::command(async)]
pub fn legacy_storage(app: AppHandle) -> Result<BTreeMap<String, String>, String> {
    let (profile, origin) = storage(&app).map_err(|e| e.to_string())?;
    let folder = profile.join("Local Storage/leveldb");
    if !folder.is_dir() {
        return Ok(BTreeMap::new());
    }
    #[allow(unused_mut)]
    let mut found = local_storage(&folder, origin).map_err(|e| e.to_string())?;
    #[cfg(windows)]
    if let Ok(session) = crate::session::electron_session(&profile) {
        found.insert("ot.session".into(), session);
    }
    Ok(found)
}

/// Running in the background and opening at login, once: before our own settings are first saved.
#[cfg(not(target_os = "android"))]
pub fn adopt_settings(app: &AppHandle) {
    let (Ok(new), Ok(old)) = (crate::settings::path(app), electron(app)) else { return };
    let old = old.join("settings.json");
    if !new.exists() && old.exists() {
        let _ = new.parent().map(std::fs::create_dir_all);
        let _ = std::fs::copy(old, new);
    }
    // Electron named its login item after the app's id; the program it starts is gone.
    #[cfg(windows)]
    if let Ok(run) = windows_registry::CURRENT_USER.create(r"Software\Microsoft\Windows\CurrentVersion\Run") {
        use tauri_plugin_autostart::ManagerExt;
        let id = &app.config().identifier;
        if run.get_string(id).is_ok() && app.autolaunch().enable().is_ok() {
            let _ = run.remove_value(id);
        }
    }
}
