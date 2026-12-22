//! The window and the tray icon.
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::utils::config::BackgroundThrottlingPolicy;
use tauri::webview::{NewWindowResponse, PageLoadEvent};
use tauri::window::Color;
use tauri::{AppHandle, Manager, Url, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_opener::OpenerExt;

use crate::{net::Net, settings::Settings};

pub const MAIN: &str = "main";

/// The app's own page: tauri://localhost, http(s)://tauri.localhost on Windows, Vite in development.
fn is_own_page(app: &AppHandle, url: &Url) -> bool {
    let dev = app.config().build.dev_url.as_ref().filter(|_| tauri::is_dev());
    url.scheme() == "tauri"
        || (cfg!(windows) && url.host_str() == Some("tauri.localhost"))
        || dev.is_some_and(|d| d.origin() == url.origin())
}

/// Links open in the system browser, never inside the app window.
fn open_outside(app: &AppHandle, url: &Url) {
    if matches!(url.scheme(), "http" | "https") {
        let _ = app.opener().open_url(url.as_str(), None::<&str>);
    }
}

pub fn create(app: &AppHandle, visible: bool) -> tauri::Result<()> {
    let (links, pages) = (app.clone(), app.clone());
    let builder = WebviewWindowBuilder::new(app, MAIN, WebviewUrl::default())
        .title(&app.package_info().name)
        .inner_size(1200.0, 800.0)
        // The desktop layout starts at 768 px; under it the app is the phone layout, made for touch.
        .min_inner_size(768.0, 500.0)
        .center()
        .visible(visible)
        .background_color(Color(0xf5, 0xf5, 0xf7, 0xff))
        // Syncing goes on while the window is hidden in the tray.
        .background_throttling(BackgroundThrottlingPolicy::Disabled)
        // Tauri's own file drop would swallow the page's drag and drop on Windows.
        .disable_drag_drop_handler()
        .on_new_window(move |url, _| {
            open_outside(&links, &url);
            NewWindowResponse::Deny
        })
        .on_navigation(move |url| {
            let own = is_own_page(&pages, url);
            if !own {
                open_outside(&pages, url);
            }
            own
        })
        .on_page_load(|window, page| {
            if page.event() == PageLoadEvent::Started {
                window.state::<Net>().close_all();
            }
        });
    // The first flag is Tauri's own default, which this call replaces.
    #[cfg(windows)]
    let builder = builder.additional_browser_args(
        "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --disable-background-timer-throttling --disable-renderer-backgrounding",
    );
    let window = builder.build()?;

    let hidden = window.clone();
    window.on_window_event(move |event| {
        if let WindowEvent::CloseRequested { api, .. } = event {
            if cfg!(target_os = "macos") || hidden.state::<Settings>().background() {
                api.prevent_close();
                let _ = hidden.hide();
            }
        }
    });
    Ok(())
}

pub fn show(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(MAIN) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

pub fn create_tray(app: &AppHandle) -> tauri::Result<()> {
    if cfg!(target_os = "macos") {
        return Ok(()); // the Dock icon does this job on macOS
    }
    let name = &app.package_info().name;
    let open = MenuItem::with_id(app, "open", format!("Open {name}"), true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &PredefinedMenuItem::separator(app)?, &quit])?;
    let mut tray = TrayIconBuilder::new()
        .tooltip(name)
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                show(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}
