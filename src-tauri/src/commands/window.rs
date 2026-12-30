use tauri::{Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

pub fn toggle_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let is_visible = window.is_visible().unwrap_or(false);
        if is_visible {
            let _ = window.hide();
        } else {
            let _ = window.show();
            let _ = window.unminimize();
            let _ = window.set_focus();
            let _ = window.emit("open-spotlight", ());
        }
    }
}

#[tauri::command]
pub fn open_automation_result_window(
    app: tauri::AppHandle,
    task_id: String,
    title: Option<String>,
) -> Result<(), String> {
    let window_title = title.unwrap_or_else(|| "Staggi — Automation Result & Email".to_string());
    if let Some(window) = app.get_webview_window("automation-result") {
        let _ = window.set_always_on_top(true);
        let _ = window.set_title(&window_title);
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
        let _ = window.emit("automation-result-task", task_id);
        return Ok(());
    }

    let url_path = format!("/automation-result?taskId={}", task_id);
    let win_w = 880.0_f64;
    let win_h = 700.0_f64;

    let mut builder = WebviewWindowBuilder::new(&app, "automation-result", WebviewUrl::App(url_path.into()))
        .title(&window_title)
        .inner_size(win_w, win_h)
        .min_inner_size(680.0, 520.0)
        .resizable(true)
        .always_on_top(true)
        .decorations(true);

    // Position side-by-side next to Spotlight (Claude Artifacts / ChatGPT Canvas style) when screen space allows
    let mut positioned = false;
    if let Some(main_win) = app.get_webview_window("main") {
        if let (Ok(main_pos), Ok(main_size), Ok(Some(monitor))) = (
            main_win.outer_position(),
            main_win.outer_size(),
            main_win.current_monitor(),
        ) {
            let scale = monitor.scale_factor();
            let mon_pos = monitor.position();
            let mon_size = monitor.size();

            let mon_left = mon_pos.x as f64 / scale;
            let mon_top = mon_pos.y as f64 / scale;
            let mon_right = mon_left + (mon_size.width as f64 / scale);
            let mon_bottom = mon_top + (mon_size.height as f64 / scale);

            let main_x = main_pos.x as f64 / scale;
            let main_y = main_pos.y as f64 / scale;
            let main_w = main_size.width as f64 / scale;
            let gap = 14.0;

            let right_x = main_x + main_w + gap;
            let left_x = main_x - win_w - gap;
            let clamped_y = main_y.max(mon_top + 24.0).min((mon_bottom - win_h - 24.0).max(mon_top + 24.0));

            if right_x + win_w <= mon_right - 12.0 {
                builder = builder.position(right_x, clamped_y);
                positioned = true;
            } else if left_x >= mon_left + 12.0 {
                builder = builder.position(left_x, clamped_y);
                positioned = true;
            }
        }
    }

    if !positioned {
        builder = builder.center();
    }

    let created = builder.build().map_err(|e| e.to_string())?;
    let _ = created.set_always_on_top(true);
    let _ = created.set_focus();

    Ok(())
}

#[tauri::command]
pub fn hide_window(window: tauri::WebviewWindow) {
    let _ = window.hide();
}

#[tauri::command]
pub fn set_content_protected(window: tauri::WebviewWindow, protected: bool) -> Result<(), String> {
    window.set_content_protected(protected).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn restart_app(app: tauri::AppHandle) {
    app.restart();
}

#[tauri::command]
pub fn send_os_notification(title: String, body: String) -> Result<bool, String> {
    #[cfg(target_os = "macos")]
    {
        // Only use osascript fallback when running unbundled (e.g. `tauri dev`),
        // because packaged `.app` bundles get native Staggi icon & attribution via tauri-plugin-notification.
        let is_bundled_app = std::env::current_exe()
            .ok()
            .and_then(|p| p.to_str().map(|s| s.contains(".app/Contents/MacOS/")))
            .unwrap_or(false);

        if !is_bundled_app {
            std::process::Command::new("osascript")
                .arg("-e")
                .arg("on run argv\ndisplay notification (item 2 of argv) with title (item 1 of argv) sound name \"Glass\"\nend run")
                .arg(&title)
                .arg(&body)
                .spawn()
                .map_err(|e| e.to_string())?;
            return Ok(true);
        }
        return Ok(false);
    }

    #[cfg(not(target_os = "macos"))]
    {
        let _ = (title, body);
        Ok(false)
    }
}

#[tauri::command]
pub async fn send_telegram_alert(
    bot_token: String,
    chat_id: String,
    title: String,
    body: String,
) -> Result<(), String> {
    let token = bot_token.trim();
    let chat = chat_id.trim();
    if token.is_empty() || chat.is_empty() {
        return Err("Telegram Bot Token and Chat ID are required.".to_string());
    }

    let url = format!("https://api.telegram.org/bot{}/sendMessage", token);
    let text = format!("🔔 {}\n\n{}", title, body);
    let payload = serde_json::json!({
        "chat_id": chat,
        "text": text,
        "disable_web_page_preview": true
    });

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .build()
        .map_err(|e| e.to_string())?;

    let resp = client
        .post(&url)
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("Failed to reach Telegram API: {}", e))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let err_body = resp.text().await.unwrap_or_default();
        return Err(format!("Telegram API error ({}): {}", status, err_body));
    }

    Ok(())
}
