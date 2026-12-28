//! OpenDoist's own side of the app: the page (../src) asks it for what a page cannot do itself,
//! through src/lib/tauri.ts. On Android the widget, the alarms and the Keystore are in Java
//! (gen/android/app/src/main/java).
mod net;
mod update;
mod window;

#[cfg(target_os = "android")]
mod android;
#[cfg(not(target_os = "android"))]
mod notify;
#[cfg(target_os = "macos")]
mod notify_mac;
#[cfg(not(target_os = "android"))]
mod session;
#[cfg(not(target_os = "android"))]
mod settings;

use tauri::Manager;

#[cfg(target_os = "android")]
#[tauri::mobile_entry_point]
fn start() {
    run()
}

#[cfg(target_os = "android")]
pub fn run() {
    tauri::Builder::default()
        .plugin(android::init())
        .invoke_handler(tauri::generate_handler![
            net::request,
            net::stream_open,
            net::stream_close,
            update::update_state,
            update::check_update,
            update::download_update,
            update::install_update,
        ])
        .setup(|app| {
            app.manage(net::Net::new()?);
            app.manage(update::Updates::new(app.handle()));
            window::create(app.handle(), true)?;
            update::check_soon(app.handle().clone());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("could not start OpenDoist");
}

/// Given by the login item: start in the tray, without a window.
#[cfg(not(target_os = "android"))]
const HIDDEN: &str = "--hidden";

#[cfg(not(target_os = "android"))]
pub fn run() {
    use tauri_plugin_autostart::MacosLauncher;

    // WebKitGTK ends with "Error 71 (Protocol error)" on Wayland with Nvidia's driver:
    // https://v2.tauri.app/develop/debug/linux-graphics/. No other thread runs yet.
    #[cfg(target_os = "linux")]
    if std::path::Path::new("/sys/module/nvidia").exists() && std::env::var_os("__NV_DISABLE_EXPLICIT_SYNC").is_none() {
        std::env::set_var("__NV_DISABLE_EXPLICIT_SYNC", "1");
    }

    let builder = tauri::Builder::default()
        // First, so that a second start only brings up the running app.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| window::show(app)))
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec![HIDDEN])))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build());
    #[cfg(target_os = "macos")]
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
            settings::allow_notifications,
            update::update_state,
            update::check_update,
            update::download_update,
            update::install_update,
        ])
        .setup(|app| {
            let app = app.handle();
            app.manage(net::Net::new()?);
            app.manage(settings::Settings::read(app));
            app.manage(notify::Reminders::default());
            app.manage(update::Updates::new(app));
            #[cfg(target_os = "macos")]
            notify_mac::init(app);
            window::create(app, !std::env::args().any(|a| a == HIDDEN))?;
            window::create_tray(app)?;
            notify::watch(app.clone());
            update::check_soon(app.clone());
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
