<script lang="ts">
  import { onMount } from "svelte";
  import { invoke } from "@tauri-apps/api/core";
  import { CheckCircle2, ChevronDown, ExternalLink, RefreshCw, Eye, EyeOff } from "@lucide/svelte";
  import AiProviderIcon from "./AiProviderIcon.svelte";
  import { aiStore } from "$lib/services/aiProviderState.svelte";
  import type { AIProvider } from "$lib/types/domain/ai";
  import { toastStore } from "$lib/services/toastService.svelte";
  import { t } from "$lib/i18n";

  type ProviderMeta = {
    id: AIProvider;
    name: string;
    subtitle: string;
    keyUrl: string;
    keyLinkLabel: string;
    keyPlaceholder: string;
  };

  const PROVIDERS: ProviderMeta[] = [
    {
      id: "gemini",
      name: "Gemini",
      subtitle: "Google AI",
      keyUrl: "https://aistudio.google.com/app/apikey",
      keyLinkLabel: "Google AI Studio",
      keyPlaceholder: "AIzaSy...",
    },
    {
      id: "openai",
      name: "OpenAI",
      subtitle: "GPT Models",
      keyUrl: "https://platform.openai.com/api-keys",
      keyLinkLabel: "OpenAI Platform",
      keyPlaceholder: "sk-proj-...",
    },
    {
      id: "anthropic",
      name: "Anthropic",
      subtitle: "Claude",
      keyUrl: "https://console.anthropic.com/settings/keys",
      keyLinkLabel: "Anthropic Console",
      keyPlaceholder: "sk-ant-...",
    },
    {
      id: "bedrock",
      name: "AWS Bedrock",
      subtitle: "IAM / SigV4",
      keyUrl: "https://console.aws.amazon.com/bedrock/",
      keyLinkLabel: "AWS Console",
      keyPlaceholder: "",
    },
    {
      id: "ollama",
      name: "Ollama",
      subtitle: "Local Models",
      keyUrl: "https://ollama.com/library",
      keyLinkLabel: "Ollama Library",
      keyPlaceholder: "http://localhost:11434",
    },
  ];

  const AWS_REGIONS = [
    { id: "us-east-1", name: "US East (N. Virginia) — us-east-1" },
    { id: "us-west-2", name: "US West (Oregon) — us-west-2" },
    { id: "sa-east-1", name: "South America (São Paulo) — sa-east-1" },
    { id: "eu-central-1", name: "Europe (Frankfurt) — eu-central-1" },
    { id: "eu-west-1", name: "Europe (Ireland) — eu-west-1" },
    { id: "ap-southeast-1", name: "Asia Pacific (Singapore) — ap-southeast-1" },
    { id: "ap-northeast-1", name: "Asia Pacific (Tokyo) — ap-northeast-1" },
  ];

  const ENFORCEMENT_OPTIONS = [
    {
      id: "low" as const,
      label: t("settings.ai.enforcementLow"),
      hint: t("settings.ai.enforcementLowDesc"),
    },
    {
      id: "medium" as const,
      label: t("settings.ai.enforcementMedium"),
      hint: t("settings.ai.enforcementMediumDesc"),
    },
    {
      id: "high" as const,
      label: t("settings.ai.enforcementHigh"),
      hint: t("settings.ai.enforcementHighDesc"),
    },
  ];

  let isTestingAi = $state(false);
  let showApiKey = $state(false);
  let showBedrockSecret = $state(false);

  let localBedrockAccessKey = $state(aiStore.bedrockAccessKeyId);
  let localBedrockSecretKey = $state(aiStore.bedrockSecretAccessKey);
  let localBedrockRegion = $state(aiStore.bedrockRegion || "us-east-1");
  let localBedrockSessionToken = $state(aiStore.bedrockSessionToken);
  let localOllamaUrl = $state(aiStore.ollamaBaseUrl);

  $effect(() => {
    if (!localBedrockAccessKey && aiStore.bedrockAccessKeyId) {
      localBedrockAccessKey = aiStore.bedrockAccessKeyId;
    }
    if (!localBedrockSecretKey && aiStore.bedrockSecretAccessKey) {
      localBedrockSecretKey = aiStore.bedrockSecretAccessKey;
    }
    if (!localBedrockSessionToken && aiStore.bedrockSessionToken) {
      localBedrockSessionToken = aiStore.bedrockSessionToken;
    }
    if (!localOllamaUrl && aiStore.ollamaBaseUrl) {
      localOllamaUrl = aiStore.ollamaBaseUrl;
    }
  });

  const activeProviderMeta = $derived(
    PROVIDERS.find((p) => p.id === aiStore.provider) ?? PROVIDERS[0]
  );

  const activeEnforcementHint = $derived(
    ENFORCEMENT_OPTIONS.find((o) => o.id === aiStore.enforcementLevel)?.hint ?? ""
  );

  onMount(() => {
    if (aiStore.isConfigured) {
      aiStore.fetchLiveModels();
    }
  });

  function selectProvider(id: AIProvider) {
    showApiKey = false;
    showBedrockSecret = false;
    aiStore.setProvider(id);
  }

  function syncBedrockInputs() {
    aiStore.setBedrockCredentials(
      localBedrockAccessKey,
      localBedrockSecretKey,
      localBedrockRegion,
      localBedrockSessionToken
    );
  }

  const canTestConnection = $derived.by(() => {
    if (aiStore.provider === "bedrock") {
      return !!localBedrockAccessKey.trim() && !!localBedrockSecretKey.trim();
    }
    if (aiStore.provider === "ollama") {
      return !!localOllamaUrl.trim();
    }
    return aiStore.isConfigured;
  });

  function syncOllamaInput() {
    aiStore.setOllamaBaseUrl(localOllamaUrl);
  }

  async function handleFetchLiveModels() {
    if (aiStore.provider === "bedrock") {
      syncBedrockInputs();
    } else if (aiStore.provider === "ollama") {
      syncOllamaInput();
    }
    if (!aiStore.isConfigured) {
      toastStore.warning(
        t("toasts.keyMissingTitle"),
        aiStore.provider === "bedrock"
          ? "Enter your AWS Access Key ID and Secret Access Key."
          : t("toasts.keyMissingDesc")
      );
      return;
    }
    const models = await aiStore.fetchLiveModels();
    toastStore.info(
      t("settings.ai.refreshModels"),
      t("settings.ai.modelsRefreshed", {
        count: models.length,
        provider: aiStore.provider.toUpperCase(),
      })
    );
  }

  async function testAiKey() {
    if (aiStore.provider === "bedrock") {
      syncBedrockInputs();
    } else if (aiStore.provider === "ollama") {
      syncOllamaInput();
    }
    if (!aiStore.isConfigured) {
      toastStore.warning(
        t("toasts.keyMissingTitle"),
        aiStore.provider === "bedrock"
          ? "Enter your AWS Access Key ID and Secret Access Key."
          : t("toasts.keyMissingDesc")
      );
      return;
    }

    isTestingAi = true;
    try {
      const msg = await invoke<string>("test_ai_connection", {
        provider: aiStore.provider,
        apiKey: aiStore.apiKey.trim(),
        model: aiStore.model,
      });
      aiStore.setValidated(aiStore.provider, true);
      await aiStore.fetchLiveModels(aiStore.provider);
      aiStore.save();
      toastStore.success(
        t("toasts.authSuccessTitle"),
        msg || t("toasts.authSuccessDesc", { provider: aiStore.provider.toUpperCase() })
      );
    } catch (err: unknown) {
      aiStore.setValidated(aiStore.provider, false);
      toastStore.error(
        t("toasts.authErrorTitle"),
        err instanceof Error ? err.message : String(err || "Authentication failed")
      );
    } finally {
      isTestingAi = false;
    }
  }

  function saveAiSettings() {
    if (aiStore.provider === "bedrock") {
      syncBedrockInputs();
    } else if (aiStore.provider === "ollama") {
      syncOllamaInput();
    }
    aiStore.save();
    toastStore.success(
      t("toasts.configSavedTitle"),
      t("toasts.configSavedDesc", { provider: aiStore.provider.toUpperCase() })
    );
  }
</script>

<div class="flex gap-5 items-start">
  <!-- Left Sidebar: Providers -->
  <aside class="w-44 shrink-0 rounded-xl bg-[#18181a] border border-white/[0.06] p-1.5 space-y-1">
    {#each PROVIDERS as item (item.id)}
      {@const selected = aiStore.provider === item.id}
      {@const configured = aiStore.isProviderConfigured(item.id)}
      {@const validated = aiStore.isProviderValidated(item.id)}
      <button
        type="button"
        onclick={() => selectProvider(item.id)}
        class="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer {selected
          ? 'bg-[#2c2c2e] text-white shadow-sm'
          : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]'}"
      >
        <div class="flex items-center gap-2.5 min-w-0">
          <div
            class="w-6 h-6 rounded-md bg-white/[0.05] flex items-center justify-center shrink-0 {selected
              ? 'text-zinc-100'
              : 'text-zinc-400'}"
          >
            <AiProviderIcon provider={item.id} class="w-3.5 h-3.5" />
          </div>
          <div class="min-w-0">
            <div class="text-xs font-medium truncate">{item.name}</div>
            <div class="text-[10px] text-zinc-500 truncate">
              {#if validated}
                Connected
              {:else if configured}
                {t("settings.ai.configured")}
              {:else}
                {item.subtitle}
              {/if}
            </div>
          </div>
        </div>

        {#if configured}
          <span
            class="w-1.5 h-1.5 rounded-full shrink-0 {validated
              ? 'bg-emerald-400'
              : 'bg-amber-400'}"
          ></span>
        {/if}
      </button>
    {/each}
  </aside>

  <!-- Right Detail Pane -->
  <div class="flex-1 min-w-0 space-y-4">
    <!-- Header -->
    <div class="flex items-center justify-between">
      <div class="flex items-center gap-2.5">
        <div
          class="w-8 h-8 rounded-lg bg-white/[0.05] border border-white/[0.1] flex items-center justify-center text-zinc-200"
        >
          <AiProviderIcon provider={activeProviderMeta.id} class="w-4 h-4" />
        </div>
        <div>
          <div class="flex items-center gap-2">
            <h3 class="text-sm font-semibold text-white">{activeProviderMeta.name}</h3>
            {#if aiStore.isValidated}
              <span
                class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] bg-emerald-500/15 text-emerald-300 border border-emerald-500/25"
              >
                <CheckCircle2 class="w-2.5 h-2.5" /> Connected
              </span>
            {:else if aiStore.isConfigured}
              <span
                class="px-1.5 py-0.5 rounded-full text-[10px] bg-amber-500/15 text-amber-300 border border-amber-500/25"
              >
                {t("settings.ai.unverified")}
              </span>
            {/if}
          </div>
          <p class="text-[11px] text-zinc-500">{activeProviderMeta.subtitle}</p>
        </div>
      </div>

      <a
        href={activeProviderMeta.keyUrl}
        target="_blank"
        class="text-[11px] text-zinc-400 hover:text-zinc-200 flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] transition-colors"
      >
        <span>{activeProviderMeta.keyLinkLabel}</span>
        <ExternalLink class="w-2.5 h-2.5" />
      </a>
    </div>

    <!-- Credentials Card -->
    <div class="rounded-xl bg-[#1c1c1e] border border-white/[0.08] p-4 space-y-3">
      <div class="text-[11px] font-medium text-zinc-400 uppercase tracking-wider">Credentials</div>

      {#if aiStore.provider === "bedrock"}
        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1">
            <label for="bedrock-access-key" class="text-[11px] text-zinc-400">
              Access Key ID
            </label>
            <input
              id="bedrock-access-key"
              type="text"
              bind:value={localBedrockAccessKey}
              onblur={syncBedrockInputs}
              placeholder="AKIA..."
              class="w-full rounded-lg bg-[#121214] border border-white/[0.1] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-white/30 font-mono"
            />
          </div>

          <div class="space-y-1">
            <label for="bedrock-secret-key" class="text-[11px] text-zinc-400">
              Secret Access Key
            </label>
            <div class="relative">
              <input
                id="bedrock-secret-key"
                type={showBedrockSecret ? "text" : "password"}
                bind:value={localBedrockSecretKey}
                onblur={syncBedrockInputs}
                placeholder="Required"
                class="w-full rounded-lg bg-[#121214] border border-white/[0.1] pl-3 pr-8 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-white/30 font-mono"
              />
              <button
                type="button"
                onclick={() => (showBedrockSecret = !showBedrockSecret)}
                class="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 cursor-pointer"
                tabindex={-1}
              >
                {#if showBedrockSecret}
                  <EyeOff class="w-3.5 h-3.5" />
                {:else}
                  <Eye class="w-3.5 h-3.5" />
                {/if}
              </button>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1">
            <label for="bedrock-region" class="text-[11px] text-zinc-400"> AWS Region </label>
            <div class="relative">
              <select
                id="bedrock-region"
                bind:value={localBedrockRegion}
                onchange={syncBedrockInputs}
                class="w-full appearance-none rounded-lg bg-[#121214] border border-white/[0.1] pl-3 pr-8 py-2 text-xs text-zinc-100 focus:outline-none focus:border-white/30 cursor-pointer"
              >
                {#each AWS_REGIONS as reg (reg.id)}
                  <option value={reg.id} class="bg-[#1c1c1e] text-zinc-100">
                    {reg.name}
                  </option>
                {/each}
              </select>
              <ChevronDown
                class="w-3.5 h-3.5 text-zinc-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
              />
            </div>
          </div>

          <div class="space-y-1">
            <label for="bedrock-session-token" class="text-[11px] text-zinc-400">
              Session Token <span class="text-zinc-600">(Optional)</span>
            </label>
            <input
              id="bedrock-session-token"
              type="password"
              bind:value={localBedrockSessionToken}
              onblur={syncBedrockInputs}
              placeholder="STS temporary token"
              class="w-full rounded-lg bg-[#121214] border border-white/[0.1] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-white/30 font-mono"
            />
          </div>
        </div>
      {:else if aiStore.provider === "ollama"}
        <div class="space-y-1.5">
          <label for="ollama-url" class="text-[11px] text-zinc-400"> Server URL </label>
          <input
            id="ollama-url"
            type="url"
            bind:value={localOllamaUrl}
            oninput={syncOllamaInput}
            placeholder="http://localhost:11434"
            class="w-full rounded-lg bg-[#121214] border border-white/[0.1] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-white/30 font-mono"
          />
          <p class="text-[11px] text-zinc-500">
            Connects to your local Ollama instance. Click Test Connection to load installed models.
          </p>
        </div>
      {:else}
        <div class="space-y-1.5">
          <label for="ai-key" class="text-[11px] text-zinc-400"> API Key </label>
          <div class="relative">
            <input
              id="ai-key"
              type={showApiKey ? "text" : "password"}
              value={aiStore.apiKey}
              oninput={(e) => aiStore.setApiKey((e.target as HTMLInputElement).value)}
              placeholder={activeProviderMeta.keyPlaceholder}
              class="w-full rounded-lg bg-[#121214] border border-white/[0.1] pl-3 pr-9 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-white/30 font-mono"
            />
            <button
              type="button"
              onclick={() => (showApiKey = !showApiKey)}
              class="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 cursor-pointer"
              tabindex={-1}
            >
              {#if showApiKey}
                <EyeOff class="w-3.5 h-3.5" />
              {:else}
                <Eye class="w-3.5 h-3.5" />
              {/if}
            </button>
          </div>
        </div>
      {/if}
    </div>

    {#if aiStore.isValidated}
      <!-- Model & Reasoning Card (only shown once connected) -->
      <div class="rounded-xl bg-[#1c1c1e] border border-white/[0.08] p-4 space-y-4">
        <div class="space-y-1.5">
          <div class="flex items-center justify-between">
            <label
              for="ai-model"
              class="text-[11px] font-medium text-zinc-400 uppercase tracking-wider"
            >
              {t("settings.ai.modelLabel")}
            </label>
            <button
              type="button"
              onclick={handleFetchLiveModels}
              disabled={aiStore.isFetchingModels || !aiStore.isConfigured}
              class="flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300 disabled:opacity-35 cursor-pointer"
            >
              <RefreshCw class="w-2.5 h-2.5 {aiStore.isFetchingModels ? 'animate-spin' : ''}" />
              <span>
                {aiStore.isFetchingModels
                  ? t("settings.ai.refreshingModels")
                  : t("settings.ai.refreshModels")}
              </span>
            </button>
          </div>

          <div class="relative">
            <select
              id="ai-model"
              value={aiStore.model}
              onchange={(e) => aiStore.setModel((e.target as HTMLSelectElement).value)}
              class="w-full appearance-none rounded-lg bg-[#121214] border border-white/[0.1] pl-3 pr-8 py-2 text-xs text-zinc-100 focus:outline-none focus:border-white/30 cursor-pointer"
            >
              {#each aiStore.availableModelOptions as opt (opt.id)}
                <option value={opt.id} class="bg-[#1c1c1e] text-zinc-100">
                  {opt.name}
                </option>
              {/each}
            </select>
            <ChevronDown
              class="w-3.5 h-3.5 text-zinc-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
            />
          </div>

          {#if aiStore.currentModelInfo?.description}
            <p class="text-[11px] text-zinc-500">
              {aiStore.currentModelInfo.description}
            </p>
          {/if}
        </div>

        <div class="space-y-1.5 pt-2 border-t border-white/[0.06]">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-medium text-zinc-400 uppercase tracking-wider">
              {t("settings.ai.enforcementLabel")}
            </span>
            <span class="text-[11px] text-zinc-500">
              {activeEnforcementHint}
            </span>
          </div>

          <div
            class="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#121214] border border-white/[0.06]"
          >
            {#each ENFORCEMENT_OPTIONS as opt (opt.id)}
              <button
                type="button"
                onclick={() => aiStore.setEnforcementLevel(opt.id)}
                class="py-1.5 px-2.5 rounded-md text-xs font-medium transition-all cursor-pointer {aiStore.enforcementLevel ===
                opt.id
                  ? 'bg-[#2c2c2e] text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'}"
              >
                {opt.label}
              </button>
            {/each}
          </div>
        </div>
      </div>
    {/if}

    <!-- Footer Actions -->
    <div class="flex items-center justify-end gap-2">
      <button
        type="button"
        onclick={testAiKey}
        disabled={isTestingAi || !canTestConnection}
        class="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 {aiStore.isValidated
          ? 'bg-[#2c2c2e] hover:bg-[#3a3a3c] text-zinc-200'
          : 'bg-white text-black font-semibold hover:bg-zinc-200'}"
      >
        <RefreshCw class="w-3 h-3 {isTestingAi ? 'animate-spin' : ''}" />
        <span>{isTestingAi ? t("settings.ai.testing") : t("settings.ai.testConnection")}</span>
      </button>

      {#if aiStore.isValidated}
        <button
          type="button"
          onclick={saveAiSettings}
          class="px-4 py-2 rounded-lg bg-white text-black font-semibold text-xs transition-colors hover:bg-zinc-200 cursor-pointer"
        >
          {t("settings.ai.saveSettings")}
        </button>
      {/if}
    </div>
  </div>
</div>
