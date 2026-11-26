import { describe, it, expect } from "vitest";
import { categoriaConvenio, normalizeRow, COLUNAS_REFERENCIA } from "../lib/import";
import {
  calculaBrutoCritério, calcularCriterio, calcularColaborador, descreverConvenio,
  type CriteriaConfig, type DiscountRuleConfig,
} from "../lib/bonusCalculationService";
import { calcularSessaoDeLinhas, type SessaoInput } from "../lib/session";
import { normalizeNome } from "../lib/normalize";
import { criterioSchema } from "../lib/validators";

const CABECALHO = [...COLUNAS_REFERENCIA];

/** Linha de 29 colunas com D(3), Q(16), R(17) e W(22). */
function linha(convenio: string, q: string, r: string, valor = "100,00", data = "02/07/26"): string[] {
  const l = Array(29).fill("");
  l[1] = data;
  l[3] = convenio;
  l[16] = q;
  l[17] = r;
  l[22] = valor;
  return l;
}

function porConvenio(particular: number, tabelaSocial: number, demais: number, id = "cc"): CriteriaConfig {
  return {
    id,
    nome: "Agendamentos por convênio",
    tipo: "por_convenio",
    valor: null,
    metrica: "agendamentos",
    pessoaOrigem: "quem_agendou",
    tiers: [],
    valoresConvenio: { particular, tabelaSocial, demais },
  };
}

const REGRAS: DiscountRuleConfig[] = [
  { minPontos: 0, maxPontos: 4, percentualManter: 100 },
  { minPontos: 5, maxPontos: 6, percentualManter: 50 },
  { minPontos: 7, maxPontos: null, percentualManter: 0 },
];

describe("categoriaConvenio (coluna D)", () => {
  it("reconhece PARTICULAR e TABELA SOCIAL com variações de caixa, acento e espaços", () => {
    expect(categoriaConvenio("PARTICULAR")).toBe("particular");
    expect(categoriaConvenio("  particular ")).toBe("particular");
    expect(categoriaConvenio("Partícular")).toBe("particular");
    expect(categoriaConvenio("TABELA SOCIAL")).toBe("tabela_social");
    expect(categoriaConvenio("tabela  social")).toBe("tabela_social");
  });

  it("demais convênios, vazio e nulo caem em 'demais'", () => {
    for (const c of ["SOLUMEDI", "CORTESIA", "SUS  SAO JOSE", "CONVÊNIO GAROPABA", "PARTICULAR PLUS", "", null, undefined]) {
      expect(categoriaConvenio(c)).toBe("demais");
    }
  });

  it("normalizeRow lê o convênio da coluna D", () => {
    const mapping: Record<number, number> = {};
    CABECALHO.forEach((_, i) => (mapping[i] = i));
    const r = normalizeRow(linha("TABELA SOCIAL", "Ana", "Bia"), mapping, 4)!;
    expect(r.convenio).toBe("TABELA SOCIAL");
    expect(r.categoriaConvenio).toBe("tabela_social");
  });
});

describe("motor — critério por convênio", () => {
  it("bruto = Σ qtd × valor do grupo", () => {
    // 3 × R$ 5,00 + 2 × R$ 3,00 + 10 × R$ 1,00 = R$ 31,00
    const bruto = calculaBrutoCritério(porConvenio(500, 300, 100), 15, { particular: 3, tabelaSocial: 2, demais: 10 });
    expect(bruto).toBe(3_100);
  });

  it("sem agendamentos → R$ 0", () => {
    expect(calculaBrutoCritério(porConvenio(500, 300, 100), 0)).toBe(0);
  });

  it("aplica desconto por ocorrências e devolve o detalhe e o total de agendamentos", () => {
    const r = calcularCriterio({
      criterio: porConvenio(500, 300, 100),
      metrica: 999, // ignorado: por_convenio usa o total das contagens
      pontos: 5,
      regrasDesconto: REGRAS,
      convenio: { particular: 3, tabelaSocial: 2, demais: 10 },
    });
    expect(r.resultado).toBe(15);
    expect(r.unidade).toBe("agendamentos");
    expect(r.bonusBruto).toBe(3_100);
    expect(r.percentualManter).toBe(50);
    expect(r.bonusDescontado).toBe(1_550);
    expect(r.detalheConvenio).toEqual({ particular: 3, tabelaSocial: 2, demais: 10 });
  });

  it("calcularColaborador usa agendamentosPorConvenio das métricas", () => {
    const [r] = calcularColaborador(
      [porConvenio(1_000, 0, 200)],
      { agendamentos: 4, atendimentos: 0, valorFaturado: 0, agendamentosPorConvenio: { particular: 1, tabelaSocial: 1, demais: 2 } },
      {},
      REGRAS
    );
    expect(r.bonusBruto).toBe(1_400);
  });

  it("descreverConvenio monta a linha de detalhe", () => {
    expect(descreverConvenio({ particular: 3, tabelaSocial: 2, demais: 10 }, { particular: 500, tabelaSocial: 300, demais: 100 })).toBe(
      "Particular 3 × R$ 5,00 · Tabela Social 2 × R$ 3,00 · Demais 10 × R$ 1,00"
    );
  });
});

describe("sessão — critério por convênio", () => {
  const emp = (id: string, nome: string) => ({ id, nome, chave: normalizeNome(nome), sectorId: "s1", sectorTitulo: "Recepção" });

  function input(extra?: Partial<SessaoInput>): SessaoInput {
    return {
      mes: "2026-07",
      criteriosPorSetor: { s1: { titulo: "Recepção", criterios: [porConvenio(500, 300, 100)] } },
      regrasPorSetor: {},
      employees: [emp("e1", "Ana Agendou"), emp("e2", "Bia Atendeu")],
      aliases: [],
      pontosPorCriterio: {},
      ...extra,
    };
  }

  it("conta os agendamentos por grupo apenas para quem agendou", () => {
    const linhas = [
      linha("PARTICULAR", "Ana Agendou", "Bia Atendeu", "100,00", "01/07/26"),
      linha("Particular", "Ana Agendou", "Bia Atendeu", "100,00", "02/07/26"),
      linha("TABELA SOCIAL", "Ana Agendou", "Bia Atendeu", "100,00", "03/07/26"),
      linha("SOLUMEDI", "Ana Agendou", "Bia Atendeu", "100,00", "04/07/26"),
      linha("CORTESIA", "Ana Agendou", "Bia Atendeu", "0,00", "05/07/26"),
      linha("PARTICULAR", "Bia Atendeu", "Ana Agendou", "100,00", "06/07/26"),
      linha("PARTICULAR", "Ana Agendou", "Bia Atendeu", "100,00", "02/08/26"), // outro mês
    ];

    const r = calcularSessaoDeLinhas([CABECALHO, ...linhas], input());

    const ana = r.itens.find((i) => i.employeeId === "e1")!;
    const bia = r.itens.find((i) => i.employeeId === "e2")!;
    // Ana: 2 particular, 1 tabela social, 2 demais → 2×5 + 1×3 + 2×1 = R$ 15,00
    expect(ana.resultado).toBe(5);
    expect(ana.bonusBruto).toBe(1_500);
    expect(ana.detalheConvenio).toEqual({
      contagem: { particular: 2, tabelaSocial: 1, demais: 2 },
      valores: { particular: 500, tabelaSocial: 300, demais: 100 },
    });
    // Bia agendou 1 particular; os atendimentos dela não contam
    expect(bia.resultado).toBe(1);
    expect(bia.bonusBruto).toBe(500);
  });

  it("aplica o desconto por ocorrências do critério", () => {
    const r = calcularSessaoDeLinhas(
      [CABECALHO, linha("PARTICULAR", "Ana Agendou", "")],
      input({ regrasPorSetor: { s1: REGRAS }, pontosPorCriterio: { e1: { cc: 7 } } })
    );
    const ana = r.itens.find((i) => i.employeeId === "e1")!;
    expect(ana.bonusBruto).toBe(500);
    expect(ana.bonusFinal).toBe(0);
  });

  it("quem agendou sem correspondência vira aviso e não computa", () => {
    const r = calcularSessaoDeLinhas([CABECALHO, linha("PARTICULAR", "Fulano Desconhecido", "")], input());
    expect(r.avisos).toEqual([{ coluna: "quem_agendou", nome: "Fulano Desconhecido", qtdLinhas: 1 }]);
    expect(r.itens.every((i) => i.bonusBruto === 0)).toBe(true);
  });
});

describe("criterioSchema — por convênio", () => {
  const base = {
    sector_id: "12345678-1234-4123-8123-123456789abc",
    nome: "Convênios",
    tipo: "por_convenio",
    metrica: "agendamentos",
    pessoa_origem: "quem_agendou",
    valor_particular: 5,
    valor_tabela_social: 3,
    valor_demais: 1,
  };

  it("aceita configuração válida", () => {
    expect(criterioSchema.safeParse(base).success).toBe(true);
    expect(criterioSchema.safeParse({ ...base, valor_tabela_social: 0, valor_demais: null }).success).toBe(true);
  });

  it("exige quem agendou e métrica agendamentos", () => {
    expect(criterioSchema.safeParse({ ...base, pessoa_origem: "quem_atendeu" }).success).toBe(false);
    expect(criterioSchema.safeParse({ ...base, pessoa_origem: null }).success).toBe(false);
    expect(criterioSchema.safeParse({ ...base, metrica: "atendimentos" }).success).toBe(false);
  });

  it("exige ao menos um valor maior que zero e rejeita negativos", () => {
    expect(criterioSchema.safeParse({ ...base, valor_particular: 0, valor_tabela_social: 0, valor_demais: 0 }).success).toBe(false);
    expect(criterioSchema.safeParse({ ...base, valor_demais: -1 }).success).toBe(false);
  });

  it("outros tipos não aceitam valores por convênio", () => {
    expect(
      criterioSchema.safeParse({ ...base, tipo: "por_resultado", pessoa_origem: "quem_agendou", valor: 1 }).success
    ).toBe(false);
  });
});
