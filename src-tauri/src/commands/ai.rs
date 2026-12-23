use crate::models::ai::{AIModel, ChatTurn};
use crate::services::{ai, audio};

#[tauri::command]
pub async fn list_gemini_models(api_key: String) -> Result<Vec<String>, String> {
    ai::gemini::list_gemini_model_names(api_key).await
}

#[tauri::command]
pub async fn list_ai_models(
    provider: String,
    api_key: String,
) -> Result<Vec<AIModel>, String> {
    ai::list_ai_models(provider, api_key).await
}

#[tauri::command]
pub async fn test_gemini_connection(
    api_key: String,
    model: Option<String>,
) -> Result<String, String> {
    ai::gemini::test_gemini_connection(api_key, model).await
}

#[tauri::command]
pub async fn ask_gemini(
    api_key: String,
    model: Option<String>,
    prompt: String,
    history: Option<Vec<ChatTurn>>,
    system_instruction: Option<String>,
    enable_search: Option<bool>,
    enforcement_level: Option<String>,
) -> Result<String, String> {
    ai::gemini::ask_gemini(
        api_key,
        model,
        prompt,
        history,
        system_instruction,
        enable_search,
        enforcement_level,
    )
    .await
}

#[tauri::command]
pub async fn test_ai_connection(
    provider: String,
    api_key: String,
    model: Option<String>,
) -> Result<String, String> {
    ai::test_ai_connection(provider, api_key, model).await
}

#[tauri::command]
pub async fn transcribe_audio(
    bytes: Vec<u8>,
    mime_type: String,
    file_name: Option<String>,
) -> Result<ai::transcription::AudioTranscriptionResult, String> {
    ai::transcription::transcribe_audio_bytes(bytes, mime_type, file_name).await
}

#[tauri::command]
pub async fn start_dual_audio_capture(
    capture_system_audio: Option<bool>,
) -> Result<audio::capture::DualCaptureStartInfo, String> {
    let capture_sys = capture_system_audio.unwrap_or(true);
    tokio::task::spawn_blocking(move || audio::capture::start_dual_capture(capture_sys))
        .await
        .map_err(|e| format!("Failed to start dual audio capture: {}", e))?
}

#[tauri::command]
pub async fn stop_and_transcribe_dual_audio(
) -> Result<audio::parakeet::ParakeetTranscriptionResult, String> {
    tokio::task::spawn_blocking(|| {
        let captured = audio::capture::stop_dual_capture()?;
        audio::parakeet::transcribe_dual_capture(captured)
    })
    .await
    .map_err(|e| format!("Failed to stop and transcribe dual audio: {}", e))?
}

#[tauri::command]
pub async fn peek_and_transcribe_live_audio(
    window_seconds: Option<u32>,
) -> Result<String, String> {
    let secs = window_seconds.unwrap_or(12);
    tokio::task::spawn_blocking(move || {
        let (mic_16k, sys_16k) = audio::capture::peek_dual_capture_window(secs)?;
        audio::parakeet::transcribe_live_window(&mic_16k, &sys_16k)
    })
    .await
    .map_err(|e| format!("Failed to peek live audio: {}", e))?
}

#[tauri::command]
pub async fn cancel_dual_audio_capture() -> Result<(), String> {
    tokio::task::spawn_blocking(audio::capture::cancel_dual_capture)
        .await
        .map_err(|e| format!("Failed to cancel dual audio capture: {}", e))?
}

#[tauri::command]
pub async fn get_parakeet_status() -> Result<audio::parakeet::ParakeetModelStatus, String> {
    Ok(audio::parakeet::get_model_status())
}

#[tauri::command]
pub async fn download_parakeet_models() -> Result<audio::parakeet::ParakeetModelStatus, String> {
    audio::parakeet::download_parakeet_models().await
}

#[tauri::command]
pub async fn ask_ai(
    provider: Option<String>,
    api_key: String,
    model: Option<String>,
    prompt: String,
    history: Option<Vec<ChatTurn>>,
    system_instruction: Option<String>,
    enable_search: Option<bool>,
    enforcement_level: Option<String>,
) -> Result<String, String> {
    ai::ask_ai(
        provider,
        api_key,
        model,
        prompt,
        history,
        system_instruction,
        enable_search,
        enforcement_level,
    )
    .await
}
