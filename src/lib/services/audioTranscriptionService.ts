import { invoke } from "@tauri-apps/api/core";
import { aiStore } from "./aiProviderState.svelte";
import { pluginsStore } from "./pluginsState.svelte";

export interface TranscriptionOutcome {
  transcript: string;
  savedPath?: string;
  engine: string;
}

interface ActiveMcpCapture {
  mcpId: string;
  sessionId: string;
}

export interface LiveSpeechCallbacks {
  onInterimText?: (text: string) => void;
  onFinalChunk?: (text: string) => void;
  onSilenceTimeout?: (finalText: string) => void;
  onError?: (err: any) => void;
}

interface ActiveAudioRecorder {
  stream: MediaStream | null;
  audioContext: AudioContext | null;
  processor: ScriptProcessorNode | null;
  source: MediaStreamAudioSourceNode | null;
  pcmChunks: Float32Array[];
  inputSampleRate: number;
  peakAmplitude: number;
  speechRecognition: any | null;
  speechRecognitionTranscript: string;
  interimTranscript: string;
  finalTranscript: string;
  mcpCapture: ActiveMcpCapture | null;
  silenceTimer: any | null;
  lastSpokenTimestamp: number;
  callbacks?: LiveSpeechCallbacks;
  isStreamingChunk: boolean;
  unprocessedChunkSamples: number;
}

let currentSession: ActiveAudioRecorder | null = null;

function extractMcpJsonPayload(rawRes: any): any {
  if (!rawRes) return null;
  let text = "";
  if (rawRes.result?.content && Array.isArray(rawRes.result.content)) {
    text = rawRes.result.content
      .map((c: any) => (typeof c === "string" ? c : c?.text || ""))
      .join("\n")
      .trim();
  } else if (rawRes.content && Array.isArray(rawRes.content)) {
    text = rawRes.content
      .map((c: any) => (typeof c === "string" ? c : c?.text || ""))
      .join("\n")
      .trim();
  } else if (typeof rawRes.result === "string") {
    text = rawRes.result.trim();
  } else if (typeof rawRes === "string") {
    text = rawRes.trim();
  } else if (rawRes.result && typeof rawRes.result === "object") {
    return rawRes.result;
  }

  if (!text) return rawRes;
  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      } catch {
        // Not JSON
      }
    }
    return { rawText: text };
  }
}

function downsampleBuffer(buffer: Float32Array, inputRate: number, outputRate: number): Float32Array {
  if (outputRate === inputRate) return buffer;
  const ratio = inputRate / outputRate;
  const newLength = Math.round(buffer.length / ratio);
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i++) {
      accum += buffer[i];
      count++;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

function encodeWav16kHzMono(chunks: Float32Array[], inputSampleRate: number): Uint8Array {
  const totalSamples = chunks.reduce((acc, c) => acc + c.length, 0);
  const merged = new Float32Array(totalSamples);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }

  const targetRate = 16000;
  const downsampled = downsampleBuffer(merged, inputSampleRate, targetRate);
  const dataLength = downsampled.length * 2;
  const buffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(buffer);

  const writeStr = (pos: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(pos + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataLength, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format = 1
  view.setUint16(22, 1, true); // Mono = 1 channel
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // 16-bit
  writeStr(36, "data");
  view.setUint32(40, dataLength, true);

  let byteOffset = 44;
  for (let i = 0; i < downsampled.length; i++, byteOffset += 2) {
    const s = Math.max(-1, Math.min(1, downsampled[i]));
    view.setInt16(byteOffset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }

  return new Uint8Array(buffer);
}

/**
 * Starts live microphone capture with continuous real-time speech streaming.
 * As you speak, interim transcripts are pushed in real time via callbacks.
 * Also uses adaptive voice activity detection (VAD): when speech stops for silenceThresholdMs,
 * it can automatically finalize and fire onSilenceTimeout.
 */
export async function startLiveVoiceRecording(
  clientHint?: string,
  callbacks?: LiveSpeechCallbacks,
  silenceThresholdMs: number = 2200
): Promise<void> {
  if (currentSession) {
    await cancelLiveVoiceRecording();
  }

  const recorder: ActiveAudioRecorder = {
    stream: null,
    audioContext: null,
    processor: null,
    source: null,
    pcmChunks: [],
    inputSampleRate: 44100,
    peakAmplitude: 0,
    speechRecognition: null,
    speechRecognitionTranscript: "",
    interimTranscript: "",
    finalTranscript: "",
    mcpCapture: null,
    silenceTimer: null,
    lastSpokenTimestamp: Date.now(),
    callbacks,
    isStreamingChunk: false,
    unprocessedChunkSamples: 0,
  };

  const resetSilenceTimer = () => {
    recorder.lastSpokenTimestamp = Date.now();
    if (recorder.silenceTimer) {
      clearTimeout(recorder.silenceTimer);
      recorder.silenceTimer = null;
    }
    if (silenceThresholdMs > 0 && recorder.callbacks?.onSilenceTimeout) {
      recorder.silenceTimer = setTimeout(() => {
        const fullText = (recorder.finalTranscript + " " + recorder.interimTranscript).trim();
        if (fullText.length > 0) {
          recorder.callbacks?.onSilenceTimeout?.(fullText);
        }
      }, silenceThresholdMs);
    }
  };

  // 1. Capture real hardware microphone via WebAudio
  if (typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx: AudioContext = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);

      recorder.stream = stream;
      recorder.audioContext = ctx;
      recorder.source = source;
      recorder.processor = processor;
      recorder.inputSampleRate = ctx.sampleRate || 44100;

      processor.onaudioprocess = (event: AudioProcessingEvent) => {
        const inputData = event.inputBuffer.getChannelData(0);
        const copy = new Float32Array(inputData.length);
        let localPeak = 0;
        for (let i = 0; i < inputData.length; i++) {
          const sample = inputData[i];
          copy[i] = sample;
          const abs = Math.abs(sample);
          if (abs > localPeak) localPeak = abs;
        }
        if (localPeak > recorder.peakAmplitude) {
          recorder.peakAmplitude = localPeak;
        }
        recorder.pcmChunks.push(copy);
        recorder.unprocessedChunkSamples += copy.length;

        // If audio activity is above whisper threshold, reset silence timer
        if (localPeak > 0.02) {
          resetSilenceTimer();
        }
      };

      source.connect(processor);
      processor.connect(ctx.destination);
    } catch (micErr) {
      console.warn("[VoiceCapture] WebAudio getUserMedia unavailable, trying MCP/Speech fallback:", micErr);
    }
  }

  // 2. Continuous real-time Web Speech recognition for instant word-by-word streaming
  if (typeof window !== "undefined") {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRec) {
      try {
        const rec = new SpeechRec();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = navigator.language || "pt-BR";
        rec.maxAlternatives = 1;

        rec.onresult = (evt: any) => {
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
            recorder.finalTranscript = (recorder.finalTranscript + " " + newlyFinal).trim();
            recorder.callbacks?.onFinalChunk?.(recorder.finalTranscript);
          }
          recorder.interimTranscript = interim.trim();
          recorder.speechRecognitionTranscript = (recorder.finalTranscript + " " + recorder.interimTranscript).trim();

          const combined = recorder.speechRecognitionTranscript;
          if (combined) {
            recorder.callbacks?.onInterimText?.(combined);
            resetSilenceTimer();
          }
        };

        rec.onerror = (err: any) => {
          console.warn("[VoiceCapture] WebSpeech error:", err);
        };

        rec.onend = () => {
          // If the session is still active, restart SpeechRecognition to keep live streaming alive
          if (currentSession === recorder && recorder.stream) {
            try {
              rec.start();
            } catch {}
          }
        };

        rec.start();
        recorder.speechRecognition = rec;
      } catch (e) {
        console.warn("[VoiceCapture] SpeechRecognition start failed:", e);
      }
    }
  }

  // 3. Optional MCP live session
  const captureMcp = pluginsStore.activeMcps.find(
    m =>
      m.tools?.some(t => t.name === "start_live_meeting_capture") &&
      m.tools?.some(t => t.name === "stop_live_meeting_capture")
  );

  const hasCloudAudioTranscriber =
    (aiStore.provider === "gemini" && !!aiStore.geminiApiKey.trim()) ||
    (aiStore.provider === "openai" && !!aiStore.openaiApiKey.trim()) ||
    !!aiStore.geminiApiKey.trim() ||
    !!aiStore.openaiApiKey.trim();

  if (captureMcp && (!recorder.stream || !hasCloudAudioTranscriber || !!clientHint)) {
    try {
      const startArgs: Record<string, unknown> = {
        meeting_title: "Realtime Voice Capture",
        mode: "LOCAL_MIC",
      };
      if (clientHint) {
        startArgs.client_id = clientHint;
      }
      const res = await pluginsStore.callTool(captureMcp.id, "start_live_meeting_capture", startArgs);
      const parsed = extractMcpJsonPayload(res);
      const sessionId =
        parsed?.session_id ||
        parsed?.sessionId ||
        parsed?.session?.session_id ||
        parsed?.id ||
        "";
      if (typeof sessionId === "string" && sessionId.trim().length > 0) {
        recorder.mcpCapture = {
          mcpId: captureMcp.id,
          sessionId: sessionId.trim(),
        };
      }
    } catch (mcpErr) {
      console.warn("[VoiceCapture] Optional MCP capture start skipped:", mcpErr);
    }
  }

  if (!recorder.stream && !recorder.mcpCapture && !recorder.speechRecognition) {
    throw new Error("Microphone access was denied or no audio input device is available.");
  }

  currentSession = recorder;
}

/**
 * Stops active recording and returns the exact verbatim spoken transcript (never simulated or hallucinated).
 */
export async function stopAndTranscribeLiveVoice(): Promise<TranscriptionOutcome> {
  const session = currentSession;
  currentSession = null;
  if (!session) {
    throw new Error("No active voice recording session.");
  }

  // Stop Web Speech API first
  if (session.speechRecognition) {
    try {
      session.speechRecognition.stop();
    } catch {}
  }

  // Stop WebAudio stream
  if (session.processor) {
    try {
      session.processor.disconnect();
    } catch {}
  }
  if (session.source) {
    try {
      session.source.disconnect();
    } catch {}
  }
  if (session.stream) {
    for (const track of session.stream.getTracks()) {
      try {
        track.stop();
      } catch {}
    }
  }
  if (session.audioContext) {
    try {
      await session.audioContext.close();
    } catch {}
  }

  let savedPath: string | undefined;

  // 1. Primary path: transcribe real recorded WebAudio WAV bytes via native Tauri command
  if (session.pcmChunks.length > 0) {
    // Check if microphone captured pure digital zero / near-total silence
    if (session.peakAmplitude < 0.002 && !session.mcpCapture && !session.speechRecognitionTranscript) {
      return {
        transcript: "",
        engine: "silence-detector",
      };
    }

    const wavBytes = encodeWav16kHzMono(session.pcmChunks, session.inputSampleRate);
    try {
      const result = await invoke<{ transcript: string; saved_path: string; engine: string }>(
        "transcribe_audio",
        {
          bytes: Array.from(wavBytes),
          mimeType: "audio/wav",
          fileName: "voice_capture.wav",
          provider: aiStore.provider,
          apiKey: aiStore.apiKey.trim(),
          fallbackGeminiKey: aiStore.geminiApiKey.trim() || null,
          fallbackOpenaiKey: aiStore.openaiApiKey.trim() || null,
        }
      );
      savedPath = result.saved_path;
      if (result.transcript && result.transcript.trim().length > 0) {
        // Also cleanly close MCP capture if one was opened in parallel
        if (session.mcpCapture) {
          pluginsStore
            .callTool(session.mcpCapture.mcpId, "stop_live_meeting_capture", {
              session_id: session.mcpCapture.sessionId,
              auto_transcribe: false,
              auto_extract: false,
            })
            .catch(() => {});
        }
        return {
          transcript: result.transcript.trim(),
          savedPath,
          engine: result.engine,
        };
      }
    } catch (tauriTranscribeErr) {
      console.warn("[VoiceCapture] Tauri transcribe_audio fallback triggered:", tauriTranscribeErr);
    }
  }

  // 2. Secondary path: if an MCP capture session was started with a real session_id, stop & read its faster-whisper transcript
  if (session.mcpCapture) {
    try {
      const stopRes = await pluginsStore.callTool(
        session.mcpCapture.mcpId,
        "stop_live_meeting_capture",
        {
          session_id: session.mcpCapture.sessionId,
          auto_transcribe: true,
          auto_extract: false,
        }
      );
      const parsed = extractMcpJsonPayload(stopRes);
      const isMockOrSimulated =
        parsed?.simulated === true ||
        parsed?.is_mock === true ||
        parsed?.mode_used === "SIMULATED";

      if (!isMockOrSimulated) {
        const mcpTranscript =
          parsed?.transcript ||
          parsed?.raw_transcript ||
          parsed?.transcription?.text ||
          parsed?.text ||
          "";
        if (typeof mcpTranscript === "string" && mcpTranscript.trim().length > 0) {
          return {
            transcript: mcpTranscript.trim(),
            savedPath: parsed?.audio_file_path || savedPath,
            engine: "mcp-faster-whisper",
          };
        }
      }
    } catch (mcpStopErr) {
      console.warn("[VoiceCapture] MCP stop_live_meeting_capture failed:", mcpStopErr);
    }
  }

  // 3. Tertiary path: Web Speech API live recognition transcript
  if (session.speechRecognitionTranscript && session.speechRecognitionTranscript.trim().length > 0) {
    return {
      transcript: session.speechRecognitionTranscript.trim(),
      savedPath,
      engine: "web-speech",
    };
  }

  return {
    transcript: "",
    savedPath,
    engine: "none",
  };
}

export async function cancelLiveVoiceRecording(): Promise<void> {
  const session = currentSession;
  currentSession = null;
  if (!session) return;

  if (session.silenceTimer) {
    clearTimeout(session.silenceTimer);
    session.silenceTimer = null;
  }

  if (session.speechRecognition) {
    try {
      session.speechRecognition.abort();
    } catch {}
  }
  if (session.processor) {
    try {
      session.processor.disconnect();
    } catch {}
  }
  if (session.source) {
    try {
      session.source.disconnect();
    } catch {}
  }
  if (session.stream) {
    for (const track of session.stream.getTracks()) {
      try {
        track.stop();
      } catch {}
    }
  }
  if (session.audioContext) {
    try {
      await session.audioContext.close();
    } catch {}
  }
  if (session.mcpCapture) {
    pluginsStore
      .callTool(session.mcpCapture.mcpId, "stop_live_meeting_capture", {
        session_id: session.mcpCapture.sessionId,
        auto_transcribe: false,
        auto_extract: false,
      })
      .catch(() => {});
  }
}

/**
 * Transcribes an attached audio file (.mp3, .wav, .m4a, .ogg, .webm, .flac) into verbatim text
 * and persists it to a local file path for optional MCP tool consumption.
 */
export async function transcribeAudioFile(file: File): Promise<TranscriptionOutcome> {
  const arrayBuffer = await file.arrayBuffer();
  const bytes = Array.from(new Uint8Array(arrayBuffer));
  const result = await invoke<{ transcript: string; saved_path: string; engine: string }>(
    "transcribe_audio",
    {
      bytes,
      mimeType: file.type || "audio/wav",
      fileName: file.name,
      provider: aiStore.provider,
      apiKey: aiStore.apiKey.trim(),
      fallbackGeminiKey: aiStore.geminiApiKey.trim() || null,
      fallbackOpenaiKey: aiStore.openaiApiKey.trim() || null,
    }
  );
  return {
    transcript: (result.transcript || "").trim(),
    savedPath: result.saved_path,
    engine: result.engine,
  };
}
