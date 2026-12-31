<script lang="ts">
  import { Plus, FileCode, Compass, ChevronDown, Key, ShieldCheck, Lock } from "@lucide/svelte";
  import { pluginsStore } from "$lib/services/pluginsState.svelte";
  import type { McpAuthType, McpOAuth2Config } from "$lib/types";
  import { toastStore } from "$lib/services/toastService.svelte";
  import { t } from "$lib/i18n";

  interface Props {
    onTestMcp: (id: string) => Promise<void>;
    onStartOAuthFlow: (id: string) => Promise<void>;
  }

  let { onTestMcp, onStartOAuthFlow }: Props = $props();
  let isDiscoveringAuth = $state(false);

  let newMcpName = $state("");
  let newMcpEndpoint = $state("");
  let newMcpTransport = $state<"http" | "stdio" | "sse">("http");
  let newMcpAuthType = $state<McpAuthType>("none");
  let newMcpApiKey = $state("");
  let newMcpAuthHeader = $state("");

  // New MCP OAuth 2.1 fields
  let newMcpOAuthIssuer = $state("");
  let newMcpOAuthAuthUrl = $state("");
  let newMcpOAuthTokenUrl = $state("");
  let newMcpOAuthClientId = $state("");
  let newMcpOAuthClientSecret = $state("");
  let newMcpOAuthScopes = $state("");
  let newMcpOAuthRedirectUri = $state("");

  let createMode = $state<"form" | "json">("form");
  let jsonInput = $state("");

  function startCreateMcp(mode: "form" | "json") {
    newMcpName = "";
    newMcpEndpoint = "";
    newMcpTransport = "http";
    newMcpAuthType = "none";
    newMcpApiKey = "";
    newMcpAuthHeader = "";
    newMcpOAuthIssuer = "";
    newMcpOAuthAuthUrl = "";
    newMcpOAuthTokenUrl = "";
    newMcpOAuthClientId = "";
    newMcpOAuthClientSecret = "";
    newMcpOAuthScopes = "";
    newMcpOAuthRedirectUri = "";
    jsonInput = "";
    createMode = mode;
    isCreatingMcp = true;
  }

  let isCreatingMcp = $state(false);


  async function discoverNewEndpoints() {
    const issuer = (newMcpOAuthIssuer || newMcpEndpoint).trim();
    if (!issuer) {
      toastStore.warning(
        "Issuer URL Required",
        "Enter the base domain or URL of the OAuth 2.1 provider.",
      );
      return;
    }

    isDiscoveringAuth = true;
    try {
      const res = await pluginsStore.discoverOAuth2Endpoints(issuer);
      if (res.success) {
        if (res.authorization_endpoint) newMcpOAuthAuthUrl = res.authorization_endpoint;
        if (res.token_endpoint) newMcpOAuthTokenUrl = res.token_endpoint;
        if (res.scopes_supported && res.scopes_supported.length > 0) {
          newMcpOAuthScopes = res.scopes_supported.join(" ");
        }
        toastStore.success(
          "Endpoints Discovered (RFC 8414)",
          "Authorization and Token endpoints filled automatically.",
        );
      } else {
        toastStore.error(
          "Discovery Failed",
          res.error || "Could not detect metadata automatically.",
        );
      }
    } catch (e: unknown) {
      toastStore.error("Discovery Error", String(e || "Request failed"));
    } finally {
      isDiscoveringAuth = false;
    }
  }

  async function handleAddMcp() {
    const endpoint = newMcpEndpoint.trim();
    if (!endpoint) return;

    let name = newMcpName.trim();
    if (!name) {
      try {
        const u = new URL(
          endpoint.startsWith("http") ? endpoint : `http://${endpoint}`,
        );
        name =
          u.hostname === "localhost" || u.hostname === "127.0.0.1"
            ? u.pathname && u.pathname !== "/"
              ? `mcp-${u.pathname.replace(/^\//, "").replace(/\//g, "-")}`
              : "mcp-local"
            : `mcp-${u.hostname.split(".")[0]}`;
      } catch {
        name = "mcp-server";
      }
    }

    const cleanKey = newMcpApiKey.trim().replace(/^Bearer\s+/i, "");

    let oauthConfig: McpOAuth2Config | undefined = undefined;
    if (newMcpAuthType === "oauth2") {
      oauthConfig = {
        issuerUrl: newMcpOAuthIssuer.trim() || undefined,
        authorizationUrl: newMcpOAuthAuthUrl.trim() || "",
        tokenUrl: newMcpOAuthTokenUrl.trim() || "",
        clientId: newMcpOAuthClientId.trim() || "",
        clientSecret: newMcpOAuthClientSecret.trim() || undefined,
        scopes: newMcpOAuthScopes.trim()
          ? newMcpOAuthScopes.trim().split(" ")
          : undefined,
        redirectUri:
          newMcpOAuthRedirectUri.trim() ||
          "http://localhost:18420/oauth/callback",
      };
    }

    // Auto-detect transport if not set
    let transport = newMcpTransport;
    if (endpoint.includes("/sse")) {
      transport = "sse";
    } else if (
      endpoint.startsWith("http://") ||
      endpoint.startsWith("https://")
    ) {
      transport = "http";
    }

    const added = pluginsStore.addMcp({
      name,
      type: "Custom MCP Server",
      transport,
      endpoint,
      active: true,
      desc: "User-registered custom MCP Server",
      authType: newMcpAuthType,
      apiKey: newMcpAuthType === "api_key" ? cleanKey || undefined : undefined,
      authHeader: newMcpAuthHeader.trim() || "Authorization",
      oauth2: oauthConfig,
    });

    const selectedAuthType = newMcpAuthType;

    toastStore.success(
      t("toasts.mcpRegisteredTitle"),
      t("toasts.mcpRegisteredDesc", { name }),
    );

    newMcpName = "";
    newMcpEndpoint = "";
    newMcpApiKey = "";
    newMcpAuthHeader = "Authorization";
    newMcpAuthType = "none";
    newMcpOAuthIssuer = "";
    newMcpOAuthAuthUrl = "";
    newMcpOAuthTokenUrl = "";
    newMcpOAuthClientId = "";
    newMcpOAuthClientSecret = "";
    newMcpOAuthScopes = "";
    isCreatingMcp = false;

    if (selectedAuthType === "oauth2") {
      await onStartOAuthFlow(added.id);
    } else {
      await onTestMcp(added.id);
    }
  }

  async function handleImportJson() {
    if (!jsonInput.trim()) return;
    try {
      const added = pluginsStore.importMcpJson(jsonInput.trim());
      if (added.length > 0) {
        toastStore.success(
          "MCP Configuration Imported",
          `${added.length} server(s) registered. Connecting and discovering tools...`,
        );
        isCreatingMcp = false;
        for (const item of added) {
          await onTestMcp(item.id);
        }
      } else {
        toastStore.error(
          "Import Error",
          "No valid server found in JSON.",
        );
      }
    } catch (e: any) {
      toastStore.error(
        "Invalid JSON",
        e?.message || "Check the JSON syntax.",
      );
    }
  }

</script>

  {#if !isCreatingMcp}
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
      <button
        type="button"
        onclick={() => startCreateMcp("form")}
        class="p-3.5 rounded-2xl bg-[#121212] hover:bg-white/[0.06] border border-white/25 hover:border-white/45 flex items-center justify-between text-left transition-all cursor-pointer group"
      >
        <div class="flex items-center gap-3">
          <div
            class="h-9 w-9 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-300 group-hover:scale-105 transition-transform"
          >
            <Plus class="w-5 h-5 text-emerald-400" />
          </div>
          <div>
            <h5
              class="text-xs font-semibold text-zinc-100 flex items-center gap-1.5"
            >
              {t("settings.mcps.connectNew")}
            </h5>
            <p class="text-[11px] text-zinc-400 font-sans">
              Manual form (SSE / stdio / OAuth 2.1)
            </p>
          </div>
        </div>
      </button>

      <button
        type="button"
        onclick={() => startCreateMcp("json")}
        class="p-3.5 rounded-2xl bg-[#121212] hover:bg-white/[0.06] border border-white/25 hover:border-white/45 flex items-center justify-between text-left transition-all cursor-pointer group"
      >
        <div class="flex items-center gap-3">
          <div
            class="h-9 w-9 rounded-xl bg-purple-500/20 border border-purple-500/30 flex items-center justify-center text-purple-300 group-hover:scale-105 transition-transform"
          >
            <FileCode class="w-5 h-5 text-purple-400" />
          </div>
          <div>
            <h5
              class="text-xs font-semibold text-zinc-100 flex items-center gap-1.5"
            >
              Paste JSON (mcpServers)
            </h5>
            <p class="text-[11px] text-zinc-400 font-sans">
              Claude / MCP JSON configuration
            </p>
          </div>
        </div>
      </button>
    </div>
  {/if}

  {#if isCreatingMcp}
    <div
      class="p-4 rounded-2xl bg-[#121212]/95 border {createMode === 'json' ? 'border-purple-500/40' : 'border-emerald-500/35'} shadow-lg space-y-3 animate-fade-in"
    >
      <div
        class="flex items-center justify-between pb-1 border-b border-white/[0.06]"
      >
        <div class="flex items-center gap-2">
          <button
            type="button"
            onclick={() => (createMode = "form")}
            class="px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer {createMode ===
            'form'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
              : 'text-zinc-400 hover:text-zinc-200'}"
          >
            Form
          </button>
          <button
            type="button"
            onclick={() => (createMode = "json")}
            class="px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer {createMode ===
            'json'
              ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40'
              : 'text-zinc-400 hover:text-zinc-200'}"
          >
            Paste JSON (mcpServers)
          </button>
        </div>
        <button
          type="button"
          onclick={() => {
            isCreatingMcp = false;
            newMcpName = "";
            newMcpEndpoint = "";
            newMcpApiKey = "";
          }}
          class="text-zinc-400 hover:text-zinc-100 text-xs cursor-pointer"
        >
          {t("common.cancel")}
        </button>
      </div>

      {#if createMode === "form"}
        <div class="grid grid-cols-2 gap-2 text-xs">
          <input
            type="text"
            aria-label={t("settings.mcps.serverName")}
            bind:value={newMcpName}
            placeholder={t("settings.mcps.namePlaceholder")}
            class="rounded-xl bg-[#282828] border border-white/[0.1] px-3.5 py-2 text-zinc-100 focus:outline-none focus:border-emerald-500/60"
          />
          <div class="relative">
            <select
              aria-label={t("settings.mcps.transportType")}
              bind:value={newMcpTransport}
              class="w-full appearance-none rounded-xl bg-[#282828] border border-white/[0.1] hover:border-white/[0.2] pl-3 pr-8 py-2 text-zinc-200 focus:outline-none focus:border-emerald-500/60 transition-colors cursor-pointer"
            >
              <option value="http" class="bg-[#282828] text-zinc-100"
                >{t("settings.mcps.transportHttp")}</option
              >
              <option value="sse" class="bg-[#282828] text-zinc-100"
                >{t("settings.mcps.transportSse")}</option
              >
              <option value="stdio" class="bg-[#282828] text-zinc-100"
                >{t("settings.mcps.transportStdio")}</option
              >
            </select>
            <div
              class="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2.5 text-zinc-400"
            >
              <ChevronDown class="w-3.5 h-3.5" />
            </div>
          </div>
        </div>
        <input
          type="text"
          aria-label={t("settings.mcps.endpointUrl")}
          bind:value={newMcpEndpoint}
          oninput={() => {
            const ep = newMcpEndpoint.trim();
            if (ep.includes("/sse")) {
              newMcpTransport = "sse";
            } else if (ep.startsWith("http://") || ep.startsWith("https://")) {
              newMcpTransport = "http";
            }
          }}
          placeholder="URL do Servidor (ex: http://localhost:8000/mcp ou http://localhost:8000)"
          class="w-full rounded-xl bg-[#282828] border border-white/[0.1] px-3.5 py-2 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500/60"
        />

        <!-- Authentication Mode Selection -->
        <div class="space-y-1.5 pt-1">
          <label
            class="text-[11px] text-zinc-300 font-semibold flex items-center gap-1.5"
          >
            <Lock class="w-3 h-3 text-emerald-400" /> Authentication Method
          </label>
          <div
            class="grid grid-cols-3 gap-1.5 p-1 bg-[#1e1e1e] rounded-xl border border-white/[0.08] text-xs"
          >
            <button
              type="button"
              onclick={() => (newMcpAuthType = "none")}
              class="py-1.5 px-2 rounded-lg font-medium text-center transition-all cursor-pointer {newMcpAuthType ===
              'none'
                ? 'bg-white/[0.12] text-zinc-100 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'}"
            >
              No Auth
            </button>
            <button
              type="button"
              onclick={() => (newMcpAuthType = "api_key")}
              class="py-1.5 px-2 rounded-lg font-medium text-center transition-all cursor-pointer flex items-center justify-center gap-1 {newMcpAuthType ===
              'api_key'
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'}"
            >
              <Key class="w-3 h-3" /> API Key
            </button>
            <button
              type="button"
              onclick={() => (newMcpAuthType = "oauth2")}
              class="py-1.5 px-2 rounded-lg font-medium text-center transition-all cursor-pointer flex items-center justify-center gap-1 {newMcpAuthType ===
              'oauth2'
                ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'}"
            >
              <ShieldCheck class="w-3 h-3 text-sky-400" /> OAuth 2.1
            </button>
          </div>
        </div>

        {#if newMcpAuthType === "api_key"}
          <div class="space-y-1 pt-1 animate-fade-in">
            <label
              for="new-mcp-key"
              class="text-[11px] text-zinc-300 flex items-center gap-1.5"
            >
              <Key class="w-3 h-3 text-amber-400" />
              {t("settings.mcps.apiKeyLabel")}
            </label>
            <input
              id="new-mcp-key"
              type="password"
              bind:value={newMcpApiKey}
              placeholder="Token or API Key (e.g. staggi-secret-api-key-2026)"
              class="w-full rounded-xl bg-[#282828] border border-white/[0.1] px-3.5 py-2 text-xs text-zinc-100 focus:outline-none focus:border-amber-500/60"
            />
          </div>
        {:else if newMcpAuthType === "oauth2"}
          <div
            class="p-3.5 rounded-xl bg-sky-500/10 border border-sky-500/30 space-y-2.5 animate-fade-in text-xs"
          >
            <div class="flex items-center justify-between">
              <span
                class="font-semibold text-sky-300 flex items-center gap-1.5"
              >
                <ShieldCheck class="w-4 h-4 text-sky-400" /> Automatic OAuth 2.1
                (Zero Config)
              </span>
              <span class="text-[10px] text-sky-400/80 font-mono"
                >RFC 8414 • RFC 7591 • PKCE S256</span
              >
            </div>

            <p class="text-[11px] text-zinc-300 leading-relaxed">
              Just enter the server URL above. Endpoint discovery, dynamic client
              registration, and browser PKCE flow happen 100% automatically on
              registration.
            </p>

            <details class="pt-1 text-[11px] text-zinc-400">
              <summary
                class="cursor-pointer hover:text-zinc-200 select-none flex items-center gap-1"
              >
                <span
                  >Advanced parameters (optional / auto-discovery)</span
                >
              </summary>
              <div class="space-y-2 pt-2.5">
                <div class="flex items-center gap-1.5">
                  <input
                    type="text"
                    bind:value={newMcpOAuthIssuer}
                    placeholder="Issuer / Base URL (optional)"
                    class="flex-1 rounded-lg bg-[#282828] border border-white/[0.1] px-3 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-sky-400"
                  />
                  <button
                    type="button"
                    onclick={() => discoverNewEndpoints()}
                    disabled={isDiscoveringAuth ||
                      (!newMcpOAuthIssuer.trim() && !newMcpEndpoint.trim())}
                    class="px-2.5 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-200 text-xs font-semibold cursor-pointer transition-colors shrink-0 disabled:opacity-40 flex items-center gap-1"
                  >
                    <Compass
                      class="w-3 h-3 {isDiscoveringAuth ? 'animate-spin' : ''}"
                    />
                    <span>Detectar</span>
                  </button>
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    bind:value={newMcpOAuthAuthUrl}
                    placeholder="Auth URL (opcional)"
                    class="rounded-lg bg-[#282828] border border-white/[0.1] px-3 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-sky-400"
                  />
                  <input
                    type="text"
                    bind:value={newMcpOAuthTokenUrl}
                    placeholder="Token URL (opcional)"
                    class="rounded-lg bg-[#282828] border border-white/[0.1] px-3 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-sky-400"
                  />
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    bind:value={newMcpOAuthClientId}
                    placeholder="Client ID (opcional - auto registro)"
                    class="rounded-lg bg-[#282828] border border-white/[0.1] px-3 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-sky-400"
                  />
                  <input
                    type="password"
                    bind:value={newMcpOAuthClientSecret}
                    placeholder="Client Secret (opcional)"
                    class="rounded-lg bg-[#282828] border border-white/[0.1] px-3 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-sky-400"
                  />
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    bind:value={newMcpOAuthScopes}
                    placeholder="Scopes (ex: read write)"
                    class="rounded-lg bg-[#282828] border border-white/[0.1] px-3 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-sky-400"
                  />
                  <input
                    type="text"
                    bind:value={newMcpOAuthRedirectUri}
                    placeholder="Redirect URI (default: loopback 18420)"
                    class="rounded-lg bg-[#282828] border border-white/[0.1] px-3 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-sky-400"
                  />
                </div>
              </div>
            </details>
          </div>
        {/if}

        <div class="flex items-center gap-2 pt-1">
          <button
            type="button"
            onclick={() => {
              isCreatingMcp = false;
              newMcpName = "";
              newMcpEndpoint = "";
              newMcpApiKey = "";
            }}
            class="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-zinc-300 text-xs transition-colors cursor-pointer"
          >
            {t("common.cancel")}
          </button>
          <button
            type="button"
            onclick={handleAddMcp}
            disabled={!newMcpEndpoint.trim()}
            class="flex-1 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-xs font-semibold transition-all cursor-pointer disabled:opacity-40"
          >
            {t("settings.mcps.registerBtn")}
          </button>
        </div>
      {:else}
        <div class="space-y-2">
          <p class="text-[11px] text-zinc-300 font-sans">
            Paste your server configuration in standard MCP format (<code
              class="text-purple-300">mcpServers</code
            >), including <code class="text-sky-300">oauth2</code> options if applicable:
          </p>
          <textarea
            bind:value={jsonInput}
            rows={7}
            placeholder={`{\n  "mcpServers": {\n    "staggi-portfolio": {\n      "url": "http://localhost:8000/sse",\n      "headers": {\n        "Authorization": "Bearer ..."\n      }\n    }\n  }\n}`}
            class="w-full rounded-xl bg-[#282828] border border-white/[0.12] p-3 text-xs text-zinc-100 focus:outline-none focus:border-purple-400 leading-relaxed custom-scrollbar"
          ></textarea>
          <div class="flex items-center gap-2 pt-1">
            <button
              type="button"
              onclick={() => (isCreatingMcp = false)}
              class="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-zinc-300 text-xs transition-colors cursor-pointer"
            >
              {t("common.cancel")}
            </button>
            <button
              type="button"
              onclick={handleImportJson}
              disabled={!jsonInput.trim()}
              class="flex-1 py-2 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/40 text-purple-300 text-xs font-semibold transition-all cursor-pointer disabled:opacity-40"
            >
              Import and Connect Server
            </button>
          </div>
        </div>
      {/if}
    </div>
  {/if}

