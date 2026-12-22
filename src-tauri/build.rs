use tauri_build::{Attributes, DefaultPermissionRule, InlinedPlugin};

fn main() {
    // The commands of OpenDoistPlugin.java (src/android.rs), for capabilities/android.json.
    let java = InlinedPlugin::new()
        .commands(&[
            "clear",
            "claim_pending_completions",
            "exit_app",
            "finish_completion",
            "get_launch_action",
            "get_session",
            "notification_status",
            "open_exact_alarm_settings",
            "register_listener",
            "remove_listener",
            "request_notifications",
            "set_data",
            "set_session",
            "set_system_bars",
        ])
        .default_permission(DefaultPermissionRule::AllowAllCommands);
    tauri_build::try_build(Attributes::new().plugin("opendoist", java)).expect("tauri-build");
}
