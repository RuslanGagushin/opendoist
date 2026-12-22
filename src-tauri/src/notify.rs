//! Reminders as system notifications, also with the window hidden (opendoist_core::reminders).
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use opendoist_core::reminders::{Queue, Reminder};
use tauri::{AppHandle, Manager, State};
#[cfg(any(windows, target_os = "macos"))]
use {
    crate::window::{self, MAIN},
    serde_json::json,
    tauri::Emitter,
};

#[derive(Default)]
pub struct Reminders(Mutex<Queue>);

fn now() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64)
}

#[tauri::command]
pub fn set_reminders(app: AppHandle, reminders: State<'_, Reminders>, items: Vec<Reminder>, active: Vec<String>) {
    #[cfg(target_os = "macos")]
    if !items.is_empty() {
        crate::notify_mac::ask();
    }
    reminders.0.lock().unwrap().set(items, active, now());
    check(&app);
}

/// Looks for due reminders every 15 seconds, for as long as the app runs.
pub fn watch(app: AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(15));
        check(&app);
    });
}

fn check(app: &AppHandle) {
    let due = app.state::<Reminders>().0.lock().unwrap().due(now());
    for r in due {
        if let Err(e) = show(app, &r) {
            eprintln!("Could not show a reminder: {e}");
        }
    }
}

/// Opens the reminder's task, after a click on its notification.
#[cfg(any(windows, target_os = "macos"))]
pub fn open(app: &AppHandle, r: &Reminder) {
    window::show(app);
    let _ = app.emit_to(MAIN, "notify-action", json!({ "action": "open", "taskId": r.task_id }));
}

#[cfg(target_os = "macos")]
pub fn done(app: &AppHandle, r: &Reminder) {
    let mut action = json!({ "action": "done", "taskId": r.task_id });
    if let Some(date) = &r.occurrence {
        action["occurrence"] = date.as_str().into();
    }
    let _ = app.emit_to(MAIN, "notify-action", action);
}

#[cfg(target_os = "macos")]
pub fn snooze(app: &AppHandle, r: &Reminder) {
    app.state::<Reminders>().0.lock().unwrap().snooze(r, now());
}

fn body(app: &AppHandle, r: &Reminder) -> String {
    format!("{} · {}", r.time, app.package_info().name)
}

#[cfg(not(windows))]
fn show(app: &AppHandle, r: &Reminder) -> tauri_plugin_notification::Result<()> {
    use tauri_plugin_notification::NotificationExt;
    #[cfg(target_os = "macos")]
    if crate::notify_mac::show(r, &body(app, r)) {
        return Ok(());
    }
    app.notification().builder().title(&r.title).body(body(app, r)).show()
}

/// A click opens the task.
#[cfg(windows)]
fn show(app: &AppHandle, r: &Reminder) -> tauri_winrt_notification::Result<()> {
    use tauri_winrt_notification::Toast;
    // Windows shows toasts only for an app it knows: the installer registers ours.
    let id = if tauri::is_dev() { Toast::POWERSHELL_APP_ID } else { &app.config().identifier };
    let (handle, reminder) = (app.clone(), r.clone());
    Toast::new(id)
        .title(&r.title)
        .text1(&body(app, r))
        .on_activated(move |_| {
            open(&handle, &reminder);
            Ok(())
        })
        .show()
}
