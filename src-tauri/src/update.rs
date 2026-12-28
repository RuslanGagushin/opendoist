//! Updates from the project's GitHub releases (scripts/release.mjs). Builds without the project's
//! keys, such as local ones, do not update themselves.
use std::sync::Mutex;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use self::platform::Found;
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
    /// The version found, with its installer once downloaded.
    found: Mutex<Option<Found>>,
}

impl Updates {
    pub fn new(app: &AppHandle) -> Self {
        let supported = !tauri::is_dev() && platform::supported(app);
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
        match platform::check(&app).await {
            Ok(Some(found)) => {
                let version = found.version();
                *updates.found.lock().unwrap() = Some(found);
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
    let Some(mut found) = updates.found.lock().unwrap().clone() else { return Ok(()) };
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
    match found.download(progress).await {
        Ok(()) => {
            *updates.found.lock().unwrap() = Some(found);
            updates.change(&app, |s| {
                s.status = Status::Ready;
                s.percent = 100;
            });
        }
        Err(e) => updates.fail(&app, e),
    }
    Ok(())
}

/// Installs the downloaded version. On the desktop it then starts; Android asks the user first.
#[tauri::command(async)]
pub fn install_update(app: AppHandle, updates: State<'_, Updates>) {
    if updates.status() != Status::Ready {
        return;
    }
    let Some(found) = updates.found.lock().unwrap().clone() else { return };
    if let Err(e) = found.install(&app) {
        updates.fail(&app, e);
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

/// Tauri's updater. It accepts only what is signed with the project's key for that very version.
#[cfg(not(target_os = "android"))]
mod platform {
    use std::time::Duration;

    use tauri::AppHandle;
    use tauri_plugin_updater::{Update, UpdaterExt};

    #[derive(Clone)]
    pub struct Found {
        update: Update,
        installer: Vec<u8>,
    }

    pub fn supported(app: &AppHandle) -> bool {
        let key = app.config().plugins.0.get("updater").and_then(|u| u["pubkey"].as_str());
        key.is_some_and(|k| !k.is_empty())
    }

    pub async fn check(app: &AppHandle) -> Result<Option<Found>, String> {
        let updater = app.updater_builder().timeout(Duration::from_secs(30)).build().map_err(|e| e.to_string())?;
        let found = updater.check().await.map_err(|e| e.to_string())?;
        Ok(found.map(|mut update| {
            // The time for the check would also end the download.
            update.timeout = Some(Duration::from_secs(15 * 60));
            Found { update, installer: Vec::new() }
        }))
    }

    impl Found {
        pub fn version(&self) -> String {
            self.update.version.clone()
        }

        /// Checks the signature, too.
        pub async fn download(&mut self, progress: impl FnMut(usize, Option<u64>)) -> Result<(), String> {
            self.installer = self.update.download(progress, || {}).await.map_err(|e| e.to_string())?;
            Ok(())
        }

        #[cfg(target_os = "linux")]
        pub fn install(self, app: &AppHandle) -> Result<(), String> {
            pacman(app, &self.installer)?;
            app.restart()
        }

        #[cfg(not(target_os = "linux"))]
        pub fn install(self, app: &AppHandle) -> Result<(), String> {
            // On Windows this ends the app: the installer replaces it and starts it again.
            self.update.install(self.installer).map_err(|e| e.to_string())?;
            app.restart()
        }
    }

    /// The release's package, given to pacman: the desktop asks for the password.
    #[cfg(target_os = "linux")]
    fn pacman(app: &AppHandle, package: &[u8]) -> Result<(), String> {
        use std::{fs, process::Command};
        use tauri::Manager;

        let folder = app.path().app_cache_dir().map_err(|e| e.to_string())?;
        fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
        let file = folder.join("update.pkg.tar.zst");
        fs::write(&file, package).map_err(|e| e.to_string())?;
        let run = Command::new("pkexec").args(["pacman", "-U", "--noconfirm"]).arg(&file).output();
        let _ = fs::remove_file(&file);
        let run = run.map_err(|e| format!("pkexec: {e}"))?;
        if run.status.success() {
            return Ok(());
        }
        let said = String::from_utf8_lossy(&run.stderr);
        Err(said.lines().last().unwrap_or("pacman did not install the update").to_string())
    }
}

/// The release's APK, handed to Android's own installer.
#[cfg(target_os = "android")]
mod platform {
    use std::fs;
    use std::path::PathBuf;

    use opendoist_core::release::{self, Release};
    use tauri::{AppHandle, Manager};

    #[derive(Clone)]
    pub struct Found {
        release: Release,
        apk: PathBuf,
    }

    /// Set by CI together with the release key: Android refuses an APK signed with another one.
    pub fn supported(_app: &AppHandle) -> bool {
        option_env!("OPENDOIST_UPDATES").is_some_and(|v| !v.is_empty())
    }

    pub async fn check(app: &AppHandle) -> Result<Option<Found>, String> {
        let feed = app.config().plugins.0.get("updater").and_then(|u| u["endpoints"][0].as_str()).ok_or("no feed")?;
        let release = release::newer(feed, &app.package_info().version).await?;
        // The folder that res/xml/file_paths.xml lets the installer read.
        let folder = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("updates");
        let apk = release.as_ref().map(|r| folder.join(format!("OpenDoist-{}.apk", r.version)));
        // Installed already, or replaced by a newer one.
        for old in fs::read_dir(&folder).into_iter().flatten().flatten() {
            if Some(old.path()) != apk {
                let _ = fs::remove_file(old.path());
            }
        }
        Ok(release.zip(apk).map(|(release, apk)| Found { release, apk }))
    }

    impl Found {
        pub fn version(&self) -> String {
            self.release.version.to_string()
        }

        /// Nothing to do when it was downloaded before: Android may end the app when the user
        /// allows it to install.
        pub async fn download(&mut self, progress: impl FnMut(usize, Option<u64>)) -> Result<(), String> {
            if self.apk.exists() {
                return Ok(());
            }
            self.apk.parent().map(fs::create_dir_all).transpose().map_err(|e| e.to_string())?;
            let url = self.release.android.as_deref().ok_or("no APK")?;
            release::download(url, &self.apk, progress).await
        }

        pub fn install(self, app: &AppHandle) -> Result<(), String> {
            crate::android::install(app, &self.apk)
        }
    }
}
