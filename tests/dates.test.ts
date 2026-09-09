import { describe, it, expect } from "vitest";
import { monthStart, monthEnd, monthRangeISO, parseBRDate, monthKey } from "../lib/dates";

describe("monthRangeISO", () => {
  it("mês de 31 dias → [dia 01, dia 01 do mês seguinte)", () => {
    expect(monthRangeISO("2026-07")).toEqual({ inicio: "2026-07-01", fim: "2026-08-01" });
  });

  it("mês de 30 dias (setembro) — não gera '2026-09-31'", () => {
    expect(monthRangeISO("2026-09")).toEqual({ inicio: "2026-09-01", fim: "2026-10-01" });
  });

  it("fevereiro — não gera '2026-02-31'", () => {
    expect(monthRangeISO("2026-02")).toEqual({ inicio: "2026-02-01", fim: "2026-03-01" });
  });

  it("dezembro vira janeiro do ano seguinte", () => {
    expect(monthRangeISO("2026-12")).toEqual({ inicio: "2026-12-01", fim: "2027-01-01" });
  });

  it("nenhuma data válida do mês fica de fora do intervalo [inicio, fim)", () => {
    // último dia real de cada mês curto deve ser < fim
    for (const [mes, ultimo] of [["2026-02", "2026-02-28"], ["2026-04", "2026-04-30"], ["2026-11", "2026-11-30"]] as const) {
      const { inicio, fim } = monthRangeISO(mes);
      expect(ultimo >= inicio && ultimo < fim).toBe(true);
    }
  });

  it("rejeita chave de mês inválida", () => {
    expect(() => monthRangeISO("2026-13")).toThrow();
    expect(() => monthRangeISO("abc")).toThrow();
  });
});

describe("monthStart / monthEnd (base do monthRangeISO)", () => {
  it("monthEnd é exclusivo (dia 01 do mês seguinte)", () => {
    expect(monthEnd("2026-07").toISOString()).toBe("2026-08-01T00:00:00.000Z");
    expect(monthStart("2026-07").toISOString()).toBe("2026-07-01T00:00:00.000Z");
  });
});

describe("parseBRDate + monthKey (sanidade)", () => {
  it("dd/mm/aa → chave de mês", () => {
    const d = parseBRDate("02/07/26")!;
    expect(monthKey(d)).toBe("2026-07");
  });
});
