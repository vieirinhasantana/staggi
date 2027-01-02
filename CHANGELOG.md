# Changelog

All notable changes to **Staggi** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [0.2.98] - 2027-01-02

### Added
- **`/today` Cockpit Redesign & `/news` Skill**:
  - Redesigned the `/today` workspace cockpit with prioritized advisor actions, compact layout, and right rail (`TodayRightRail.svelte`).
  - Added `/news` skill for client-linked market news and renamed `/reuniao` to `/meeting`.
- **Unit Test Suite & Engineering Standards (`AGENTS.md`, Vitest, ESLint, Prettier)**:
  - Configured Vitest (`storage`, `formatters`, `parsers`, `services` — 18 passing tests), Prettier formatting, and strict ESLint (`no-explicit-any: error`, `svelte/require-each-key: error`, `no-empty: error`).
  - Added `AGENTS.md` coding standards for the monorepo and `app_desktop`.

### Changed & Improved
- **Modularization & Code Splitting**:
  - Split heavy components and services (`SettingsModal`, `ChatHistoryDrawer`, `ActionConfirmModal`, `pdfExportService` + `pdfExtraSections`, `SlashCommandMenu`, `ChatWorkspaceMessage`, `McpToolsDrawer`, `McpAddServerPanel`, `McpAuthDrawer`, `llmHttpFallback`, `reportDispatchers`), reducing main client bundle size.
  - Centralized storage (`storage.ts`), formatters (`formatters.ts`), and gated Instant Views (`/today`, `/overview`, `/markets`, `/portfolios`, `/research`) on `pluginsStore.hasStaggiMcp`.

### Fixed
- **Windows/Linux Window Rendering & Telegram Persistence**:
  - Used solid dark surface on Windows/Linux and disabled native DWM shadow to eliminate square border artifacts.
  - Auto-persisted Telegram channel toggle and pairing state in `SettingsNotificationsTab.svelte`.

---

## [0.2.97] - 2026-12-30

### Changed & Improved
- **Scoped Alerts Tab Visibility (`SettingsModal.svelte`)**:
  - Displayed the **Alerts** settings tab only when an active MCP server exposes Staggi's alert tools (`get_notification_preferences` or `list_pending_notifications`), keeping it hidden when using unrelated MCPs (e.g. Monday.com, GitHub).
- **Voice Task Routing for External MCPs (`geminiService.ts`)**:
  - Updated `[VOICE_TRANSCRIPT]` routing so spoken dev/productivity tasks targeting connected external MCPs (Monday, Linear, Jira, GitHub) execute directly without requesting a financial client or account, while preserving full financial focus elsewhere.

---

## [0.2.96] - 2026-12-30

### Fixed
- **Telegram Pairing & MCP Response Unwrapping (`SettingsNotificationsTab.svelte`)**:
  - Unwrapped the JSON-RPC `result` envelope returned by `pluginsStore.callTool(...)` before reading `structuredContent` / `content` in **Settings → Alerts**, fixing false "Bot Not Configured" errors during 1-click Telegram pairing.

---

## [0.2.95] - 2026-12-30

### Added
- **Native OS Notifications (`desktopNotificationService.svelte.ts`, `tauri-plugin-notification`, `window.rs`)**:
  - Background `desktopNotificationWatcher` polls unread account action alerts and dispatches native OS notifications (macOS Notification Center, Windows, Linux) with deduplicated ID tracking.
  - Added **Test OS Notification** button in **Settings → Alerts**.
- **1-Click Official Telegram Bot Integration (`SettingsNotificationsTab.svelte`)**:
  - Added 1-click pairing (`Connect Telegram`) via `@staggi_bot` deep links, automatic status polling, **Disconnect**, and **Test Telegram** alert dispatch.
- **Skill Authorized MCPs Autocomplete (`SettingsSkillsTab.svelte`)**:
  - Added a searchable multi-select dropdown powered by `pluginsStore.mcps` with keyboard navigation (`ArrowUp`/`ArrowDown`/`Enter`/`Escape`) when creating or editing skills.
- **List Search, Filtering & Pagination (`ListFilterToolbar.svelte`, `ListPaginationBar.svelte`)**:
  - Added unified search, filter pills, and pagination across MCPs, Skills, Automations, Second Brain, and Alerts tabs.

### Changed & Improved
- **Dynamic MCP Tool Routing (`geminiService.ts`)**:
  - Removed rigid regex/allowlist filtering on outbound/mutation MCP tools so the planner LLM always sees all active tools and decides dynamically from context.
- **English UI & Empty Create Forms**:
  - Standardized remaining hardcoded Portuguese UI strings, tooltips, placeholders, error messages, and tray menu labels to English.
  - Ensured create forms in MCPs, Skills, and Automations start empty instead of pre-filling sample data.
  - Marked built-in Instant View skills (`/today`, `/overview`, `/markets`, `/portfolios`, `/research`) as non-editable.

---

## [0.2.90] - 2026-12-24

### Changed & Improved
- **Pure Native Rust Win32 `/browser` Capture (`browser.rs`, `Cargo.toml`)**:
  - Replaced Windows PowerShell (`Add-Type`) browser detection, URL extraction, and screenshot fallback with native Win32 / COM APIs (`EnumWindows`, `QueryFullProcessImageNameW`, `IUIAutomation`, `BitBlt`, `GetDIBits`, and `png` encoder).
  - Works seamlessly on restricted corporate Windows machines running PowerShell in `ConstrainedLanguage` mode without requiring administrator privileges.

---

## [0.2.89] - 2026-12-24

### Fixed
- **Windows `/browser` Screenshot Fallback (`browser.rs`)**:
  - Enabled `-STA` mode in `run_windows_powershell()` so `System.Windows.Forms` / `UIAutomationClient` / `CopyFromScreen` execute reliably in headless PowerShell.
  - Added `SetProcessDPIAware()` and Win32 `GetSystemMetrics` fallback in `capture_windows_screenshot_base64()`, and surfaced real PowerShell/filesystem errors when screen capture fails.

---

## [0.2.88] - 2026-12-24

### Added
- **Institutional HTML Email Clipboard & Builder (`institutionalEmailHtml.ts`, `pdfExportService.ts`, `ChatMessageItem.svelte`)**:
  - Added `buildInstitutionalEmailHtml()` and `copyRichEmailToClipboard()` so clicking Email copies both rich `text/html` (Trade Ideas institutional template) and `text/plain` to the clipboard alongside opening `mailto:`.
- **Client `preferred_language` Resolution (`languageDetect.ts`, `ChatMessageItem.svelte`, `geminiService.ts`)**:
  - Added `resolveCommunicationLanguage()` prioritizing client `preferred_language` from DB/table, Second Brain language preferences, chat language, and phone country code for both Email and WhatsApp.

### Changed & Improved
- **Automatic MCP JSON-to-Markdown Formatting (`markdownRenderer.ts`, `geminiService.ts`)**:
  - Added `formatJsonValueToMarkdown()` so raw ` ```json ` / ` ```JSON ` blocks or JSON dumps returned by any AI model are automatically formatted into clean Markdown tables and executive bullet lists.
  - Reinforced MCP tool output formatting rules in `geminiService.ts` to prevent raw JSON echoes across all model providers.

---

## [0.2.87] - 2026-12-24

### Changed & Improved
- **Language-Matched Email & WhatsApp Drafting (`geminiService.ts`, `messageActions.ts`, `languageDetect.ts`)**:
  - Added automatic conversation language detection (`pt`, `en`, `es`) so drafted proposal emails, contextual CTAs, `mailto:` links, and WhatsApp messages strictly match the chat language.
  - Aligned proposal email drafting with Staggi's institutional Trade Ideas standard (`Ordens Propostas & Métricas de Execução`, `Racional Estratégico`, `Alinhamento aos Objetivos`) and WhatsApp drafting with brief descriptions and native bold formatting.
- **Premium Plain-Text Formatter (`plainTextEmailFormatter.ts`, `ChatMessageItem.svelte`, `pdfExportService.ts`)**:
  - Stripped internal `staggi-*` / `json` blocks and audit banners from `mailto:` and `wa.me` outputs, converted Markdown tables into clean executive bullet lines, and eliminated mid-word truncation.
  - Scoped table-row `mailto:` and WhatsApp click actions strictly to the clicked client row so multi-client tables never leak context from other clients.

### Fixed
- **Fenced ` ```JSON ` Block Rendering (`markdownRenderer.ts`, `messageActions.ts`, `ChatMessageItem.svelte`)**:
  - Normalized fenced ` ```json ` / ` ```JSON ` blocks (including missing newlines) and pretty-printed JSON with clean `<pre><code>` styling.

---

## [0.2.86] - 2026-12-24

### Changed & Improved
- **Tray-Only Launcher Mode (`lib.rs`, `tauri.conf.json`)**:
  - Set `ActivationPolicy::Accessory` on macOS so Staggi runs strictly as a menu bar icon near the clock without appearing in the Dock.
  - Enabled `"skipTaskbar": true` on the `main` window so it stays hidden from the Windows/Linux taskbar and lives only in the system tray.

### Fixed
- **Global `Ctrl+Space` Spotlight Toggle (`lib.rs`, `window.rs`)**:
  - Updated the `Control+Space` / `CommandOrControl+Space` global shortcut to call `toggle_window(app)` instead of `open_spotlight_window(app)`, so pressing `Ctrl+Space` both opens and closes Spotlight.

---

## [0.2.85] - 2026-12-23

### Fixed
- **Windows `/browser` Capture & PowerShell Encoding (`browser.rs`, `SpotlightBar.svelte`)**:
  - Switched Windows PowerShell execution to UTF-16LE `-EncodedCommand` with UTF-8 stdout, added `UIAutomationClient` fallback to direct screen capture, surfaced real backend errors on `/browser`, and removed the unsolicited `Auto-ready` browser chip.
- **AI Source Vault Persistence (`aiProviderState.svelte.ts`, `SettingsAiTab.svelte`)**:
  - Fixed `reloadFromStorage()` overwriting encrypted vault credentials when opening Settings.
- **Chart Number & Unit Parsing (`GenericTableChart.svelte`)**:
  - Fixed BR/US thousand/decimal parsing, `K`/`M`/`B` suffix scaling, and skipped auto-charting key-value tables with mixed units.

---

## [0.2.84] - 2026-12-23

### Changed & Improved
- **Zero-Prompt Encrypted Local Vault (`secrets.rs`, `Cargo.toml`)**:
  - Replaced OS `keyring` (which triggered repeated macOS Keychain password prompts on app launch/updates) with a silent, locally encrypted AES-256-GCM vault (`vault.enc` with `0600` permissions).
- **MCP Tool Timeout & Parakeet Mirrors (`client.rs`, `parakeet.rs`)**:
  - Increased MCP tool execution timeout from `20s` to `90s` to prevent premature `Invalid response received` errors.
  - Added multi-mirror fallback (GitHub Releases + `hf-mirror.com` + HuggingFace + `STAGGI_PARAKEET_BASE_URL`) for Parakeet TDT v3 model downloads on restricted networks.

### Fixed
- **Windows Chrome `/browser` Capture (`browser.rs`)**:
  - Added `LegacyIAccessiblePattern` URL fallback, `[IntPtr]::Zero` window handle check, and automatic screenshot fallback when Chrome omits the address bar value.

---

## [0.2.83] - 2026-12-23

### Added
- **OS Keyring Secret Storage (`secrets.rs`, `secureStorage.ts`)**:
  - Migrated AI provider API keys, AWS Bedrock credentials, and MCP OAuth/API secrets out of plaintext `localStorage` into the native OS Keychain / Credential Manager (`keyring`), with automatic one-time migration.
- **Screen Privacy Shield Toggle (`SettingsModal.svelte`, `+page.svelte`)**:
  - Added an interactive **Privacy On / Off** toggle in Settings (`set_content_protected`) so Staggi can be hidden cleanly from screenshots and screen sharing on demand.

### Security
- **Anti-SSRF Guard in `/browser` (`browser.rs`)**:
  - Added `is_safe_public_url` and redirect validation to `fetch_url_text` to block `localhost`, private/loopback IP ranges, and cloud metadata endpoints (`169.254.169.254`).

---

## [0.2.82] - 2026-12-23

### Fixed
- **Windows TLS & OAuth `/token` Connectivity (`Cargo.toml`, `oauth.rs`)**:
  - Switched `reqwest` from `rustls-tls` to `default-tls` (native OS TLS / Windows Schannel & system root certificates) and included full underlying error causes on `/token` and refresh requests.
- **Updater Error Reporting (`updaterService.svelte.ts`)**:
  - Surfaced real string errors and pending-platform states instead of masking them behind a generic internet connection fallback.

---

## [0.2.81] - 2026-12-23

### Added
- **Windows Native `/browser` Tab Capture (`browser.rs`)**:
  - Implemented native active-browser detection and URL/title extraction on Windows via `UIAutomationClient` across Chrome, Edge, Brave, Arc, Firefox, and Opera.
  - Added URL text extraction and Windows screen capture fallback (`capture_windows_screenshot_base64`) for logged-in pages.

---

## [0.2.80] - 2026-12-23

### Added
- **Local Ollama AI Provider (`ollama.rs`, `aiProviderState.svelte.ts`, `SettingsAiTab.svelte`)**:
  - Added full support for local Ollama instances with configurable Server URL, `/api/tags` model discovery, connection verification, and `/api/chat` completions.
- **Monochrome Provider Brand Icons (`AiProviderIcon.svelte`)**:
  - Added clean monochrome SVG brand marks for Gemini, OpenAI, Anthropic, AWS Bedrock, and Ollama.

### Changed & Improved
- **AI Source Settings Redesign (`SettingsAiTab.svelte`)**:
  - Rebuilt AI Source settings with a clean sidebar + detail pane layout inspired by macOS System Settings.
  - Model and Reasoning Depth parameters now appear only after the provider connection is verified.
- **Complete English Localization**:
  - Translated remaining Portuguese alerts, toasts, OAuth 2.1 callback pages, tray menu items, relative time labels, and backend error messages across `SpotlightBar.svelte`, `tasksState.svelte.ts`, `SettingsMcpsTab.svelte`, `SettingsModal.svelte`, `en.ts`, `formatters.ts`, `lib.rs`, `oauth.rs`, `client.rs`, and `gemini.rs`.

### Fixed
- **Bedrock Configured Status**: Fixed AWS Bedrock falsely displaying as configured when another AI provider was active (`isProviderConfigured` / `isProviderValidated`).
- **Ollama Connection Button**: Fixed `Test Connection` remaining enabled when the Ollama Server URL was empty.
- **Sticky `/browser` Auto-ready Pill (`SpotlightBar.svelte`)**: Cleared `detectedBrowserTab` on send and tracked dismissed/used URLs so the browser pill does not remain stuck after use.
- **WKWebView Chat Transparency**: Fixed intermittent transparent/disappearing chat container rendering in `+page.svelte`, `SpotlightBar.svelte`, and `ChatMessageItem.svelte`.

---

## [0.2.65] - 2026-12-23

### Added
- **Native Browser Tab Intelligence (`browser.rs`, `SpotlightBar.svelte`)**:
  - Added macOS native active-browser detection (`peek_active_browser_tab`) and multi-tier context capture (`capture_active_browser_context`: Apple Events DOM/selection, clean URL text fetch, and `screencapture` visual fallback) across Chrome, Safari, Arc, Brave, and Edge.
  - Added automatic `Auto-ready` browser tab pill in Spotlight and `/browser {question}` slash command for instant page Q&A without browser extensions.

### Changed & Improved
- **Component & Service Modularization**:
  - Extracted shared `mcpBridge.ts` (`findMcpWithTool`, `unwrapMcpPayload`) to eliminate duplication across `marketWorkspaceService.svelte.ts` and `workflowService.svelte.ts`.
  - Split `MarketsView.svelte` into reusable `MacroCalendarPanel.svelte` and `StrengthAndCotPanel.svelte`.
  - Replaced duplicated MCP badge blocks in `SettingsMcpsTab.svelte` with a data-driven `MCP_BADGE_META` map and removed unused `ActionButtons.svelte` and `FreshnessIndicator.svelte`.

### Fixed
- **Tauri Package Alignment**:
  - Pinned `@tauri-apps/api` to `~2.12.0` (`2.12.5`) in `package.json` to match Rust `tauri` crate (`v2.12.7`).

---

## [0.2.55] - 2026-12-23

### Changed & Improved
- **Natural Chat Thinking State (`+page.svelte`, `AnalysisProgressChecklist.svelte`)**:
  - Replaced generic `"Processing request"` checklist headers on casual messages with a clean inline `Thinking...` indicator, reserving multi-step checklists strictly for real tool/analysis executions and displaying the active step title dynamically.

---

## [2.5.0] - 2026-12-23

### Added
- **MRKT-Inspired Market & Macro Intelligence Workspace**:
  - Added `/today` Morning Cockpit (`TodayView.svelte`) with live Risk-On / Risk-Off / Mixed macro regime badge, daily playbook, priority clients ranked by NAV, suitability & concentration breaches, open tasks, idle cash, upcoming payouts, and Client Care birthdays with 1-click Email/WhatsApp actions.
  - Added `MarketsView.svelte` sub-tabs for **Chart & Driver** (including *"Why It Moved"* with book exposure), **Macro Calendar** (FOMC, Copom, CPI, Payroll with forecast ranges, hawkish/dovish playbooks, and exposed clients), and **Strength & COT** (1D/1W/1M Relative Strength Heatmap and CFTC COT institutional positioning).
- **Local Live Voice Capture with NVIDIA Parakeet TDT**:
  - Added dual microphone + system audio capture (`capture.rs`, `parakeet.rs`) with local Parakeet TDT transcription and automatic meeting summary/task extraction.
- **Dynamic Charts & Heatmaps (`GenericTableChart.svelte`)**:
  - Added automatic rendering for multi-series line charts, grouped vertical column charts, and correlation/confusion/monthly-return **Heatmaps**.
- **Executive A4 Landscape PDF Reports (`pdfExportService.ts`, `pdfHtmlTemplate.ts`)**:
  - Added dedicated Page 1 Macro Scenario (rates, FX, charts) before portfolio pages, region/currency breakdowns, monthly returns heatmap, and native quant vector charts.

### Changed & Improved
- **Simplified Rebalancing Card (`PortfolioDistributionCard.svelte`)**:
  - Redesigned into a single-view side-by-side layout (compact Donut + 1-line `Current → Target` rows with `Buy` / `Sell` / `Hold` indicators and 1-click **Generate Order Basket** / **Simulate Risk** actions).
- **Full English UI Standardization**:
  - Standardized all remaining UI labels, cards, email/WhatsApp templates, tooltips, and update notifications to English.
- **Removed `/today` Demo Fallback**:
  - `workflowService.getTodayBrief` now requires live Staggi MCP data and surfaces explicit connection/tool errors with a Retry button instead of falling back to demo data.

### Fixed
- **Linux Release & CI Builds**:
  - Updated Linux release runner to `ubuntu-24.04` with `libasound2-dev` for `alsa-sys` and `ort-sys` (glibc 2.38+) compatibility.
- **OAuth Loopback & AWS Bedrock**:
  - Improved OAuth 2.1 loopback listener handling and AWS Bedrock connection validation.

---

## [0.1.35] - 2026-12-17

### Fixed
- **OAuth Loopback Listener**:
  - Looped loopback listener past empty/favicon browser preconnects and awaited socket bind before opening browser.

---

## [0.1.30] - 2026-11-29

### Added
- **Real-Time Live Speech Streaming & Conversation Capture**:
  - Continuous live microphone speech streaming with word-by-word interim updates directly typed into the Spotlight bar.
  - Native Voice Activity Detection (VAD) with adaptive silence timer (auto-commit and instant processing upon speech completion).
  - Multi-engine verbatim transcription pipeline integrating Web Speech API, OpenAI Whisper (`whisper-1`), Gemini Multimodal Audio (`inline_data`), and local `faster-whisper`.
  - Automatic fiduciary meeting minute extraction (`/reuniao`) on recorded audio ingestion (`.mp3`, `.m4a`, `.wav`, `.webm`, `.ogg`, `.flac`).
  - Seamless zero-click auto-dispatch for instant processing of spoken client conversations.

### Fixed & Improved
- **AWS Bedrock Test Connection & Windows Stability**:
  - Resolved borrow-checker lifetime and payload structure issues during isolated Bedrock connection validation.
  - Eliminated mock/dummy audio transcript hallucinations, guaranteeing strict verbatim capture of real conversations.
  - Optimized Spotlight responsive rendering for fluid performance across macOS and Windows.

---

## [0.1.26] - 2026-11-27

### Added
- **Native PDF Document Layer Extraction**:
  - Implemented backend PDF stream decompressor (`flate2`/ZlibDecoder) and parser for text objects (`BT...ET`, `Tj`, `TJ` arrays, octal escape decoding).
  - Wired into `readFileAsAttachment` and prompt builder to feed full extracted financial tables and text into AI context.
- **Multinational Institutional PDF Factsheet Export**:
  - Redesigned PDF exports to match top-tier global wealth managers (BlackRock, Morgan Stanley factsheets).
  - Two-page vector report featuring SVG Donut chart, allocation ribbon, dual-bar comparative analysis (Current vs. Target), master portfolio audit table, and Investment Committee execution blocks.
- **Dynamic Continuous AI Thinking Ticker**:
  - Replaced static bracketed tool dumps with smooth, ChatGPT-like continuous action tickers that dynamically adapt to any running MCP tool in clean English.

### Changed & Improved
- **Generalized MCP Function-Calling Architecture**:
  - Decoupled function calling router and system instructions from specific MCP servers or hardcoded tool names, ensuring agnostic, plug-and-play support for any arbitrary MCP server.
- **Strict Conditional Chart Rendering**:
  - Refined portfolio distribution parsing rules so that pure account lookups, client searches, or transaction listings output clean Markdown tables rather than triggering unwanted allocation charts.
- **On-Demand PDF Report Actions**:
  - PDF export buttons appear strictly when requested by the user, formatted on a single line alongside copy action.
- **Full English Standardization**:
  - All report templates, toasts, actions, and UI labels standardized in professional English.

---

## [0.1.25] - 2026-11-26

### Added
- **File Attachment & Drag & Drop in Spotlight**:
  - Drag-and-drop dropzone and paperclip file selector directly inside Spotlight bar supporting PDFs, CSVs, Excel spreadsheets, TXT, JSON, and financial documents.
  - Interactive file chips with file sizes, custom category icons, and contextual prompt injection.
- **Portfolio Rebalancing & Target Structure Visual Card**:
  - Dynamic parsing and rendering of *Estrutura Alvo Consolidada (Pós-Rebalanceamento)*.
  - Interactive fiduciary card featuring side-by-side comparison (Atual vs. Alvo), allocation deltas (+/- %), action chips (*Aportar*, *Reduzir*, *Manter*), and Donut chart.
- **Institutional Reporting Standards in Core MCP**:
  - Backend reporting suite in `staggi-mcp` for Account Positions (`generate_portfolio_position_report`, `send_portfolio_position_report_email`) and Portfolio Rebalancing Proposals (`generate_portfolio_rebalance_report`, `send_portfolio_rebalance_proposal_email`).
  - Standardized institutional email template with gradient header, metrics grid, and compliance disclaimers.

### Changed & Fixed
- **Clean Chat Interface & On-Demand Report Download**:
  - Removed permanent action button bars from messages and cards to keep a clean, minimalist fiduciary UI.
  - PDF download action only appears on-demand when explicitly requested by the user.
- **Spotlight Tasks Indicator**:
  - Tasks counter badge now strictly hides when there are no active background tasks.
- **Send Flow & Generation Guard**:
  - Replaced message queueing with responsive button state disabling while generating.

---

## [0.1.22] - 2026-11-25

### Fixed
- **Amazon Bedrock Converse API & Smart Cross-Region Routing**:
  - Adopted AWS Bedrock modern Converse API (`/converse`) as primary conversation protocol with automatic fallback to `InvokeModel`.
  - Added intelligent runtime region routing: automatically routes US cross-region inference profiles (`us.*`) and Nova models to compute regions (`us-east-1`), completely eliminating HTTP 400 ValidationException errors when using regional credentials (e.g. `sa-east-1`).
  - Standardized message roles (`user` / `assistant`), merged consecutive identical roles, and ensured conversations always start with a user message.
  - Upgraded Bedrock connection test to execute a real 1-token live invocation test for early validation of AWS Model Access permissions.
- **Executive UI Progress & Thinking State**:
  - Standardized all AI thinking states to clean executive English (`Thinking...`), removing intermediate Portuguese messages.
  - Enforced strict anti-metalanguage directives in system instructions.

---

## [0.1.21] - 2026-11-25

### Fixed
- **Amazon Bedrock Cross-Region Inference Profiles**:
  - Automatically resolve model IDs to cross-region system-defined inference profiles (`us.<model_id>`), resolving AWS 400 Bad Request on-demand invocation errors.
- **MCP Tool Invocation & Dynamic Tool Calling**:
  - Automated dynamic tool planning and multi-tool parallel calling with session schema caching.
  - Enhanced Brazilian/US asset ticker recognition and client portfolio disambiguation logic.
- **Windows Build Compatibility**:
  - Wrapped WebView2 environment configuration in `unsafe` blocks for Rust 2024 edition compatibility.

---

## [0.1.2] - 2026-11-25

### Added
- **Amazon Bedrock Provider with AWS SigV4**:
  - Direct native integration with Amazon Bedrock using AWS Signature Version 4 (SigV4) cryptographic signing in Rust.
  - Dedicated configuration UI in Settings for AWS Access Key ID, Secret Access Key, Region selection (`us-east-1`, `us-west-2`, `sa-east-1`, etc.), and optional Session Token (STS/SSO).
  - Out-of-the-box support for Anthropic Claude models on Bedrock (Claude 3.5 Sonnet v2, Claude 3.5 Haiku, Claude 3 Haiku), Amazon Nova (Nova Pro, Nova Lite), and Meta Llama 3.3 70B.
  - Dynamic discovery of active foundation models enabled on the AWS account via Bedrock API.
- **Native Always-On Screen Capture Protection**:
  - Enforced OS-level content protection (`contentProtected: true` in Tauri) across all platforms to prevent screenshots, screen recording, and window capture in video conferencing software.

### Changed
- **Spotlight Bar Placeholder**:
  - Standardized on a clean, fixed English placeholder (`"Ask anything, search tickers or type / for skills..."`) without text rotation or jumping animations.
- **MCP Settings UI Refinement**:
  - Cleaned up redundant status tags (`CUSTOM MCP SERVER`, `MARKET DATA MCP`, `NATIVE`, `HTTP`) for a cleaner card layout.
- **Windows Overlay Scrollbars & Performance Optimization**:
  - Standardized modern macOS-style overlay scrollbars across Windows, macOS, and Linux.
  - Eliminated UI lag on Windows builds by enabling hardware acceleration and optimizing backdrop filters.

### Fixed
- **MCP Streamable HTTP Session ID Handshake**:
  - Fixed `400 Bad Request: Missing session ID` errors during `tools/call` executions (e.g. `list_clients`).
  - Added full lifecycle session preservation (`initialize` -> `notifications/initialized` -> `tools/call`), propagating the `mcp-session-id` header across both direct HTTP and SSE transports with automatic re-handshake recovery.

---

## [0.1.1] - 2026-11-24

### Added
- **Full OAuth 2.1 Protocol Suite for MCP**:
  - Implemented RFC 8414 Authorization Server Metadata auto-discovery (`/.well-known/oauth-authorization-server`, `/.well-known/openid-configuration`, and `/.well-known/oauth-protected-resource`).
  - Dynamic Client Registration (RFC 7591) for automatic client registration on `/register` without manual credential creation.
  - Proof Key for Code Exchange (PKCE) with `S256` (RFC 7636).
  - Built-in temporary HTTP loopback listener (RFC 8252) on `127.0.0.1:18420` for seamless system browser redirection and authorization code capture.
  - Automatic token expiration tracking and silent refresh via refresh tokens.
- **Zero-Config MCP Integration**:
  - Connecting an MCP server with OAuth 2.1 now requires only the server URL; all endpoints, client registration, and PKCE tokens are resolved automatically.
  - Added optional collapsible advanced settings for manual override if desired.
- **Streamable HTTP Transport for MCP**:
  - Modern HTTP transport (`http`) is now the default for HTTP/HTTPS MCP endpoints, supporting standard JSON-RPC over HTTP and FastMCP session handshakes.
  - Intelligent route detection automatically tests and falls back to `/mcp` endpoints when root URLs return HTTP 404 or 405.
- **Automated Email Dispatch for Background Tasks**:
  - Direct email dispatch triggered automatically on task completion with validated recipient addresses.
  - Clean, executive HTML email reports focusing strictly on portfolio monitoring, data tables, and advisor actionables.

### Changed
- Clean default slate: Kept only Yahoo Finance (`builtin://yahoo-finance`) as the default configured MCP; removed legacy mock MCPs and mock skills.
- Default transport for HTTP/HTTPS servers changed from legacy `sse` to `http` (Streamable HTTP).
- Local storage automatic migration to normalize legacy MCP records and clean up obsolete entries.
- Task completion notifications now exclusively use non-blocking toast alerts (`toastStore`) instead of intrusive banner overlays.

### Fixed
- Fixed Svelte 5 rune execution in `automationEmailService` by migrating to `.svelte.ts`.
- Fixed `effect_update_depth_exceeded` infinite loop in Settings tabs using `untrack` and lifecycle hooks.
- Corrected table and LaTeX formatting artifacts in automation email previews.

## [0.1.0] - 2026-11-21

### Added
- **Spotlight Bar (Command Center)**: Desktop overlay with global keyboard shortcut (`Cmd/Ctrl + Shift + Space`) for rapid financial queries, ticker lookups, and specialized analytical skills.
- **Multi-Asset Card Visualizations**:
  - `ValuationProjectionCard`: Graham Intrinsic Model and Bazin Ceiling Price (DY 6%) with margin of safety indicators.
  - `AssetDividendsCard`: 5-year dividend yield evolution and declared distributions schedule.
  - `AssetQuoteCard`: Intraday price ranges, liquidity volume, market cap, and multiple metrics.
  - `CorporateEventsCard`: Material disclosures, earnings announcements, and categorized corporate radar.
  - `ComparisonTableCard`: Cross-asset peer multiple comparisons.
  - `AssetProfileCard`: Identifier sheets (ISIN, CUSIP, Bloomberg Ticker), asset class, domicile, and tax status.
- **Model Context Protocol (MCP) Client**:
  - Support for `stdio` and `sse` transport protocols.
  - Default integrations: Yahoo Finance, FinanceDatabase (300k+ assets), Equibles ETF Holdings, US Treasury Yield Curve, Bond Intelligence, and TickerInside Insider Trading.
- **Specialized Analytical Skills Engine**:
  - Declarative markdown directives with slash-command triggers (`/valuation`, `/dividends`, `/screening`, `/fixed-income`, `/insider`, `/report`, `/offshore`).
- **Autonomous Background Automations**:
  - Periodic execution daemon with customizable intervals (15m to 24h).
  - Floating toast alerts and full markdown execution inspector.
- **Multi-Provider AI Engine**:
  - Direct integration with Google Gemini, Anthropic Claude, and OpenAI GPT models.
  - Client-side encryption: API keys stored strictly in local secure storage, never logged or transmitted to third-party backends.
- **Internationalization (i18n)**:
  - Reactive Svelte 5 i18n store with English (`en`) as the active locale.

### Changed
- Refactored entire frontend architecture to Svelte 5 Runes (`$state`, `$derived`, `$props`).
- Enforced clean architecture layer boundaries: Presentation (`components/`), Domain (`types/domain/`), and Application (`services/`).

[0.1.1]: https://github.com/vieirinhasantana/staggi/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/vieirinhasantana/staggi/releases/tag/v0.1.0
