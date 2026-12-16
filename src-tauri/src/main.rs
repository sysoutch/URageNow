// Release builds are GUI apps on Windows: without this, Windows opens a
// console window next to the desktop shell.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    urage_now_desktop_lib::run()
}
