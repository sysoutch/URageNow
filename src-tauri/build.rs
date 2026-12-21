// The window first shows the bundled startup page, then navigates to the
// dashboard at http://127.0.0.1:4782, which Tauri treats as a remote origin.
// Remote pages may only call app commands that have ACL permissions, so
// generate allow-* permissions for every command the title bar uses; the
// capability in capabilities/default.json grants them to the dashboard URL.
const DESKTOP_WINDOW_COMMANDS: &[&str] = &[
    "desktop_minimize",
    "desktop_start_dragging",
    "desktop_toggle_maximize",
    "desktop_hide",
    "desktop_open_discord",
    "desktop_open_release_page",
];

fn main() {
    let app_manifest = tauri_build::AppManifest::new().commands(DESKTOP_WINDOW_COMMANDS);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(app_manifest))
        .expect("failed to run the Tauri build script");
}
