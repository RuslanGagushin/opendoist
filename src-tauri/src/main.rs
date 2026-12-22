// No console window next to the app on Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod net;
mod notify;
mod session;
mod settings;
mod window;

use tauri::Manager;
use tauri_plugin_autostart::MacosLauncher;

/// Given by the login item: start in the tray, without a window.
const HIDDEN: &str = "--hidden";

fn main() {
    let builder = tauri::Builder::default()
        // First, so that a second start only brings up the running app.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| window::show(app)))
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec![HIDDEN])))
        .plugin(tauri_plugin_opener::init());
    #[cfg(not(windows))]
    let builder = builder.plugin(tauri_plugin_notification::init());

    builder
        .invoke_handler(tauri::generate_handler![
            net::request,
            net::stream_open,
            net::stream_close,
            notify::set_reminders,
            session::load_session,
            session::save_session,
            settings::get_settings,
            settings::set_settings,
        ])
        .setup(|app| {
            let app = app.handle();
            app.manage(net::Net::new()?);
            app.manage(settings::Settings::read(app));
            app.manage(notify::Reminders::default());
            window::create(app, !std::env::args().any(|a| a == HIDDEN))?;
            window::create_tray(app)?;
            notify::watch(app.clone());
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("could not start OpenDoist")
        .run(|_app, _event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = _event {
                window::show(_app);
            }
        });
}
