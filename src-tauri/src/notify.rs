//! Reminders as system notifications, also with the window hidden (opendoist_core::reminders).
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use opendoist_core::reminders::{Queue, Reminder};
use serde_json::json;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::window::{self, MAIN};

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
pub fn open(app: &AppHandle, r: &Reminder) {
    window::show(app);
    let _ = app.emit_to(MAIN, "notify-action", json!({ "action": "open", "taskId": r.task_id }));
}

#[cfg(not(windows))]
pub fn done(app: &AppHandle, r: &Reminder) {
    let mut action = json!({ "action": "done", "taskId": r.task_id });
    if let Some(date) = &r.occurrence {
        action["occurrence"] = date.as_str().into();
    }
    let _ = app.emit_to(MAIN, "notify-action", action);
}

#[cfg(not(windows))]
pub fn snooze(app: &AppHandle, r: &Reminder) {
    app.state::<Reminders>().0.lock().unwrap().snooze(r, now());
}

fn body(app: &AppHandle, r: &Reminder) -> String {
    format!("{} · {}", r.time, app.package_info().name)
}

#[cfg(target_os = "macos")]
fn show(app: &AppHandle, r: &Reminder) -> tauri_plugin_notification::Result<()> {
    use tauri_plugin_notification::NotificationExt;
    if crate::notify_mac::show(r, &body(app, r)) {
        return Ok(());
    }
    app.notification().builder().title(&r.title).body(body(app, r)).show()
}

/// A click opens the task; Done and Snooze where the desktop shows buttons (mako has them in its menu).
/// It stays until it is dismissed: such desktops keep no list of what was missed.
#[cfg(target_os = "linux")]
fn show(app: &AppHandle, r: &Reminder) -> notify_rust::error::Result<()> {
    use notify_rust::{Hint, Notification, NotificationResponse, Timeout};
    let shown = Notification::new()
        .appname(&app.package_info().name)
        .icon("opendoist")
        .hint(Hint::DesktopEntry("opendoist".into()))
        .summary(&r.title)
        .body(&body(app, r))
        .action("default", "Open")
        .action("done", "Done")
        .action("snooze", "Snooze 10 min")
        .timeout(Timeout::Never)
        .show()?;
    let (app, r) = (app.clone(), r.clone());
    // Waits until the notification is used or gone.
    std::thread::spawn(move || {
        tauri::async_runtime::block_on(shown.wait_for_action_async(|response| match response {
            NotificationResponse::Default => open(&app, &r),
            NotificationResponse::Action(action) if action == "done" => done(&app, &r),
            NotificationResponse::Action(action) if action == "snooze" => snooze(&app, &r),
            _ => {} // dismissed
        }));
        shown.close(); // mako leaves it there
    });
    Ok(())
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
