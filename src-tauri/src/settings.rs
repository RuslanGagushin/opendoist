//! Settings of the app itself, not of the account: running in the background and at login.
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_autostart::ManagerExt;

/// The page's theme as chosen there: the window is painted before the page can say.
#[derive(Clone, Copy, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    #[default]
    System,
    Light,
    Dark,
}

#[derive(Clone, Copy, Deserialize, PartialEq, Serialize)]
#[serde(default)]
struct File {
    /// Closing the window leaves the app in the tray, so reminders still arrive.
    background: bool,
    theme: Theme,
}

impl Default for File {
    fn default() -> Self {
        Self { background: true, theme: Theme::System }
    }
}

pub struct Settings(Mutex<File>);

pub fn path(app: &AppHandle) -> tauri::Result<PathBuf> {
    Ok(app.path().app_config_dir()?.join("settings.json"))
}

impl Settings {
    pub fn read(app: &AppHandle) -> Self {
        let file = path(app).ok().and_then(|p| fs::read(p).ok()).and_then(|b| serde_json::from_slice::<File>(&b).ok());
        Self(Mutex::new(file.unwrap_or_default()))
    }

    pub fn background(&self) -> bool {
        self.0.lock().unwrap().background
    }

    pub fn theme(&self) -> Theme {
        self.0.lock().unwrap().theme
    }

    /// Kept only once it is in the file.
    fn save(&self, app: &AppHandle, background: Option<bool>, theme: Option<Theme>) -> Result<(), String> {
        let mut now = self.0.lock().unwrap();
        let next = File { background: background.unwrap_or(now.background), theme: theme.unwrap_or(now.theme) };
        if next != *now {
            let file = path(app).map_err(|e| e.to_string())?;
            file.parent().map_or(Ok(()), fs::create_dir_all).map_err(|e| e.to_string())?;
            fs::write(file, serde_json::json!(next).to_string()).map_err(|e| e.to_string())?;
            *now = next;
        }
        Ok(())
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Shown {
    background: bool,
    open_at_login: bool,
    notifications: &'static str,
    platform: &'static str,
}

/// Off the main thread: macOS is asked about notifications and answers in its own time.
#[tauri::command(async)]
pub fn get_settings(app: AppHandle, settings: State<'_, Settings>) -> Shown {
    Shown {
        background: settings.background(),
        open_at_login: app.autolaunch().is_enabled().unwrap_or(false),
        #[cfg(target_os = "macos")]
        notifications: crate::notify_mac::status(),
        #[cfg(not(target_os = "macos"))]
        notifications: "granted",
        platform: std::env::consts::OS,
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Patch {
    background: Option<bool>,
    open_at_login: Option<bool>,
    theme: Option<Theme>,
}

#[tauri::command]
pub fn set_settings(app: AppHandle, settings: State<'_, Settings>, patch: Patch) -> Result<bool, String> {
    settings.save(&app, patch.background, patch.theme)?;
    if patch.theme.is_some() {
        crate::window::paint(&app);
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

/// Asks to notify or, once refused, opens the system's settings, the only place to change it.
#[tauri::command(async)]
pub fn allow_notifications(_app: AppHandle) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    if crate::notify_mac::status() == "denied" {
        use tauri_plugin_opener::OpenerExt;
        let url = format!("x-apple.systempreferences:com.apple.Notifications-Settings.extension?id={}", _app.config().identifier);
        return _app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string());
    } else {
        crate::notify_mac::ask();
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{File, Theme};

    #[test]
    fn a_file_from_before_the_theme_keeps_its_choice() {
        let f: File = serde_json::from_str(r#"{"background":false}"#).unwrap();
        assert!(!f.background && f.theme == Theme::System);
        let f: File = serde_json::from_str(&serde_json::json!(File { background: true, theme: Theme::Dark }).to_string()).unwrap();
        assert!(f.background && f.theme == Theme::Dark);
    }
}
