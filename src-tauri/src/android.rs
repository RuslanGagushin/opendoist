//! The parts of the Android app written in Java: the home-screen widget, the reminder alarms, the
//! session in the Keystore. The page calls them directly (`plugin:opendoist|…`, src/lib/widget.ts).
use tauri::plugin::{Builder, PluginHandle, TauriPlugin};
use tauri::{AppHandle, Manager, Url, Wry};

struct Java(PluginHandle<Wry>);

pub fn init() -> TauriPlugin<Wry> {
    Builder::new("opendoist")
        .setup(|app, api| {
            app.manage(Java(api.register_android_plugin("app.opendoist.client.widget", "OpenDoistPlugin")?));
            Ok(())
        })
        .build()
}

/// Opens a link in the phone's browser.
pub fn open_url(app: &AppHandle, url: &Url) {
    let (app, url) = (app.clone(), url.to_string());
    // Asked while the page navigates, on the thread that Java answers from.
    tauri::async_runtime::spawn_blocking(move || {
        let _ = app.state::<Java>().0.run_mobile_plugin::<()>("openUrl", serde_json::json!({ "url": url }));
    });
}
