<script lang="ts">
  import {
    Server,
    Zap,
    ArrowUp,
    Settings,
    X,
    Clock,
    RefreshCw,
    ArrowDownCircle,
    CheckCircle2,
    Bot,
    UploadCloud,
    FileText,
    FileSpreadsheet,
    FileImage,
    FileCode,
    FileAudio,
    Mic,
    MicOff,
    Square,
  } from "@lucide/svelte";
  import { invoke } from "@tauri-apps/api/core";
  import { onDestroy } from "svelte";
  import { fly } from "svelte/transition";
  import { cubicOut } from "svelte/easing";
  import { toastStore } from "$lib/services/toastService.svelte";
  import { startThresholdWindowDrag } from "$lib/utils/windowDrag";
  import {
    INSTANT_VIEW_SLUGS,
    pluginsStore,
    getSkillSlug,
    type SkillDefinition,
  } from "$lib/services/pluginsState.svelte";
  import { aiStore } from "$lib/services/aiProviderState.svelte";
  import { tasksStore } from "$lib/services/tasksState.svelte";
  import { updaterStore } from "$lib/services/updaterService.svelte";
  import { readFileAsAttachment, getFileIconCategory } from "$lib/services/fileAttachmentService";
  import {
    startLiveVoiceRecording,
    stopAndTranscribeLiveVoice,
    cancelLiveVoiceRecording,
    getParakeetModelStatus,
    downloadParakeetModels,
    peekLiveCallTranscript,
  } from "$lib/services/audioTranscriptionService";
  import type { AttachedFile } from "$lib/types";

  interface Props {
    placeholder?: string;
    onSend?: (text: string, attachments?: AttachedFile[]) => void;
    onStop?: () => void;
    onOpenSettings?: (tab?: "ai" | "gemini" | "mcps" | "skills" | "tasks") => void;
    disabled?: boolean;
    isGenerating?: boolean;
    focusSeq?: number;
    draftRequest?: { text: string; attachments?: AttachedFile[]; seq: number } | null;
    onSlashMenuChange?: (open: boolean) => void;
  }

  let {
    placeholder = "Ask anything, search tickers or type / for skills...",
    onSend = () => {},
    onStop = () => {},
    onOpenSettings = () => {},
    disabled = false,
    isGenerating = false,
    focusSeq = 0,
    draftRequest = null,
    onSlashMenuChange = () => {},
  }: Props = $props();

  $effect(() => {
    if (focusSeq > 0) {
      setTimeout(() => textareaEl?.focus(), 20);
    }
  });

  let lastDraftSeq = 0;
  $effect(() => {
    if (draftRequest && draftRequest.seq > lastDraftSeq) {
      lastDraftSeq = draftRequest.seq;
      inputVal = draftRequest.text;
      attachedFiles = draftRequest.attachments ? [...draftRequest.attachments] : [];
      dismissSlashMenu = false;
      setTimeout(() => {
        adjustHeight();
        if (textareaEl) {
          textareaEl.focus();
          textareaEl.setSelectionRange(inputVal.length, inputVal.length);
        }
      }, 20);
    }
  });

  let effectivePlaceholder = $derived(placeholder);

  let inputVal = $state("");
  let textareaEl = $state<HTMLTextAreaElement | null>(null);

  let attachedFiles = $state<AttachedFile[]>([]);
  let isDraggingOver = $state(false);

  let selectedSlashIndex = $state(0);
  let dismissSlashMenu = $state(false);

  let isRecordingMeeting = $state(false);
  let isPreparingModels = $state(false);
  let isTranscribingAudio = $state(false);
  let recordingSeconds = $state(0);
  let recordingTimer = $state<any>(null);
  let livePitchTimer = $state<any>(null);
  let liveTranscriptPreview = $state("");
  let isPeekingLive = $state(false);
  let livePitchAssist = $state<{
    detected_tickers: string[];
    detected_vetoes: string[];
    pitch_bullets: string[];
    suggested_talking_point: string;
  } | null>(null);
  let activeCallClientId = $state<string | undefined>(undefined);
  let preRecordingInput = $state("");

  onDestroy(() => {
    if (recordingTimer) clearInterval(recordingTimer);
    if (livePitchTimer) clearInterval(livePitchTimer);
    cancelLiveVoiceRecording().catch(() => {});
  });

  async function refreshLivePitchAssist() {
    if (!isRecordingMeeting || isPeekingLive) return;
    isPeekingLive = true;
    try {
      const snippet = await peekLiveCallTranscript(12);
      if (!snippet || snippet.length < 4) return;
      liveTranscriptPreview = snippet;
      const mcp = pluginsStore.mcps.find(
        (m) => m.active && m.tools?.some((t) => t.name === "get_live_call_pitch_assist")
      );
      if (!mcp) return;
      const raw = await pluginsStore.callTool(mcp.id, "get_live_call_pitch_assist", {
        transcript_snippet: snippet,
        client_id: activeCallClientId,
      });
      const content = (raw as Record<string, unknown>)?.content as
        Array<{ text?: string }> | undefined;
      const parsed = content?.[0]?.text ? JSON.parse(content[0].text) : raw;
      if (parsed && (parsed.pitch_bullets?.length > 0 || parsed.detected_vetoes?.length > 0)) {
        livePitchAssist = parsed;
      }
    } catch {
      // silent during live call
    } finally {
      isPeekingLive = false;
    }
  }

  async function toggleMeetingCapture() {
    if (isTranscribingAudio || isPreparingModels) return;

    if (!isRecordingMeeting) {
      try {
        preRecordingInput = inputVal.trim();
        // Extract optional STG... account code only if user explicitly typed one in the bar
        const explicitClientMatch = inputVal.match(/\b(STG[-A-Z0-9]+)\b/i);
        activeCallClientId = explicitClientMatch ? explicitClientMatch[1] : undefined;
        livePitchAssist = null;
        liveTranscriptPreview = "";

        // Check & download local Parakeet TDT v3 model BEFORE entering LIVE recording state
        isPreparingModels = true;
        const modelStatus = await getParakeetModelStatus();
        if (!modelStatus.parakeet_ready) {
          toastStore.info(
            "Downloading Parakeet TDT v3",
            "Preparing local transcription model (~640 MB) in ~/.staggi/models/..."
          );
          await downloadParakeetModels();
          toastStore.success("Parakeet TDT v3 Ready", "Local model installed. Starting capture...");
        }

        const captureInfo = await startLiveVoiceRecording(
          explicitClientMatch ? explicitClientMatch[1] : undefined,
          {
            onInterimText: (liveSpeech: string) => {
              // Realtime visual preview while native Rust dual capture records
              const base = preRecordingInput ? `${preRecordingInput} ` : "";
              inputVal = `${base}${liveSpeech}`;
              adjustHeight();
            },
            onFinalChunk: (chunk: string) => {
              const base = preRecordingInput ? `${preRecordingInput} ` : "";
              inputVal = `${base}${chunk}`;
              adjustHeight();
            },
            onError: (err: any) => {
              console.warn("[SpotlightBar] Live speech preview error:", err);
            },
          },
          0, // No auto-silence cutoff so meetings & remote PC audio aren't interrupted
          true // Capture BOTH microphone (Você) and PC system audio output
        );

        isPreparingModels = false;
        isRecordingMeeting = true;
        recordingSeconds = 0;
        recordingTimer = setInterval(() => {
          recordingSeconds++;
        }, 1000);
        livePitchTimer = setInterval(() => {
          refreshLivePitchAssist();
        }, 6000);

        if (captureInfo.mic_active && captureInfo.system_audio_active) {
          toastStore.info(
            "Dual Audio Capture Active (Parakeet)",
            "Capturing Microphone (You) + System Audio. Click again to transcribe and extract tasks."
          );
        } else if (captureInfo.system_audio_warning) {
          toastStore.warning(
            "Microphone Only",
            `System audio unavailable: ${captureInfo.system_audio_warning}`
          );
        } else {
          toastStore.info(
            "Audio Capture Active (Parakeet)",
            "Recording locally. Click again to transcribe."
          );
        }
      } catch (err: any) {
        toastStore.error("Microphone Unavailable", String(err?.message || err));
        isPreparingModels = false;
        isRecordingMeeting = false;
        if (recordingTimer) clearInterval(recordingTimer);
        if (livePitchTimer) clearInterval(livePitchTimer);
      }
    } else {
      isRecordingMeeting = false;
      livePitchAssist = null;
      liveTranscriptPreview = "";
      isPeekingLive = false;
      if (recordingTimer) {
        clearInterval(recordingTimer);
        recordingTimer = null;
      }
      if (livePitchTimer) {
        clearInterval(livePitchTimer);
        livePitchTimer = null;
      }

      isTranscribingAudio = true;
      try {
        const outcome = await stopAndTranscribeLiveVoice();
        const spokenText = (outcome.transcript || "").trim();

        // Always prefer the authoritative local Parakeet (+ Sortformer) transcript
        const base = preRecordingInput ? `${preRecordingInput}\n` : "";
        let fullMessage = spokenText ? `${base}${spokenText}`.trim() : "";

        if (
          spokenText &&
          !preRecordingInput.startsWith("/") &&
          (outcome.speakers.length > 1 || outcome.segments.some((s) => s.source === "system"))
        ) {
          fullMessage = `/meeting Extract summary and tasks (awaiting my confirmation) from the transcript below:\n\n${fullMessage}`;
        } else if (spokenText && !preRecordingInput.startsWith("/")) {
          fullMessage = `[VOICE_TRANSCRIPT]\n${fullMessage}`;
        }

        if (!fullMessage) {
          toastStore.warning(
            "No Speech Detected",
            "No intelligible audio was captured from microphone or system output."
          );
          return;
        }

        inputVal = fullMessage;
        adjustHeight();
        const speakerInfo = outcome.speakers.length > 0 ? ` (${outcome.speakers.join(", ")})` : "";
        toastStore.success(
          `Transcribed via ${outcome.engine}`,
          `Conversation captured${speakerInfo}. Processing...`
        );

        // Auto-send immediately for instant real-time conversation processing
        if (!disabled) {
          setTimeout(() => {
            handleSend();
          }, 60);
        } else {
          setTimeout(() => {
            if (textareaEl) {
              textareaEl.focus();
              textareaEl.setSelectionRange(inputVal.length, inputVal.length);
            }
          }, 20);
        }
      } catch (err: any) {
        toastStore.error("Transcription Failed", String(err?.message || err));
      } finally {
        isTranscribingAudio = false;
      }
    }
  }

  async function handleFilesSelected(files: FileList | File[]) {
    if (!files || files.length === 0) return;
    try {
      const newAttachments: AttachedFile[] = [];
      let containsAudioMeeting = false;

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const isAudio =
          file.type.startsWith("audio/") || /\.(mp3|m4a|wav|ogg|flac|aac|webm)$/i.test(file.name);
        if (isAudio) {
          containsAudioMeeting = true;
          toastStore.info(
            "Transcribing Audio",
            `Extracting verbatim conversation from ${file.name}...`
          );
        }
        const att = await readFileAsAttachment(file);
        newAttachments.push(att);
      }
      attachedFiles = [...attachedFiles, ...newAttachments];

      // If an audio recording was attached/dropped, immediately auto-trigger analysis
      if (containsAudioMeeting && !disabled) {
        if (!inputVal.trim()) {
          inputVal =
            "/meeting Analyze client conversation recording and extract complete fiduciary minutes";
        }
        setTimeout(() => {
          handleSend();
        }, 120);
      }
    } catch (err: any) {
      console.error("[SpotlightBar] Error attaching files:", err);
    }
  }

  function handleDrop(e: DragEvent) {
    e.preventDefault();
    isDraggingOver = false;
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      handleFilesSelected(e.dataTransfer.files);
    }
  }

  function removeAttachedFile(id: string) {
    attachedFiles = attachedFiles.filter((f) => f.id !== id);
  }

  let isCapturingBrowser = $state(false);

  async function captureBrowserTab(silent = false): Promise<AttachedFile | null> {
    if (isCapturingBrowser) return null;
    isCapturingBrowser = true;
    try {
      const res = await invoke<{
        browser_name: string;
        title: string;
        url: string;
        text: string;
        screenshot_base64?: string | null;
        capture_mode: string;
        warning?: string | null;
      }>("capture_active_browser_context");

      const safeTitle = (res.title || "Browser Tab").slice(0, 48);
      if (res.text && res.text.trim().length > 0) {
        const body = `URL: ${res.url}\nTitle: ${res.title}\n\n${res.text}`;
        const bytes = new Blob([body]).size;
        const item: AttachedFile = {
          id: `browser-${Date.now()}`,
          name: `${res.browser_name} · ${safeTitle}.txt`,
          size: bytes,
          sizeFormatted: `${(bytes / 1024).toFixed(1)} KB`,
          type: "text/plain",
          content: body,
          isBinary: false,
        };
        if (!silent) {
          attachedFiles = [...attachedFiles, item];
          toastStore.success("Browser Tab Captured", `${res.browser_name}: ${safeTitle}`);
        }
        return item;
      } else if (res.screenshot_base64) {
        const approxBytes = Math.round((res.screenshot_base64.length * 3) / 4);
        const item: AttachedFile = {
          id: `browser-img-${Date.now()}`,
          name: `${res.browser_name} · ${safeTitle}.png`,
          size: approxBytes,
          sizeFormatted: `${(approxBytes / 1024).toFixed(0)} KB`,
          type: "image/png",
          content: res.screenshot_base64,
          isBinary: true,
        };
        if (!silent) {
          attachedFiles = [...attachedFiles, item];
          toastStore.info(
            "Browser Screenshot Captured",
            res.warning || `${res.browser_name}: ${safeTitle}`
          );
        }
        return item;
      }
    } catch (err: any) {
      if (!silent) {
        toastStore.error("Browser Read Failed", String(err?.message || err));
      }
    } finally {
      isCapturingBrowser = false;
    }
    return null;
  }

  let isSlashCommandActive = $derived.by(() => {
    if (dismissSlashMenu) return false;
    return inputVal.startsWith("/") && !inputVal.includes(" ");
  });

  let slashQuery = $derived.by(() => {
    if (!inputVal.startsWith("/")) return "";
    return inputVal.slice(1).trim().toLowerCase();
  });

  const BROWSER_SLASH_SKILL: SkillDefinition = {
    id: "builtin-browser",
    name: "Browser Tab Context",
    description:
      "Captures your active browser tab (Chrome, Safari, Arc, Brave, Edge) and answers questions about it.",
    active: true,
    mcpDependency: "Instant Context",
    systemPrompt: "",
  };

  const REMEMBER_SLASH_SKILL: SkillDefinition = {
    id: "builtin-remember",
    name: "Save to Second Brain",
    description:
      "Saves a persistent preference, formatting rule, or client directive into long-term memory (e.g. /remember Always use USD).",
    active: true,
    mcpDependency: "Second Brain",
    systemPrompt: "",
  };

  // Instant Views are gated on Staggi MCP connection via pluginsStore.hasStaggiMcp

  function getMcpAccessBadge(dep?: string): {
    label: string;
    isLocal: boolean;
    connected: boolean;
  } {
    const raw = (dep || "").trim();
    if (!raw || /^(instant context|second brain|local)$/i.test(raw)) {
      return { label: "Local (no MCP)", isLocal: true, connected: true };
    }
    const lower = raw.toLowerCase();
    const matched = pluginsStore.mcps.find((m) => {
      const mName = m.name.toLowerCase();
      const mId = m.id.toLowerCase();
      return (
        lower.includes(mName) ||
        mName.includes(lower.split("/")[0].trim()) ||
        (lower.includes("yahoo") && (mId.includes("yahoo") || mName.includes("yahoo"))) ||
        (lower.includes("staggi") && (mName.includes("staggi") || mId.includes("staggi"))) ||
        (lower.includes("market intelligence") &&
          (mName.includes("staggi") || mId.includes("staggi")))
      );
    });
    return {
      label: `MCP: ${raw}`,
      isLocal: false,
      connected: Boolean(matched?.active),
    };
  }

  let matchingSkills = $derived.by(() => {
    if (!isSlashCommandActive) return [];
    const q = slashQuery;
    const baseSkills =
      pluginsStore.activeSkills.length > 0 ? pluginsStore.activeSkills : pluginsStore.skills;
    let skills = baseSkills.filter((s) => {
      const slug = getSkillSlug(s).toLowerCase();
      return pluginsStore.hasStaggiMcp || !INSTANT_VIEW_SLUGS.has(slug);
    });
    if (!skills.some((s) => getSkillSlug(s).toLowerCase() === "remember")) {
      skills = [REMEMBER_SLASH_SKILL, ...skills];
    }
    if (!skills.some((s) => getSkillSlug(s).toLowerCase() === "browser")) {
      skills = [BROWSER_SLASH_SKILL, ...skills];
    }
    if (!q) return skills;
    return skills.filter((s) => {
      const slug = getSkillSlug(s).toLowerCase();
      return (
        slug.includes(q) ||
        s.name.toLowerCase().includes(q) ||
        (s.description && s.description.toLowerCase().includes(q))
      );
    });
  });

  $effect(() => {
    const open =
      isSlashCommandActive &&
      matchingSkills.length > 0 &&
      !isRecordingMeeting &&
      !isPreparingModels &&
      !isTranscribingAudio;
    onSlashMenuChange(open);
  });

  function selectSkill(skill: SkillDefinition) {
    const slug = getSkillSlug(skill);
    inputVal = `/${slug} `;
    dismissSlashMenu = false;
    adjustHeight();
    setTimeout(() => {
      if (textareaEl) {
        textareaEl.focus();
        textareaEl.setSelectionRange(inputVal.length, inputVal.length);
      }
    }, 10);
  }

  function adjustHeight() {
    if (textareaEl) {
      textareaEl.style.height = "auto";
      textareaEl.style.height = Math.max(42, Math.min(textareaEl.scrollHeight, 140)) + "px";
    }
  }

  function handleInput() {
    dismissSlashMenu = false;
    selectedSlashIndex = 0;
    adjustHeight();
  }

  async function handleSend() {
    const trimmed = inputVal.trim();
    if ((!trimmed && attachedFiles.length === 0) || disabled) return;

    const filesToSend = [...attachedFiles];
    const browserSlashMatch = /^\/browser(?:\s+([\s\S]*))?$/i.exec(trimmed);

    let outgoingPrompt = trimmed;
    if (browserSlashMatch) {
      if (!filesToSend.some((f) => f.id.startsWith("browser-"))) {
        const captured = await captureBrowserTab(false);
        if (!captured) {
          return;
        }
        filesToSend.push(captured);
      }
      outgoingPrompt =
        browserSlashMatch[1]?.trim() ||
        "Summarize the active browser page and highlight key financial, market, or portfolio takeaways.";
    }

    onSend(outgoingPrompt, filesToSend.length > 0 ? filesToSend : undefined);
    inputVal = "";
    attachedFiles = [];
    dismissSlashMenu = false;
    if (textareaEl) {
      textareaEl.style.height = "auto";
    }
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (isSlashCommandActive && matchingSkills.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        selectedSlashIndex = (selectedSlashIndex + 1) % matchingSkills.length;
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        selectedSlashIndex =
          (selectedSlashIndex - 1 + matchingSkills.length) % matchingSkills.length;
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        selectSkill(matchingSkills[selectedSlashIndex]);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        dismissSlashMenu = true;
        return;
      }
    }

    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!disabled) {
        handleSend();
      }
    }
  }
</script>

<div
  role="presentation"
  onmousedown={startThresholdWindowDrag}
  ondragover={(e) => {
    e.preventDefault();
    isDraggingOver = true;
  }}
  ondragenter={(e) => {
    e.preventDefault();
    isDraggingOver = true;
  }}
  ondragleave={(e) => {
    e.preventDefault();
    isDraggingOver = false;
  }}
  ondrop={handleDrop}
  class="relative z-30 w-full transition-colors duration-200 select-none cursor-grab active:cursor-grabbing {isDraggingOver
    ? 'bg-white/[0.08]'
    : 'bg-transparent'}"
>
  {#if isDraggingOver}
    <div
      class="absolute inset-0 z-40 rounded-[28px] bg-[#0d0d0d]/95 border-2 border-dashed border-white/60 backdrop-blur-xl flex flex-col items-center justify-center gap-1.5 text-white pointer-events-none animate-fade-in"
    >
      <UploadCloud class="w-7 h-7 text-white animate-bounce" />
      <span class="text-xs font-bold tracking-tight">Drop files to attach in Spotlight</span>
      <span class="text-[10px] text-zinc-400 font-sans">
        PDFs, Spreadsheets, Audio (.mp3/.wav), Images or Reports
      </span>
    </div>
  {/if}

  {#if attachedFiles.length > 0}
    <div class="px-5 pt-3 pb-0 flex items-center gap-1.5 flex-wrap">
      {#each attachedFiles as file (file.id)}
        <div
          class="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-transparent border border-white/25 text-xs text-white animate-fade-in"
        >
          {#if getFileIconCategory(file.name, file.type) === "pdf"}
            <FileText class="w-3.5 h-3.5 text-white shrink-0" />
          {:else if getFileIconCategory(file.name, file.type) === "spreadsheet"}
            <FileSpreadsheet class="w-3.5 h-3.5 text-white shrink-0" />
          {:else if getFileIconCategory(file.name, file.type) === "image"}
            <FileImage class="w-3.5 h-3.5 text-white shrink-0" />
          {:else if getFileIconCategory(file.name, file.type) === "audio"}
            <FileAudio class="w-3.5 h-3.5 text-white shrink-0" />
          {:else}
            <FileCode class="w-3.5 h-3.5 text-white shrink-0" />
          {/if}
          <span class="font-medium truncate max-w-[140px] text-[11px]">{file.name}</span>
          <span class="text-[10px] text-zinc-400 font-sans">{file.sizeFormatted}</span>
          <button
            type="button"
            onclick={() => removeAttachedFile(file.id)}
            class="text-zinc-400 hover:text-white transition-colors cursor-pointer ml-0.5"
            title="Remove attachment"
          >
            <X class="w-3 h-3" />
          </button>
        </div>
      {/each}
    </div>
  {/if}

  {#if isRecordingMeeting && livePitchAssist && (livePitchAssist.pitch_bullets.length > 0 || livePitchAssist.detected_vetoes.length > 0)}
    <div
      class="mx-4 mt-3 rounded-xl border border-white/[0.1] bg-white/[0.04] px-3 py-2 text-[11px] text-zinc-200 space-y-1"
    >
      <div class="flex items-center justify-between">
        <span class="font-semibold text-white">Live Pitch Assist</span>
        {#if livePitchAssist.detected_tickers.length > 0}
          <span class="font-mono text-[10px] text-zinc-400">
            {livePitchAssist.detected_tickers.join(" · ")}
          </span>
        {/if}
      </div>
      {#each livePitchAssist.detected_vetoes as v}
        <div class="text-[#FF453A] font-medium">{v}</div>
      {/each}
      {#each livePitchAssist.pitch_bullets as b}
        <div class="text-zinc-300">• {b}</div>
      {/each}
    </div>
  {/if}

  <div class="px-5 pt-3.5 pb-2 flex items-center">
    {#if isPreparingModels || isRecordingMeeting || isTranscribingAudio}
      <div class="w-full min-h-[44px] max-h-[140px] overflow-y-auto py-1.5 space-y-1 select-text">
        <div class="flex items-center gap-2 text-[11px] font-medium text-zinc-400">
          <RefreshCw
            class="w-3 h-3 animate-spin {isRecordingMeeting ? 'text-rose-400' : 'text-amber-400'}"
          />
          <span>
            {#if isPreparingModels}
              Downloading Parakeet TDT v3 model...
            {:else if isTranscribingAudio}
              Processing full transcript & diarization...
            {:else if isPeekingLive}
              Transcribing & analyzing live speech...
            {:else}
              Listening to microphone & PC audio...
            {/if}
          </span>
        </div>
        {#if isRecordingMeeting && liveTranscriptPreview}
          <p class="text-[13px] text-zinc-200 leading-relaxed break-words">
            {liveTranscriptPreview}
          </p>
        {/if}
      </div>
    {:else}
      <textarea
        bind:this={textareaEl}
        bind:value={inputVal}
        onkeydown={handleKeyDown}
        oninput={handleInput}
        placeholder={effectivePlaceholder}
        rows={1}
        class="w-full bg-transparent text-[15px] sm:text-[16px] font-normal text-zinc-100 placeholder:text-zinc-400 focus:outline-none cursor-text select-text resize-none overflow-y-auto min-h-[44px] max-h-[140px] py-1.5 leading-relaxed break-words whitespace-pre-wrap"
      ></textarea>
    {/if}
  </div>

  <div class="flex items-center justify-between px-4 pt-1 pb-3">
    <div class="flex items-center gap-2">
      {#if pluginsStore.activeMcpsCount > 0}
        <div
          class="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] bg-transparent border-emerald-500/30 text-emerald-300 select-none"
        >
          <Server class="h-3.5 w-3.5 text-emerald-400" />
          <span class="font-semibold">
            {pluginsStore.activeMcpsCount}
            {pluginsStore.activeMcpsCount === 1 ? "MCP" : "MCPs"}
          </span>
        </div>
      {/if}

      {#if pluginsStore.skills.length > 0}
        <div
          class="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] bg-transparent border-violet-500/30 text-violet-300 select-none"
        >
          <Zap class="h-3.5 w-3.5 text-violet-400" />
          <span class="font-semibold">
            {pluginsStore.activeSkillsCount}
            {pluginsStore.activeSkillsCount === 1 ? "Skill" : "Skills"}
          </span>
        </div>
      {/if}

      {#if tasksStore.activeCount > 0 || tasksStore.isRunningAny}
        <div
          class="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] bg-transparent border-sky-500/30 text-sky-300 select-none"
        >
          <Clock class="h-3.5 w-3.5 text-sky-400" />
          <span class="font-semibold">
            {tasksStore.activeCount}
            {tasksStore.activeCount === 1 ? "Task" : "Tasks"}
          </span>
          {#if tasksStore.isRunningAny}
            <span class="h-1.5 w-1.5 rounded-full bg-amber-400 animate-ping"></span>
          {/if}
        </div>
      {/if}

      {#if updaterStore.status === "available" || updaterStore.status === "downloaded" || updaterStore.status === "downloading"}
        <button
          type="button"
          onclick={() => {
            if (updaterStore.status === "downloaded") {
              updaterStore.relaunch();
            } else if (updaterStore.status === "available") {
              updaterStore.startDownloadAndInstall();
            }
          }}
          title={updaterStore.status === "downloaded"
            ? "Update downloaded! Click to restart"
            : updaterStore.status === "downloading"
              ? `Downloading update (${updaterStore.downloadProgress}%)...`
              : `New version v${updaterStore.availableVersion} available! Click to update`}
          class="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-all cursor-pointer text-[11px] bg-transparent border-white/40 text-white animate-pulse"
        >
          {#if updaterStore.status === "downloading"}
            <RefreshCw class="h-3.5 w-3.5 text-white animate-spin" />
            <span class="font-semibold">{updaterStore.downloadProgress}%</span>
          {:else if updaterStore.status === "downloaded"}
            <CheckCircle2 class="h-3.5 w-3.5 text-white" />
            <span class="font-semibold">Restart</span>
          {:else}
            <ArrowDownCircle class="h-3.5 w-3.5 text-white" />
            <span class="font-semibold">Download v{updaterStore.availableVersion}</span>
          {/if}
        </button>
      {/if}
    </div>

    <div class="flex items-center gap-2">
      <div
        class="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] select-none bg-transparent {aiStore.isConfigured
          ? 'border-amber-500/30 text-amber-300'
          : 'border-rose-500/40 text-rose-300 animate-pulse'}"
      >
        <Bot class="w-3.5 h-3.5 {aiStore.isConfigured ? 'text-amber-400' : 'text-rose-400'}" />
        <span class="font-semibold">{aiStore.currentModelInfo?.name || aiStore.model}</span>
      </div>

      <button
        type="button"
        onclick={toggleMeetingCapture}
        disabled={isTranscribingAudio || isPreparingModels}
        title={isPreparingModels
          ? "Downloading Parakeet TDT v3 model..."
          : isTranscribingAudio
            ? "Finalizing real-time transcript..."
            : isRecordingMeeting
              ? "Streaming speech in real-time... Click to finish or pause speaking"
              : "Start real-time voice streaming (microphone)"}
        class="flex h-8 items-center gap-1.5 px-2.5 rounded-lg transition-all cursor-pointer relative disabled:opacity-60 {isRecordingMeeting
          ? 'bg-transparent text-rose-300 border border-rose-500/50 animate-pulse'
          : isTranscribingAudio || isPreparingModels
            ? 'bg-transparent text-amber-300 border border-amber-500/30'
            : 'text-zinc-400 hover:text-white hover:bg-white/[0.08]'}"
      >
        {#if isPreparingModels}
          <RefreshCw class="w-3.5 h-3.5 text-amber-400 animate-spin" />
          <span class="text-[11px] font-semibold text-amber-300 hidden sm:inline">
            Downloading...
          </span>
        {:else if isTranscribingAudio}
          <RefreshCw class="w-3.5 h-3.5 text-amber-400 animate-spin" />
          <span class="text-[11px] font-semibold text-amber-300 hidden sm:inline">
            Processing...
          </span>
        {:else if isRecordingMeeting}
          <span class="relative flex h-2 w-2">
            <span
              class="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"
            ></span>
            <span class="relative inline-flex rounded-full h-2 w-2 bg-rose-500"></span>
          </span>
          <MicOff class="w-4 h-4 text-rose-400" />
          <span class="text-[11px] font-semibold text-rose-200 hidden sm:inline">
            Live ({recordingSeconds}s)
          </span>
        {:else}
          <Mic class="w-4 h-4" />
        {/if}
      </button>

      <button
        type="button"
        onclick={() => onOpenSettings("ai")}
        disabled={isRecordingMeeting || isPreparingModels || isTranscribingAudio}
        title="Open Settings (AI Providers, Models, MCPs, Skills)"
        class="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08] transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
      >
        <Settings class="w-4 h-4" />
      </button>

      {#if isGenerating && !inputVal.trim() && attachedFiles.length === 0}
        <button
          type="button"
          onclick={onStop}
          title="Stop execution"
          class="flex h-9 w-9 items-center justify-center rounded-full bg-white text-black shadow-[0_2px_8px_rgba(0,0,0,0.25)] transition-all hover:bg-zinc-200 active:scale-95 cursor-pointer"
        >
          <Square class="h-3.5 w-3.5 fill-current" />
        </button>
      {:else}
        <button
          type="button"
          onclick={handleSend}
          disabled={(!inputVal.trim() && attachedFiles.length === 0) ||
            disabled ||
            isRecordingMeeting ||
            isPreparingModels ||
            isTranscribingAudio}
          title={isRecordingMeeting
            ? "Stop live recording first"
            : isGenerating
              ? "Add to queue"
              : "Send message"}
          class="flex h-9 w-9 items-center justify-center rounded-full bg-white text-black shadow-[0_2px_8px_rgba(0,0,0,0.25)] transition-all hover:bg-zinc-200 active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-white disabled:active:scale-100 cursor-pointer"
        >
          <ArrowUp class="h-4 w-4 stroke-[2.6]" />
        </button>
      {/if}
    </div>
  </div>

  {#if isSlashCommandActive && matchingSkills.length > 0 && !isRecordingMeeting && !isPreparingModels && !isTranscribingAudio}
    <div
      transition:fly={{ y: -6, duration: 160, easing: cubicOut }}
      class="absolute left-3 right-3 top-[102%] z-50 rounded-2xl border border-white/[0.14] bg-[#121212]/98 p-2.5 shadow-[0_16px_40px_rgba(0,0,0,0.85)] backdrop-blur-2xl space-y-1.5 text-xs select-none"
    >
      <div
        class="flex items-center justify-between px-2 py-1 border-b border-white/[0.08] text-[11px] text-zinc-400"
      >
        <span class="flex items-center gap-1.5 text-white font-semibold">
          <Zap class="w-3.5 h-3.5 text-white" />
          Commands & Skills ({matchingSkills.length})
        </span>
        <span class="text-[10px] text-zinc-500 font-sans"> ↑↓ Navigate • ↵ or Tab to select </span>
      </div>

      <div class="max-h-64 overflow-y-auto space-y-1 p-1">
        {#each matchingSkills as skill, idx}
          {@const slug = getSkillSlug(skill)}
          {@const isInstant = INSTANT_VIEW_SLUGS.has(slug.toLowerCase())}
          {@const mcpBadge = getMcpAccessBadge(skill.mcpDependency)}
          <div
            role="button"
            tabindex="0"
            onclick={() => selectSkill(skill)}
            onmouseenter={() => (selectedSlashIndex = idx)}
            onkeydown={(e) => {
              if (e.key === "Enter" || e.key === " ") selectSkill(skill);
            }}
            class="flex items-start justify-between p-2.5 rounded-xl transition-all cursor-pointer {selectedSlashIndex ===
            idx
              ? 'bg-white/[0.06] border border-white/40 text-white shadow-sm'
              : 'hover:bg-white/[0.05] border border-transparent text-zinc-300'}"
          >
            <div class="space-y-1 min-w-0 flex-1">
              <div class="flex items-center gap-2 flex-wrap">
                <span
                  class="px-2 py-0.5 rounded-md text-[11px] font-bold {selectedSlashIndex === idx
                    ? 'bg-white text-[#0d0d0d] shadow-sm'
                    : 'bg-transparent border border-white/25 text-white'}"
                >
                  /{slug}
                </span>
                <span class="font-semibold text-xs text-zinc-100 truncate">{skill.name}</span>
                <span
                  class="text-[9px] px-1.5 py-0.5 rounded border {isInstant
                    ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                    : 'bg-violet-500/10 text-violet-300 border-violet-500/30'}"
                >
                  {isInstant ? "Instant View" : "AI Skill"}
                </span>
              </div>
              <p class="text-[11px] text-zinc-400 font-sans leading-snug line-clamp-2 pl-0.5">
                {skill.description}
              </p>
              <div class="flex items-center gap-1.5 pl-0.5 pt-0.5 text-[10px]">
                <span
                  class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border {mcpBadge.isLocal
                    ? 'bg-white/[0.03] text-zinc-400 border-white/[0.08]'
                    : mcpBadge.connected
                      ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
                      : 'bg-amber-500/10 text-amber-300 border-amber-500/25'}"
                  title={mcpBadge.isLocal
                    ? "Runs locally without external MCP"
                    : mcpBadge.connected
                      ? "Required MCP is active"
                      : "Required MCP is inactive or not connected"}
                >
                  <Server class="w-2.5 h-2.5 shrink-0" />
                  <span>{mcpBadge.label}</span>
                  {#if !mcpBadge.isLocal}
                    <span class="text-[9px] opacity-80">
                      • {mcpBadge.connected ? "Active" : "Offline"}
                    </span>
                  {/if}
                </span>
              </div>
            </div>
            {#if selectedSlashIndex === idx}
              <span class="text-[10px] text-white/70 font-sans self-center pl-2 shrink-0">
                ↵ Select
              </span>
            {/if}
          </div>
        {/each}
      </div>
    </div>
  {/if}
</div>
