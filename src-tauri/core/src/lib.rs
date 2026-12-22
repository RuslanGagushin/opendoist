//! What the desktop app does without a window: HTTP for the page and the reminder queue.
//! No Tauri here, so the contract tests can run the very same code (examples/bridge.rs).
pub mod http;
pub mod reminders;
