//! The window and the tray icon.
use tauri::webview::{NewWindowResponse, PageLoadEvent};
use tauri::{AppHandle, Manager, Url, WebviewUrl, WebviewWindowBuilder};

use crate::net::Net;

pub const MAIN: &str = "main";

/// The app's own page: tauri://localhost, http(s)://tauri.localhost on Windows and Android, Vite in development.
fn is_own_page(app: &AppHandle, url: &Url) -> bool {
    let dev = app.config().build.dev_url.as_ref().filter(|_| tauri::is_dev());
    url.scheme() == "tauri"
        || (cfg!(any(windows, target_os = "android")) && url.host_str() == Some("tauri.localhost"))
        || dev.is_some_and(|d| d.origin() == url.origin())
}

/// Links open in the system browser, never inside the app window.
fn open_outside(app: &AppHandle, url: &Url) {
    if !matches!(url.scheme(), "http" | "https") {
        return;
    }
    #[cfg(target_os = "android")]
    crate::android::open_url(app, url);
    #[cfg(not(target_os = "android"))]
    let _ = tauri_plugin_opener::OpenerExt::opener(app).open_url(url.as_str(), None::<&str>);
}

pub fn create(app: &AppHandle, visible: bool) -> tauri::Result<()> {
    let (links, pages) = (app.clone(), app.clone());
    let builder = WebviewWindowBuilder::new(app, MAIN, WebviewUrl::default())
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
    #[cfg(target_os = "android")]
    {
        let _ = visible;
        builder.build()?;
        Ok(())
    }
    #[cfg(not(target_os = "android"))]
    desktop::build(builder, app, visible)
}

#[cfg(not(target_os = "android"))]
pub use desktop::{create_tray, paint, show};

#[cfg(not(target_os = "android"))]
mod desktop {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
    use tauri::utils::config::BackgroundThrottlingPolicy;
    use tauri::window::Color;
    use tauri::{AppHandle, Manager, WebviewWindowBuilder, WindowEvent, Wry};

    use super::MAIN;
    use crate::settings::{Settings, Theme};

    /// The page's grey (--lane in src/styles/tokens.css), behind it until it is drawn.
    const LIGHT: Color = Color(0xf2, 0xf2, 0xf7, 0xff);
    const DARK: Color = Color(0x00, 0x00, 0x00, 0xff);

    /// The desktop layout starts at 768 px; under it the app is the phone layout, made for touch.
    /// A tiling window manager on Linux gives a window any width, and one told to be wider is cut off.
    const MIN_WIDTH: f64 = if cfg!(target_os = "linux") { 360.0 } else { 768.0 };

    /// Whether the compositor tiles windows, which then have no title bar of their own.
    #[cfg(target_os = "linux")]
    fn tiling() -> bool {
        let desktop = std::env::var("XDG_CURRENT_DESKTOP").unwrap_or_default().to_lowercase();
        desktop.split(':').any(|d| matches!(d, "hyprland" | "sway" | "niri" | "river" | "i3"))
    }

    /// Gives the window the background of the theme in use.
    pub fn paint(app: &AppHandle) {
        let Some(window) = app.get_webview_window(MAIN) else { return };
        let dark = match app.state::<Settings>().theme() {
            Theme::Dark => true,
            Theme::Light => false,
            Theme::System => matches!(window.theme(), Ok(tauri::Theme::Dark)),
        };
        let _ = window.set_background_color(Some(if dark { DARK } else { LIGHT }));
    }

    pub fn build(builder: WebviewWindowBuilder<'_, Wry, AppHandle>, app: &AppHandle, visible: bool) -> tauri::Result<()> {
        let builder = builder
            .title(&app.package_info().name)
            .inner_size(1200.0, 800.0)
            .min_inner_size(MIN_WIDTH, 500.0)
            .center()
            .visible(false) // until it has its colour
            .background_color(LIGHT)
            // Syncing goes on while the window is hidden in the tray.
            .background_throttling(BackgroundThrottlingPolicy::Disabled)
            // Tauri's own file drop would swallow the page's drag and drop on Windows.
            .disable_drag_drop_handler();
        // The first flag is Tauri's own default, which this call replaces.
        #[cfg(windows)]
        let builder = builder.additional_browser_args(
            "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --disable-background-timer-throttling --disable-renderer-backgrounding",
        );
        #[cfg(target_os = "linux")]
        let builder = builder.decorations(!tiling());
        let window = builder.build()?;
        paint(app);
        if visible {
            show(app);
        }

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
}
