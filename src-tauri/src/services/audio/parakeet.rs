use crate::services::audio::capture::{
    peak_amplitude, resample_to_16k_mono, DualCaptureAudio, TARGET_SAMPLE_RATE,
};
use parakeet_rs::sortformer::{DiarizationConfig, Sortformer, SpeakerSegment};
use parakeet_rs::{ExecutionConfig, ParakeetTDT, TimedToken, TimestampMode, Transcriber};
use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

const PARAKEET_MODEL_BASES: &[&str] = &[
    "https://github.com/vieirinhasantana/staggi/releases/download/models-parakeet-v3",
    "https://hf-mirror.com/istupakov/parakeet-tdt-0.6b-v3-onnx/resolve/main",
    "https://huggingface.co/istupakov/parakeet-tdt-0.6b-v3-onnx/resolve/main",
];
const PARAKEET_REQUIRED_FILES: &[&str] = &[
    "encoder-model.int8.onnx",
    "decoder_joint-model.int8.onnx",
    "vocab.txt",
];

const SILENCE_PEAK_THRESHOLD: f32 = 0.003;
const CHUNK_SECONDS: usize = 25;

#[derive(Debug, Clone, Serialize)]
pub struct TranscriptSegment {
    pub speaker: String,
    pub source: String, // "mic" | "system" | "file"
    pub start: f32,
    pub end: f32,
    pub text: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ParakeetTranscriptionResult {
    pub transcript: String,
    pub segments: Vec<TranscriptSegment>,
    pub speakers: Vec<String>,
    pub saved_path: String,
    pub engine: String,
    pub diarization_active: bool,
    pub duration_secs: f32,
}

#[derive(Debug, Clone, Serialize)]
pub struct ParakeetModelStatus {
    pub models_dir: String,
    pub parakeet_dir: String,
    pub parakeet_ready: bool,
    pub sortformer_path: Option<String>,
    pub sortformer_ready: bool,
    pub missing_files: Vec<String>,
}

static PARAKEET_MODEL: OnceLock<Mutex<Option<ParakeetTDT>>> = OnceLock::new();
static SORTFORMER_MODEL: OnceLock<Mutex<Option<Sortformer>>> = OnceLock::new();
static ORT_ENV: OnceLock<parakeet_rs::ort::environment::Environment> = OnceLock::new();

fn get_execution_config() -> Result<ExecutionConfig, String> {
    if let Some(env) = ORT_ENV.get() {
        return Ok(ExecutionConfig::new().with_environment(env.clone()));
    }
    let env = parakeet_rs::ort::init()
        .with_name("staggi-parakeet")
        .build()
        .map_err(|e| format!("Falha ao inicializar ONNX Runtime: {}", e))?;
    let _ = ORT_ENV.set(env.clone());
    Ok(ExecutionConfig::new().with_environment(env))
}

fn parakeet_cache() -> &'static Mutex<Option<ParakeetTDT>> {
    PARAKEET_MODEL.get_or_init(|| Mutex::new(None))
}

fn sortformer_cache() -> &'static Mutex<Option<Sortformer>> {
    SORTFORMER_MODEL.get_or_init(|| Mutex::new(None))
}

pub fn models_root_dir() -> PathBuf {
    if let Ok(custom) = std::env::var("STAGGI_MODELS_DIR") {
        if !custom.trim().is_empty() {
            return PathBuf::from(custom.trim());
        }
    }
    if let Ok(home) = std::env::var("HOME").or_else(|_| std::env::var("USERPROFILE")) {
        return PathBuf::from(home).join(".staggi").join("models");
    }
    std::env::temp_dir().join("staggi_models")
}

pub fn parakeet_model_dir() -> PathBuf {
    models_root_dir().join("parakeet-tdt-0.6b-v3")
}

pub fn sortformer_model_dir() -> PathBuf {
    models_root_dir().join("sortformer")
}

fn find_sortformer_onnx() -> Option<PathBuf> {
    let dir = sortformer_model_dir();
    if !dir.is_dir() {
        return None;
    }
    if let Ok(entries) = std::fs::read_dir(&dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.extension().and_then(|e| e.to_str()) == Some("onnx") {
                return Some(p);
            }
        }
    }
    None
}

fn has_parakeet_files(dir: &Path) -> (bool, Vec<String>) {
    let mut missing = Vec::new();
    let has_encoder = dir.join("encoder-model.onnx").exists()
        || dir.join("encoder.onnx").exists()
        || dir.join("encoder-model.int8.onnx").exists();
    if !has_encoder {
        missing.push("encoder-model.int8.onnx".to_string());
    }

    let has_decoder = dir.join("decoder_joint-model.onnx").exists()
        || dir.join("decoder_joint.onnx").exists()
        || dir.join("decoder_joint-model.int8.onnx").exists();
    if !has_decoder {
        missing.push("decoder_joint-model.int8.onnx".to_string());
    }

    if !dir.join("vocab.txt").exists() {
        missing.push("vocab.txt".to_string());
    }

    (missing.is_empty(), missing)
}

pub fn get_model_status() -> ParakeetModelStatus {
    let root = models_root_dir();
    let p_dir = parakeet_model_dir();
    let (parakeet_ready, missing_files) = has_parakeet_files(&p_dir);
    let sortformer = find_sortformer_onnx();

    ParakeetModelStatus {
        models_dir: root.to_string_lossy().to_string(),
        parakeet_dir: p_dir.to_string_lossy().to_string(),
        parakeet_ready,
        sortformer_ready: sortformer.is_some(),
        sortformer_path: sortformer.map(|p| p.to_string_lossy().to_string()),
        missing_files,
    }
}

async fn download_file_stream(url: &str, dest: &Path) -> Result<(), String> {
    use tokio::io::AsyncWriteExt;

    if let Some(parent) = dest.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create model directory: {}", e))?;
    }

    let tmp_path = dest.with_extension("download");
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(600))
        .build()
        .map_err(|e| format!("HTTP client error: {}", e))?;

    let mut resp = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("Failed to download {}: {}", url, e))?;

    if !resp.status().is_success() {
        return Err(format!(
            "HTTP {} while downloading {}",
            resp.status().as_u16(),
            url
        ));
    }

    let mut file = tokio::fs::File::create(&tmp_path)
        .await
        .map_err(|e| format!("Failed to create {}: {}", tmp_path.display(), e))?;

    while let Some(chunk) = resp
        .chunk()
        .await
        .map_err(|e| format!("Stream read error for {}: {}", url, e))?
    {
        file.write_all(&chunk)
            .await
            .map_err(|e| format!("Disk write error for {}: {}", tmp_path.display(), e))?;
    }

    file.flush()
        .await
        .map_err(|e| format!("Failed to flush {}: {}", tmp_path.display(), e))?;
    drop(file);

    tokio::fs::rename(&tmp_path, dest)
        .await
        .map_err(|e| format!("Failed to move downloaded model into place: {}", e))?;

    Ok(())
}

/// Downloads Parakeet TDT 0.6B v3 (int8 ONNX) into `~/.staggi/models/parakeet-tdt-0.6b-v3/`.
pub async fn download_parakeet_models() -> Result<ParakeetModelStatus, String> {
    let dir = parakeet_model_dir();
    std::fs::create_dir_all(&dir)
        .map_err(|e| format!("Failed to create Parakeet model directory: {}", e))?;
    std::fs::create_dir_all(sortformer_model_dir()).ok();

    let mut base_urls: Vec<String> = Vec::new();
    if let Ok(custom) = std::env::var("STAGGI_PARAKEET_BASE_URL") {
        let trimmed = custom.trim().trim_end_matches('/');
        if !trimmed.is_empty() {
            base_urls.push(trimmed.to_string());
        }
    }
    for b in PARAKEET_MODEL_BASES {
        base_urls.push((*b).to_string());
    }

    for file_name in PARAKEET_REQUIRED_FILES {
        let dest = dir.join(file_name);
        if dest.exists() {
            continue;
        }
        let mut last_err = String::new();
        let mut downloaded = false;
        for base in &base_urls {
            let url = format!("{}/{}", base, file_name);
            match download_file_stream(&url, &dest).await {
                Ok(()) => {
                    downloaded = true;
                    break;
                }
                Err(e) => {
                    last_err = e;
                }
            }
        }
        if !downloaded {
            return Err(format!(
                "Failed to download {} from all mirrors. Last error: {}",
                file_name, last_err
            ));
        }
    }

    // Reset cached instance so next call loads cleanly
    if let Ok(mut guard) = parakeet_cache().lock() {
        *guard = None;
    }

    Ok(get_model_status())
}

fn ensure_parakeet_loaded<'a>(
    guard: &'a mut Option<ParakeetTDT>,
) -> Result<&'a mut ParakeetTDT, String> {
    if guard.is_none() {
        let dir = parakeet_model_dir();
        let (ready, missing) = has_parakeet_files(&dir);
        if !ready {
            return Err(format!(
                "Modelo local Parakeet TDT v3 não encontrado em {} (faltando: {}). Baixe os arquivos ONNX pelo botão de configuração ou comando download_parakeet_models.",
                dir.display(),
                missing.join(", ")
            ));
        }

        let exec_config = get_execution_config()?;
        let model = ParakeetTDT::from_pretrained(&dir, Some(exec_config))
            .map_err(|e| format!("Falha ao carregar Parakeet TDT v3: {}", e))?;
        *guard = Some(model);
    }

    guard
        .as_mut()
        .ok_or_else(|| "Parakeet model failed to initialize".to_string())
}

fn try_load_sortformer<'a>(guard: &'a mut Option<Sortformer>) -> Option<&'a mut Sortformer> {
    if guard.is_none() {
        if let Some(onnx_path) = find_sortformer_onnx() {
            if let Ok(exec_cfg) = get_execution_config() {
                match Sortformer::with_config(
                    &onnx_path,
                    Some(exec_cfg),
                    DiarizationConfig::default(),
                ) {
                    Ok(model) => {
                        *guard = Some(model);
                    }
                    Err(e) => {
                        eprintln!(
                            "[Staggi Parakeet] Sortformer ONNX present at {} but failed to load: {}",
                            onnx_path.display(),
                            e
                        );
                    }
                }
            }
        }
    }
    guard.as_mut()
}

/// Runs Parakeet TDT v3 over 16 kHz mono audio in 25s chunks, returning word-level TimedTokens.
fn transcribe_16k_words(samples: &[f32]) -> Result<Vec<TimedToken>, String> {
    if samples.is_empty() || peak_amplitude(samples) < SILENCE_PEAK_THRESHOLD {
        return Ok(Vec::new());
    }

    let mut guard = parakeet_cache()
        .lock()
        .map_err(|_| "Parakeet model lock poisoned".to_string())?;
    let model = ensure_parakeet_loaded(&mut guard)?;

    let chunk_len = CHUNK_SECONDS * TARGET_SAMPLE_RATE as usize;
    let mut all_tokens: Vec<TimedToken> = Vec::new();

    if samples.len() <= chunk_len + (5 * TARGET_SAMPLE_RATE as usize) {
        let res = model
            .transcribe_samples(
                samples.to_vec(),
                TARGET_SAMPLE_RATE,
                1,
                Some(TimestampMode::Words),
            )
            .map_err(|e| format!("Parakeet transcription error: {}", e))?;
        all_tokens.extend(res.tokens);
    } else {
        let mut offset = 0usize;
        while offset < samples.len() {
            let end = (offset + chunk_len).min(samples.len());
            let slice = &samples[offset..end];
            if slice.len() >= TARGET_SAMPLE_RATE as usize / 4
                && peak_amplitude(slice) >= SILENCE_PEAK_THRESHOLD
            {
                let offset_secs = offset as f32 / TARGET_SAMPLE_RATE as f32;
                let res = model
                    .transcribe_samples(
                        slice.to_vec(),
                        TARGET_SAMPLE_RATE,
                        1,
                        Some(TimestampMode::Words),
                    )
                    .map_err(|e| format!("Parakeet chunk transcription error: {}", e))?;
                for mut tok in res.tokens {
                    tok.start += offset_secs;
                    tok.end += offset_secs;
                    all_tokens.push(tok);
                }
            }
            offset = end;
        }
    }

    Ok(all_tokens)
}

fn diarize_16k_sortformer(samples: &[f32]) -> (Vec<SpeakerSegment>, bool) {
    if samples.len() < TARGET_SAMPLE_RATE as usize / 2
        || peak_amplitude(samples) < SILENCE_PEAK_THRESHOLD
    {
        return (Vec::new(), false);
    }

    let Ok(mut guard) = sortformer_cache().lock() else {
        return (Vec::new(), false);
    };

    let Some(diarizer) = try_load_sortformer(&mut guard) else {
        return (Vec::new(), false);
    };

    match diarizer.diarize(samples.to_vec(), TARGET_SAMPLE_RATE, 1) {
        Ok(segs) => (segs, true),
        Err(e) => {
            eprintln!("[Staggi Parakeet] Sortformer diarization error: {}", e);
            (Vec::new(), false)
        }
    }
}

fn speaker_for_token(token: &TimedToken, segments: &[SpeakerSegment]) -> Option<usize> {
    if segments.is_empty() {
        return None;
    }

    let t_start = token.start;
    let t_end = token.end.max(token.start + 0.01);
    let t_mid = (t_start + t_end) * 0.5;

    let mut best_speaker: Option<usize> = None;
    let mut best_overlap: f32 = 0.0;

    for seg in segments {
        let s_start = seg.start as f32 / TARGET_SAMPLE_RATE as f32;
        let s_end = seg.end as f32 / TARGET_SAMPLE_RATE as f32;
        let overlap = (t_end.min(s_end) - t_start.max(s_start)).max(0.0);
        if overlap > best_overlap {
            best_overlap = overlap;
            best_speaker = Some(seg.speaker_id);
        }
    }

    if best_speaker.is_some() {
        return best_speaker;
    }

    // Fallback: nearest segment within 0.6s
    let mut nearest_dist = 0.6_f32;
    let mut nearest_spk: Option<usize> = None;
    for seg in segments {
        let s_start = seg.start as f32 / TARGET_SAMPLE_RATE as f32;
        let s_end = seg.end as f32 / TARGET_SAMPLE_RATE as f32;
        let dist = if t_mid < s_start {
            s_start - t_mid
        } else if t_mid > s_end {
            t_mid - s_end
        } else {
            0.0
        };
        if dist < nearest_dist {
            nearest_dist = dist;
            nearest_spk = Some(seg.speaker_id);
        }
    }
    nearest_spk
}

fn tokens_to_segments(
    tokens: &[TimedToken],
    speaker_segments: Option<&[SpeakerSegment]>,
    default_speaker: &str,
    source: &str,
) -> Vec<TranscriptSegment> {
    if tokens.is_empty() {
        return Vec::new();
    }

    let mut speaker_map: HashMap<usize, String> = HashMap::new();
    let mut next_person_idx: usize = 1;

    let mut utterances: Vec<TranscriptSegment> = Vec::new();

    for tok in tokens {
        let word = tok.text.trim();
        if word.is_empty() {
            continue;
        }

        let speaker_label = if let Some(segs) = speaker_segments {
            if let Some(raw_id) = speaker_for_token(tok, segs) {
                speaker_map
                    .entry(raw_id)
                    .or_insert_with(|| {
                        let label = format!("Pessoa {}", next_person_idx);
                        next_person_idx += 1;
                        label
                    })
                    .clone()
            } else {
                default_speaker.to_string()
            }
        } else {
            default_speaker.to_string()
        };

        let should_append = utterances.last().is_some_and(|last| {
            last.speaker == speaker_label && (tok.start - last.end) <= 1.2
        });

        if should_append {
            if let Some(last) = utterances.last_mut() {
                if !last.text.is_empty() && !word.starts_with(['.', ',', '!', '?', ';', ':']) {
                    last.text.push(' ');
                }
                last.text.push_str(word);
                last.end = tok.end.max(last.end);
            }
        } else {
            utterances.push(TranscriptSegment {
                speaker: speaker_label,
                source: source.to_string(),
                start: tok.start,
                end: tok.end,
                text: word.to_string(),
            });
        }
    }

    utterances
}

fn format_timestamp(secs: f32) -> String {
    let total = secs.max(0.0).floor() as u32;
    let mins = total / 60;
    let rem = total % 60;
    format!("{:02}:{:02}", mins, rem)
}

fn format_transcript(segments: &[TranscriptSegment], force_speaker_labels: bool) -> (String, Vec<String>) {
    let mut speakers: Vec<String> = Vec::new();
    for seg in segments {
        if !speakers.contains(&seg.speaker) {
            speakers.push(seg.speaker.clone());
        }
    }

    if segments.is_empty() {
        return (String::new(), speakers);
    }

    let show_labels = force_speaker_labels || speakers.len() > 1;
    let transcript = if show_labels {
        segments
            .iter()
            .map(|seg| format!("[{}] {}: {}", format_timestamp(seg.start), seg.speaker, seg.text))
            .collect::<Vec<_>>()
            .join("\n")
    } else {
        segments
            .iter()
            .map(|seg| seg.text.as_str())
            .collect::<Vec<_>>()
            .join(" ")
    };

    (transcript, speakers)
}

/// Transcribes a dual-channel capture (Microphone = "Você", System Audio = diarized with Sortformer).
pub fn transcribe_dual_capture(capture: DualCaptureAudio) -> Result<ParakeetTranscriptionResult, String> {
    let mut all_segments: Vec<TranscriptSegment> = Vec::new();
    let mut diarization_active = false;
    let has_system_speech = capture.system_peak >= SILENCE_PEAK_THRESHOLD;

    // 1. Microphone track -> always attributed to "Você"
    if capture.mic_peak >= SILENCE_PEAK_THRESHOLD {
        let mic_tokens = transcribe_16k_words(&capture.mic_16k)?;
        let mic_segments = tokens_to_segments(&mic_tokens, None, "Você", "mic");
        all_segments.extend(mic_segments);
    }

    // 2. System audio track -> Parakeet TDT v3 + Sortformer speaker diarization
    if has_system_speech {
        let sys_tokens = transcribe_16k_words(&capture.system_16k)?;
        if !sys_tokens.is_empty() {
            let (spk_segs, diar_ok) = diarize_16k_sortformer(&capture.system_16k);
            diarization_active = diar_ok;
            let sys_segments = tokens_to_segments(
                &sys_tokens,
                if diar_ok && !spk_segs.is_empty() {
                    Some(spk_segs.as_slice())
                } else {
                    None
                },
                "Participante (PC)",
                "system",
            );
            all_segments.extend(sys_segments);
        }
    }

    // 3. Merge chronologically
    all_segments.sort_by(|a, b| {
        a.start
            .partial_cmp(&b.start)
            .unwrap_or(std::cmp::Ordering::Equal)
    });

    let (transcript, speakers) = format_transcript(&all_segments, has_system_speech);
    let engine = if diarization_active {
        "parakeet-tdt-v3+sortformer".to_string()
    } else {
        "parakeet-tdt-v3".to_string()
    };

    Ok(ParakeetTranscriptionResult {
        transcript,
        segments: all_segments,
        speakers,
        saved_path: capture.saved_mixed_path,
        engine,
        diarization_active,
        duration_secs: capture.duration_secs,
    })
}

/// Fast non-destructive transcription of a short live window (mic + system) for real-time pitch assist.
pub fn transcribe_live_window(mic_16k: &[f32], system_16k: &[f32]) -> Result<String, String> {
    let mut parts: Vec<String> = Vec::new();
    if peak_amplitude(system_16k) >= SILENCE_PEAK_THRESHOLD {
        if let Ok(tokens) = transcribe_16k_words(system_16k) {
            let text: String = tokens.iter().map(|t| t.text.as_str()).collect::<Vec<_>>().join(" ").trim().to_string();
            if !text.is_empty() {
                parts.push(format!("Participante: {}", text));
            }
        }
    }
    if peak_amplitude(mic_16k) >= SILENCE_PEAK_THRESHOLD {
        if let Ok(tokens) = transcribe_16k_words(mic_16k) {
            let text: String = tokens.iter().map(|t| t.text.as_str()).collect::<Vec<_>>().join(" ").trim().to_string();
            if !text.is_empty() {
                parts.push(format!("Você: {}", text));
            }
        }
    }
    Ok(parts.join(" | "))
}

fn decode_audio_file_to_16k_mono(path: &Path) -> Result<Vec<f32>, String> {
    // Fast path: native WAV reader via hound
    if let Ok(mut reader) = hound::WavReader::open(path) {
        let spec = reader.spec();
        let samples: Vec<f32> = match spec.sample_format {
            hound::SampleFormat::Float => reader
                .samples::<f32>()
                .filter_map(|s| s.ok())
                .collect(),
            hound::SampleFormat::Int => {
                let scale = (1_i64 << (spec.bits_per_sample.saturating_sub(1))) as f32;
                reader
                    .samples::<i32>()
                    .filter_map(|s| s.ok())
                    .map(|s| s as f32 / scale)
                    .collect()
            }
        };
        return Ok(resample_to_16k_mono(
            &samples,
            spec.sample_rate,
            spec.channels,
        ));
    }

    // Fallback for mp3/m4a/ogg/webm/flac: decode via ffmpeg into a temp 16kHz mono WAV
    let tmp_wav = path.with_extension("parakeet_16k.wav");
    let status = std::process::Command::new("ffmpeg")
        .args([
            "-y",
            "-i",
            &path.to_string_lossy(),
            "-ar",
            "16000",
            "-ac",
            "1",
            "-c:a",
            "pcm_s16le",
            &tmp_wav.to_string_lossy(),
        ])
        .output()
        .map_err(|e| format!("Failed to invoke ffmpeg for audio conversion: {}", e))?;

    if !status.status.success() {
        let stderr = String::from_utf8_lossy(&status.stderr);
        return Err(format!("ffmpeg failed to decode audio file: {}", stderr));
    }

    let mut reader = hound::WavReader::open(&tmp_wav)
        .map_err(|e| format!("Failed to read converted WAV: {}", e))?;
    let samples: Vec<f32> = reader
        .samples::<i16>()
        .filter_map(|s| s.ok())
        .map(|s| s as f32 / 32768.0)
        .collect();
    let _ = std::fs::remove_file(&tmp_wav);

    Ok(samples)
}

/// Transcribes an audio file (WAV/MP3/M4A/OGG/WEBM/FLAC) locally using Parakeet TDT v3 + Sortformer.
pub fn transcribe_audio_file_local(path: &Path) -> Result<ParakeetTranscriptionResult, String> {
    let samples_16k = decode_audio_file_to_16k_mono(path)?;
    let duration_secs = samples_16k.len() as f32 / TARGET_SAMPLE_RATE as f32;

    if peak_amplitude(&samples_16k) < SILENCE_PEAK_THRESHOLD {
        return Ok(ParakeetTranscriptionResult {
            transcript: String::new(),
            segments: Vec::new(),
            speakers: Vec::new(),
            saved_path: path.to_string_lossy().to_string(),
            engine: "parakeet-tdt-v3".to_string(),
            diarization_active: false,
            duration_secs,
        });
    }

    let tokens = transcribe_16k_words(&samples_16k)?;
    let (spk_segs, diar_ok) = diarize_16k_sortformer(&samples_16k);
    let segments = tokens_to_segments(
        &tokens,
        if diar_ok && !spk_segs.is_empty() {
            Some(spk_segs.as_slice())
        } else {
            None
        },
        "Pessoa 1",
        "file",
    );

    let (transcript, speakers) = format_transcript(&segments, diar_ok && speakers_count(&segments) > 1);
    let engine = if diar_ok {
        "parakeet-tdt-v3+sortformer".to_string()
    } else {
        "parakeet-tdt-v3".to_string()
    };

    Ok(ParakeetTranscriptionResult {
        transcript,
        segments,
        speakers,
        saved_path: path.to_string_lossy().to_string(),
        engine,
        diarization_active: diar_ok,
        duration_secs,
    })
}

fn speakers_count(segments: &[TranscriptSegment]) -> usize {
    let mut uniq = Vec::new();
    for s in segments {
        if !uniq.contains(&s.speaker) {
            uniq.push(s.speaker.clone());
        }
    }
    uniq.len()
}
