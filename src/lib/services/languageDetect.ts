export type ConversationLanguage = "pt" | "en" | "es";

/**
 * Infers the primary conversation language (Portuguese, Spanish, or English)
 * from user/assistant text so generated emails, CTAs, and mailto links match the chat.
 */
export function detectConversationLanguage(text: string): ConversationLanguage {
  const sample = (text || "").toLowerCase();
  if (!sample.trim()) return "pt";

  const ptMatches =
    sample.match(
      /\b(voc[eê]|para|com|não|nao|carteira|proposta|cliente|obrigado|ol[aá]|prezado|atenciosamente|rebalanceamento|aloca[cç][aã]o|portf[oó]lio|patrim[oô]nio|rentabilidade|ações|acoes|renda|taxa|juros|an[aá]lise|relat[oó]rio|reuni[aã]o|e-?mail|sobre|segue|abaixo)\b/g
    )?.length ?? 0;

  const esMatches =
    sample.match(
      /\b(usted|para|con|cartera|propuesta|cliente|gracias|hola|estimado|atentamente|rebalanceo|asignaci[oó]n|portafolio|patrimonio|rendimiento|acciones|renta|tasa|an[aá]lisis|informe|reuni[oó]n|correo|siguiente)\b/g
    )?.length ?? 0;

  const enMatches =
    sample.match(
      /\b(you|your|with|the|for|and|portfolio|proposal|client|thank|hello|dear|regards|rebalance|allocation|wealth|return|equities|fixed|income|analysis|report|meeting|email|below|following|please|would)\b/g
    )?.length ?? 0;

  if (ptMatches >= enMatches && ptMatches >= esMatches && ptMatches > 0) return "pt";
  if (esMatches > enMatches && esMatches > ptMatches) return "es";
  if (enMatches > 0) return "en";

  // Fallback on Portuguese diacritics if no keywords matched
  if (/[ãõçáéíóúâêô]/i.test(sample)) return "pt";
  return "en";
}

export function normalizeLanguageCode(raw?: string | null): ConversationLanguage | null {
  const clean = (raw || "").trim().toLowerCase();
  if (!clean) return null;
  if (/^(en|en-us|en-gb|english|ingl[eê]s|ingl[eé]s)$/.test(clean)) return "en";
  if (/^(es|es-es|es-mx|spanish|espanhol|espa[nñ]ol)$/.test(clean)) return "es";
  if (/^(pt|pt-br|pt-pt|portuguese|portugu[eê]s)$/.test(clean)) return "pt";
  return null;
}

/**
 * Resolves the communication language for Email & WhatsApp with priority:
 * 1. Explicit client `preferred_language` (from DB / table)
 * 2. Language preference stated in Second Brain / message metadata
 * 3. Conversation language detected in the chat
 * 4. Phone country code (+55 -> pt, +1 -> en, +34/+52/+54/+56/+57 -> es)
 */
export function resolveCommunicationLanguage(opts: {
  preferredLanguage?: string | null;
  contextText?: string | null;
  phone?: string | null;
}): ConversationLanguage {
  const explicit = normalizeLanguageCode(opts.preferredLanguage);
  if (explicit) return explicit;

  const ctx = opts.contextText || "";
  const explicitInCtx = ctx.match(
    /(?:preferred_language|idioma(?:\s+preferido)?|language)\s*[:=]\s*["']?([a-zA-ZÀ-ÿ-]+)["']?/i
  );
  if (explicitInCtx?.[1]) {
    const parsed = normalizeLanguageCode(explicitInCtx[1]);
    if (parsed) return parsed;
  }

  if (ctx.trim()) {
    return detectConversationLanguage(ctx);
  }

  const cleanPhone = (opts.phone || "").trim();
  if (cleanPhone.startsWith("+1")) return "en";
  if (/^\+(34|52|54|56|57)/.test(cleanPhone)) return "es";
  if (cleanPhone.startsWith("+55")) return "pt";

  return "pt";
}
