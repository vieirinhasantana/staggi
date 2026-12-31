import { describe, expect, it } from "vitest";
import {
  formatCompactNav,
  formatCurrency,
  formatMinutesLabel,
  formatPercent,
  formatRelativeTime,
} from "./formatters";

describe("formatters", () => {
  it("formats compact NAV across USD and BRL scales", () => {
    expect(formatCompactNav(null)).toBe("");
    expect(formatCompactNav(0)).toBe("");
    expect(formatCompactNav(850, "USD")).toBe("$850");
    expect(formatCompactNav(45_200, "USD")).toBe("$45k");
    expect(formatCompactNav(3_850_000, "USD")).toBe("$3.85M");
    expect(formatCompactNav(2_500_000, "BRL")).toBe("R$ 2.50M");
  });

  it("formats percentages with explicit positive sign", () => {
    expect(formatPercent(2.345)).toBe("+2.35%");
    expect(formatPercent(-1.2)).toBe("-1.20%");
    expect(formatPercent(0)).toBe("0.00%");
  });

  it("formats minutes labels and currency", () => {
    expect(formatMinutesLabel(15)).toBe("15 min");
    expect(formatMinutesLabel(60)).toBe("1 hora");
    expect(formatMinutesLabel(180)).toBe("3 horas");
    expect(formatCurrency(1250.5, "USD")).toContain("1.250,50");
  });

  it("handles missing or recent relative timestamps", () => {
    expect(formatRelativeTime(undefined)).toBe("Never run");
    expect(formatRelativeTime(new Date().toISOString())).toBe("Just now");
  });
});
