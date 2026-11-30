use serde::Serialize;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Serialize)]
pub struct AudioTranscriptionResult {
    pub transcript: String,
    pub saved_path: String,
    pub engine: String,
}

const B64_CHARS: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

pub fn encode_base64(input: &[u8]) -> String {
    let mut out = String::with_capacity(((input.len() + 2) / 3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;

        out.push(B64_CHARS[((triple >> 18) & 0x3F) as usize] as char);
        out.push(B64_CHARS[((triple >> 12) & 0x3F) as usize] as char);
        if chunk.len() > 1 {
            out.push(B64_CHARS[((triple >> 6) & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(B64_CHARS[(triple & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
    }
    out
}

fn sanitize_filename(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    if cleaned.is_empty() {
        "recording.wav".to_string()
    } else {
        cleaned
    }
}

fn save_temp_audio_file(bytes: &[u8], file_name: Option<&str>) -> Result<PathBuf, String> {
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let safe_name = sanitize_filename(file_name.unwrap_or("voice_capture.wav"));
    let dir = std::env::temp_dir().join("staggi_audio");
    std::fs::create_dir_all(&dir).map_err(|e| format!("Failed to create temp audio dir: {}", e))?;
    let path = dir.join(format!("{}_{}", ts, safe_name));
    std::fs::write(&path, bytes).map_err(|e| format!("Failed to write temp audio file: {}", e))?;
    Ok(path)
}

fn detect_audio_format(mime_type: &str, file_name: &str) -> (&'static str, &'static str) {
    let lower_name = file_name.to_lowercase();
    let lower_mime = mime_type.to_lowercase();
    if lower_name.ends_with(".mp3") || lower_mime.contains("mpeg") || lower_mime.contains("mp3") {
        ("audio/mp3", "mp3")
    } else if lower_name.ends_with(".m4a") || lower_mime.contains("mp4") || lower_mime.contains("m4a") {
        ("audio/mp4", "mp4")
    } else if lower_name.ends_with(".ogg") || lower_mime.contains("ogg") {
        ("audio/ogg", "ogg")
    } else if lower_name.ends_with(".flac") || lower_mime.contains("flac") {
        ("audio/flac", "flac")
    } else if lower_name.ends_with(".webm") || lower_mime.contains("webm") {
        ("audio/webm", "webm")
    } else if lower_name.ends_with(".aac") || lower_mime.contains("aac") {
        ("audio/aac", "aac")
    } else {
        ("audio/wav", "wav")
    }
}

fn clean_verbatim_output(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.eq_ignore_ascii_case("[SILENCE]")
        || trimmed.eq_ignore_ascii_case("[NO_SPEECH]")
        || trimmed.eq_ignore_ascii_case("silence")
    {
        return String::new();
    }
    trimmed.to_string()
}

async fn transcribe_with_openai(key: &str, bytes: &[u8], file_name: &str, mime_type: &str) -> Result<String, String> {
    let boundary = format!(
        "----StaggiAudioBoundary{}",
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(123456)
    );

    let mut body: Vec<u8> = Vec::with_capacity(bytes.len() + 512);
    // model field
    body.extend_from_slice(format!("--{}\r\n", boundary).as_bytes());
    body.extend_from_slice(b"Content-Disposition: form-data; name=\"model\"\r\n\r\nwhisper-1\r\n");
    // response_format field
    body.extend_from_slice(format!("--{}\r\n", boundary).as_bytes());
    body.extend_from_slice(b"Content-Disposition: form-data; name=\"response_format\"\r\n\r\njson\r\n");
    // file field
    body.extend_from_slice(format!("--{}\r\n", boundary).as_bytes());
    body.extend_from_slice(
        format!(
            "Content-Disposition: form-data; name=\"file\"; filename=\"{}\"\r\nContent-Type: {}\r\n\r\n",
            sanitize_filename(file_name),
            mime_type
        )
        .as_bytes(),
    );
    body.extend_from_slice(bytes);
    body.extend_from_slice(format!("\r\n--{}--\r\n", boundary).as_bytes());

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(60))
        .build()
        .map_err(|e| e.to_string())?;

    let res = client
        .post("https://api.openai.com/v1/audio/transcriptions")
        .header("Authorization", format!("Bearer {}", key.trim()))
        .header("Content-Type", format!("multipart/form-data; boundary={}", boundary))
        .body(body)
        .send()
        .await
        .map_err(|e| format!("OpenAI Whisper request failed: {}", e))?;

    let status = res.status();
    let text_body = res.text().await.unwrap_or_default();
    if !status.is_success() {
        return Err(format!("OpenAI Whisper HTTP {}: {}", status.as_u16(), text_body));
    }

    let json: serde_json::Value = serde_json::from_str(&text_body).map_err(|e| e.to_string())?;
    let transcript = json
        .get("text")
        .and_then(|t| t.as_str())
        .unwrap_or("")
        .trim()
        .to_string();

    Ok(clean_verbatim_output(&transcript))
}

async fn transcribe_with_gemini(key: &str, bytes: &[u8], mime_type: &str) -> Result<String, String> {
    let b64 = encode_base64(bytes);
    let url = format!(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key={}",
        key.trim()
    );

    let payload = serde_json::json!({
        "contents": [{
            "role": "user",
            "parts": [
                {
                    "inline_data": {
                        "mime_type": mime_type,
                        "data": b64
                    }
                },
                {
                    "text": "Transcribe the spoken audio verbatim, word-for-word, in the exact language spoken. Output ONLY the exact spoken words without quotes, prefixes, summaries, or extra commentary. If the audio contains only silence or unintelligible background noise, output exactly: [SILENCE]"
                }
            ]
        }],
        "generationConfig": {
            "temperature": 0.0,
            "maxOutputTokens": 4096
        }
    });

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(60))
        .build()
        .map_err(|e| e.to_string())?;

    let res = client
        .post(&url)
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("Gemini audio transcription failed: {}", e))?;

    let status = res.status();
    let body = res.text().await.unwrap_or_default();
    if !status.is_success() {
        return Err(format!("Gemini audio HTTP {}: {}", status.as_u16(), body));
    }

    let json: serde_json::Value = serde_json::from_str(&body).map_err(|e| e.to_string())?;
    let transcript = json
        .pointer("/candidates/0/content/parts/0/text")
        .and_then(|t| t.as_str())
        .unwrap_or("")
        .trim()
        .to_string();

    Ok(clean_verbatim_output(&transcript))
}

async fn transcribe_with_local_whisper(audio_path: &std::path::Path) -> Result<String, String> {
    let path_str = audio_path.to_string_lossy().to_string();

    // Try python3 with faster_whisper if available locally
    let py_script = r#"
import sys
from faster_whisper import WhisperModel
model = WhisperModel("base", device="cpu", compute_type="int8")
segments, _ = model.transcribe(sys.argv[1], vad_filter=True)
print(" ".join(seg.text.strip() for seg in segments).strip())
"#;

    if let Ok(output) = tokio::process::Command::new("python3")
        .arg("-c")
        .arg(py_script)
        .arg(&path_str)
        .output()
        .await
    {
        if output.status.success() {
            let txt = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if !txt.is_empty() {
                return Ok(txt);
            }
        }
    }

    Err("Local faster-whisper not available in system Python".to_string())
}

pub async fn transcribe_audio_bytes(
    bytes: Vec<u8>,
    mime_type: String,
    file_name: Option<String>,
    provider: String,
    api_key: String,
    fallback_gemini_key: Option<String>,
    fallback_openai_key: Option<String>,
) -> Result<AudioTranscriptionResult, String> {
    if bytes.is_empty() {
        return Err("Empty audio buffer".to_string());
    }

    let fname = file_name.unwrap_or_else(|| "voice_capture.wav".to_string());
    let (normalized_mime, _short_fmt) = detect_audio_format(&mime_type, &fname);
    let saved_path_buf = save_temp_audio_file(&bytes, Some(&fname))?;
    let saved_path = saved_path_buf.to_string_lossy().to_string();

    let prov = provider.trim().to_lowercase();
    let mut last_err = String::new();

    // 1. Try active provider first if it supports native audio transcription
    if prov == "openai" && !api_key.trim().is_empty() {
        match transcribe_with_openai(&api_key, &bytes, &fname, normalized_mime).await {
            Ok(text) => {
                return Ok(AudioTranscriptionResult {
                    transcript: text,
                    saved_path,
                    engine: "openai-whisper".to_string(),
                });
            }
            Err(e) => last_err = e,
        }
    } else if prov == "gemini" && !api_key.trim().is_empty() {
        match transcribe_with_gemini(&api_key, &bytes, normalized_mime).await {
            Ok(text) => {
                return Ok(AudioTranscriptionResult {
                    transcript: text,
                    saved_path,
                    engine: "gemini-audio".to_string(),
                });
            }
            Err(e) => last_err = e,
        }
    }

    // 2. Try configured OpenAI or Gemini keys if active provider is Bedrock/Anthropic (or if primary failed)
    if let Some(ref oai_key) = fallback_openai_key.filter(|k| !k.trim().is_empty()) {
        if prov != "openai" {
            match transcribe_with_openai(oai_key, &bytes, &fname, normalized_mime).await {
                Ok(text) => {
                    return Ok(AudioTranscriptionResult {
                        transcript: text,
                        saved_path,
                        engine: "openai-whisper".to_string(),
                    });
                }
                Err(e) => last_err = e,
            }
        }
    }

    if let Some(ref gem_key) = fallback_gemini_key.filter(|k| !k.trim().is_empty()) {
        if prov != "gemini" {
            match transcribe_with_gemini(gem_key, &bytes, normalized_mime).await {
                Ok(text) => {
                    return Ok(AudioTranscriptionResult {
                        transcript: text,
                        saved_path,
                        engine: "gemini-audio".to_string(),
                    });
                }
                Err(e) => last_err = e,
            }
        }
    }

    // 3. Try local faster-whisper via Python if installed
    if let Ok(text) = transcribe_with_local_whisper(&saved_path_buf).await {
        return Ok(AudioTranscriptionResult {
            transcript: text,
            saved_path,
            engine: "faster-whisper".to_string(),
        });
    }

    if last_err.is_empty() {
        Err("No audio transcription engine configured (configure Gemini/OpenAI key or local faster-whisper).".to_string())
    } else {
        Err(last_err)
    }
}
