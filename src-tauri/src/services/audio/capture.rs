use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use serde::Serialize;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread::JoinHandle;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

pub const TARGET_SAMPLE_RATE: u32 = 16_000;

#[derive(Debug, Clone, Serialize)]
pub struct DualCaptureStartInfo {
    pub mic_active: bool,
    pub system_audio_active: bool,
    pub system_audio_warning: Option<String>,
}

#[derive(Debug, Clone)]
pub struct DualCaptureAudio {
    pub mic_16k: Vec<f32>,
    pub system_16k: Vec<f32>,
    pub duration_secs: f32,
    pub mic_peak: f32,
    pub system_peak: f32,
    pub saved_mixed_path: String,
    pub saved_mic_path: Option<String>,
    pub saved_system_path: Option<String>,
}

struct ActiveCaptureSession {
    stop_flag: Arc<AtomicBool>,
    mic_buffer: Arc<Mutex<Vec<f32>>>,
    mic_sample_rate: u32,
    mic_channels: u16,
    system_buffer: Arc<Mutex<Vec<f32>>>,
    system_sample_rate: u32,
    system_channels: u16,
    mic_thread: Option<JoinHandle<()>>,
    system_thread: Option<JoinHandle<()>>,
    started_at: Instant,
}

static ACTIVE_SESSION: OnceLock<Mutex<Option<ActiveCaptureSession>>> = OnceLock::new();

fn session_lock() -> &'static Mutex<Option<ActiveCaptureSession>> {
    ACTIVE_SESSION.get_or_init(|| Mutex::new(None))
}

/// Converts interleaved multi-channel f32 audio at `src_rate` to 16 kHz mono f32.
pub fn resample_to_16k_mono(samples: &[f32], src_rate: u32, channels: u16) -> Vec<f32> {
    if samples.is_empty() {
        return Vec::new();
    }
    let ch = channels.max(1) as usize;
    let mono: Vec<f32> = if ch == 1 {
        samples.to_vec()
    } else {
        samples
            .chunks(ch)
            .map(|frame| frame.iter().sum::<f32>() / frame.len() as f32)
            .collect()
    };

    if src_rate == TARGET_SAMPLE_RATE || src_rate == 0 {
        return mono;
    }

    let ratio = src_rate as f64 / TARGET_SAMPLE_RATE as f64;
    let out_len = ((mono.len() as f64) / ratio).round() as usize;
    if out_len == 0 {
        return Vec::new();
    }

    let mut out = Vec::with_capacity(out_len);
    for i in 0..out_len {
        let pos = i as f64 * ratio;
        let idx = pos.floor() as usize;
        let frac = (pos - idx as f64) as f32;
        let s0 = mono.get(idx).copied().unwrap_or(0.0);
        let s1 = mono.get(idx + 1).copied().unwrap_or(s0);
        out.push(s0 + (s1 - s0) * frac);
    }
    out
}

pub fn peak_amplitude(samples: &[f32]) -> f32 {
    samples
        .iter()
        .fold(0.0_f32, |acc, &s| acc.max(s.abs()))
}

pub fn mix_tracks_16k(mic: &[f32], system: &[f32]) -> Vec<f32> {
    let max_len = mic.len().max(system.len());
    let mut mixed = Vec::with_capacity(max_len);
    for i in 0..max_len {
        let m = mic.get(i).copied().unwrap_or(0.0);
        let s = system.get(i).copied().unwrap_or(0.0);
        mixed.push((m + s).clamp(-1.0, 1.0));
    }
    mixed
}

pub fn write_wav_16k_mono(path: &PathBuf, samples: &[f32]) -> Result<(), String> {
    let spec = hound::WavSpec {
        channels: 1,
        sample_rate: TARGET_SAMPLE_RATE,
        bits_per_sample: 16,
        sample_format: hound::SampleFormat::Int,
    };
    let mut writer =
        hound::WavWriter::create(path, spec).map_err(|e| format!("Failed to create WAV: {}", e))?;
    for &s in samples {
        let clamped = s.clamp(-1.0, 1.0);
        let int_sample = (clamped * i16::MAX as f32) as i16;
        writer
            .write_sample(int_sample)
            .map_err(|e| format!("Failed to write WAV sample: {}", e))?;
    }
    writer
        .finalize()
        .map_err(|e| format!("Failed to finalize WAV: {}", e))?;
    Ok(())
}

fn spawn_cpal_input_thread(
    device: cpal::Device,
    buffer: Arc<Mutex<Vec<f32>>>,
    stop_flag: Arc<AtomicBool>,
) -> Result<(JoinHandle<()>, u32, u16), String> {
    let config = device
        .default_input_config()
        .map_err(|e| format!("Failed to query input audio config: {}", e))?;

    let sample_rate = config.sample_rate().0;
    let channels = config.channels();
    let sample_format = config.sample_format();
    let stream_config: cpal::StreamConfig = config.into();

    let (ready_tx, ready_rx) = std::sync::mpsc::channel::<Result<(), String>>();

    let handle = std::thread::spawn(move || {
        let err_fn = |err| {
            eprintln!("[Staggi Audio] cpal stream error: {}", err);
        };

        let buf_clone = buffer.clone();
        let stream_result = match sample_format {
            cpal::SampleFormat::F32 => device.build_input_stream(
                &stream_config,
                move |data: &[f32], _| {
                    if let Ok(mut guard) = buf_clone.lock() {
                        guard.extend_from_slice(data);
                    }
                },
                err_fn,
                None,
            ),
            cpal::SampleFormat::I16 => device.build_input_stream(
                &stream_config,
                move |data: &[i16], _| {
                    if let Ok(mut guard) = buf_clone.lock() {
                        guard.extend(data.iter().map(|&s| s as f32 / 32768.0));
                    }
                },
                err_fn,
                None,
            ),
            cpal::SampleFormat::U16 => device.build_input_stream(
                &stream_config,
                move |data: &[u16], _| {
                    if let Ok(mut guard) = buf_clone.lock() {
                        guard.extend(data.iter().map(|&s| (s as f32 / 32768.0) - 1.0));
                    }
                },
                err_fn,
                None,
            ),
            other => {
                let _ = ready_tx.send(Err(format!("Unsupported cpal sample format: {:?}", other)));
                return;
            }
        };

        let stream = match stream_result {
            Ok(s) => s,
            Err(e) => {
                let _ = ready_tx.send(Err(format!("Failed to build input stream: {}", e)));
                return;
            }
        };

        if let Err(e) = stream.play() {
            let _ = ready_tx.send(Err(format!("Failed to start input stream: {}", e)));
            return;
        }

        let _ = ready_tx.send(Ok(()));

        while !stop_flag.load(Ordering::Relaxed) {
            std::thread::sleep(Duration::from_millis(25));
        }

        drop(stream);
    });

    match ready_rx.recv_timeout(Duration::from_secs(5)) {
        Ok(Ok(())) => Ok((handle, sample_rate, channels)),
        Ok(Err(e)) => {
            let _ = handle.join();
            Err(e)
        }
        Err(_) => Err("Timed out waiting for microphone audio stream to start".to_string()),
    }
}

#[cfg(target_os = "macos")]
fn spawn_system_audio_thread(
    buffer: Arc<Mutex<Vec<f32>>>,
    stop_flag: Arc<AtomicBool>,
) -> Result<(JoinHandle<()>, u32, u16), String> {
    use screencapturekit::prelude::*;

    const SCK_RATE: u32 = 48_000;
    const SCK_CHANNELS: u16 = 1;

    struct SystemAudioHandler {
        buffer: Arc<Mutex<Vec<f32>>>,
    }

    impl SCStreamOutputTrait for SystemAudioHandler {
        fn did_output_sample_buffer(&self, sample: CMSampleBuffer, output_type: SCStreamOutputType) {
            if !matches!(output_type, SCStreamOutputType::Audio) {
                return;
            }
            if let Ok(audio_buffer_list) = sample.audio_buffer_list() {
                let mut channel_vecs: Vec<Vec<f32>> = Vec::new();
                for buf in &audio_buffer_list {
                    let data = buf.data();
                    if data.len() < 4 {
                        continue;
                    }
                    let floats: Vec<f32> = data
                        .chunks_exact(4)
                        .map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]]))
                        .collect();
                    if !floats.is_empty() {
                        channel_vecs.push(floats);
                    }
                }
                if channel_vecs.is_empty() {
                    return;
                }
                let mono: Vec<f32> = if channel_vecs.len() == 1 {
                    channel_vecs.remove(0)
                } else {
                    let min_len = channel_vecs.iter().map(|v| v.len()).min().unwrap_or(0);
                    let num_ch = channel_vecs.len() as f32;
                    (0..min_len)
                        .map(|i| channel_vecs.iter().map(|v| v[i]).sum::<f32>() / num_ch)
                        .collect()
                };
                if let Ok(mut guard) = self.buffer.lock() {
                    guard.extend_from_slice(&mono);
                }
            }
        }
    }

    let (ready_tx, ready_rx) = std::sync::mpsc::channel::<Result<(), String>>();

    let handle = std::thread::spawn(move || {
        let content = match SCShareableContent::get() {
            Ok(c) => c,
            Err(e) => {
                let _ = ready_tx.send(Err(format!(
                    "ScreenCaptureKit permission required (System Settings -> Privacy & Security -> Screen & System Audio Recording): {:?}",
                    e
                )));
                return;
            }
        };

        let display = match content.displays().into_iter().next() {
            Some(d) => d,
            None => {
                let _ = ready_tx.send(Err("No display found for ScreenCaptureKit system audio capture".to_string()));
                return;
            }
        };

        let filter = match SCContentFilter::create()
            .with_display(&display)
            .with_excluding_windows(&[])
            .build()
        {
            Ok(f) => f,
            Err(e) => {
                let _ = ready_tx.send(Err(format!("Failed to create SCContentFilter: {:?}", e)));
                return;
            }
        };

        let config = SCStreamConfiguration::new()
            .with_width(2)
            .with_height(2)
            .with_captures_audio(true)
            .with_excludes_current_process_audio(true)
            .with_sample_rate(SCK_RATE as i32)
            .with_channel_count(SCK_CHANNELS as i32);

        let mut stream = match SCStream::new(&filter, &config) {
            Ok(s) => s,
            Err(e) => {
                let _ = ready_tx.send(Err(format!("Failed to create SCStream: {:?}", e)));
                return;
            }
        };

        if let Err(e) = stream.add_output_handler(
            SystemAudioHandler { buffer },
            SCStreamOutputType::Audio,
        ) {
            let _ = ready_tx.send(Err(format!("Failed to register ScreenCaptureKit audio handler: {:?}", e)));
            return;
        }

        if let Err(e) = stream.start_capture() {
            let _ = ready_tx.send(Err(format!("Failed to start ScreenCaptureKit audio capture: {:?}", e)));
            return;
        }

        let _ = ready_tx.send(Ok(()));

        while !stop_flag.load(Ordering::Relaxed) {
            std::thread::sleep(Duration::from_millis(25));
        }

        let _ = stream.stop_capture();
    });

    match ready_rx.recv_timeout(Duration::from_secs(6)) {
        Ok(Ok(())) => Ok((handle, SCK_RATE, SCK_CHANNELS)),
        Ok(Err(e)) => {
            let _ = handle.join();
            Err(e)
        }
        Err(_) => Err("Timed out starting ScreenCaptureKit system audio capture".to_string()),
    }
}

#[cfg(target_os = "windows")]
fn spawn_system_audio_thread(
    buffer: Arc<Mutex<Vec<f32>>>,
    stop_flag: Arc<AtomicBool>,
) -> Result<(JoinHandle<()>, u32, u16), String> {
    // On Windows, cpal's WASAPI host supports loopback capture by opening the default output device as an input stream.
    let host = cpal::default_host();
    let output_device = host
        .default_output_device()
        .ok_or_else(|| "No default Windows audio output device found for WASAPI loopback".to_string())?;

    let config = output_device
        .default_output_config()
        .map_err(|e| format!("Failed to query WASAPI output config: {}", e))?;

    let sample_rate = config.sample_rate().0;
    let channels = config.channels();
    let sample_format = config.sample_format();
    let stream_config: cpal::StreamConfig = config.into();

    let (ready_tx, ready_rx) = std::sync::mpsc::channel::<Result<(), String>>();

    let handle = std::thread::spawn(move || {
        let err_fn = |err| {
            eprintln!("[Staggi Audio] WASAPI loopback stream error: {}", err);
        };

        let buf_clone = buffer.clone();
        let stream_result = match sample_format {
            cpal::SampleFormat::F32 => output_device.build_input_stream(
                &stream_config,
                move |data: &[f32], _| {
                    if let Ok(mut guard) = buf_clone.lock() {
                        guard.extend_from_slice(data);
                    }
                },
                err_fn,
                None,
            ),
            cpal::SampleFormat::I16 => output_device.build_input_stream(
                &stream_config,
                move |data: &[i16], _| {
                    if let Ok(mut guard) = buf_clone.lock() {
                        guard.extend(data.iter().map(|&s| s as f32 / 32768.0));
                    }
                },
                err_fn,
                None,
            ),
            cpal::SampleFormat::U16 => output_device.build_input_stream(
                &stream_config,
                move |data: &[u16], _| {
                    if let Ok(mut guard) = buf_clone.lock() {
                        guard.extend(data.iter().map(|&s| (s as f32 / 32768.0) - 1.0));
                    }
                },
                err_fn,
                None,
            ),
            other => {
                let _ = ready_tx.send(Err(format!("Unsupported WASAPI sample format: {:?}", other)));
                return;
            }
        };

        let stream = match stream_result {
            Ok(s) => s,
            Err(e) => {
                let _ = ready_tx.send(Err(format!("Failed to build WASAPI loopback stream: {}", e)));
                return;
            }
        };

        if let Err(e) = stream.play() {
            let _ = ready_tx.send(Err(format!("Failed to start WASAPI loopback stream: {}", e)));
            return;
        }

        let _ = ready_tx.send(Ok(()));

        while !stop_flag.load(Ordering::Relaxed) {
            std::thread::sleep(Duration::from_millis(25));
        }

        drop(stream);
    });

    match ready_rx.recv_timeout(Duration::from_secs(5)) {
        Ok(Ok(())) => Ok((handle, sample_rate, channels)),
        Ok(Err(e)) => {
            let _ = handle.join();
            Err(e)
        }
        Err(_) => Err("Timed out starting Windows WASAPI loopback capture".to_string()),
    }
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn spawn_system_audio_thread(
    _buffer: Arc<Mutex<Vec<f32>>>,
    _stop_flag: Arc<AtomicBool>,
) -> Result<(JoinHandle<()>, u32, u16), String> {
    Err("Native system audio loopback is currently supported on macOS (ScreenCaptureKit) and Windows (WASAPI).".to_string())
}

pub fn start_dual_capture(capture_system_audio: bool) -> Result<DualCaptureStartInfo, String> {
    // Cancel any existing session first
    let _ = cancel_dual_capture();

    let stop_flag = Arc::new(AtomicBool::new(false));
    let mic_buffer = Arc::new(Mutex::new(Vec::<f32>::new()));
    let system_buffer = Arc::new(Mutex::new(Vec::<f32>::new()));

    // 1. Start microphone capture via cpal
    let host = cpal::default_host();
    let (mic_thread, mic_sample_rate, mic_channels, mic_active) = match host.default_input_device() {
        Some(device) => match spawn_cpal_input_thread(device, mic_buffer.clone(), stop_flag.clone()) {
            Ok((h, sr, ch)) => (Some(h), sr, ch, true),
            Err(e) => {
                eprintln!("[Staggi Audio] Mic capture unavailable: {}", e);
                (None, TARGET_SAMPLE_RATE, 1, false)
            }
        },
        None => (None, TARGET_SAMPLE_RATE, 1, false),
    };

    // 2. Start system audio capture (macOS ScreenCaptureKit / Windows WASAPI loopback)
    let mut system_audio_warning: Option<String> = None;
    let (system_thread, system_sample_rate, system_channels, system_audio_active) =
        if capture_system_audio {
            match spawn_system_audio_thread(system_buffer.clone(), stop_flag.clone()) {
                Ok((h, sr, ch)) => (Some(h), sr, ch, true),
                Err(e) => {
                    eprintln!("[Staggi Audio] System audio capture unavailable: {}", e);
                    system_audio_warning = Some(e);
                    (None, TARGET_SAMPLE_RATE, 1, false)
                }
            }
        } else {
            (None, TARGET_SAMPLE_RATE, 1, false)
        };

    if !mic_active && !system_audio_active {
        stop_flag.store(true, Ordering::Relaxed);
        return Err(system_audio_warning.unwrap_or_else(|| {
            "Could not open microphone or system audio capture device.".to_string()
        }));
    }

    let session = ActiveCaptureSession {
        stop_flag,
        mic_buffer,
        mic_sample_rate,
        mic_channels,
        system_buffer,
        system_sample_rate,
        system_channels,
        mic_thread,
        system_thread,
        started_at: Instant::now(),
    };

    let mut guard = session_lock()
        .lock()
        .map_err(|_| "Audio session lock poisoned".to_string())?;
    *guard = Some(session);

    Ok(DualCaptureStartInfo {
        mic_active,
        system_audio_active,
        system_audio_warning,
    })
}

pub fn stop_dual_capture() -> Result<DualCaptureAudio, String> {
    let session = {
        let mut guard = session_lock()
            .lock()
            .map_err(|_| "Audio session lock poisoned".to_string())?;
        guard.take()
    }
    .ok_or_else(|| "No active dual audio capture session.".to_string())?;

    session.stop_flag.store(true, Ordering::Relaxed);

    if let Some(h) = session.mic_thread {
        let _ = h.join();
    }
    if let Some(h) = session.system_thread {
        let _ = h.join();
    }

    let duration_secs = session.started_at.elapsed().as_secs_f32();

    let raw_mic = session
        .mic_buffer
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default();
    let raw_sys = session
        .system_buffer
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default();

    let mic_16k = resample_to_16k_mono(&raw_mic, session.mic_sample_rate, session.mic_channels);
    let system_16k =
        resample_to_16k_mono(&raw_sys, session.system_sample_rate, session.system_channels);

    let mic_peak = peak_amplitude(&mic_16k);
    let system_peak = peak_amplitude(&system_16k);

    let dir = std::env::temp_dir().join("staggi_audio");
    std::fs::create_dir_all(&dir)
        .map_err(|e| format!("Failed to create temp audio dir: {}", e))?;
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);

    let mixed_16k = mix_tracks_16k(&mic_16k, &system_16k);
    let mixed_path = dir.join(format!("{}_dual_meeting.wav", ts));
    write_wav_16k_mono(&mixed_path, &mixed_16k)?;

    let saved_mic_path = if !mic_16k.is_empty() {
        let p = dir.join(format!("{}_mic.wav", ts));
        if write_wav_16k_mono(&p, &mic_16k).is_ok() {
            Some(p.to_string_lossy().to_string())
        } else {
            None
        }
    } else {
        None
    };

    let saved_system_path = if !system_16k.is_empty() {
        let p = dir.join(format!("{}_system.wav", ts));
        if write_wav_16k_mono(&p, &system_16k).is_ok() {
            Some(p.to_string_lossy().to_string())
        } else {
            None
        }
    } else {
        None
    };

    Ok(DualCaptureAudio {
        mic_16k,
        system_16k,
        duration_secs,
        mic_peak,
        system_peak,
        saved_mixed_path: mixed_path.to_string_lossy().to_string(),
        saved_mic_path,
        saved_system_path,
    })
}

pub fn cancel_dual_capture() -> Result<(), String> {
    let session = {
        let mut guard = session_lock()
            .lock()
            .map_err(|_| "Audio session lock poisoned".to_string())?;
        guard.take()
    };

    if let Some(s) = session {
        s.stop_flag.store(true, Ordering::Relaxed);
        if let Some(h) = s.mic_thread {
            let _ = h.join();
        }
        if let Some(h) = s.system_thread {
            let _ = h.join();
        }
    }
    Ok(())
}

/// Non-destructively peeks the last `window_seconds` of mic & system audio from an active session
/// and resamples both to 16 kHz mono for real-time live pitch assist.
pub fn peek_dual_capture_window(window_seconds: u32) -> Result<(Vec<f32>, Vec<f32>), String> {
    let guard = session_lock()
        .lock()
        .map_err(|_| "Audio session lock poisoned".to_string())?;
    let session = guard
        .as_ref()
        .ok_or_else(|| "No active audio capture session".to_string())?;

    let secs = window_seconds.clamp(3, 30) as usize;

    let mic_tail: Vec<f32> = {
        let buf = session.mic_buffer.lock().map_err(|_| "Mic buffer lock poisoned".to_string())?;
        let needed = (session.mic_sample_rate as usize)
            .saturating_mul(session.mic_channels.max(1) as usize)
            .saturating_mul(secs);
        let start = buf.len().saturating_sub(needed);
        buf[start..].to_vec()
    };

    let sys_tail: Vec<f32> = {
        let buf = session.system_buffer.lock().map_err(|_| "System buffer lock poisoned".to_string())?;
        let needed = (session.system_sample_rate as usize)
            .saturating_mul(session.system_channels.max(1) as usize)
            .saturating_mul(secs);
        let start = buf.len().saturating_sub(needed);
        buf[start..].to_vec()
    };

    let mic_16k = resample_to_16k_mono(&mic_tail, session.mic_sample_rate, session.mic_channels);
    let sys_16k = resample_to_16k_mono(&sys_tail, session.system_sample_rate, session.system_channels);
    Ok((mic_16k, sys_16k))
}
