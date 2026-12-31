<script lang="ts">
  import {
    Plus,
    ChevronDown,
    ExternalLink,
    Trash2,
    CheckCircle2,
    AlertTriangle,
    Key,
    RefreshCw,
    Lock,
    Wrench,
    FileCode,
    ShieldCheck,
    Globe,
    Compass,
    LogOut,
    Check,
    ArrowRight,
  } from "@lucide/svelte";
  import { pluginsStore } from "$lib/services/pluginsState.svelte";
  import type { McpServerItem, McpAuthType, McpOAuth2Config } from "$lib/types";
  import { toastStore } from "$lib/services/toastService.svelte";
  import { t } from "$lib/i18n";
  import ListFilterToolbar from "./ListFilterToolbar.svelte";
  import ListPaginationBar from "./ListPaginationBar.svelte";
  import McpToolsDrawer from "./McpToolsDrawer.svelte";
  import McpAddServerPanel from "./McpAddServerPanel.svelte";
  import { MCP_BADGE_META } from "./mcpBadgeMeta";

  let mcpSearch = $state("");
  let mcpFilter = $state("all");
  let mcpPage = $state(1);
  const MCP_PAGE_SIZE = 6;

  let filteredMcps = $derived.by(() => {
    const q = mcpSearch.trim().toLowerCase();
    return pluginsStore.mcps.filter((m) => {
      if (mcpFilter === "active" && !m.active) return false;
      if (mcpFilter === "connected" && m.lastTestedStatus !== "connected") return false;
      if (mcpFilter === "inactive" && m.active) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        (m.desc || "").toLowerCase().includes(q) ||
        (m.endpoint || "").toLowerCase().includes(q)
      );
    });
  });

  let pagedMcps = $derived(
    filteredMcps.slice((mcpPage - 1) * MCP_PAGE_SIZE, mcpPage * MCP_PAGE_SIZE)
  );

  let testingMcpId = $state<string | null>(null);
  let openAuthMcpId = $state<string | null>(null);
  let expandedToolsMcpId = $state<string | null>(null);

  // Active MCP Auth modal state
  let tempAuthType = $state<McpAuthType>("none");
  let tempApiKey = $state<string>("");
  let tempAuthHeader = $state<string>("Authorization");
  let tempOAuthIssuer = $state("");
  let tempOAuthAuthUrl = $state("");
  let tempOAuthTokenUrl = $state("");
  let tempOAuthClientId = $state("");
  let tempOAuthClientSecret = $state("");
  let tempOAuthScopes = $state("offline_access");
  let tempOAuthRedirectUri = $state("http://localhost:18420/oauth/callback");

  let isAuthorizingMcpId = $state<string | null>(null);
  let isRefreshingMcpId = $state<string | null>(null);
  let isDiscoveringAuth = $state(false);
  let showManualOAuthInput = $state(false);
  let manualOAuthCode = $state("");

  async function handleTestMcp(id: string) {
    testingMcpId = id;
    try {
      const res = await pluginsStore.testMcp(id);
      if (res.success) {
        const toolMsg =
          res.tools && res.tools.length > 0
            ? ` • ${res.tools.length} ferramentas descobertas`
            : "";
        toastStore.success(
          t("settings.mcps.statusConnected"),
          `${res.message}${toolMsg}`,
        );
        if (res.tools && res.tools.length > 0) {
          expandedToolsMcpId = id;
        }
      } else if (res.status === "auth_error") {
        toastStore.error(t("settings.mcps.statusAuthError"), res.message);
      } else {
        toastStore.warning(t("settings.mcps.statusUnreachable"), res.message);
      }
    } finally {
      testingMcpId = null;
    }
  }

  function handleOpenAuth(mcp: McpServerItem) {
    if (openAuthMcpId === mcp.id) {
      openAuthMcpId = null;
    } else {
      openAuthMcpId = mcp.id;
      tempAuthType =
        mcp.authType ||
        (mcp.oauth2 ? "oauth2" : mcp.apiKey ? "api_key" : "none");
      tempApiKey = mcp.apiKey || "";
      tempAuthHeader = mcp.authHeader || "Authorization";

      const o = mcp.oauth2;
      tempOAuthIssuer = o?.issuerUrl || "";
      tempOAuthAuthUrl = o?.authorizationUrl || "";
      tempOAuthTokenUrl = o?.tokenUrl || "";
      tempOAuthClientId = o?.clientId || "";
      tempOAuthClientSecret = o?.clientSecret || "";
      tempOAuthScopes = o?.scopes?.join(" ") || "offline_access";
      tempOAuthRedirectUri =
        o?.redirectUri || "http://localhost:18420/oauth/callback";
      manualOAuthCode = "";
      showManualOAuthInput = false;
    }
  }

  async function handleDiscoverEndpoints() {
    const issuer = tempOAuthIssuer.trim();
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
        if (res.authorization_endpoint)
          tempOAuthAuthUrl = res.authorization_endpoint;
        if (res.token_endpoint) tempOAuthTokenUrl = res.token_endpoint;
        if (res.scopes_supported && res.scopes_supported.length > 0) {
          tempOAuthScopes = res.scopes_supported.join(" ");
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
    } catch (e: any) {
      toastStore.error(
        "Discovery Error",
        String(e || "Request failed"),
      );
    } finally {
      isDiscoveringAuth = false;
    }
  }

  function handleSaveAuth(id: string, testAfter: boolean = true) {
    const mcp = pluginsStore.mcps.find((m) => m.id === id);
    if (!mcp) return;

    let oauthConfig: McpOAuth2Config | undefined = undefined;

    if (tempAuthType === "oauth2") {
      oauthConfig = {
        issuerUrl: tempOAuthIssuer.trim() || undefined,
        authorizationUrl: tempOAuthAuthUrl.trim(),
        tokenUrl: tempOAuthTokenUrl.trim(),
        clientId: tempOAuthClientId.trim(),
        clientSecret: tempOAuthClientSecret.trim() || undefined,
        scopes: tempOAuthScopes.trim()
          ? tempOAuthScopes.trim().split(" ")
          : ["offline_access"],
        redirectUri:
          tempOAuthRedirectUri.trim() ||
          "http://localhost:18420/oauth/callback",
        accessToken: mcp.oauth2?.accessToken,
        refreshToken: mcp.oauth2?.refreshToken,
        tokenType: mcp.oauth2?.tokenType || "Bearer",
        expiresAt: mcp.oauth2?.expiresAt,
        scopeGranted: mcp.oauth2?.scopeGranted,
      };
    }

    const cleanKey = tempApiKey.trim().replace(/^Bearer\s+/i, "");

    pluginsStore.updateMcp(id, {
      authType: tempAuthType,
      apiKey: tempAuthType === "api_key" ? cleanKey || undefined : undefined,
      authHeader: tempAuthHeader.trim() || "Authorization",
      oauth2: tempAuthType === "oauth2" ? oauthConfig : undefined,
    });

    if (testAfter) {
      toastStore.success(
        t("settings.mcps.savedAuth"),
        "Authentication settings saved successfully.",
      );
      openAuthMcpId = null;
      handleTestMcp(id);
    }
  }

  async function handleStartOAuthFlow(mcpId: string) {
    isAuthorizingMcpId = mcpId;
    try {
      handleSaveAuth(mcpId, false);
      toastStore.info(
        "Awaiting OAuth 2.1 Authorization",
        "Browser opened with PKCE (S256). Complete login in the browser tab.",
      );
      await pluginsStore.startOAuth2Flow(mcpId);
      toastStore.success(
        "Connected via OAuth 2.1",
        "Access token obtained and authentication linked successfully.",
      );
      openAuthMcpId = null;
    } catch (e: any) {
      toastStore.error(
        "OAuth 2.1 Failed",
        String(e?.message || e || "Authorization flow error"),
      );
    } finally {
      isAuthorizingMcpId = null;
    }
  }

  async function handleManualSubmitCode(mcpId: string) {
    if (!manualOAuthCode.trim()) return;
    try {
      await pluginsStore.submitManualOAuth2Code(mcpId, manualOAuthCode.trim());
      toastStore.success(
        "Code Verified",
        "OAuth 2.1 authentication completed successfully.",
      );
      manualOAuthCode = "";
      showManualOAuthInput = false;
      openAuthMcpId = null;
    } catch (e: any) {
      toastStore.error(
        "Invalid Code",
        String(e?.message || e || "Failed to exchange code"),
      );
    }
  }

  async function handleRefreshOAuth(mcpId: string) {
    isRefreshingMcpId = mcpId;
    try {
      await pluginsStore.refreshOAuth2Token(mcpId);
      toastStore.success(
        "Token Refreshed",
        "New access token obtained via refresh token.",
      );
    } catch (e: any) {
      toastStore.error(
        "Refresh Error",
        String(e?.message || e || "Refresh failed"),
      );
    } finally {
      isRefreshingMcpId = null;
    }
  }

  function handleDisconnectOAuth(mcpId: string) {
    pluginsStore.disconnectOAuth2(mcpId);
    toastStore.info("Disconnected", "OAuth 2.1 credentials removed.");
  }

  function formatExpiresAt(expiresAt?: number): string {
    if (!expiresAt) return "Not specified";
    const diffMs = expiresAt - Date.now();
    if (diffMs <= 0) return "Expired (auto-refresh active)";
    const diffMin = Math.round(diffMs / 60000);
    if (diffMin < 60) return `Expires in ~${diffMin} min`;
    const diffHours = Math.round(diffMin / 60);
    return `Expires in ~${diffHours} h`;
  }
</script>

<div class="space-y-4">
  <McpAddServerPanel
    onTestMcp={handleTestMcp}
    onStartOAuthFlow={handleStartOAuthFlow}
  />

  <div class="flex items-center justify-between pt-1">
    <h5 class="text-xs font-semibold text-zinc-300">
      {t("settings.mcps.installedServers", { count: filteredMcps.length })}
    </h5>
  </div>

  <ListFilterToolbar
    bind:searchQuery={mcpSearch}
    bind:activeFilter={mcpFilter}
    placeholder="Search MCP servers by name, endpoint, or description..."
    filters={[
      { id: "all", label: "All" },
      { id: "active", label: "Active" },
      { id: "connected", label: "Connected" },
      { id: "inactive", label: "Inactive" },
    ]}
    onFilterChange={() => (mcpPage = 1)}
  />

  <div class="space-y-2.5">
    {#if pagedMcps.length === 0}
      <div class="text-center py-6 text-xs text-zinc-500">No MCP servers match your filter.</div>
    {/if}
    {#each pagedMcps as mcp}
      <div
        class="p-3.5 rounded-2xl bg-[#232323]/80 border border-white/[0.08] space-y-2.5 text-xs transition-all"
      >
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2 min-w-0 flex-wrap">
            <div
              class="h-2 w-2 rounded-full shrink-0 {mcp.active
                ? mcp.lastTestedStatus === 'connected'
                  ? 'bg-emerald-400 animate-pulse'
                  : mcp.lastTestedStatus === 'auth_error'
                    ? 'bg-rose-400'
                    : mcp.lastTestedStatus === 'unreachable'
                      ? 'bg-amber-400'
                      : 'bg-emerald-400/80'
                : 'bg-zinc-600'}"
            ></div>
            <span class="font-bold text-zinc-100 truncate">{mcp.name}</span>

            <!-- Authentication Status Badge -->
            {#if mcp.authType === "oauth2" || mcp.oauth2}
              {#if mcp.oauth2?.accessToken}
                <span
                  class="px-1.5 py-0.5 rounded text-[9px] bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 flex items-center gap-1 shrink-0"
                  title="Authenticated via OAuth 2.1"
                >
                  <ShieldCheck class="w-3 h-3 text-emerald-400" /> OAuth 2.1 Active
                </span>
              {:else}
                <span
                  class="px-1.5 py-0.5 rounded text-[9px] bg-amber-500/15 text-amber-300 border border-amber-500/30 flex items-center gap-1 shrink-0"
                  title="OAuth 2.1 configuration pending connection"
                >
                  <ShieldCheck class="w-3 h-3 text-amber-400" /> OAuth 2.1 Pending
                </span>
              {/if}
            {:else if mcp.apiKey}
              <span
                class="px-1.5 py-0.5 rounded text-[9px] bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 flex items-center gap-1 shrink-0"
              >
                <Lock class="w-2.5 h-2.5 text-emerald-400" /> API Key
              </span>
            {/if}

            {#if mcp.tools && mcp.tools.length > 0}
              <button
                type="button"
                onclick={() =>
                  (expandedToolsMcpId =
                    expandedToolsMcpId === mcp.id ? null : mcp.id)}
                class="px-2 py-0.5 rounded text-[10px] bg-purple-500/15 text-purple-300 border border-purple-500/30 flex items-center gap-1 shrink-0 hover:bg-purple-500/25 transition-all cursor-pointer"
              >
                <Wrench class="w-2.5 h-2.5 text-purple-400" />
                <span>{mcp.tools.length} Tools</span>
                <ChevronDown
                  class="w-2.5 h-2.5 transition-transform {expandedToolsMcpId ===
                  mcp.id
                    ? 'rotate-180'
                    : ''}"
                />
              </button>
            {:else if mcp.lastTestedStatus === "connected"}
              <span
                class="px-2 py-0.5 rounded text-[10px] bg-white/[0.04] text-zinc-400 border border-white/[0.06] flex items-center gap-1 shrink-0"
              >
                <Wrench class="w-2.5 h-2.5 text-zinc-500" />
                <span>0 Tools</span>
              </span>
            {/if}
          </div>

          <div class="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onclick={() => handleTestMcp(mcp.id)}
              disabled={testingMcpId === mcp.id}
              title={t("settings.mcps.testConnection")}
              class="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-semibold bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 transition-all cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                class="w-2.5 h-2.5 {testingMcpId === mcp.id
                  ? 'animate-spin'
                  : ''}"
              />
              <span
                >{testingMcpId === mcp.id
                  ? t("settings.mcps.testing")
                  : t("settings.mcps.testConnection")}</span
              >
            </button>

            <button
              type="button"
              onclick={() => handleOpenAuth(mcp)}
              title="Configure Authentication (OAuth 2.1 / API Key)"
              class="flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold transition-all cursor-pointer {mcp.authType ===
                'oauth2' || mcp.oauth2
                ? mcp.oauth2?.accessToken
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                : mcp.apiKey
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  : 'bg-white/[0.06] text-zinc-400 border border-white/[0.08] hover:text-zinc-200'}"
            >
              {#if mcp.authType === "oauth2" || mcp.oauth2}
                <ShieldCheck class="w-3 h-3 text-sky-400" />
              {:else}
                <Key class="w-3 h-3 text-amber-400" />
              {/if}
            </button>

            <button
              type="button"
              onclick={() => pluginsStore.toggleMcp(mcp.id)}
              class="px-2.5 py-1 rounded-lg text-[10px] font-semibold transition-all cursor-pointer {mcp.active
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                : 'bg-white/[0.06] text-zinc-400 border border-white/[0.06]'}"
            >
              {mcp.active ? t("common.online") : t("common.disabled")}
            </button>

            {#if !mcp.id.startsWith("mcp-yahoo")}
              <button
                type="button"
                onclick={() => pluginsStore.removeMcp(mcp.id)}
                aria-label={`${t("common.delete")} ${mcp.name}`}
                class="text-zinc-500 hover:text-rose-400 p-1 rounded hover:bg-rose-500/10 transition-colors cursor-pointer"
              >
                <Trash2 class="w-3.5 h-3.5" />
              </button>
            {/if}
          </div>
        </div>

        <!-- Authentication Drawer -->
        {#if openAuthMcpId === mcp.id}
          <div
            class="mt-2 p-3.5 rounded-xl bg-[#262626] border border-white/[0.12] space-y-3 animate-fade-in text-xs shadow-lg"
          >
            <div
              class="flex items-center justify-between text-zinc-200 border-b border-white/[0.08] pb-2"
            >
              <span
                class="font-semibold flex items-center gap-1.5 text-zinc-100"
              >
                <Lock class="w-3.5 h-3.5 text-emerald-400" /> Server Authentication
                ({mcp.name})
              </span>
              <button
                type="button"
                onclick={() => (openAuthMcpId = null)}
                class="text-zinc-400 hover:text-zinc-200 cursor-pointer text-xs"
              >
                ✕
              </button>
            </div>

            <!-- Segmented Auth Type Selector -->
            <div
              class="grid grid-cols-3 gap-1.5 p-1 bg-[#0d0d0d] rounded-xl border border-white/[0.08]"
            >
              <button
                type="button"
                onclick={() => (tempAuthType = "none")}
                class="py-1.5 px-2 rounded-lg font-medium text-center transition-all cursor-pointer {tempAuthType ===
                'none'
                  ? 'bg-white/[0.12] text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'}"
              >
                No Auth
              </button>
              <button
                type="button"
                onclick={() => (tempAuthType = "api_key")}
                class="py-1.5 px-2 rounded-lg font-medium text-center transition-all cursor-pointer flex items-center justify-center gap-1 {tempAuthType ===
                'api_key'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  : 'text-zinc-400 hover:text-zinc-200'}"
              >
                <Key class="w-3 h-3" /> API Key
              </button>
              <button
                type="button"
                onclick={() => (tempAuthType = "oauth2")}
                class="py-1.5 px-2 rounded-lg font-medium text-center transition-all cursor-pointer flex items-center justify-center gap-1 {tempAuthType ===
                'oauth2'
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                  : 'text-zinc-400 hover:text-zinc-200'}"
              >
                <ShieldCheck class="w-3 h-3 text-sky-400" /> OAuth 2.1 (PKCE)
              </button>
            </div>

            {#if tempAuthType === "api_key"}
              <div class="space-y-2 animate-fade-in">
                <div class="flex items-center justify-between text-zinc-300">
                  <span
                    class="text-[11px] font-medium flex items-center gap-1.5 text-amber-300"
                  >
                    <Key class="w-3 h-3 text-amber-400" /> Access Key / Bearer
                    Token
                  </span>
                  <span class="text-[10px] text-zinc-400"
                    >Header: {tempAuthHeader || "Authorization"}</span
                  >
                </div>
                <div class="flex items-center gap-2">
                  <input
                    type="password"
                    bind:value={tempApiKey}
                    placeholder="Paste your static key or token..."
                    class="flex-1 rounded-lg bg-[#1e1e1e] border border-white/[0.12] px-3 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-amber-400"
                  />
                  <button
                    type="button"
                    onclick={() => handleSaveAuth(mcp.id)}
                    class="px-3.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-xs font-semibold cursor-pointer transition-colors shrink-0"
                  >
                    Save & Test
                  </button>
                </div>
              </div>
            {:else if tempAuthType === "oauth2"}
              <div class="space-y-3 animate-fade-in">
                <!-- Connected Status Banner -->
                {#if mcp.oauth2?.accessToken}
                  <div
                    class="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2"
                  >
                    <div class="flex items-center justify-between">
                      <div class="flex items-center gap-2">
                        <CheckCircle2 class="w-4 h-4 text-emerald-400" />
                        <div>
                          <div class="font-bold text-emerald-300 text-xs">
                            Authenticated via OAuth 2.1
                          </div>
                          <div class="text-[10px] text-zinc-400">
                            {formatExpiresAt(mcp.oauth2.expiresAt)} • {mcp
                              .oauth2.scopeGranted || tempOAuthScopes}
                          </div>
                        </div>
                      </div>
                      <div class="flex items-center gap-1.5">
                        <button
                          type="button"
                          onclick={() => handleRefreshOAuth(mcp.id)}
                          disabled={isRefreshingMcpId === mcp.id ||
                            !mcp.oauth2?.refreshToken}
                          title="Refresh token now using Refresh Token"
                          class="px-2.5 py-1 rounded-lg text-[10px] font-semibold bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-500/40 cursor-pointer transition-colors flex items-center gap-1 disabled:opacity-40"
                        >
                          <RefreshCw
                            class="w-3 h-3 {isRefreshingMcpId === mcp.id
                              ? 'animate-spin'
                              : ''}"
                          />
                          <span>Refresh Token</span>
                        </button>
                        <button
                          type="button"
                          onclick={() => handleDisconnectOAuth(mcp.id)}
                          title="Disconnect from OAuth 2.1 provider"
                          class="px-2.5 py-1 rounded-lg text-[10px] font-semibold bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 cursor-pointer transition-colors flex items-center gap-1"
                        >
                          <LogOut class="w-3 h-3" />
                          <span>Disconnect</span>
                        </button>
                      </div>
                    </div>
                  </div>
                {:else}
                  <div
                    class="p-3 rounded-xl bg-sky-500/10 border border-sky-500/25 flex items-center justify-between"
                  >
                    <div class="flex items-center gap-2">
                      <ShieldCheck class="w-4 h-4 text-sky-400" />
                      <div class="text-[11px] text-zinc-300">
                        Servidor requer login interativo com <strong
                          class="text-sky-300">PKCE S256</strong
                        >.
                      </div>
                    </div>
                    <button
                      type="button"
                      onclick={() => handleStartOAuthFlow(mcp.id)}
                      disabled={isAuthorizingMcpId === mcp.id}
                      class="px-3.5 py-1.5 rounded-lg bg-sky-500/25 hover:bg-sky-500/35 border border-sky-500/50 text-sky-200 font-bold text-xs cursor-pointer transition-all shadow-sm flex items-center gap-1.5 disabled:opacity-40"
                    >
                      <Globe
                        class="w-3.5 h-3.5 {isAuthorizingMcpId === mcp.id
                          ? 'animate-spin'
                          : ''}"
                      />
                      <span
                        >{isAuthorizingMcpId === mcp.id
                          ? "Aguardando no Navegador..."
                          : "Conectar via OAuth 2.1"}</span
                      >
                    </button>
                  </div>
                {/if}

                <!-- Endpoint Configuration Form (Collapsible) -->
                <details
                  class="p-3 rounded-xl bg-[#1e1e1e] border border-white/[0.08] space-y-2 text-zinc-400 text-[11px]"
                >
                  <summary
                    class="cursor-pointer hover:text-zinc-200 select-none flex items-center justify-between"
                  >
                    <span
                      class="font-semibold text-sky-300 flex items-center gap-1.5"
                    >
                      <Compass class="w-3 h-3" /> Advanced Parameters (optional
                      / auto-detected)
                    </span>
                    <button
                      type="button"
                      onclick={(e) => {
                        e.stopPropagation();
                        handleDiscoverEndpoints();
                      }}
                      disabled={isDiscoveringAuth ||
                        (!tempOAuthIssuer.trim() && !mcp.endpoint)}
                      class="text-[10px] text-sky-400 hover:text-sky-300 hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-40"
                    >
                      <span>Auto-detectar (RFC 8414)</span>
                      <ArrowRight class="w-2.5 h-2.5" />
                    </button>
                  </summary>

                  <div class="space-y-2 pt-2">
                    <input
                      type="text"
                      bind:value={tempOAuthIssuer}
                      placeholder="Provider Base URL (Issuer, e.g. https://auth.company.com)"
                      class="w-full rounded-lg bg-[#282828] border border-white/[0.1] px-3 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-sky-400"
                    />

                    <div class="grid grid-cols-2 gap-2">
                      <label class="text-[10px] text-zinc-400 mb-0.5 block">
                        <span class="block mb-0.5">Authorization Endpoint</span>
                        <input
                          type="text"
                          bind:value={tempOAuthAuthUrl}
                          placeholder="https://.../oauth/authorize"
                          class="w-full rounded-lg bg-[#282828] border border-white/[0.1] px-3 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-sky-400 font-normal"
                        />
                      </label>
                      <label class="text-[10px] text-zinc-400 mb-0.5 block">
                        <span class="block mb-0.5">Token Endpoint</span>
                        <input
                          type="text"
                          bind:value={tempOAuthTokenUrl}
                          placeholder="https://.../oauth/token"
                          class="w-full rounded-lg bg-[#282828] border border-white/[0.1] px-3 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-sky-400 font-normal"
                        />
                      </label>
                    </div>

                    <div class="grid grid-cols-2 gap-2">
                      <label class="text-[10px] text-zinc-400 mb-0.5 block">
                        <span class="block mb-0.5">Client ID</span>
                        <input
                          type="text"
                          bind:value={tempOAuthClientId}
                          placeholder="Registered Client ID (optional)"
                          class="w-full rounded-lg bg-[#282828] border border-white/[0.1] px-3 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-sky-400 font-normal"
                        />
                      </label>
                      <label class="text-[10px] text-zinc-400 mb-0.5 block">
                        <span class="block mb-0.5"
                          >Client Secret (Optional)</span
                        >
                        <input
                          type="password"
                          bind:value={tempOAuthClientSecret}
                          placeholder="Optional with PKCE S256"
                          class="w-full rounded-lg bg-[#282828] border border-white/[0.1] px-3 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-sky-400 font-normal"
                        />
                      </label>
                    </div>

                    <div class="grid grid-cols-2 gap-2">
                      <label class="text-[10px] text-zinc-400 mb-0.5 block">
                        <span class="block mb-0.5"
                          >Scopes (space-separated)</span
                        >
                        <input
                          type="text"
                          bind:value={tempOAuthScopes}
                          placeholder="offline_access mcp:tools"
                          class="w-full rounded-lg bg-[#282828] border border-white/[0.1] px-3 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-sky-400 font-normal"
                        />
                      </label>
                      <label class="text-[10px] text-zinc-400 mb-0.5 block">
                        <span class="block mb-0.5">Redirect URI (Loopback)</span
                        >
                        <input
                          type="text"
                          bind:value={tempOAuthRedirectUri}
                          placeholder="http://localhost:18420/oauth/callback"
                          class="w-full rounded-lg bg-[#282828] border border-white/[0.1] px-3 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-sky-400 font-normal"
                        />
                      </label>
                    </div>
                  </div>
                </details>

                <!-- Manual code fallback option -->
                <div class="pt-1">
                  <button
                    type="button"
                    onclick={() =>
                      (showManualOAuthInput = !showManualOAuthInput)}
                    class="text-[10px] text-zinc-400 hover:text-zinc-200 underline cursor-pointer"
                  >
                    {showManualOAuthInput
                      ? "Hide manual input"
                      : "Could not redirect? Paste authorization code manually"}
                  </button>

                  {#if showManualOAuthInput}
                    <div
                      class="mt-2 p-2.5 rounded-lg bg-[#1a1a1a] border border-white/[0.1] space-y-1.5 animate-fade-in"
                    >
                      <label
                        class="text-[10px] text-zinc-300 font-medium block"
                      >
                        <span class="block mb-1"
                          >Paste the authorization code or full redirected
                          URL:</span
                        >
                        <div class="flex items-center gap-1.5">
                          <input
                            type="text"
                            bind:value={manualOAuthCode}
                            placeholder="Paste here (e.g. spl_abc123 or http://localhost:18420/oauth/callback?code=...)"
                            class="flex-1 rounded-lg bg-[#262626] border border-white/[0.1] px-3 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-sky-400 font-mono font-normal"
                          />
                          <button
                            type="button"
                            onclick={() => handleManualSubmitCode(mcp.id)}
                            disabled={!manualOAuthCode.trim()}
                            class="px-3 py-1.5 rounded-lg bg-sky-500/25 hover:bg-sky-500/35 border border-sky-500/40 text-sky-200 text-xs font-semibold cursor-pointer transition-colors disabled:opacity-40"
                          >
                            Exchange Code
                          </button>
                        </div>
                      </label>
                    </div>
                  {/if}
                </div>

                <div class="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onclick={() => handleSaveAuth(mcp.id, false)}
                    class="px-4 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.12] text-zinc-200 text-xs font-semibold cursor-pointer transition-colors"
                  >
                    Save Parameters
                  </button>
                </div>
              </div>
            {:else}
              <div
                class="p-3 rounded-xl bg-white/[0.04] text-center space-y-2 text-zinc-400"
              >
                <p class="text-xs">
                  This server will be accessed publicly without authentication
                  headers.
                </p>
                <button
                  type="button"
                  onclick={() => handleSaveAuth(mcp.id)}
                  class="px-4 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.12] text-zinc-200 text-xs font-semibold cursor-pointer transition-colors"
                >
                  Save
                </button>
              </div>
            {/if}
          </div>
        {/if}

        {#if mcp.lastTestedMessage}
          <div
            class="flex items-center gap-1.5 text-[10px] {mcp.lastTestedStatus ===
            'connected'
              ? 'text-emerald-400'
              : mcp.lastTestedStatus === 'auth_error'
                ? 'text-rose-400'
                : 'text-amber-400'}"
          >
            {#if mcp.lastTestedStatus === "connected"}
              <CheckCircle2 class="w-3 h-3 shrink-0" />
            {:else if mcp.lastTestedStatus === "auth_error"}
              <Key class="w-3 h-3 shrink-0" />
            {:else}
              <AlertTriangle class="w-3 h-3 shrink-0" />
            {/if}
            <span class="truncate">{mcp.lastTestedMessage}</span>
          </div>
        {/if}

        {#if expandedToolsMcpId === mcp.id}
          <McpToolsDrawer {mcp} />
        {/if}

        <p class="text-[11px] text-zinc-300 font-sans leading-relaxed">
          {mcp.desc}
        </p>

        {#if MCP_BADGE_META[mcp.id]}
          {@const badgeMeta = MCP_BADGE_META[mcp.id]}
          <div class="mt-2 pt-2 border-t border-white/[0.06] space-y-2 text-[11px]">
            <div class="flex items-center justify-between text-zinc-300">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="text-zinc-400">{t(badgeMeta.labelKey)}</span>
                {#each badgeMeta.badges as badge}
                  <span class="px-1.5 py-0.5 rounded bg-white/[0.06] text-zinc-200 border border-white/[0.08] text-[10px]">
                    {badge}
                  </span>
                {/each}
              </div>
              <a
                href={badgeMeta.linkUrl}
                target="_blank"
                class="text-[10px] text-sky-400 hover:text-sky-300 hover:underline flex items-center gap-1 shrink-0"
              >
                <span>{badgeMeta.linkLabel}</span>
                <ExternalLink class="w-2.5 h-2.5" />
              </a>
            </div>
          </div>
        {/if}
      </div>
    {/each}
  </div>

  <ListPaginationBar bind:currentPage={mcpPage} totalItems={filteredMcps.length} pageSize={MCP_PAGE_SIZE} />
</div>
