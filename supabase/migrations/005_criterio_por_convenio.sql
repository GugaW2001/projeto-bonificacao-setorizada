-- Critério "por convênio": R$ por agendamento (quem agendou), com valor conforme o
-- convênio da coluna D da planilha: PARTICULAR, TABELA SOCIAL ou demais.
alter type bonus_type add value if not exists 'por_convenio';

alter table bonus_criteria
  add column if not exists valor_particular numeric(14,2) check (valor_particular is null or valor_particular >= 0),
  add column if not exists valor_tabela_social numeric(14,2) check (valor_tabela_social is null or valor_tabela_social >= 0),
  add column if not exists valor_demais numeric(14,2) check (valor_demais is null or valor_demais >= 0);
