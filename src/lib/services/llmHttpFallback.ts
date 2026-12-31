export interface HttpFallbackParams {
  provider: string;
  apiKey: string;
  model: string;
  systemInstruction: string;
  cleanPrompt: string;
  history: Array<{ role: string; text: string }>;
  baseInputTokens: number;
  signal?: AbortSignal;
}

export interface HttpFallbackResult {
  text: string;
  tokensUsed: number;
}

/**
 * Direct browser/Tauri HTTP fallback for OpenAI, Anthropic, and Gemini
 * when the Rust invoke IPC layer fails.
 */
export async function fallbackLlmHttpCall(
  params: HttpFallbackParams
): Promise<HttpFallbackResult | null> {
  const {
    provider,
    apiKey,
    model,
    systemInstruction,
    cleanPrompt,
    history,
    baseInputTokens,
    signal,
  } = params;

  if (provider === "openai") {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey.trim()}`,
      },
      body: JSON.stringify({
        model: model.trim(),
        messages: [
          { role: "system", content: systemInstruction },
          ...history.map((h) => ({
            role: h.role === "user" ? "user" : "assistant",
            content: h.text,
          })),
          { role: "user", content: cleanPrompt },
        ],
        temperature: 0.2,
      }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const text = json.choices?.[0]?.message?.content;
    if (!text) return null;
    const tokensUsed =
      Number(json.usage?.total_tokens) || baseInputTokens + Math.ceil(text.length / 4);
    return { text, tokensUsed };
  }

  if (provider === "anthropic") {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey.trim(),
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: model.trim(),
        max_tokens: 4096,
        system: systemInstruction,
        messages: [
          ...history.map((h) => ({
            role: h.role === "user" ? "user" : "assistant",
            content: h.text,
          })),
          { role: "user", content: cleanPrompt },
        ],
      }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const text = json.content?.[0]?.text;
    if (!text) return null;
    const usageTotal =
      Number(json.usage?.input_tokens || 0) + Number(json.usage?.output_tokens || 0);
    const tokensUsed = usageTotal || baseInputTokens + Math.ceil(text.length / 4);
    return { text, tokensUsed };
  }

  const cleanModel = model.trim().replace(/^models\//, "");
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${cleanModel}:generateContent?key=${apiKey.trim()}`;
  const contentsPayload = [
    ...history.map((h) => ({
      role: h.role,
      parts: [{ text: h.text }],
    })),
    {
      role: "user",
      parts: [{ text: cleanPrompt }],
    },
  ];

  const res = await fetch(endpoint, {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: systemInstruction }] },
      contents: contentsPayload,
      tools: [{ google_search: {} }],
    }),
  });
  if (!res.ok) return null;
  const json = await res.json();
  const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) return null;
  const tokensUsed =
    Number(json.usageMetadata?.totalTokenCount) || baseInputTokens + Math.ceil(text.length / 4);
  return { text, tokensUsed };
}
