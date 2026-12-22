//! What the app does without a window: HTTP for the page, the reminder queue, and reading what
//! the versions before Tauri saved.
//! No Tauri here, so the contract tests can run the very same code (examples/bridge.rs).
pub mod http;
pub mod legacy;
pub mod release;
pub mod reminders;
