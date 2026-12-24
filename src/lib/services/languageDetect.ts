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
