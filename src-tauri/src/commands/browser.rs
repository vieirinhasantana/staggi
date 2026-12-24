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
fn run_windows_powershell(script: &str) -> Result<String, String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let full_script = format!(
        "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8\n{}",
        script
    );
    let utf16_bytes: Vec<u8> = full_script
        .encode_utf16()
        .flat_map(|u| u.to_le_bytes())
        .collect();
    let encoded = encode_base64(&utf16_bytes);

    let output = std::process::Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-STA", "-WindowStyle", "Hidden", "-EncodedCommand", &encoded])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Failed to invoke PowerShell: {}", e))?;

    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if err.is_empty() {
            "PowerShell execution failed".to_string()
        } else {
            err
        });
    }
    Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
}

#[cfg(target_os = "windows")]
fn read_windows_active_browser_metadata() -> Option<(String, String, String)> {
    let ps_script = r#"
try {
  Add-Type -AssemblyName UIAutomationClient -ErrorAction SilentlyContinue
  Add-Type -AssemblyName UIAutomationTypes -ErrorAction SilentlyContinue
} catch {}

$targets = @(
  @{ Proc = 'chrome'; Name = 'Google Chrome' },
  @{ Proc = 'msedge'; Name = 'Microsoft Edge' },
  @{ Proc = 'brave'; Name = 'Brave Browser' },
  @{ Proc = 'arc'; Name = 'Arc' },
  @{ Proc = 'firefox'; Name = 'Firefox' },
  @{ Proc = 'opera'; Name = 'Opera' }
)

foreach ($t in $targets) {
  $procs = Get-Process -Name $t.Proc -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero -and $_.MainWindowTitle -ne '' }
  foreach ($p in $procs) {
    $title = $p.MainWindowTitle.Trim()
    $url = ''
    try {
      $root = [System.Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
      if ($null -ne $root) {
        $cond = New-Object System.Windows.Automation.PropertyCondition(
          [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
          [System.Windows.Automation.ControlType]::Edit
        )
        $edits = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)
        foreach ($edit in $edits) {
          $candidate = ''
          $valPat = $null
          if ($edit.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$valPat)) {
            $candidate = $valPat.Current.Value.Trim()
          }
          if ($candidate -eq '') {
            $legPat = $null
            if ($edit.TryGetCurrentPattern([System.Windows.Automation.LegacyIAccessiblePattern]::Pattern, [ref]$legPat)) {
              $candidate = ($legPat.Current.Value + '').Trim()
            }
          }
          if ($candidate -match '^https?://' -or ($candidate -match '^(localhost|[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})(:\d+)?(/.*)?$' -and $candidate -notmatch '\s')) {
            $url = $candidate
            break
          }
        }
      }
    } catch {}
    if ($url -ne '' -and $url -notmatch '^https?://') {
      $url = 'https://' + $url
    }
    if ($title -ne '') {
      Write-Output ($t.Name + '|||' + $title + '|||' + $url)
      exit 0
    }
  }
}
"#;

    let raw = run_windows_powershell(ps_script).ok()?;
    let mut parts = raw.splitn(3, "|||");
    let browser = parts.next()?.trim().to_string();
    let title = parts.next()?.trim().to_string();
    let url = parts.next().unwrap_or("").trim().to_string();
    if browser.is_empty() || title.is_empty() {
        return None;
    }
    Some((browser, title, url))
}

#[cfg(target_os = "windows")]
fn capture_windows_screenshot_base64() -> Result<String, String> {
    let tmp_path = std::env::temp_dir().join(format!(
        "staggi_browser_{}.png",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0)
    ));
    let path_str = tmp_path.to_string_lossy().replace('\'', "''");
    let ps_script = format!(
        r#"
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
try {{
  Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public class StaggiDpi {{ [DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); [DllImport("user32.dll")] public static extern int GetSystemMetrics(int nIndex); }}' -ErrorAction SilentlyContinue
  [void][StaggiDpi]::SetProcessDPIAware()
}} catch {{}}

$bounds = $null
try {{
  if ($null -ne [System.Windows.Forms.Screen]::PrimaryScreen) {{
    $bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  }}
}} catch {{}}

$w = if ($null -ne $bounds -and $bounds.Width -gt 0) {{ $bounds.Width }} else {{ [StaggiDpi]::GetSystemMetrics(0) }}
$h = if ($null -ne $bounds -and $bounds.Height -gt 0) {{ $bounds.Height }} else {{ [StaggiDpi]::GetSystemMetrics(1) }}
$x = if ($null -ne $bounds) {{ $bounds.X }} else {{ 0 }}
$y = if ($null -ne $bounds) {{ $bounds.Y }} else {{ 0 }}

if ($w -le 0 -or $h -le 0) {{
  throw "Invalid screen dimensions: ${{w}}x${{h}}"
}}

$bmp = New-Object System.Drawing.Bitmap($w, $h)
$g = [System.Drawing.Graphics]::FromImage($bmp)
try {{
  $g.CopyFromScreen($x, $y, 0, 0, (New-Object System.Drawing.Size($w, $h)))
  $bmp.Save('{path_str}', [System.Drawing.Imaging.ImageFormat]::Png)
}} finally {{
  $g.Dispose()
  $bmp.Dispose()
}}
"#
    );

    if let Err(e) = run_windows_powershell(&ps_script) {
        let _ = std::fs::remove_file(&tmp_path);
        return Err(e);
    }
    let bytes = std::fs::read(&tmp_path).map_err(|e| {
        let _ = std::fs::remove_file(&tmp_path);
        format!("Screenshot file unreadable: {}", e)
    })?;
    let _ = std::fs::remove_file(&tmp_path);
    if bytes.is_empty() {
        return Err("Screenshot file was empty".to_string());
    }
    Ok(encode_base64(&bytes))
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
