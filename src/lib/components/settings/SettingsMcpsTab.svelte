<script lang="ts">
  import {
    ChevronDown,
    ExternalLink,
    Trash2,
    CheckCircle2,
    AlertTriangle,
    Key,
    RefreshCw,
    Lock,
    Wrench,
    ShieldCheck,
  } from "@lucide/svelte";
  import { pluginsStore } from "$lib/services/pluginsState.svelte";
  import type { McpServerItem } from "$lib/types";
  import { toastStore } from "$lib/services/toastService.svelte";
  import { t } from "$lib/i18n";
  import ListFilterToolbar from "./ListFilterToolbar.svelte";
  import ListPaginationBar from "./ListPaginationBar.svelte";
  import McpToolsDrawer from "./McpToolsDrawer.svelte";
  import McpAddServerPanel from "./McpAddServerPanel.svelte";
  import McpAuthDrawer from "./McpAuthDrawer.svelte";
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
  async function handleTestMcp(id: string) {
    testingMcpId = id;
    try {
      const res = await pluginsStore.testMcp(id);
      if (res.success) {
        const toolMsg =
          res.tools && res.tools.length > 0 ? ` • ${res.tools.length} ferramentas descobertas` : "";
        toastStore.success(t("settings.mcps.statusConnected"), `${res.message}${toolMsg}`);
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
    openAuthMcpId = openAuthMcpId === mcp.id ? null : mcp.id;
  }

  async function handleStartOAuthFlow(mcpId: string) {
    try {
      await pluginsStore.startOAuth2Flow(mcpId);
      toastStore.info(
        "Browser Opened for Login",
        "Complete authentication in your browser. Connection will update automatically."
      );
    } catch (e: unknown) {
      toastStore.error("OAuth 2.1 Error", String(e || "Failed to start login flow"));
    }
  }
</script>

<div class="space-y-4">
  <McpAddServerPanel onTestMcp={handleTestMcp} onStartOAuthFlow={handleStartOAuthFlow} />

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
    {#each pagedMcps as mcp (mcp.id)}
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
                onclick={() => (expandedToolsMcpId = expandedToolsMcpId === mcp.id ? null : mcp.id)}
                class="px-2 py-0.5 rounded text-[10px] bg-purple-500/15 text-purple-300 border border-purple-500/30 flex items-center gap-1 shrink-0 hover:bg-purple-500/25 transition-all cursor-pointer"
              >
                <Wrench class="w-2.5 h-2.5 text-purple-400" />
                <span>{mcp.tools.length} Tools</span>
                <ChevronDown
                  class="w-2.5 h-2.5 transition-transform {expandedToolsMcpId === mcp.id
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
              <RefreshCw class="w-2.5 h-2.5 {testingMcpId === mcp.id ? 'animate-spin' : ''}" />
              <span>
                {testingMcpId === mcp.id
                  ? t("settings.mcps.testing")
                  : t("settings.mcps.testConnection")}
              </span>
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

        {#if openAuthMcpId === mcp.id}
          <McpAuthDrawer {mcp} onClose={() => (openAuthMcpId = null)} onTestMcp={handleTestMcp} />
        {/if}

        {#if mcp.lastTestedMessage}
          <div
            class="flex items-center gap-1.5 text-[10px] {mcp.lastTestedStatus === 'connected'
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
                {#each badgeMeta.badges as badge (badge)}
                  <span
                    class="px-1.5 py-0.5 rounded bg-white/[0.06] text-zinc-200 border border-white/[0.08] text-[10px]"
                  >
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

  <ListPaginationBar
    bind:currentPage={mcpPage}
    totalItems={filteredMcps.length}
    pageSize={MCP_PAGE_SIZE}
  />
</div>
