# Staggi Desktop (`app_desktop/`) — Engineering & Coding Standards

## Architecture Overview
- **Frontend**: Svelte 5 (Runes: `$state`, `$derived`, `$effect`, `$props`), TypeScript (strict), Tailwind CSS v4, `@lucide/svelte`.
- **Desktop Shell**: Tauri v2 (`src-tauri/`) with Rust commands for native audio capture, Parakeet transcription, OAuth loopback, and system notifications.
- **State & Services** (`src/lib/services/`):
  - `pluginsState.svelte.ts` — MCP connections, OAuth 2.1 PKCE (`oauthPkce.ts`), skills catalog (`defaultPluginsCatalog.ts`), and `pluginsStore.hasStaggiMcp` gating.
  - `geminiService.ts` + `llmHttpFallback.ts` — Multi-provider LLM routing (Gemini, OpenAI, Anthropic, AWS Bedrock).
  - `pdfExportService.ts` + `pdfPrimitives.ts` + `pdfExtraSections.ts` + `reportDispatchers.ts` — Vector PDF generation and email/HTML export.

## Mandatory Coding Standards
1. **Strict TypeScript (`no-explicit-any: error`)**: Never introduce `any`. Use `unknown`, concrete interfaces, or `Record<string, unknown>` with runtime narrowing.
2. **Svelte 5 `{#each}` Keys (`svelte/require-each-key: error`)**: Always provide a stable unique key on every `{#each items as item (key)}` block.
3. **No Empty `catch {}` (`no-empty: error`)**: Never leave empty `catch {}` blocks; log with `console.warn` / `console.error` or surface via `toastStore`.
4. **Reuse Shared Utilities**:
   - Use `src/lib/utils/storage.ts` (`readStorageString`, `writeStorageString`, `removeStorageKey`, `readStorageJson`, `writeStorageJson`) instead of raw `localStorage.getItem`/`setItem` + `JSON.parse`.
   - Use `src/lib/utils/formatters.ts` (`formatCompactNav`, `formatRelativeTime`, `formatMinutesLabel`, `formatCurrency`, `formatPercent`) instead of duplicating formatting helpers.
   - Use `src/lib/services/mcpBridge.ts` for MCP tool response unwrapping.
5. **Staggi MCP Gating**: Workspace Instant Views (`/today`, `/overview`, `/markets`, `/portfolios`, `/research`) and Staggi-only alert/MCP features must be gated on `pluginsStore.hasStaggiMcp`.
6. **Code Splitting & File Size**: Keep components and services modular (< 800–1,000 lines). Lazy-load heavy drawers/modals/PDF generators via dynamic `import(...)`.
7. **Lockfile Sync**: Whenever `package.json` changes, run `bun install` in `app_desktop/` and commit the updated `bun.lock` because CI runs `bun install --frozen-lockfile`.

## Required Verification Commands
Run from `app_desktop/` (enforced in `.github/workflows/ci.yml`):
```bash
npm run format        # Prettier write (.ts and .svelte)
npm run format:check  # Prettier verification
npm run lint          # ESLint (0 errors, 0 warnings)
npm run check         # svelte-kit sync && svelte-check
npm run test          # Vitest unit tests
npm run build         # Vite production build
```
