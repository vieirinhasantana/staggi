
export function formatRelativeTime(isoString?: string): string {
  if (!isoString) return "Never run";
  try {
    const date = new Date(isoString);
    const diffMs = Date.now() - date.getTime();
    const diffMinutes = Math.floor(diffMs / 60000);
    if (diffMinutes < 1) return "Just now";
    if (diffMinutes < 60) return `${diffMinutes}m ago`;
    const diffHours = Math.floor(diffMinutes / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    return date.toLocaleDateString("en-US", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return isoString;
  }
}

export function formatMinutesLabel(mins: number): string {
  if (mins < 60) return `${mins} min`;
  const hours = mins / 60;
  return hours === 1 ? "1 hora" : `${hours} horas`;
}

export function formatCurrency(
  value: number,
  currency: string = "USD",
  minimumFractionDigits: number = 2
): string {
  try {
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: currency === "BRL" ? "BRL" : "USD",
      minimumFractionDigits,
    }).format(value);
  } catch {
    return `${currency} ${value.toFixed(2)}`;
  }
}

export function formatPercent(value: number): string {
  const prefix = value > 0 ? "+" : "";
  return `${prefix}${value.toFixed(2)}%`;
}

export function formatCompactNav(nav?: number | null, currency: string = "USD"): string {
  if (nav == null || nav <= 0) return "";
  const prefix = currency === "BRL" ? "R$ " : "$";
  if (nav >= 1_000_000) return `${prefix}${(nav / 1_000_000).toFixed(2)}M`;
  if (nav >= 1_000) return `${prefix}${(nav / 1_000).toFixed(0)}k`;
  return `${prefix}${nav.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}
