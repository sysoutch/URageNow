use std::io::Write;
use tauri::{AppHandle, Manager, Url, WebviewWindow};
use crate::runtime::DashboardRuntimeState;

const URAGE_RELEASES_URL: &str = "https://github.com/sysoutch/URageNow/releases/latest";
const DASHBOARD_URL: &str = "http://127.0.0.1:4782/?desktopShell=tauri";

// Percent-encoded startup error page, split around the error text so the
// message lands inside the card's <pre> block instead of after the card.
const ERROR_PAGE_HEAD: &str = "%3Cmeta%20charset%3Dutf-8%3E%3Ctitle%3EURage%20NOW%20startup%20failed%3C%2Ftitle%3E%3Cstyle%3Ebody%7Bfont-family%3Asystem-ui%3Bbackground%3A%23130b11%3Bcolor%3A%23f4e9ef%3Bpadding%3A3rem%3Bline-height%3A1.6%7Dmain%7Bmax-width%3A48rem%3Bmargin%3Aauto%3Bpadding%3A2rem%3Bborder%3A1px%20solid%20%238b335d%3Bborder-radius%3A1rem%3Bbackground%3A%231d1119%7Dpre%7Bmargin%3A1.5rem%200%200%3Bpadding%3A1rem%3Bborder-radius%3A.6rem%3Bbackground%3A%23130b11%3Bcolor%3A%23ff9ccb%3Bwhite-space%3Apre-wrap%3Bword-break%3Abreak-word%3Bfont%3A.9rem%2F1.5%20ui-monospace%2CConsolas%2Cmonospace%7D%3C%2Fstyle%3E%3Cmain%3E%3Ch1%3EDashboard%20startup%20failed%3C%2Fh1%3E%3Cp%3EThe%20desktop%20shell%20could%20not%20start%20the%20local%20dashboard.%3C%2Fp%3E%3Cp%3EUse%20the%20tray%20menu%20to%20view%20the%20runtime%20log%20or%20restart%20the%20runtime.%3C%2Fp%3E%3Cpre%3E";
const ERROR_PAGE_TAIL: &str = "%3C%2Fpre%3E%3C%2Fmain%3E";

/// Percent-encodes the error and escapes HTML so it always shows as plain text.
fn encode_error_as_text(error: &str) -> String {
    error
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .bytes()
        .map(|byte| format!("%{byte:02X}"))
        .collect()
}

pub(crate) fn show_main_window(app: &AppHandle) -> Result<(), String> {
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "Desktop window is unavailable.".to_string())?;

    window.show().map_err(|error| error.to_string())?;
    window.unminimize().map_err(|error| error.to_string())?;
    window.set_focus().map_err(|error| error.to_string())
}

pub(crate) fn navigate_to_dashboard(app: &AppHandle) -> Result<(), String> {
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "Desktop window is unavailable.".to_string())?;

    let dashboard_url =
        Url::parse(DASHBOARD_URL).map_err(|error| format!("Dashboard URL is invalid: {error}"))?;

    window
        .navigate(dashboard_url)
        .map_err(|error| format!("Failed to open the dashboard: {error}"))?;

    show_main_window(app)
}

pub(crate) fn show_startup_error(app: &AppHandle, error: &str) {
    eprintln!("{error}");
    let state = app.state::<DashboardRuntimeState>();
    if let Some(parent) = state.log_path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Ok(mut log) = std::fs::OpenOptions::new().create(true).append(true).open(&state.log_path) {
        let _ = writeln!(log, "Desktop startup failed: {error}");
    }

    let Some(window) = app.get_webview_window("main") else {
        return;
    };

    let _ = window.set_title("URage NOW - Startup failed");

    let error_page = format!(
        "data:text/html,{ERROR_PAGE_HEAD}{}{ERROR_PAGE_TAIL}",
        encode_error_as_text(error)
    );
    if let Ok(url) = Url::parse(&error_page) {
        let _ = window.navigate(url);
    }

    let _ = show_main_window(app);
}

#[tauri::command]
pub(crate) fn desktop_minimize(window: WebviewWindow) -> Result<(), String> {
    window.minimize().map_err(|error| error.to_string())
}

#[tauri::command]
pub(crate) fn desktop_start_dragging(window: WebviewWindow) -> Result<(), String> {
    window.start_dragging().map_err(|error| error.to_string())
}

#[tauri::command]
pub(crate) fn desktop_toggle_maximize(window: WebviewWindow) -> Result<bool, String> {
    if window.is_maximized().map_err(|error| error.to_string())? {
        window.unmaximize().map_err(|error| error.to_string())?;
        Ok(false)
    } else {
        window.maximize().map_err(|error| error.to_string())?;
        Ok(true)
    }
}

#[tauri::command]
pub(crate) fn desktop_hide(window: WebviewWindow) -> Result<(), String> {
    window.hide().map_err(|error| error.to_string())
}

// Fixed URL on purpose: the webview cannot ask the shell to open arbitrary links.
const URAGE_DISCORD_URL: &str = "https://discord.gg/n3jkrtN";

#[tauri::command]
pub(crate) fn desktop_open_discord() -> Result<(), String> {
    open_in_system_browser(URAGE_DISCORD_URL)
}

/// Opens the download page of the newest URage NOW release. The address is
/// fixed here, so the page cannot ask the shell to open anything else.
#[tauri::command]
pub(crate) fn desktop_open_release_page() -> Result<(), String> {
    open_in_system_browser(URAGE_RELEASES_URL)
}

fn open_in_system_browser(url: &str) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    let mut command = std::process::Command::new("explorer");
    #[cfg(target_os = "macos")]
    let mut command = std::process::Command::new("open");
    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    let mut command = std::process::Command::new("xdg-open");

    // explorer.exe exits non-zero even when it opens the URL, so only a spawn
    // failure counts as an error.
    command
        .arg(url)
        .spawn()
        .map(|_| ())
        .map_err(|error| error.to_string())
}
