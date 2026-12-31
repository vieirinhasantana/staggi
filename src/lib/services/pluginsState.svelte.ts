import { invoke } from "@tauri-apps/api/core";
import { saveSecret, loadAndMigrateSecrets } from "./secureStorage";
import { readStorageJson, writeStorageJson } from "$lib/utils/storage";
import {
  DEFAULT_MCPS,
  DEFAULT_OAUTH_REDIRECT_URI,
  DEFAULT_SKILLS,
  INSTANT_VIEW_SLUGS,
} from "./defaultPluginsCatalog";
export { INSTANT_VIEW_SLUGS };
import type {
  DynamicClientRegistrationResult,
  McpAuthType,
  McpOAuth2Config,
  McpServerItem,
  McpTestResult,
  OAuthDiscoveryResult,
  OAuthTokenResponse,
  SkillDefinition,
} from "$lib/types";
export type {
  DynamicClientRegistrationResult,
  McpAuthType,
  McpOAuth2Config,
  McpServerItem,
  McpTestResult,
  OAuthDiscoveryResult,
  OAuthTokenResponse,
  SkillDefinition,
};

import { createPKCEPair, generateRandomString } from "./oauthPkce";
export { createPKCEPair };

export function getSkillSlug(skill: SkillDefinition): string {
  if (skill.slug && skill.slug.trim()) {
    return skill.slug
      .trim()
      .toLowerCase()
      .replace(/^\/+/, "")
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }
  return (
    skill.name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "skill"
  );
}

const MCPS_STORAGE_KEY = "staggi_mcps_config_v1";
const SKILLS_STORAGE_KEY = "staggi_skills_config_v1";

function loadStoredMcps(): McpServerItem[] {
  const parsed = readStorageJson<McpServerItem[] | null>(MCPS_STORAGE_KEY, null);
  if (!parsed) {
    writeStorageJson(MCPS_STORAGE_KEY, DEFAULT_MCPS);
    return DEFAULT_MCPS;
  }
  if (Array.isArray(parsed)) {
    const obsoleteIds = new Set([
      "mcp-tax",
      "mcp-financedatabase",
      "mcp-equibles-etf",
      "mcp-bonds",
      "mcp-treasury-yields",
      "mcp-tickerinside",
      "mcp-bloomberg",
      "mcp-investidor10",
      "mcp-custodia",
    ]);
    const obsoleteNames = new Set([
      "mcp-tax-engine",
      "mcp-financedatabase",
      "mcp-equibles-etf-holdings",
      "mcp-bond-intelligence",
      "mcp-treasury-yields",
      "mcp-tickerinside-insider",
      "mcp-bloomberg-terminal",
      "mcp-investidor10",
      "mcp-custodia-offshore",
    ]);

    const filtered = parsed.filter(
      (m) => m && !obsoleteIds.has(m.id) && !obsoleteNames.has(m.name)
    );

    const hasYahoo = filtered.some((m) => m.id === "mcp-yahoo" || m.name === "mcp-yahoo-finance");

    const result = [...filtered];
    if (!hasYahoo) {
      result.push(DEFAULT_MCPS[0]);
    }

    const updated = result.map((m) => {
      if (m.id === "mcp-yahoo" || m.name === "mcp-yahoo-finance") {
        return {
          ...m,
          id: "mcp-yahoo",
          name: "mcp-yahoo-finance",
          transport: "builtin (Native MCP)",
          endpoint: "builtin://yahoo-finance",
          tools: DEFAULT_MCPS[0].tools || [],
        };
      }
      // Normalize legacy transport: if set to sse but endpoint is not an SSE route, switch to http
      if (m.transport === "sse" && m.endpoint && !m.endpoint.includes("/sse")) {
        return {
          ...m,
          transport: "http",
        };
      }
      return m;
    });

    writeStorageJson(MCPS_STORAGE_KEY, updated);
    return updated;
  }
  return DEFAULT_MCPS;
}

function loadStoredSkills(): SkillDefinition[] {
  const parsed = readStorageJson<SkillDefinition[] | null>(SKILLS_STORAGE_KEY, null);
  if (!parsed) {
    writeStorageJson(SKILLS_STORAGE_KEY, DEFAULT_SKILLS);
    return DEFAULT_SKILLS;
  }
  if (Array.isArray(parsed)) {
    const obsoleteSkillIds = new Set([
      "skill-vapi-voice",
      "skill-etf-screening",
      "skill-renda-fixa-yield-curve",
      "skill-insider-smart-money",
      "skill-valuation",
      "skill-proventos",
      "skill-report",
      "skill-offshore",
      "skill-bloomberg",
      "skill-investidor10",
    ]);

    const filtered = parsed.filter((s) => s && !obsoleteSkillIds.has(s.id));
    // Ensure default skills (like pitchbook) are present if user doesn't already have them
    const existingIds = new Set(filtered.map((s) => s.id));
    const merged = filtered.map((s) => {
      if (
        s.id === "skill-meeting" &&
        (s.slug === "reuniao" || s.systemPrompt?.includes("ex: PETR4, VALE3"))
      ) {
        const updatedMeeting = DEFAULT_SKILLS.find((d) => d.id === "skill-meeting");
        return updatedMeeting
          ? { ...s, slug: "meeting", systemPrompt: updatedMeeting.systemPrompt }
          : { ...s, slug: "meeting" };
      }
      if (s.id === "skill-trade-basket" && s.slug === "proposta") {
        const updatedProposal = DEFAULT_SKILLS.find((d) => d.id === "skill-trade-basket");
        return updatedProposal
          ? { ...s, slug: "proposal", systemPrompt: updatedProposal.systemPrompt }
          : { ...s, slug: "proposal" };
      }
      return s;
    });
    for (const def of DEFAULT_SKILLS) {
      if (!existingIds.has(def.id)) {
        merged.push(def);
      }
    }
    writeStorageJson(SKILLS_STORAGE_KEY, merged);
    return merged;
  }
  return DEFAULT_SKILLS;
}

class PluginsStore {
  mcps = $state<McpServerItem[]>(loadStoredMcps());
  skills = $state<SkillDefinition[]>(loadStoredSkills());

  activeMcps = $derived.by(() => this.mcps.filter((m) => m.active));
  activeSkills = $derived.by(() => this.skills.filter((s) => s.active));
  activeMcpsCount = $derived.by(() => this.mcps.filter((m) => m.active).length);
  activeSkillsCount = $derived.by(() => this.skills.filter((s) => s.active).length);
  hasStaggiMcp = $derived.by(() =>
    this.activeMcps.some((m) =>
      m.tools?.some(
        (t) =>
          t.name === "advisor_get_today_brief" ||
          t.name === "get_notification_preferences" ||
          t.name === "list_pending_notifications" ||
          t.name === "get_client_portfolios"
      )
    )
  );
  totalSkillsCount = $derived.by(() => this.skills.length);
  totalMcpsCount = $derived.by(() => this.mcps.length);

  constructor() {
    if (typeof window !== "undefined") {
      this.hydrateMcpSecrets();
    }
  }

  private async hydrateMcpSecrets() {
    const keys = this.mcps.map((m) => `staggi_mcp_secret_${m.id}`);
    if (keys.length === 0) return;

    let hadLegacyInlineSecrets = false;
    for (const m of this.mcps) {
      const hasInline =
        !!m.apiKey ||
        !!m.oauth2?.accessToken ||
        !!m.oauth2?.refreshToken ||
        !!m.oauth2?.clientSecret;
      if (hasInline) {
        hadLegacyInlineSecrets = true;
        await saveSecret(
          `staggi_mcp_secret_${m.id}`,
          JSON.stringify({
            apiKey: m.apiKey || undefined,
            accessToken: m.oauth2?.accessToken || undefined,
            refreshToken: m.oauth2?.refreshToken || undefined,
            clientSecret: m.oauth2?.clientSecret || undefined,
          })
        );
      }
    }

    const stored = await loadAndMigrateSecrets(keys);
    this.mcps = this.mcps.map((m) => {
      const raw = stored[`staggi_mcp_secret_${m.id}`];
      if (!raw) return m;
      try {
        const sec = JSON.parse(raw);
        return {
          ...m,
          apiKey: sec.apiKey ?? m.apiKey,
          oauth2: m.oauth2
            ? {
                ...m.oauth2,
                accessToken: sec.accessToken ?? m.oauth2.accessToken,
                refreshToken: sec.refreshToken ?? m.oauth2.refreshToken,
                clientSecret: sec.clientSecret ?? m.oauth2.clientSecret,
              }
            : m.oauth2,
        };
      } catch {
        return m;
      }
    });

    if (hadLegacyInlineSecrets) {
      this.saveMcps();
    }
  }

  reloadFromStorage() {
    this.mcps = loadStoredMcps();
    this.skills = loadStoredSkills();
    this.hydrateMcpSecrets();
  }

  saveMcps() {
    if (typeof window !== "undefined") {
      const sanitized = this.mcps.map((m) => {
        const secretPayload = {
          apiKey: m.apiKey || undefined,
          accessToken: m.oauth2?.accessToken || undefined,
          refreshToken: m.oauth2?.refreshToken || undefined,
          clientSecret: m.oauth2?.clientSecret || undefined,
        };
        const hasAny = Object.values(secretPayload).some(Boolean);
        saveSecret(`staggi_mcp_secret_${m.id}`, hasAny ? JSON.stringify(secretPayload) : "");

        return {
          ...m,
          apiKey: undefined,
          oauth2: m.oauth2
            ? {
                ...m.oauth2,
                accessToken: undefined,
                refreshToken: undefined,
                clientSecret: undefined,
              }
            : undefined,
        };
      });
      writeStorageJson(MCPS_STORAGE_KEY, sanitized);
    }
  }

  saveSkills() {
    writeStorageJson(SKILLS_STORAGE_KEY, this.skills);
  }

  toggleMcp(id: string) {
    this.mcps = this.mcps.map((m) => (m.id === id ? { ...m, active: !m.active } : m));
    this.saveMcps();
  }

  updateMcp(id: string, updated: Partial<McpServerItem>) {
    this.mcps = this.mcps.map((m) => (m.id === id ? { ...m, ...updated } : m));
    this.saveMcps();
  }

  async ensureValidAuth(mcp: McpServerItem): Promise<{ token?: string; header?: string }> {
    if (mcp.authType === "oauth2" && mcp.oauth2) {
      const oauth = mcp.oauth2;
      const now = Date.now();
      // Auto-refresh token if it expires in less than 60 seconds
      if (oauth.expiresAt && now >= oauth.expiresAt - 60000 && oauth.refreshToken) {
        try {
          await this.refreshOAuth2Token(mcp.id);
        } catch (e) {
          console.warn("[PluginsStore] Falha ao renovar token OAuth 2.1 automaticamente:", e);
        }
      }
      const updated = this.mcps.find((m) => m.id === mcp.id);
      return {
        token: updated?.oauth2?.accessToken || oauth.accessToken,
        header: "Authorization",
      };
    }

    if (mcp.apiKey && mcp.apiKey.trim()) {
      return {
        token: mcp.apiKey.trim(),
        header: mcp.authHeader || "Authorization",
      };
    }

    return { token: undefined, header: mcp.authHeader || "Authorization" };
  }

  async startOAuth2Flow(mcpId: string): Promise<boolean> {
    const mcp = this.mcps.find((m) => m.id === mcpId);
    if (!mcp) {
      throw new Error("MCP server not found.");
    }

    const oauth: McpOAuth2Config = { ...(mcp.oauth2 || {}) } as McpOAuth2Config;
    if (!oauth.redirectUri) {
      oauth.redirectUri = DEFAULT_OAUTH_REDIRECT_URI;
    }

    // Determine base URL / issuer from endpoint
    let baseUrl = oauth.issuerUrl || mcp.endpoint;
    try {
      const u = new URL(mcp.endpoint);
      baseUrl = oauth.issuerUrl || u.origin;
    } catch (err) {
      console.debug("[PluginsStore] Non-URL MCP endpoint, using raw value:", err);
    }

    // Auto-discover endpoints if authorizationUrl or tokenUrl are missing
    if (!oauth.authorizationUrl || !oauth.tokenUrl) {
      try {
        const disc = await invoke<OAuthDiscoveryResult>("mcp_discover_oauth_endpoints", {
          issuerUrl: baseUrl,
        });
        if (disc.success) {
          if (disc.authorization_endpoint) oauth.authorizationUrl = disc.authorization_endpoint;
          if (disc.token_endpoint) oauth.tokenUrl = disc.token_endpoint;
          if (
            (!oauth.scopes || oauth.scopes.length === 0) &&
            disc.scopes_supported &&
            disc.scopes_supported.length > 0
          ) {
            oauth.scopes = disc.scopes_supported;
          }
          // If server supports Dynamic Client Registration (RFC 7591) and no clientId is set
          if (disc.registration_endpoint && !oauth.clientId) {
            try {
              const regResult = await invoke<DynamicClientRegistrationResult>(
                "mcp_register_oauth_client",
                {
                  registrationUrl: disc.registration_endpoint,
                  clientName: "Staggi Desktop",
                  redirectUris: [oauth.redirectUri],
                }
              );
              if (regResult.success && regResult.client_id) {
                oauth.clientId = regResult.client_id;
                if (regResult.client_secret) oauth.clientSecret = regResult.client_secret;
              }
            } catch (e) {
              console.warn("[PluginsStore] Falha no registro dinâmico via RFC 7591:", e);
            }
          }
        }
      } catch (e) {
        console.warn("[PluginsStore] Auto-descoberta OAuth 2.1:", e);
      }
    }

    // Fallbacks if not discovered
    const cleanBase = baseUrl.replace(/\/$/, "");
    if (!oauth.authorizationUrl) {
      oauth.authorizationUrl = `${cleanBase}/authorize`;
    }
    if (!oauth.tokenUrl) {
      oauth.tokenUrl = `${cleanBase}/token`;
    }
    if (!oauth.clientId) {
      // Try direct dynamic registration on /register
      try {
        const regResult = await invoke<DynamicClientRegistrationResult>(
          "mcp_register_oauth_client",
          {
            registrationUrl: `${cleanBase}/register`,
            clientName: "Staggi Desktop",
            redirectUris: [oauth.redirectUri],
          }
        );
        if (regResult.success && regResult.client_id) {
          oauth.clientId = regResult.client_id;
          if (regResult.client_secret) oauth.clientSecret = regResult.client_secret;
        }
      } catch (err) {
        console.debug("[PluginsStore] Fallback /register failed:", err);
      }
      if (!oauth.clientId) {
        oauth.clientId = "staggi";
      }
    }

    // Persist discovered config on mcp
    this.updateMcp(mcpId, {
      authType: "oauth2",
      oauth2: { ...oauth },
    });

    const { verifier, challenge } = await createPKCEPair();
    const state = generateRandomString(32);
    const redirectUri = oauth.redirectUri;

    let port = 18420;
    try {
      const u = new URL(redirectUri);
      if (u.port) port = parseInt(u.port, 10);
    } catch (err) {
      console.debug("[PluginsStore] Failed parsing OAuth redirect port:", err);
    }

    // Store in-flight verifier and state
    this.updateMcp(mcpId, {
      oauth2: {
        ...oauth,
        codeVerifier: verifier,
        state,
      },
    });

    // Form OAuth 2.1 compliant authorization URL with S256 PKCE
    const authUrlObj = new URL(oauth.authorizationUrl);
    authUrlObj.searchParams.set("response_type", "code");
    authUrlObj.searchParams.set("client_id", oauth.clientId);
    authUrlObj.searchParams.set("redirect_uri", redirectUri);
    authUrlObj.searchParams.set("code_challenge", challenge);
    authUrlObj.searchParams.set("code_challenge_method", "S256");
    authUrlObj.searchParams.set("state", state);
    if (oauth.scopes && oauth.scopes.length > 0) {
      authUrlObj.searchParams.set("scope", oauth.scopes.join(" "));
    }

    const fullAuthUrl = authUrlObj.toString();

    // Start background loopback listener in Rust and give the TCP socket 150ms to bind before opening the browser
    const loopbackPromise = invoke<{
      success?: boolean;
      code?: string;
      state?: string;
      error?: string;
      error_description?: string;
    }>("mcp_start_oauth_loopback", {
      port,
      timeoutSecs: 120,
    });
    await new Promise((resolve) => setTimeout(resolve, 150));

    // Open browser with system opener
    try {
      const { openUrl } = await import("@tauri-apps/plugin-opener");
      await openUrl(fullAuthUrl);
    } catch {
      if (typeof window !== "undefined") {
        window.open(fullAuthUrl, "_blank");
      }
    }

    // Wait for the browser redirect callback
    const callbackResult = await loopbackPromise;

    if (!callbackResult.success || !callbackResult.code) {
      const err =
        callbackResult.error_description ||
        callbackResult.error ||
        "No authorization code returned.";
      throw new Error(err);
    }

    if (callbackResult.state && callbackResult.state !== state) {
      throw new Error("Invalid 'state' parameter returned by OAuth provider (CSRF mismatch).");
    }

    // Exchange authorization code for tokens using PKCE verifier
    const tokenResult = await invoke<OAuthTokenResponse>("mcp_exchange_oauth_code", {
      tokenUrl: oauth.tokenUrl,
      clientId: oauth.clientId,
      clientSecret: oauth.clientSecret || null,
      code: callbackResult.code,
      redirectUri,
      codeVerifier: verifier,
    });

    if (!tokenResult.success || !tokenResult.access_token) {
      throw new Error(
        tokenResult.error_description || tokenResult.error || "Falha ao obter tokens."
      );
    }

    const expiresAt = tokenResult.expires_in
      ? Date.now() + tokenResult.expires_in * 1000
      : undefined;

    this.updateMcp(mcpId, {
      authType: "oauth2",
      oauth2: {
        ...oauth,
        accessToken: tokenResult.access_token,
        refreshToken: tokenResult.refresh_token || oauth.refreshToken,
        tokenType: tokenResult.token_type || "Bearer",
        expiresAt,
        scopeGranted: tokenResult.scope,
        codeVerifier: undefined,
        state: undefined,
      },
    });

    // Test connection immediately to discover tools and confirm authentication
    await this.testMcp(mcpId);
    return true;
  }

  async submitManualOAuth2Code(mcpId: string, codeOrUrl: string): Promise<boolean> {
    const mcp = this.mcps.find((m) => m.id === mcpId);
    if (!mcp || !mcp.oauth2) {
      throw new Error("OAuth 2.1 configuration not found.");
    }

    const oauth = mcp.oauth2;
    let code = codeOrUrl.trim();

    if (code.includes("code=")) {
      try {
        const u = new URL(code.startsWith("http") ? code : `http://localhost/?${code}`);
        code = u.searchParams.get("code") || code;
      } catch (err) {
        console.debug("[PluginsStore] Failed parsing OAuth callback URL:", err);
      }
    }

    const redirectUri = oauth.redirectUri || "http://localhost:18420/oauth/callback";
    const verifier = oauth.codeVerifier || "";

    const tokenResult = await invoke<OAuthTokenResponse>("mcp_exchange_oauth_code", {
      tokenUrl: oauth.tokenUrl,
      clientId: oauth.clientId,
      clientSecret: oauth.clientSecret || null,
      code,
      redirectUri,
      codeVerifier: verifier,
    });

    if (!tokenResult.success || !tokenResult.access_token) {
      throw new Error(
        tokenResult.error_description ||
          tokenResult.error ||
          "Failed to exchange authorization code."
      );
    }

    const expiresAt = tokenResult.expires_in
      ? Date.now() + tokenResult.expires_in * 1000
      : undefined;

    this.updateMcp(mcpId, {
      authType: "oauth2",
      oauth2: {
        ...oauth,
        accessToken: tokenResult.access_token,
        refreshToken: tokenResult.refresh_token || oauth.refreshToken,
        tokenType: tokenResult.token_type || "Bearer",
        expiresAt,
        scopeGranted: tokenResult.scope,
      },
    });

    await this.testMcp(mcpId);
    return true;
  }

  async refreshOAuth2Token(mcpId: string): Promise<boolean> {
    const mcp = this.mcps.find((m) => m.id === mcpId);
    if (!mcp || !mcp.oauth2?.refreshToken) {
      throw new Error("No refresh token available for this server.");
    }

    const oauth = mcp.oauth2;
    const tokenResult = await invoke<OAuthTokenResponse>("mcp_refresh_oauth_token", {
      tokenUrl: oauth.tokenUrl,
      clientId: oauth.clientId,
      clientSecret: oauth.clientSecret || null,
      refreshToken: oauth.refreshToken,
    });

    if (!tokenResult.success || !tokenResult.access_token) {
      throw new Error(
        tokenResult.error_description || tokenResult.error || "Falha ao renovar access token."
      );
    }

    const expiresAt = tokenResult.expires_in
      ? Date.now() + tokenResult.expires_in * 1000
      : undefined;

    this.updateMcp(mcpId, {
      oauth2: {
        ...oauth,
        accessToken: tokenResult.access_token,
        refreshToken: tokenResult.refresh_token || oauth.refreshToken,
        tokenType: tokenResult.token_type || "Bearer",
        expiresAt,
        scopeGranted: tokenResult.scope || oauth.scopeGranted,
      },
    });

    return true;
  }

  disconnectOAuth2(mcpId: string) {
    const mcp = this.mcps.find((m) => m.id === mcpId);
    if (!mcp || !mcp.oauth2) return;
    this.updateMcp(mcpId, {
      oauth2: {
        ...mcp.oauth2,
        accessToken: undefined,
        refreshToken: undefined,
        expiresAt: undefined,
        scopeGranted: undefined,
        codeVerifier: undefined,
        state: undefined,
      },
      lastTestedStatus: "untested",
      lastTestedMessage: "Desconectado do provedor OAuth 2.1.",
    });
  }

  async discoverOAuth2Endpoints(issuerUrl: string): Promise<OAuthDiscoveryResult> {
    return await invoke<OAuthDiscoveryResult>("mcp_discover_oauth_endpoints", {
      issuerUrl: issuerUrl.trim(),
    });
  }

  async testMcp(id: string): Promise<McpTestResult> {
    const mcp = this.mcps.find((m) => m.id === id);
    if (!mcp) {
      throw new Error("MCP not found");
    }

    const auth = await this.ensureValidAuth(mcp);

    try {
      let res = await invoke<McpTestResult>("test_mcp_connection", {
        endpoint: mcp.endpoint,
        transport: mcp.transport,
        apiKey: auth.token ? auth.token.trim() : null,
        authHeader: auth.header || "Authorization",
      });

      // If auth_error and OAuth2 refresh token is available, attempt auto-refresh and retry once
      if (res.status === "auth_error" && mcp.authType === "oauth2" && mcp.oauth2?.refreshToken) {
        try {
          await this.refreshOAuth2Token(id);
          const refreshedAuth = await this.ensureValidAuth(mcp);
          res = await invoke<McpTestResult>("test_mcp_connection", {
            endpoint: mcp.endpoint,
            transport: mcp.transport,
            apiKey: refreshedAuth.token ? refreshedAuth.token.trim() : null,
            authHeader: refreshedAuth.header || "Authorization",
          });
        } catch (err) {
          console.warn("[PluginsStore] OAuth2 auto-refresh retry failed:", err);
        }
      }

      const testedStatus: McpServerItem["lastTestedStatus"] =
        res.status === "connected" || res.status === "ready"
          ? "connected"
          : res.status === "auth_error"
            ? "auth_error"
            : "unreachable";

      const updatedTools = res.tools && res.tools.length > 0 ? res.tools : mcp.tools || [];

      this.updateMcp(id, {
        lastTestedStatus: testedStatus,
        lastTestedMessage: res.message,
        tools: updatedTools,
      });

      return res;
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e || "Connection failed");
      this.updateMcp(id, {
        lastTestedStatus: "unreachable",
        lastTestedMessage: msg,
      });
      return {
        success: false,
        status: "unreachable",
        message: msg,
        tools: mcp.tools || [],
      };
    }
  }

  async callTool(
    mcpId: string,
    toolName: string,
    args: Record<string, unknown> = {}
  ): Promise<
    {
      result?: { content?: Array<{ text?: string } | string>; isError?: boolean };
      content?: Array<{ text?: string } | string>;
      error?: { message?: string };
      structuredContent?: Record<string, unknown>;
    } & Record<string, unknown>
  > {
    const mcp = this.mcps.find((m) => m.id === mcpId);
    if (!mcp) throw new Error("MCP server not found");

    const auth = await this.ensureValidAuth(mcp);

    type McpToolResult = {
      result?: { content?: Array<{ text?: string } | string>; isError?: boolean };
      content?: Array<{ text?: string } | string>;
      error?: { message?: string };
      structuredContent?: Record<string, unknown>;
    } & Record<string, unknown>;

    try {
      return await invoke<McpToolResult>("call_mcp_tool", {
        endpoint: mcp.endpoint,
        transport: mcp.transport,
        toolName,
        arguments: args,
        apiKey: auth.token ? auth.token.trim() : null,
        authHeader: auth.header || "Authorization",
      });
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err || "");
      if (
        (errMsg.includes("401") || errMsg.includes("AUTH_ERROR")) &&
        mcp.authType === "oauth2" &&
        mcp.oauth2?.refreshToken
      ) {
        await this.refreshOAuth2Token(mcpId);
        const refreshedAuth = await this.ensureValidAuth(mcp);
        return await invoke<McpToolResult>("call_mcp_tool", {
          endpoint: mcp.endpoint,
          transport: mcp.transport,
          toolName,
          arguments: args,
          apiKey: refreshedAuth.token ? refreshedAuth.token.trim() : null,
          authHeader: refreshedAuth.header || "Authorization",
        });
      }
      throw err;
    }
  }

  toggleSkill(id: string) {
    this.skills = this.skills.map((s) => (s.id === id ? { ...s, active: !s.active } : s));
    this.saveSkills();
  }

  addMcp(mcp: Omit<McpServerItem, "id">): McpServerItem {
    const newItem: McpServerItem = {
      ...mcp,
      id: `mcp-${Date.now()}`,
    };
    this.mcps = [...this.mcps, newItem];
    this.saveMcps();
    return newItem;
  }

  importMcpJson(rawJson: string): McpServerItem[] {
    const parsed = JSON.parse(rawJson);
    const added: McpServerItem[] = [];

    const serversObj = parsed.mcpServers || parsed;
    for (const [key, val] of Object.entries(serversObj)) {
      if (typeof val !== "object" || val === null) continue;
      const v = val as {
        url?: string;
        endpoint?: string;
        command?: string;
        headers?: Record<string, unknown>;
        authHeader?: string;
        apiKey?: string;
        name?: string;
        desc?: string;
        transport?: "streamable-http" | "sse" | "stdio";
        oauth2?: Partial<McpOAuth2Config> & Record<string, unknown>;
        oauth?: Partial<McpOAuth2Config> & Record<string, unknown>;
      };
      const endpoint = v.url || v.endpoint || "";
      if (!endpoint) continue;

      let apiKey = "";
      let authHeader = "Authorization";
      if (v.headers && typeof v.headers === "object") {
        for (const [hKey, hVal] of Object.entries(v.headers)) {
          if (typeof hVal === "string") {
            authHeader = hKey;
            apiKey = hVal.replace(/^Bearer\s+/i, "");
            break;
          }
        }
      }

      let authType: McpAuthType = apiKey ? "api_key" : "none";
      let oauth2Config: McpOAuth2Config | undefined = undefined;

      const rawOauth = (v.oauth2 || v.oauth) as Record<string, unknown> | undefined;
      if (rawOauth && typeof rawOauth === "object") {
        authType = "oauth2";
        const str = (k: string, ...alts: string[]): string | undefined => {
          for (const key of [k, ...alts]) {
            if (typeof rawOauth[key] === "string" && rawOauth[key]) return rawOauth[key] as string;
          }
          return undefined;
        };
        oauth2Config = {
          issuerUrl: str("issuer", "issuerUrl"),
          authorizationUrl: str("authorizationUrl", "auth_url", "authorization_endpoint") || "",
          tokenUrl: str("tokenUrl", "token_url", "token_endpoint") || "",
          clientId: str("clientId", "client_id") || "",
          clientSecret: str("clientSecret", "client_secret"),
          scopes: Array.isArray(rawOauth.scopes)
            ? (rawOauth.scopes as string[])
            : typeof rawOauth.scope === "string"
              ? rawOauth.scope.split(" ")
              : [],
          redirectUri:
            str("redirectUri", "redirect_uri") || "http://localhost:18420/oauth/callback",
          accessToken: str("accessToken", "access_token"),
          refreshToken: str("refreshToken", "refresh_token"),
          expiresAt:
            typeof rawOauth.expiresAt === "number"
              ? rawOauth.expiresAt
              : typeof rawOauth.expires_at === "number"
                ? rawOauth.expires_at
                : undefined,
        };
      }

      const transport =
        v.command || v.transport === "stdio"
          ? "stdio"
          : endpoint.includes("/sse") || v.transport === "sse"
            ? "sse"
            : "http";
      const name = key || "mcp-server";

      const existing = this.mcps.find((m) => m.name === name || m.endpoint === endpoint);
      if (existing) {
        this.updateMcp(existing.id, {
          name,
          endpoint,
          transport,
          authType: authType !== "none" ? authType : existing.authType,
          apiKey: apiKey || existing.apiKey,
          authHeader: authHeader || existing.authHeader,
          oauth2: oauth2Config || existing.oauth2,
        });
        added.push(existing);
      } else {
        const newItem = this.addMcp({
          name,
          type: "Custom MCP Server",
          transport,
          endpoint,
          active: true,
          desc: `Configured via MCP JSON (${name})`,
          authType,
          apiKey: apiKey || undefined,
          authHeader,
          oauth2: oauth2Config,
        });
        added.push(newItem);
      }
    }
    return added;
  }

  removeMcp(id: string) {
    this.mcps = this.mcps.filter((m) => m.id !== id);
    this.saveMcps();
  }

  addSkill(skill: Omit<SkillDefinition, "id">) {
    const cleanSlug =
      skill.slug && skill.slug.trim()
        ? skill.slug
            .trim()
            .toLowerCase()
            .replace(/^\/+/, "")
            .replace(/[^a-z0-9_-]+/g, "-")
        : getSkillSlug(skill as SkillDefinition);

    const newItem: SkillDefinition = {
      ...skill,
      slug: cleanSlug,
      id: `skill-${Date.now()}`,
    };
    this.skills = [newItem, ...this.skills];
    this.saveSkills();
    return newItem;
  }

  updateSkill(id: string, updated: Partial<SkillDefinition>) {
    this.skills = this.skills.map((s) => {
      if (s.id !== id) return s;
      const merged = { ...s, ...updated };
      if (updated.slug !== undefined || updated.name !== undefined) {
        merged.slug =
          merged.slug && merged.slug.trim()
            ? merged.slug
                .trim()
                .toLowerCase()
                .replace(/^\/+/, "")
                .replace(/[^a-z0-9_-]+/g, "-")
            : getSkillSlug(merged);
      }
      return merged;
    });
    this.saveSkills();
  }

  removeSkill(id: string) {
    this.skills = this.skills.filter((s) => s.id !== id);
    this.saveSkills();
  }

  restoreDefaultSkills() {
    const defaultIds = new Set(DEFAULT_SKILLS.map((d) => d.id));
    const userCustomSkills = this.skills.filter((s) => !defaultIds.has(s.id));
    this.skills = [...userCustomSkills, ...DEFAULT_SKILLS];
    this.saveSkills();
  }
}

export const pluginsStore = new PluginsStore();
