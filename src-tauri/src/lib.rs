pub mod commands;
pub mod models;
pub mod services;

use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

use commands::ai::{
    ask_ai, ask_gemini, cancel_dual_audio_capture, download_parakeet_models, get_parakeet_status,
    list_ai_models, list_gemini_models, peek_and_transcribe_live_audio, start_dual_audio_capture, stop_and_transcribe_dual_audio,
    test_ai_connection, test_gemini_connection, transcribe_audio,
};
use commands::browser::{capture_active_browser_context, peek_active_browser_tab};
use commands::mcp::{
    call_mcp_tool, mcp_discover_oauth_endpoints, mcp_exchange_oauth_code,
    mcp_refresh_oauth_token, mcp_register_oauth_client, mcp_start_oauth_loopback,
    test_mcp_connection,
};
use commands::report::{
    extract_pdf_text, save_and_open_html_report, save_and_open_pdf_report,
};
use commands::secrets::{
    delete_secret, get_secret, get_secrets_batch, store_secret, store_secrets_batch,
};
use commands::window::{
    hide_window, open_automation_result_window, restart_app,
    send_os_notification, send_telegram_alert, set_content_protected, toggle_window,
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![
            hide_window,
            open_automation_result_window,
            restart_app,
            send_os_notification,
            send_telegram_alert,
            set_content_protected,
            list_gemini_models,
            list_ai_models,
            test_gemini_connection,
            ask_gemini,
            test_ai_connection,
            ask_ai,
            transcribe_audio,
            start_dual_audio_capture,
            stop_and_transcribe_dual_audio,
            peek_and_transcribe_live_audio,
            cancel_dual_audio_capture,
            get_parakeet_status,
            download_parakeet_models,
            test_mcp_connection,
            call_mcp_tool,
            mcp_start_oauth_loopback,
            mcp_exchange_oauth_code,
            mcp_refresh_oauth_token,
            mcp_discover_oauth_endpoints,
            mcp_register_oauth_client,
            save_and_open_pdf_report,
            save_and_open_html_report,
            extract_pdf_text,
            store_secret,
            get_secret,
            delete_secret,
            store_secrets_batch,
            get_secrets_batch,
            peek_active_browser_tab,
            capture_active_browser_context
        ])
        .setup(|app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            let show_i = MenuItem::with_id(app, "toggle", "Show / Hide Staggi", true, None::<&str>)?;
            let check_updates_i = MenuItem::with_id(app, "check_updates", "Check for Updates...", true, None::<&str>)?;
            let quit_i = MenuItem::with_id(app, "quit", "Quit Staggi", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_i, &check_updates_i, &quit_i])?;

            let _tray = TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("Staggi — AI Wealth Launcher (Ctrl+Space)")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "quit" => {
                        app.exit(0);
                    }
                    "toggle" => {
                        toggle_window(app);
                    }
                    "check_updates" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.unminimize();
                            let _ = window.set_focus();
                            let _ = window.emit("trigger-check-updates", ());
                        }
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    match event {
                        TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. }
                        | TrayIconEvent::DoubleClick { button: MouseButton::Left, .. } => {
                            toggle_window(tray.app_handle());
                        }
                        _ => {}
                    }
                })
                .build(app)?;

            for shortcut_str in ["Control+Space", "CommandOrControl+Space"] {
                if let Ok(shortcut) = shortcut_str.parse::<Shortcut>() {
                    let _ = app.global_shortcut().on_shortcut(shortcut, |app, _shortcut, event| {
                        if event.state == ShortcutState::Pressed {
                            toggle_window(app);
                        }
                    });
                }
            }

            if let Some(window) = app.get_webview_window("main") {
                #[cfg(target_os = "windows")]
                {
                    // Prevent Windows DWM from drawing a rectangular shadow/border around the rounded frameless window
                    let _ = window.set_shadow(false);
                }
                #[cfg(target_os = "macos")]
                {
                    let _ = window.set_content_protected(true);
                    let _ = window.set_effects(
                        tauri::window::EffectsBuilder::new()
                            .effect(tauri::window::Effect::HudWindow)
                            .state(tauri::window::EffectState::Active)
                            .radius(24.0)
                            .build(),
                    );
                }
                let window_clone = window.clone();
                window.on_window_event(move |event| {
                    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        let _ = window_clone.hide();
                    }
                });
            }

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
