use crate::services::audio::parakeet::{
    transcribe_audio_file_local, ParakeetTranscriptionResult,
};
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

pub type AudioTranscriptionResult = ParakeetTranscriptionResult;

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

/// Transcribes uploaded/captured audio bytes strictly locally using NVIDIA Parakeet TDT v3
/// (+ Sortformer speaker diarization when available). No Whisper or cloud STT fallback.
pub async fn transcribe_audio_bytes(
    bytes: Vec<u8>,
    _mime_type: String,
    file_name: Option<String>,
) -> Result<AudioTranscriptionResult, String> {
    if bytes.is_empty() {
        return Err("Empty audio buffer".to_string());
    }

    let fname = file_name.unwrap_or_else(|| "voice_capture.wav".to_string());
    let saved_path_buf = save_temp_audio_file(&bytes, Some(&fname))?;

    tokio::task::spawn_blocking(move || transcribe_audio_file_local(&saved_path_buf))
        .await
        .map_err(|e| format!("Parakeet worker task failed: {}", e))?
}
