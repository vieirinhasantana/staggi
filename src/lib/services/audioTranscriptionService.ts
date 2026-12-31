import { invoke } from "@tauri-apps/api/core";

export interface TranscriptSegment {
  speaker: string;
  source: "mic" | "system" | "file" | string;
  start: number;
  end: number;
  text: string;
}

export interface TranscriptionOutcome {
  transcript: string;
  segments: TranscriptSegment[];
  speakers: string[];
  savedPath?: string;
  engine: string;
  diarizationActive: boolean;
  durationSecs?: number;
}

export interface DualCaptureStartInfo {
  mic_active: boolean;
  system_audio_active: boolean;
  system_audio_warning?: string | null;
}

export interface ParakeetModelStatus {
  models_dir: string;
  parakeet_dir: string;
  parakeet_ready: boolean;
  sortformer_path?: string | null;
  sortformer_ready: boolean;
  missing_files: string[];
}

export interface LiveSpeechCallbacks {
  onInterimText?: (text: string) => void;
  onFinalChunk?: (text: string) => void;
  onSilenceTimeout?: (finalText: string) => void;
  onCaptureStarted?: (info: DualCaptureStartInfo) => void;
  onError?: (err: unknown) => void;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onresult: ((evt: SpeechRecognitionResultEventLike) => void) | null;
  onerror: ((evt: unknown) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

interface SpeechRecognitionResultEventLike {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0?: { transcript?: string } }>;
}

interface ActiveNativeSession {
  startInfo: DualCaptureStartInfo;
  speechRecognition: SpeechRecognitionInstance | null;
  interimTranscript: string;
  finalTranscript: string;
  callbacks?: LiveSpeechCallbacks;
}

interface RawParakeetResult {
  transcript: string;
  segments: TranscriptSegment[];
  speakers: string[];
  saved_path: string;
  engine: string;
  diarization_active: boolean;
  duration_secs: number;
}

let currentSession: ActiveNativeSession | null = null;

export async function getParakeetModelStatus(): Promise<ParakeetModelStatus> {
  return invoke<ParakeetModelStatus>("get_parakeet_status");
}

export async function downloadParakeetModels(): Promise<ParakeetModelStatus> {
  return invoke<ParakeetModelStatus>("download_parakeet_models");
}

/**
 * Starts native dual-channel audio capture in Rust:
 * - Track 1 (Microphone via cpal) -> attributed to "Você"
 * - Track 2 (PC System Audio via macOS ScreenCaptureKit / Windows WASAPI loopback) -> diarized by Sortformer
 *
 * Optionally runs Web Speech API purely for live visual preview while recording;
 * final transcription is always produced locally by NVIDIA Parakeet TDT v3.
 */
export async function startLiveVoiceRecording(
  _clientHint?: string,
  callbacks?: LiveSpeechCallbacks,
  _silenceThresholdMs: number = 0,
  captureSystemAudio: boolean = true
): Promise<DualCaptureStartInfo> {
  if (currentSession) {
    await cancelLiveVoiceRecording();
  }

  const startInfo = await invoke<DualCaptureStartInfo>("start_dual_audio_capture", {
    captureSystemAudio,
  });

  const session: ActiveNativeSession = {
    startInfo,
    speechRecognition: null,
    interimTranscript: "",
    finalTranscript: "",
    callbacks,
  };

  callbacks?.onCaptureStarted?.(startInfo);

  // Optional live visual preview via Web Speech API (never replaces Parakeet output on stop)
  if (typeof window !== "undefined") {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (SpeechRec) {
      try {
        const rec = new SpeechRec();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = navigator.language || "pt-BR";
        rec.maxAlternatives = 1;

        rec.onresult = (evt: SpeechRecognitionResultEventLike) => {
          let interim = "";
          let newlyFinal = "";
          for (let i = evt.resultIndex; i < evt.results.length; i++) {
            const result = evt.results[i];
            const piece = result[0]?.transcript || "";
            if (result.isFinal) {
              newlyFinal += piece + " ";
            } else {
              interim += piece;
            }
          }

          if (newlyFinal) {
            session.finalTranscript = (session.finalTranscript + " " + newlyFinal).trim();
            session.callbacks?.onFinalChunk?.(session.finalTranscript);
          }
          session.interimTranscript = interim.trim();
          const combined = (session.finalTranscript + " " + session.interimTranscript).trim();
          if (combined) {
            session.callbacks?.onInterimText?.(combined);
          }
        };

        rec.onerror = () => {
          // Preview-only: ignore WebSpeech errors because native Rust capture is primary
        };

        rec.onend = () => {
          if (currentSession === session) {
            try {
              rec.start();
            } catch (err) {
              console.debug("[audio] SpeechRecognition restart skipped:", err);
            }
          }
        };

        rec.start();
        session.speechRecognition = rec;
      } catch {
        // Preview unavailable; native Rust capture continues unaffected
      }
    }
  }

  currentSession = session;
  return startInfo;
}

/**
 * Stops native dual-channel capture and runs local NVIDIA Parakeet TDT v3 (+ Sortformer diarization).
 */
export async function stopAndTranscribeLiveVoice(): Promise<TranscriptionOutcome> {
  const session = currentSession;
  currentSession = null;
  if (!session) {
    throw new Error("No active voice recording session.");
  }

  if (session.speechRecognition) {
    try {
      session.speechRecognition.stop();
    } catch (err) {
      console.debug("[audio] SpeechRecognition stop skipped:", err);
    }
  }

  const result = await invoke<RawParakeetResult>("stop_and_transcribe_dual_audio");

  return {
    transcript: (result.transcript || "").trim(),
    segments: result.segments || [],
    speakers: result.speakers || [],
    savedPath: result.saved_path,
    engine: result.engine || "parakeet-tdt-v3",
    diarizationActive: !!result.diarization_active,
    durationSecs: result.duration_secs,
  };
}

export async function peekLiveCallTranscript(windowSeconds = 12): Promise<string> {
  try {
    const text = await invoke<string>("peek_and_transcribe_live_audio", {
      windowSeconds,
    });
    return (text || "").trim();
  } catch {
    return "";
  }
}

export async function cancelLiveVoiceRecording(): Promise<void> {
  const session = currentSession;
  currentSession = null;

  if (session?.speechRecognition) {
    try {
      session.speechRecognition.abort();
    } catch (err) {
      console.debug("[audio] SpeechRecognition abort skipped:", err);
    }
  }

  try {
    await invoke("cancel_dual_audio_capture");
  } catch (err) {
    console.debug("[audio] Dual audio cancel skipped:", err);
  }
}

/**
 * Transcribes an attached audio file (.wav, .mp3, .m4a, .ogg, .webm, .flac) locally
 * using NVIDIA Parakeet TDT v3 (+ Sortformer speaker diarization when available).
 */
export async function transcribeAudioFile(file: File): Promise<TranscriptionOutcome> {
  const arrayBuffer = await file.arrayBuffer();
  const bytes = Array.from(new Uint8Array(arrayBuffer));
  const result = await invoke<RawParakeetResult>("transcribe_audio", {
    bytes,
    mimeType: file.type || "audio/wav",
    fileName: file.name,
  });

  return {
    transcript: (result.transcript || "").trim(),
    segments: result.segments || [],
    speakers: result.speakers || [],
    savedPath: result.saved_path,
    engine: result.engine || "parakeet-tdt-v3",
    diarizationActive: !!result.diarization_active,
    durationSecs: result.duration_secs,
  };
}
