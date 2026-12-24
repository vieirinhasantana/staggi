use serde::Serialize;

#[derive(Debug, Serialize, Clone)]
pub struct BrowserTabPreview {
    pub browser_name: String,
    pub title: String,
    pub url: String,
}

#[derive(Debug, Serialize, Clone)]
pub struct BrowserContextPayload {
    pub browser_name: String,
    pub title: String,
    pub url: String,
    pub text: String,
    pub screenshot_base64: Option<String>,
    pub capture_mode: String,
    pub warning: Option<String>,
}

#[cfg(target_os = "macos")]
fn run_osascript(script: &str) -> Result<String, String> {
    let output = std::process::Command::new("osascript")
        .arg("-e")
        .arg(script)
        .output()
        .map_err(|e| format!("Failed to invoke osascript: {}", e))?;
    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if err.is_empty() {
            "AppleScript execution failed".to_string()
        } else {
            err
        });
    }
    Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
}

#[cfg(target_os = "macos")]
fn detect_active_browser() -> Option<&'static str> {
    let front_script = r#"
        tell application "System Events"
            set frontApp to name of first application process whose frontmost is true
        end tell
        return frontApp
    "#;
    let supported = [
        "Google Chrome",
        "Arc",
        "Brave Browser",
        "Microsoft Edge",
        "Safari",
    ];
    if let Ok(front) = run_osascript(front_script) {
        for b in supported {
            if front.eq_ignore_ascii_case(b) {
                return Some(b);
            }
        }
    }
    let running_script = r#"
        tell application "System Events"
            set procNames to name of every application process
        end tell
        return procNames as string
    "#;
    if let Ok(procs) = run_osascript(running_script) {
        let lower = procs.to_lowercase();
        for b in supported {
            if lower.contains(&b.to_lowercase()) {
                return Some(b);
            }
        }
    }
    None
}

#[cfg(target_os = "macos")]
fn read_browser_tab_metadata(browser: &str) -> Result<(String, String), String> {
    let script = if browser == "Safari" {
        r#"
        tell application "Safari"
            if (count of windows) is 0 then error "No Safari window open"
            set t to current tab of front window
            return (name of t) & "||STAGGI_SEP||" & (URL of t)
        end tell
        "#
        .to_string()
    } else {
        format!(
            r#"
        tell application "{}"
            if (count of windows) is 0 then error "No browser window open"
            set t to active tab of front window
            return (title of t) & "||STAGGI_SEP||" & (URL of t)
        end tell
        "#,
            browser
        )
    };
    let raw = run_osascript(&script)?;
    let mut parts = raw.splitn(2, "||STAGGI_SEP||");
    let title = parts.next().unwrap_or("Browser Tab").trim().to_string();
    let url = parts.next().unwrap_or("").trim().to_string();
    Ok((title, url))
}

#[cfg(target_os = "macos")]
fn read_browser_dom_text(browser: &str) -> Option<String> {
    let js = "(() => { const sel = window.getSelection ? window.getSelection().toString().trim() : ''; if (sel && sel.length > 40) return sel.slice(0, 12000); return (document.body && document.body.innerText ? document.body.innerText : '').slice(0, 12000); })()";
    let script = if browser == "Safari" {
        format!(
            r#"
        tell application "Safari"
            tell current tab of front window
                do JavaScript "{}"
            end tell
        end tell
        "#,
            js.replace('"', "\\\"")
        )
    } else {
        format!(
            r#"
        tell application "{}"
            tell active tab of front window
                execute javascript "{}"
            end tell
        end tell
        "#,
            browser,
            js.replace('"', "\\\"")
        )
    };
    match run_osascript(&script) {
        Ok(txt) if txt.trim().len() >= 40 => Some(txt.trim().to_string()),
        _ => None,
    }
}

fn strip_html_to_text(html: &str) -> String {
    let mut out = String::with_capacity(html.len().min(16384));
    let mut in_tag = false;
    let mut skip_block = false;
    let lower = html.to_lowercase();
    let bytes = html.as_bytes();
    let lbytes = lower.as_bytes();
    let mut i = 0;

    while i < bytes.len() {
        if !in_tag && i + 7 < lbytes.len() && (&lbytes[i..i + 7] == b"<script" || &lbytes[i..i + 6] == b"<style") {
            skip_block = true;
            in_tag = true;
            i += 1;
            continue;
        }
        if skip_block && i + 9 <= lbytes.len() && (&lbytes[i..i + 9] == b"</script>" || (i + 8 <= lbytes.len() && &lbytes[i..i + 8] == b"</style>")) {
            skip_block = false;
            in_tag = true;
            i += 1;
            continue;
        }
        let ch = bytes[i] as char;
        if ch == '<' {
            in_tag = true;
        } else if ch == '>' {
            in_tag = false;
            if !skip_block && !out.ends_with(' ') && !out.ends_with('\n') {
                out.push(' ');
            }
        } else if !in_tag && !skip_block {
            out.push(ch);
        }
        i += 1;
    }

    let collapsed = out
        .lines()
        .map(|l| l.split_whitespace().collect::<Vec<_>>().join(" "))
        .filter(|l| !l.is_empty())
        .collect::<Vec<_>>()
        .join("\n");
    collapsed.chars().take(12000).collect()
}

fn is_safe_public_url(url_str: &str) -> bool {
    let Ok(parsed) = url::Url::parse(url_str) else {
        return false;
    };
    if parsed.scheme() != "http" && parsed.scheme() != "https" {
        return false;
    }
    let Some(host) = parsed.host_str() else {
        return false;
    };
    let host_lower = host.trim_matches(['[', ']']).to_lowercase();
    if host_lower == "localhost"
        || host_lower == "169.254.169.254"
        || host_lower == "fd00:ec2::254"
        || host_lower == "metadata.google.internal"
        || host_lower.ends_with(".internal")
        || host_lower.ends_with(".local")
    {
        return false;
    }
    if let Ok(ip) = host_lower.parse::<std::net::IpAddr>() {
        match ip {
            std::net::IpAddr::V4(v4) => {
                if v4.is_loopback()
                    || v4.is_private()
                    || v4.is_link_local()
                    || v4.is_unspecified()
                    || v4.is_broadcast()
                {
                    return false;
                }
            }
            std::net::IpAddr::V6(v6) => {
                if v6.is_loopback()
                    || v6.is_unspecified()
                    || v6.is_unique_local()
                    || v6.is_unicast_link_local()
                {
                    return false;
                }
            }
        }
    }
    true
}

async fn fetch_url_text(url: &str) -> Option<String> {
    if !is_safe_public_url(url) {
        return None;
    }
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(7))
        .redirect(reqwest::redirect::Policy::custom(|attempt| {
            if attempt.previous().len() >= 5 || !is_safe_public_url(attempt.url().as_str()) {
                attempt.stop()
            } else {
                attempt.follow()
            }
        }))
        .user_agent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36")
        .build()
        .ok()?;
    let resp = client.get(url).send().await.ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let body = resp.text().await.ok()?;
    let cleaned = strip_html_to_text(&body);
    if cleaned.len() >= 80 {
        Some(cleaned)
    } else {
        None
    }
}

#[cfg(any(target_os = "macos", target_os = "windows"))]
fn encode_base64(data: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity((data.len() + 2) / 3 * 4);
    for chunk in data.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((triple >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((triple >> 12) & 0x3F) as usize] as char);
        out.push(if chunk.len() > 1 { TABLE[((triple >> 6) & 0x3F) as usize] as char } else { '=' });
        out.push(if chunk.len() > 2 { TABLE[(triple & 0x3F) as usize] as char } else { '=' });
    }
    out
}

#[cfg(target_os = "macos")]
fn capture_display_screenshot_base64() -> Option<String> {
    let tmp_path = std::env::temp_dir().join(format!("staggi_browser_{}.png", std::process::id()));
    let status = std::process::Command::new("screencapture")
        .args(["-x", "-C", "-t", "png"])
        .arg(&tmp_path)
        .status()
        .ok()?;
    if !status.success() {
        let _ = std::fs::remove_file(&tmp_path);
        return None;
    }
    let bytes = std::fs::read(&tmp_path).ok()?;
    let _ = std::fs::remove_file(&tmp_path);
    if bytes.is_empty() {
        return None;
    }
    Some(encode_base64(&bytes))
}

#[cfg(target_os = "windows")]
fn read_windows_process_name(hwnd: windows::Win32::Foundation::HWND) -> Option<String> {
    use windows::core::PWSTR;
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };
    use windows::Win32::UI::WindowsAndMessaging::GetWindowThreadProcessId;

    unsafe {
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == 0 {
            return None;
        }
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = vec![0u16; 512];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(handle, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len).is_ok();
        let _ = CloseHandle(handle);
        if !ok || len == 0 {
            return None;
        }
        let path = String::from_utf16_lossy(&buf[..len as usize]);
        let exe = path.rsplit('\\').next()?.to_ascii_lowercase();
        let stem = exe.strip_suffix(".exe").unwrap_or(&exe);
        Some(stem.to_string())
    }
}

#[cfg(target_os = "windows")]
fn is_likely_url(candidate: &str) -> bool {
    let trimmed = candidate.trim();
    if trimmed.is_empty() || trimmed.contains(char::is_whitespace) {
        return false;
    }
    if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        return true;
    }
    let host_part = trimmed.split('/').next().unwrap_or("");
    let host_no_port = host_part.split(':').next().unwrap_or("");
    host_no_port == "localhost"
        || (host_no_port.contains('.')
            && host_no_port.split('.').last().map(|tld| tld.len() >= 2 && tld.chars().all(|c| c.is_ascii_alphabetic())).unwrap_or(false))
}

#[cfg(target_os = "windows")]
fn extract_url_via_uia(hwnd: windows::Win32::Foundation::HWND) -> String {
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::System::Variant::VARIANT;
    use windows::Win32::UI::Accessibility::{
        CUIAutomation, IUIAutomation, IUIAutomationLegacyIAccessiblePattern,
        IUIAutomationValuePattern, TreeScope_Descendants, UIA_ControlTypePropertyId,
        UIA_EditControlTypeId, UIA_LegacyIAccessiblePatternId, UIA_ValuePatternId,
    };

    unsafe {
        let hr = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let should_uninit = hr.is_ok();

        let mut found_url = String::new();
        if let Ok(automation) = CoCreateInstance::<_, IUIAutomation>(&CUIAutomation, None, CLSCTX_ALL) {
            if let Ok(root) = automation.ElementFromHandle(hwnd) {
                let variant = VARIANT::from(UIA_EditControlTypeId.0);
                if let Ok(cond) = automation.CreatePropertyCondition(UIA_ControlTypePropertyId, &variant) {
                    if let Ok(edits) = root.FindAll(TreeScope_Descendants, &cond) {
                        let count = edits.Length().unwrap_or(0).min(40);
                        for i in 0..count {
                            let Ok(edit) = edits.GetElement(i) else { continue };
                            let mut candidate = String::new();
                            if let Ok(vp) = edit.GetCurrentPatternAs::<IUIAutomationValuePattern>(UIA_ValuePatternId) {
                                if let Ok(bstr) = vp.CurrentValue() {
                                    candidate = bstr.to_string().trim().to_string();
                                }
                            }
                            if candidate.is_empty() {
                                if let Ok(lp) = edit.GetCurrentPatternAs::<IUIAutomationLegacyIAccessiblePattern>(UIA_LegacyIAccessiblePatternId) {
                                    if let Ok(bstr) = lp.CurrentValue() {
                                        candidate = bstr.to_string().trim().to_string();
                                    }
                                }
                            }
                            if is_likely_url(&candidate) {
                                found_url = if candidate.starts_with("http://") || candidate.starts_with("https://") {
                                    candidate
                                } else {
                                    format!("https://{}", candidate)
                                };
                                break;
                            }
                        }
                    }
                }
            }
        }

        if should_uninit {
            CoUninitialize();
        }
        found_url
    }
}

#[cfg(target_os = "windows")]
fn read_windows_active_browser_metadata() -> Option<(String, String, String)> {
    use windows::core::BOOL;
    use windows::Win32::Foundation::{HWND, LPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{EnumWindows, GetWindowTextW, IsWindowVisible};

    struct SearchState {
        candidates: Vec<(HWND, String, String)>,
    }

    unsafe extern "system" fn enum_cb(hwnd: HWND, lparam: LPARAM) -> BOOL {
        unsafe {
            if !IsWindowVisible(hwnd).as_bool() {
                return BOOL(1);
            }
            let mut title_buf = [0u16; 512];
            let len = GetWindowTextW(hwnd, &mut title_buf);
            if len <= 0 {
                return BOOL(1);
            }
            let title = String::from_utf16_lossy(&title_buf[..len as usize]).trim().to_string();
            if title.is_empty() {
                return BOOL(1);
            }
            if let Some(proc_name) = read_windows_process_name(hwnd) {
                let browser_label = match proc_name.as_str() {
                    "chrome" => Some("Google Chrome"),
                    "msedge" => Some("Microsoft Edge"),
                    "brave" => Some("Brave Browser"),
                    "arc" => Some("Arc"),
                    "firefox" => Some("Firefox"),
                    "opera" => Some("Opera"),
                    _ => None,
                };
                if let Some(label) = browser_label {
                    let state = &mut *(lparam.0 as *mut SearchState);
                    state.candidates.push((hwnd, label.to_string(), title));
                }
            }
            BOOL(1)
        }
    }

    let mut state = SearchState { candidates: Vec::new() };
    unsafe {
        let _ = EnumWindows(Some(enum_cb), LPARAM(&mut state as *mut SearchState as isize));
    }

    // EnumWindows yields top-most z-order windows first; pick the first matching browser window
    let (hwnd, browser_name, title) = state.candidates.into_iter().next()?;
    let url = extract_url_via_uia(hwnd);
    Some((browser_name, title, url))
}

#[cfg(target_os = "windows")]
fn capture_windows_screenshot_base64() -> Result<String, String> {
    use windows::Win32::Graphics::Gdi::{
        BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC,
        GetDIBits, ReleaseDC, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS,
        SRCCOPY,
    };
    use windows::Win32::UI::HiDpi::{SetProcessDpiAwareness, PROCESS_PER_MONITOR_DPI_AWARE};
    use windows::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, SM_CXSCREEN, SM_CYSCREEN};

    unsafe {
        let _ = SetProcessDpiAwareness(PROCESS_PER_MONITOR_DPI_AWARE);
        let width = GetSystemMetrics(SM_CXSCREEN);
        let height = GetSystemMetrics(SM_CYSCREEN);
        if width <= 0 || height <= 0 {
            return Err(format!("Invalid Win32 screen dimensions: {}x{}", width, height));
        }

        let hdc_screen = GetDC(None);
        if hdc_screen.is_invalid() {
            return Err("Win32 GetDC failed".to_string());
        }
        let hdc_mem = CreateCompatibleDC(Some(hdc_screen));
        if hdc_mem.is_invalid() {
            ReleaseDC(None, hdc_screen);
            return Err("Win32 CreateCompatibleDC failed".to_string());
        }
        let hbm = CreateCompatibleBitmap(hdc_screen, width, height);
        if hbm.is_invalid() {
            let _ = DeleteDC(hdc_mem);
            ReleaseDC(None, hdc_screen);
            return Err("Win32 CreateCompatibleBitmap failed".to_string());
        }

        let old_obj = SelectObject(hdc_mem, hbm.into());
        let blt_res = BitBlt(hdc_mem, 0, 0, width, height, Some(hdc_screen), 0, 0, SRCCOPY);

        let mut rgba = vec![0u8; (width as usize) * (height as usize) * 4];
        let mut bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: width,
                biHeight: -height, // top-down DIB
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };

        let lines = if blt_res.is_ok() {
            GetDIBits(
                hdc_mem,
                hbm,
                0,
                height as u32,
                Some(rgba.as_mut_ptr() as *mut core::ffi::c_void),
                &mut bmi,
                DIB_RGB_COLORS,
            )
        } else {
            0
        };

        SelectObject(hdc_mem, old_obj);
        let _ = DeleteObject(hbm.into());
        let _ = DeleteDC(hdc_mem);
        ReleaseDC(None, hdc_screen);

        if blt_res.is_err() || lines == 0 {
            return Err("Win32 BitBlt/GetDIBits failed".to_string());
        }

        // Convert BGRA -> RGBA
        for px in rgba.chunks_exact_mut(4) {
            px.swap(0, 2);
            px[3] = 255;
        }

        let mut png_bytes = Vec::new();
        {
            let mut encoder = png::Encoder::new(&mut png_bytes, width as u32, height as u32);
            encoder.set_color(png::ColorType::Rgba);
            encoder.set_depth(png::BitDepth::Eight);
            let mut writer = encoder.write_header().map_err(|e| format!("PNG header error: {}", e))?;
            writer.write_image_data(&rgba).map_err(|e| format!("PNG encode error: {}", e))?;
        }

        Ok(encode_base64(&png_bytes))
    }
}

#[tauri::command]
pub async fn peek_active_browser_tab() -> Result<Option<BrowserTabPreview>, String> {
    #[cfg(target_os = "macos")]
    {
        let Some(browser) = detect_active_browser() else {
            return Ok(None);
        };
        let Ok((title, url)) = read_browser_tab_metadata(browser) else {
            return Ok(None);
        };
        if !url.starts_with("http://") && !url.starts_with("https://") {
            return Ok(None);
        }
        Ok(Some(BrowserTabPreview {
            browser_name: browser.to_string(),
            title,
            url,
        }))
    }

    #[cfg(target_os = "windows")]
    {
        let Some((browser_name, title, url)) = read_windows_active_browser_metadata() else {
            return Ok(None);
        };
        if !url.starts_with("http://") && !url.starts_with("https://") {
            return Ok(None);
        }
        Ok(Some(BrowserTabPreview {
            browser_name,
            title,
            url,
        }))
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        Ok(None)
    }
}

#[tauri::command]
pub async fn capture_active_browser_context() -> Result<BrowserContextPayload, String> {
    #[cfg(target_os = "macos")]
    {
        let browser = detect_active_browser().ok_or_else(|| {
            "No supported browser is open (Chrome, Arc, Brave, Edge, or Safari).".to_string()
        })?;

        let (title, url) = read_browser_tab_metadata(browser)?;

        if let Some(dom_text) = read_browser_dom_text(browser) {
            return Ok(BrowserContextPayload {
                browser_name: browser.to_string(),
                title,
                url,
                text: dom_text,
                screenshot_base64: None,
                capture_mode: "dom".to_string(),
                warning: None,
            });
        }

        if let Some(fetched_text) = fetch_url_text(&url).await {
            return Ok(BrowserContextPayload {
                browser_name: browser.to_string(),
                title,
                url,
                text: fetched_text,
                screenshot_base64: None,
                capture_mode: "fetch".to_string(),
                warning: None,
            });
        }

        if let Some(b64) = capture_display_screenshot_base64() {
            return Ok(BrowserContextPayload {
                browser_name: browser.to_string(),
                title,
                url,
                text: String::new(),
                screenshot_base64: Some(b64),
                capture_mode: "screenshot".to_string(),
                warning: Some(
                    "Page requires login or blocked direct text extraction; captured visual screenshot for AI."
                        .to_string(),
                ),
            });
        }

        Err(format!(
            "Could not extract text from {} ({}). Enable 'Allow JavaScript from Apple Events' in {} for logged-in pages.",
            title, url, browser
        ))
    }

    #[cfg(target_os = "windows")]
    {
        if let Some((browser_name, title, url)) = read_windows_active_browser_metadata() {
            if let Some(fetched_text) = fetch_url_text(&url).await {
                return Ok(BrowserContextPayload {
                    browser_name,
                    title,
                    url,
                    text: fetched_text,
                    screenshot_base64: None,
                    capture_mode: "fetch".to_string(),
                    warning: None,
                });
            }

            match capture_windows_screenshot_base64() {
                Ok(b64) => {
                    return Ok(BrowserContextPayload {
                        browser_name,
                        title,
                        url,
                        text: String::new(),
                        screenshot_base64: Some(b64),
                        capture_mode: "screenshot".to_string(),
                        warning: Some(
                            "Page requires login or blocked direct text extraction; captured visual screenshot for AI."
                                .to_string(),
                        ),
                    });
                }
                Err(screen_err) => {
                    return Err(format!(
                        "Could not extract text or screenshot from {} ({}): {}",
                        title, url, screen_err
                    ));
                }
            }
        }

        match capture_windows_screenshot_base64() {
            Ok(b64) => Ok(BrowserContextPayload {
                browser_name: "Browser".to_string(),
                title: "Active Screen".to_string(),
                url: String::new(),
                text: String::new(),
                screenshot_base64: Some(b64),
                capture_mode: "screenshot".to_string(),
                warning: Some(
                    "Browser metadata unavailable; captured active screen visually for AI."
                        .to_string(),
                ),
            }),
            Err(screen_err) => Err(format!(
                "No supported browser tab detected on Windows and screen capture failed: {}",
                screen_err
            )),
        }
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        Err("Native active-browser capture is currently supported on macOS and Windows.".to_string())
    }
}
