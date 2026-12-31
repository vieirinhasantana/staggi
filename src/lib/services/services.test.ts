import { describe, expect, it } from "vitest";
import {
  detectConversationLanguage,
  normalizeLanguageCode,
  resolveCommunicationLanguage,
} from "./languageDetect";
import { buildFallbackCtas, extractStaggiActionsBlock } from "./messageActions";
import { createPKCEPair, generateRandomString } from "./oauthPkce";

describe("languageDetect", () => {
  it("detects Portuguese, English, and Spanish texts accurately", () => {
    expect(
      detectConversationLanguage("Olá cliente, segue a proposta de rebalanceamento da carteira.")
    ).toBe("pt");
    expect(
      detectConversationLanguage("Hello, please find your portfolio rebalance proposal below.")
    ).toBe("en");
    expect(
      detectConversationLanguage("Hola estimado cliente, gracias por su cartera de inversión.")
    ).toBe("es");
  });

  it("normalizes language codes and resolves communication language priority", () => {
    expect(normalizeLanguageCode("pt-BR")).toBe("pt");
    expect(normalizeLanguageCode("English")).toBe("en");
    expect(normalizeLanguageCode("Español")).toBe("es");
    expect(normalizeLanguageCode("unknown")).toBeNull();

    expect(
      resolveCommunicationLanguage({
        preferredLanguage: "en-US",
        contextText: "Olá cliente, segue carteira",
        phone: "+5511999999999",
      })
    ).toBe("en");

    expect(
      resolveCommunicationLanguage({
        contextText: "preferred_language: es",
        phone: "+5511999999999",
      })
    ).toBe("es");

    expect(resolveCommunicationLanguage({ phone: "+14155550100" })).toBe("en");
  });
});

describe("messageActions", () => {
  it("extracts staggi-actions fenced blocks and strips them from display text", () => {
    const raw = [
      "Análise concluída para a carteira.",
      "```staggi-actions",
      '[{"label":"Gerar PDF","kind":"action","prompt":"Gere o relatório em PDF"},{"label":"Por quê?","kind":"question","prompt":"Explique os riscos"}]',
      "```",
    ].join("\n");

    const { items, stripped } = extractStaggiActionsBlock(raw);
    expect(items).toHaveLength(2);
    expect(items[0]).toEqual({
      label: "Gerar PDF",
      kind: "action",
      prompt: "Gere o relatório em PDF",
    });
    expect(items[1].kind).toBe("question");
    expect(stripped).toBe("Análise concluída para a carteira.");
  });

  it("builds contextual fallback CTAs in the detected language", () => {
    const ptCtas = buildFallbackCtas(
      "Cliente está desenquadrado e com excesso de exposição em ações."
    );
    expect(ptCtas.length).toBeGreaterThan(0);
    expect(ptCtas[0].label).toContain("Rotacionar");
  });
});

describe("oauthPkce", () => {
  it("generates PKCE verifier and challenge pair of expected lengths", async () => {
    const rand = generateRandomString(32);
    expect(rand).toHaveLength(32);
    expect(/^[A-Za-z0-9\-._~]+$/.test(rand)).toBe(true);

    // Node 18+ provides globalThis.crypto.subtle; oauthPkce references window.crypto in browser
    if (typeof globalThis.window === "undefined") {
      Object.defineProperty(globalThis, "window", {
        value: { crypto: globalThis.crypto },
        configurable: true,
      });
    }
    const pair = await createPKCEPair();
    expect(pair.verifier).toHaveLength(64);
    expect(pair.challenge.length).toBeGreaterThan(20);
    expect(pair.challenge).not.toContain("=");
  });
});
