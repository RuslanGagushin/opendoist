//! Reminders as system notifications, also with the window hidden (opendoist_core::reminders).
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use opendoist_core::reminders::{Queue, Reminder};
use tauri::{AppHandle, Manager, State};

#[derive(Default)]
pub struct Reminders(Mutex<Queue>);

fn now() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64)
}

#[tauri::command]
pub fn set_reminders(app: AppHandle, reminders: State<'_, Reminders>, items: Vec<Reminder>, active: Vec<String>) {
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

fn body(app: &AppHandle, r: &Reminder) -> String {
    format!("{} · {}", r.time, app.package_info().name)
}

// Without the click for now: the notification plugin does not report it on the desktop.
#[cfg(not(windows))]
fn show(app: &AppHandle, r: &Reminder) -> tauri_plugin_notification::Result<()> {
    use tauri_plugin_notification::NotificationExt;
    app.notification().builder().title(&r.title).body(body(app, r)).show()
}

/// A click opens the task.
#[cfg(windows)]
fn show(app: &AppHandle, r: &Reminder) -> tauri_winrt_notification::Result<()> {
    use tauri::Emitter;
    use tauri_winrt_notification::Toast;
    // Windows shows toasts only for an app it knows: the installer registers ours.
    let id = if tauri::is_dev() { Toast::POWERSHELL_APP_ID } else { &app.config().identifier };
    let (handle, task_id) = (app.clone(), r.task_id.clone());
    Toast::new(id)
        .title(&r.title)
        .text1(&body(app, r))
        .on_activated(move |_| {
            crate::window::show(&handle);
            let action = serde_json::json!({ "action": "open", "taskId": task_id });
            let _ = handle.emit_to(crate::window::MAIN, "notify-action", action);
            Ok(())
        })
        .show()
}
