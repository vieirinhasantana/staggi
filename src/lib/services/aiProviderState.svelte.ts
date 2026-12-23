import { invoke } from "@tauri-apps/api/core";
import type { AIProvider, EnforcementLevel, AIModelOption } from "$lib/types/domain/ai";
import { saveSecret, loadAndMigrateSecrets } from "./secureStorage";

export interface AIModelPayload {
  id: string;
  name: string;
  description?: string;
}

export const AI_MODELS: Record<AIProvider, AIModelOption[]> = {
  gemini: [
    {
      id: "gemini-2.0-flash",
      name: "Gemini 2.0 Flash",
      provider: "gemini"
    },
    {
      id: "gemini-1.5-pro",
      name: "Gemini 1.5 Pro",
      provider: "gemini"
    }
  ],
  openai: [
    {
      id: "gpt-4o",
      name: "GPT-4o",
      provider: "openai"
    },
    {
      id: "gpt-4o-mini",
      name: "GPT-4o Mini",
      provider: "openai"
    }
  ],
  anthropic: [
    {
      id: "claude-3-7-sonnet-latest",
      name: "Claude 3.7 Sonnet",
      provider: "anthropic"
    }
  ],
  bedrock: [
    {
      id: "us.anthropic.claude-3-5-sonnet-20241022-v2:0",
      name: "Claude 3.5 Sonnet v2 (Inference Profile)",
      provider: "bedrock",
      description: "Anthropic Claude 3.5 Sonnet v2 via Bedrock US Profile"
    },
    {
      id: "us.anthropic.claude-3-5-haiku-20241022-v1:0",
      name: "Claude 3.5 Haiku (Inference Profile)",
      provider: "bedrock",
      description: "High-speed, cost-effective reasoning via US Profile"
    },
    {
      id: "us.anthropic.claude-3-7-sonnet-20250219-v1:0",
      name: "Claude 3.7 Sonnet (Inference Profile)",
      provider: "bedrock",
      description: "Anthropic Claude 3.7 Hybrid Reasoning via US Profile"
    },
    {
      id: "us.meta.llama3-3-70b-instruct-v1:0",
      name: "Llama 3.3 70B (Inference Profile)",
      provider: "bedrock",
      description: "Meta Llama 3.3 70B via Bedrock US Profile"
    },
    {
      id: "us.amazon.nova-pro-v1:0",
      name: "Amazon Nova Pro (Inference Profile)",
      provider: "bedrock",
      description: "High-capability multimodal model by AWS"
    },
    {
      id: "us.amazon.nova-lite-v1:0",
      name: "Amazon Nova Lite (Inference Profile)",
      provider: "bedrock",
      description: "Fast, ultra-affordable multimodal model by AWS"
    }
  ],
  ollama: [
    {
      id: "llama3.2",
      name: "Llama 3.2",
      provider: "ollama",
      description: "Default local Meta Llama 3.2 model"
    },
    {
      id: "qwen2.5:14b",
      name: "Qwen 2.5 (14B)",
      provider: "ollama",
      description: "Strong local reasoning & multilingual model"
    },
    {
      id: "deepseek-r1:8b",
      name: "DeepSeek R1 (8B)",
      provider: "ollama",
      description: "Local reasoning model"
    }
  ]
};

export const TOOL_SUPPORTED_MODELS = AI_MODELS;

const PROVIDER_STORAGE = "staggi_ai_provider";
const GEMINI_KEY_STORAGE = "staggi_gemini_api_key";
const OPENAI_KEY_STORAGE = "staggi_openai_api_key";
const ANTHROPIC_KEY_STORAGE = "staggi_anthropic_api_key";
const OLLAMA_URL_STORAGE = "staggi_ollama_base_url";

const BEDROCK_ACCESS_KEY_STORAGE = "staggi_bedrock_access_key";
const BEDROCK_SECRET_KEY_STORAGE = "staggi_bedrock_secret_key";
const BEDROCK_REGION_STORAGE = "staggi_bedrock_region";
const BEDROCK_SESSION_TOKEN_STORAGE = "staggi_bedrock_session_token";

const GEMINI_MODEL_STORAGE = "staggi_gemini_model";
const OPENAI_MODEL_STORAGE = "staggi_openai_model";
const ANTHROPIC_MODEL_STORAGE = "staggi_anthropic_model";
const BEDROCK_MODEL_STORAGE = "staggi_bedrock_model";
const OLLAMA_MODEL_STORAGE = "staggi_ollama_model";
const ENFORCEMENT_STORAGE = "staggi_enforcement_level";

const GEMINI_VALIDATED_STORAGE = "staggi_gemini_validated";
const OPENAI_VALIDATED_STORAGE = "staggi_openai_validated";
const ANTHROPIC_VALIDATED_STORAGE = "staggi_anthropic_validated";
const BEDROCK_VALIDATED_STORAGE = "staggi_bedrock_validated";
const OLLAMA_VALIDATED_STORAGE = "staggi_ollama_validated";

const DYNAMIC_MODELS_STORAGE_PREFIX = "staggi_dynamic_models_";

function getStorage(key: string, fallback: string = ""): string {
  if (typeof window === "undefined") return fallback;
  return localStorage.getItem(key) || fallback;
}

function setStorage(key: string, value: string) {
  if (typeof window === "undefined") return;
  localStorage.setItem(key, value);
}

function loadCachedModels(provider: AIProvider): AIModelOption[] {
  if (typeof window === "undefined") return AI_MODELS[provider] || [];
  try {
    const raw = localStorage.getItem(`${DYNAMIC_MODELS_STORAGE_PREFIX}${provider}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Fallback to static
  }
  return AI_MODELS[provider] || [];
}

export class AIProviderStore {
  provider = $state<AIProvider>(
    (getStorage(PROVIDER_STORAGE, "gemini") as AIProvider) || "gemini"
  );

  geminiApiKey = $state<string>(getStorage(GEMINI_KEY_STORAGE, ""));
  openaiApiKey = $state<string>(getStorage(OPENAI_KEY_STORAGE, ""));
  anthropicApiKey = $state<string>(getStorage(ANTHROPIC_KEY_STORAGE, ""));
  ollamaBaseUrl = $state<string>(getStorage(OLLAMA_URL_STORAGE, ""));

  // Amazon Bedrock AWS Credentials
  bedrockAccessKeyId = $state<string>(getStorage(BEDROCK_ACCESS_KEY_STORAGE, ""));
  bedrockSecretAccessKey = $state<string>(getStorage(BEDROCK_SECRET_KEY_STORAGE, ""));
  bedrockRegion = $state<string>(getStorage(BEDROCK_REGION_STORAGE, "us-east-1"));
  bedrockSessionToken = $state<string>(getStorage(BEDROCK_SESSION_TOKEN_STORAGE, ""));

  geminiModel = $state<string>(getStorage(GEMINI_MODEL_STORAGE, "gemini-2.0-flash"));
  openaiModel = $state<string>(getStorage(OPENAI_MODEL_STORAGE, "gpt-4o"));
  anthropicModel = $state<string>(getStorage(ANTHROPIC_MODEL_STORAGE, "claude-3-7-sonnet-latest"));
  bedrockModel = $state<string>(getStorage(BEDROCK_MODEL_STORAGE, "us.anthropic.claude-3-5-sonnet-20241022-v2:0"));
  ollamaModel = $state<string>(getStorage(OLLAMA_MODEL_STORAGE, "llama3.2"));

  enforcementLevel = $state<EnforcementLevel>(
    (getStorage(ENFORCEMENT_STORAGE, "medium") as EnforcementLevel) || "medium"
  );

  geminiValidated = $state<boolean>(
    getStorage(GEMINI_VALIDATED_STORAGE, "false") === "true" || !!getStorage(GEMINI_KEY_STORAGE, "")
  );
  openaiValidated = $state<boolean>(
    getStorage(OPENAI_VALIDATED_STORAGE, "false") === "true" || !!getStorage(OPENAI_KEY_STORAGE, "")
  );
  anthropicValidated = $state<boolean>(
    getStorage(ANTHROPIC_VALIDATED_STORAGE, "false") === "true" || !!getStorage(ANTHROPIC_KEY_STORAGE, "")
  );
  bedrockValidated = $state<boolean>(
    getStorage(BEDROCK_VALIDATED_STORAGE, "false") === "true"
  );
  ollamaValidated = $state<boolean>(
    getStorage(OLLAMA_VALIDATED_STORAGE, "false") === "true"
  );

  constructor() {
    if (typeof window !== "undefined") {
      this.hydrateSecretsFromKeyring();
    }
  }

  private async hydrateSecretsFromKeyring() {
    const secrets = await loadAndMigrateSecrets([
      GEMINI_KEY_STORAGE,
      OPENAI_KEY_STORAGE,
      ANTHROPIC_KEY_STORAGE,
      BEDROCK_ACCESS_KEY_STORAGE,
      BEDROCK_SECRET_KEY_STORAGE,
      BEDROCK_SESSION_TOKEN_STORAGE,
    ]);
    if (secrets[GEMINI_KEY_STORAGE]) this.geminiApiKey = secrets[GEMINI_KEY_STORAGE];
    if (secrets[OPENAI_KEY_STORAGE]) this.openaiApiKey = secrets[OPENAI_KEY_STORAGE];
    if (secrets[ANTHROPIC_KEY_STORAGE]) this.anthropicApiKey = secrets[ANTHROPIC_KEY_STORAGE];
    if (secrets[BEDROCK_ACCESS_KEY_STORAGE]) this.bedrockAccessKeyId = secrets[BEDROCK_ACCESS_KEY_STORAGE];
    if (secrets[BEDROCK_SECRET_KEY_STORAGE]) this.bedrockSecretAccessKey = secrets[BEDROCK_SECRET_KEY_STORAGE];
    if (secrets[BEDROCK_SESSION_TOKEN_STORAGE]) this.bedrockSessionToken = secrets[BEDROCK_SESSION_TOKEN_STORAGE];
  }

  discoveredModels = $state<Record<AIProvider, AIModelOption[]>>({
    gemini: loadCachedModels("gemini"),
    openai: loadCachedModels("openai"),
    anthropic: loadCachedModels("anthropic"),
    bedrock: loadCachedModels("bedrock"),
    ollama: loadCachedModels("ollama"),
  });

  isFetchingModels = $state<boolean>(false);

  packedBedrockCredentials = $derived.by(() => {
    if (!this.bedrockAccessKeyId.trim() || !this.bedrockSecretAccessKey.trim()) return "";
    return JSON.stringify({
      accessKeyId: this.bedrockAccessKeyId.trim(),
      secretAccessKey: this.bedrockSecretAccessKey.trim(),
      region: this.bedrockRegion.trim() || "us-east-1",
      sessionToken: this.bedrockSessionToken.trim() || undefined,
    });
  });

  apiKey = $derived.by(() => {
    switch (this.provider) {
      case "openai": return this.openaiApiKey;
      case "anthropic": return this.anthropicApiKey;
      case "bedrock": return this.packedBedrockCredentials;
      case "ollama": return this.ollamaBaseUrl;
      default: return this.geminiApiKey;
    }
  });

  model = $derived.by(() => {
    switch (this.provider) {
      case "openai": return this.openaiModel;
      case "anthropic": return this.anthropicModel;
      case "bedrock": return this.bedrockModel;
      case "ollama": return this.ollamaModel;
      default: return this.geminiModel;
    }
  });

  isProviderConfigured(p: AIProvider): boolean {
    switch (p) {
      case "openai": return !!this.openaiApiKey.trim();
      case "anthropic": return !!this.anthropicApiKey.trim();
      case "bedrock": return !!this.bedrockAccessKeyId.trim() && !!this.bedrockSecretAccessKey.trim();
      case "ollama": return !!this.ollamaBaseUrl.trim();
      default: return !!this.geminiApiKey.trim();
    }
  }

  isProviderValidated(p: AIProvider): boolean {
    if (!this.isProviderConfigured(p)) return false;
    switch (p) {
      case "openai": return this.openaiValidated;
      case "anthropic": return this.anthropicValidated;
      case "bedrock": return this.bedrockValidated;
      case "ollama": return this.ollamaValidated;
      default: return this.geminiValidated;
    }
  }

  isConfigured = $derived.by(() => {
    return this.isProviderConfigured(this.provider);
  });

  isValidated = $derived.by(() => {
    return this.isProviderValidated(this.provider);
  });

  canSelectModel = $derived(true);

  availableModelOptions = $derived.by(() => {
    const liveList = this.discoveredModels[this.provider] || [];
    if (liveList.length > 0) {
      return liveList;
    }
    return AI_MODELS[this.provider] || [];
  });

  availableModels = $derived.by(() => {
    return this.availableModelOptions.map(m => m.id);
  });

  currentModelInfo = $derived.by(() => {
    const list = this.availableModelOptions;
    const found = list.find(m => m.id === this.model);
    return found || list[0];
  });

  readonly enableSearch = true;

  ensureValidActiveModel() {
    const list = this.availableModelOptions;
    if (list.length === 0) return;
    const current = this.model;
    if (!list.some(m => m.id === current)) {
      const fallback = list[0];
      if (fallback) {
        this.setModel(fallback.id);
      }
    }
  }

  setProvider(p: AIProvider) {
    this.provider = p;
    setStorage(PROVIDER_STORAGE, p);
    this.ensureValidActiveModel();
    if (p === "bedrock") {
      if (this.isConfigured) {
        this.fetchLiveModels("bedrock");
      }
    } else if (p === "ollama") {
      if (this.ollamaBaseUrl.trim()) {
        this.fetchLiveModels("ollama");
      }
    } else {
      const key = p === "openai" ? this.openaiApiKey : p === "anthropic" ? this.anthropicApiKey : this.geminiApiKey;
      if (key.trim()) {
        this.fetchLiveModels(p);
      }
    }
  }

  setValidated(p: AIProvider, val: boolean) {
    if (p === "gemini") {
      this.geminiValidated = val;
      setStorage(GEMINI_VALIDATED_STORAGE, val ? "true" : "false");
    } else if (p === "openai") {
      this.openaiValidated = val;
      setStorage(OPENAI_VALIDATED_STORAGE, val ? "true" : "false");
    } else if (p === "anthropic") {
      this.anthropicValidated = val;
      setStorage(ANTHROPIC_VALIDATED_STORAGE, val ? "true" : "false");
    } else if (p === "bedrock") {
      this.bedrockValidated = val;
      setStorage(BEDROCK_VALIDATED_STORAGE, val ? "true" : "false");
    } else if (p === "ollama") {
      this.ollamaValidated = val;
      setStorage(OLLAMA_VALIDATED_STORAGE, val ? "true" : "false");
    }
  }

  setOllamaBaseUrl(url: string) {
    const clean = url.trim().replace(/\/+$/, "");
    if (this.ollamaBaseUrl !== clean) {
      this.ollamaValidated = false;
      setStorage(OLLAMA_VALIDATED_STORAGE, "false");
    }
    this.ollamaBaseUrl = clean;
    setStorage(OLLAMA_URL_STORAGE, clean);
  }

  setBedrockCredentials(accessKeyId: string, secretAccessKey: string, region: string = "us-east-1", sessionToken: string = "") {
    const cleanAccess = accessKeyId.trim();
    const cleanSecret = secretAccessKey.trim();
    const cleanRegion = region.trim() || "us-east-1";
    const cleanToken = sessionToken.trim();

    const changed =
      this.bedrockAccessKeyId !== cleanAccess ||
      this.bedrockSecretAccessKey !== cleanSecret ||
      this.bedrockRegion !== cleanRegion ||
      this.bedrockSessionToken !== cleanToken;

    this.bedrockAccessKeyId = cleanAccess;
    this.bedrockSecretAccessKey = cleanSecret;
    this.bedrockRegion = cleanRegion;
    this.bedrockSessionToken = cleanToken;

    saveSecret(BEDROCK_ACCESS_KEY_STORAGE, this.bedrockAccessKeyId);
    saveSecret(BEDROCK_SECRET_KEY_STORAGE, this.bedrockSecretAccessKey);
    setStorage(BEDROCK_REGION_STORAGE, this.bedrockRegion);
    saveSecret(BEDROCK_SESSION_TOKEN_STORAGE, this.bedrockSessionToken);

    if (changed) {
      this.bedrockValidated = false;
      setStorage(BEDROCK_VALIDATED_STORAGE, "false");

      if (this.bedrockAccessKeyId && this.bedrockSecretAccessKey) {
        this.fetchLiveModels("bedrock");
      }
    }
  }

  setApiKeyForProvider(p: AIProvider, key: string) {
    const clean = key.trim();
    if (p === "gemini") {
      if (this.geminiApiKey !== clean) {
        this.geminiValidated = false;
        setStorage(GEMINI_VALIDATED_STORAGE, "false");
      }
      this.geminiApiKey = clean;
      saveSecret(GEMINI_KEY_STORAGE, clean);
    } else if (p === "openai") {
      if (this.openaiApiKey !== clean) {
        this.openaiValidated = false;
        setStorage(OPENAI_VALIDATED_STORAGE, "false");
      }
      this.openaiApiKey = clean;
      saveSecret(OPENAI_KEY_STORAGE, clean);
    } else if (p === "anthropic") {
      if (this.anthropicApiKey !== clean) {
        this.anthropicValidated = false;
        setStorage(ANTHROPIC_VALIDATED_STORAGE, "false");
      }
      this.anthropicApiKey = clean;
      saveSecret(ANTHROPIC_KEY_STORAGE, clean);
    }

    if (clean.length > 15) {
      this.fetchLiveModels(p);
    }
  }

  setApiKey(key: string) {
    this.setApiKeyForProvider(this.provider, key);
  }

  setModelForProvider(p: AIProvider, modelId: string) {
    const clean = modelId.trim();
    if (!clean) return;
    if (p === "gemini") {
      this.geminiModel = clean;
      setStorage(GEMINI_MODEL_STORAGE, clean);
    } else if (p === "openai") {
      this.openaiModel = clean;
      setStorage(OPENAI_MODEL_STORAGE, clean);
    } else if (p === "anthropic") {
      this.anthropicModel = clean;
      setStorage(ANTHROPIC_MODEL_STORAGE, clean);
    } else if (p === "bedrock") {
      this.bedrockModel = clean;
      setStorage(BEDROCK_MODEL_STORAGE, clean);
    } else if (p === "ollama") {
      this.ollamaModel = clean;
      setStorage(OLLAMA_MODEL_STORAGE, clean);
    }
  }

  setModel(newModel: string) {
    this.setModelForProvider(this.provider, newModel);
  }

  setEnforcementLevel(level: EnforcementLevel) {
    this.enforcementLevel = level;
    setStorage(ENFORCEMENT_STORAGE, level);
  }

  async fetchLiveModels(targetProvider?: AIProvider): Promise<AIModelOption[]> {
    const prov = targetProvider || this.provider;
    let key = "";
    if (prov === "openai") key = this.openaiApiKey;
    else if (prov === "anthropic") key = this.anthropicApiKey;
    else if (prov === "gemini") key = this.geminiApiKey;
    else if (prov === "bedrock") {
      key = this.packedBedrockCredentials;
    } else if (prov === "ollama") {
      key = this.ollamaBaseUrl;
    }

    if (!key.trim()) {
      return AI_MODELS[prov] || [];
    }

    this.isFetchingModels = true;
    try {
      const result = await invoke<AIModelPayload[]>("list_ai_models", {
        provider: prov,
        apiKey: key.trim(),
      });

      if (Array.isArray(result) && result.length > 0) {
        const mapped: AIModelOption[] = result.map(m => ({
          id: m.id,
          name: m.name,
          provider: prov,
          description: m.description,
        }));

        this.discoveredModels[prov] = mapped;
        setStorage(`${DYNAMIC_MODELS_STORAGE_PREFIX}${prov}`, JSON.stringify(mapped));
        this.ensureValidActiveModel();
        return mapped;
      }
    } catch {
      // Return existing discovered or default models
    } finally {
      this.isFetchingModels = false;
    }

    return this.discoveredModels[prov] || AI_MODELS[prov] || [];
  }

  save() {
    setStorage(PROVIDER_STORAGE, this.provider);
    saveSecret(GEMINI_KEY_STORAGE, this.geminiApiKey);
    saveSecret(OPENAI_KEY_STORAGE, this.openaiApiKey);
    saveSecret(ANTHROPIC_KEY_STORAGE, this.anthropicApiKey);
    setStorage(OLLAMA_URL_STORAGE, this.ollamaBaseUrl);

    saveSecret(BEDROCK_ACCESS_KEY_STORAGE, this.bedrockAccessKeyId);
    saveSecret(BEDROCK_SECRET_KEY_STORAGE, this.bedrockSecretAccessKey);
    setStorage(BEDROCK_REGION_STORAGE, this.bedrockRegion);
    saveSecret(BEDROCK_SESSION_TOKEN_STORAGE, this.bedrockSessionToken);

    setStorage(GEMINI_MODEL_STORAGE, this.geminiModel);
    setStorage(OPENAI_MODEL_STORAGE, this.openaiModel);
    setStorage(ANTHROPIC_MODEL_STORAGE, this.anthropicModel);
    setStorage(BEDROCK_MODEL_STORAGE, this.bedrockModel);
    setStorage(OLLAMA_MODEL_STORAGE, this.ollamaModel);

    setStorage(ENFORCEMENT_STORAGE, this.enforcementLevel);
    setStorage(GEMINI_VALIDATED_STORAGE, this.geminiValidated ? "true" : "false");
    setStorage(OPENAI_VALIDATED_STORAGE, this.openaiValidated ? "true" : "false");
    setStorage(ANTHROPIC_VALIDATED_STORAGE, this.anthropicValidated ? "true" : "false");
    setStorage(BEDROCK_VALIDATED_STORAGE, this.bedrockValidated ? "true" : "false");
    setStorage(OLLAMA_VALIDATED_STORAGE, this.ollamaValidated ? "true" : "false");
  }

  reloadFromStorage() {
    this.provider = (getStorage(PROVIDER_STORAGE, "gemini") as AIProvider) || "gemini";
    this.geminiApiKey = getStorage(GEMINI_KEY_STORAGE, "");
    this.openaiApiKey = getStorage(OPENAI_KEY_STORAGE, "");
    this.anthropicApiKey = getStorage(ANTHROPIC_KEY_STORAGE, "");
    this.ollamaBaseUrl = getStorage(OLLAMA_URL_STORAGE, "");

    this.bedrockAccessKeyId = getStorage(BEDROCK_ACCESS_KEY_STORAGE, "");
    this.bedrockSecretAccessKey = getStorage(BEDROCK_SECRET_KEY_STORAGE, "");
    this.bedrockRegion = getStorage(BEDROCK_REGION_STORAGE, "us-east-1");
    this.bedrockSessionToken = getStorage(BEDROCK_SESSION_TOKEN_STORAGE, "");

    this.geminiModel = getStorage(GEMINI_MODEL_STORAGE, "gemini-2.0-flash");
    this.openaiModel = getStorage(OPENAI_MODEL_STORAGE, "gpt-4o");
    this.anthropicModel = getStorage(ANTHROPIC_MODEL_STORAGE, "claude-3-7-sonnet-latest");
    this.bedrockModel = getStorage(BEDROCK_MODEL_STORAGE, "us.anthropic.claude-3-5-sonnet-20241022-v2:0");
    this.ollamaModel = getStorage(OLLAMA_MODEL_STORAGE, "llama3.2");

    this.enforcementLevel = (getStorage(ENFORCEMENT_STORAGE, "medium") as EnforcementLevel) || "medium";
    this.geminiValidated = getStorage(GEMINI_VALIDATED_STORAGE, "false") === "true" || !!this.geminiApiKey;
    this.openaiValidated = getStorage(OPENAI_VALIDATED_STORAGE, "false") === "true" || !!this.openaiApiKey;
    this.anthropicValidated = getStorage(ANTHROPIC_VALIDATED_STORAGE, "false") === "true" || !!this.anthropicApiKey;
    this.bedrockValidated = getStorage(BEDROCK_VALIDATED_STORAGE, "false") === "true";
    this.ollamaValidated = getStorage(OLLAMA_VALIDATED_STORAGE, "false") === "true";
  }
}

export const aiStore = new AIProviderStore();
export const geminiStore = aiStore;
