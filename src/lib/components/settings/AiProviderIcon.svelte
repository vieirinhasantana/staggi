<script lang="ts">
  import type { AIProvider } from "$lib/types/domain/ai";

  let {
    provider,
    class: className = "w-4 h-4",
  }: {
    provider: AIProvider;
    class?: string;
  } = $props();
</script>

{#if provider === "gemini"}
  <!-- Google Gemini 4-point star -->
  <svg viewBox="0 0 24 24" fill="currentColor" class={className} aria-hidden="true">
    <path
      d="M12 2C12 7.523 16.477 12 22 12C16.477 12 12 16.477 12 22C12 16.477 7.523 12 2 12C7.523 12 12 7.523 12 2Z"
    />
  </svg>
{:else if provider === "openai"}
  <!-- OpenAI blossom mark -->
  <svg viewBox="0 0 24 24" fill="currentColor" class={className} aria-hidden="true">
    <path
      d="M22.282 9.821a5.985 5.985 0 0 0-.516-4.91 6.046 6.046 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a5.985 5.985 0 0 0-3.998 2.9 6.046 6.046 0 0 0 .743 7.097 5.98 5.98 0 0 0 .51 4.911 6.051 6.051 0 0 0 6.515 2.9A5.985 5.985 0 0 0 13.26 24a6.056 6.056 0 0 0 5.772-4.206 5.99 5.99 0 0 0 3.997-2.9 6.056 6.056 0 0 0-.747-7.073zM13.26 22.43a4.476 4.476 0 0 1-2.876-1.04l.141-.081 4.779-2.758a.795.795 0 0 0 .392-.681v-6.737l2.02 1.168a.071.071 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494zM3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085 4.783 2.759a.771.771 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646zM2.34 7.896a4.485 4.485 0 0 1 2.366-1.973V11.6a.766.766 0 0 0 .388.676l5.815 3.355-2.02 1.168a.076.076 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.597 3.855l-5.833-3.387L15.119 7.2a.076.076 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.667zm2.01-3.023l-.141-.085-4.774-2.782a.776.776 0 0 0-.785 0L9.409 9.23V6.897a.066.066 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zm-12.64 4.135l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08L8.704 5.46a.795.795 0 0 0-.393.681zm1.097-2.365l2.602-1.5 2.607 1.5v2.999l-2.597 1.5-2.607-1.5z"
    />
  </svg>
{:else if provider === "anthropic"}
  <!-- Anthropic A\ mark -->
  <svg viewBox="0 0 24 24" fill="currentColor" class={className} aria-hidden="true">
    <path
      d="M13.827 3.52h3.603L24 20h-3.603l-6.57-16.48zm-7.258 0h3.767L16.906 20h-3.674l-1.343-3.461H5.017l-1.344 3.46H0L6.57 3.522zm1.032 4.111L5.924 13.47h4.989L8.601 7.631z"
    />
  </svg>
{:else if provider === "ollama"}
  <!-- Ollama llama silhouette mark -->
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    class={className}
    aria-hidden="true"
  >
    <path
      d="M8.5 7.5C8.5 5 7.5 3 6.5 3S5 5 5.5 7.5C4.2 8.7 3.5 10.6 3.5 12.8c0 4.2 3.6 7.7 8.5 7.7s8.5-3.5 8.5-7.7c0-2.2-.7-4.1-2-5.3.5-2.5 0-4.5-1-4.5s-2 2-2 4.5a9.4 9.4 0 0 0-7 0Z"
    />
    <circle cx="9.2" cy="12.5" r="0.9" fill="currentColor" stroke="none" />
    <circle cx="14.8" cy="12.5" r="0.9" fill="currentColor" stroke="none" />
    <path d="M10.5 15.8c.5.5 2.5.5 3 0" />
  </svg>
{:else}
  <!-- AWS Bedrock isometric cube -->
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    class={className}
    aria-hidden="true"
  >
    <path d="M12 2.5 20.5 7.25v9.5L12 21.5l-8.5-4.75v-9.5L12 2.5Z" />
    <path d="M12 12 20.5 7.25" />
    <path d="M12 12v9.5" />
    <path d="M12 12 3.5 7.25" />
  </svg>
{/if}
