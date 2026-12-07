-- Migration: 009_historico_sync_aihs.sql
-- Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/009_historico_sync_aihs.sql
--
-- Histórico das sincronizações Oracle (MV) -> Postgres: uma linha por execução (agendada, por intervalo ou manual).
-- Alimenta GET /aihs/sync/status (última sincronização, atraso) e GET /aihs/sync/history.
-- A API apaga sozinha as linhas com mais de AIH_SYNC_RUNS_RETENTION_DAYS dias (padrão 90).

BEGIN;

CREATE TABLE IF NOT EXISTS aih_sync_runs (
  id           bigserial    PRIMARY KEY,
  source       varchar(10)  NOT NULL CHECK (source IN ('agendado', 'intervalo', 'manual')),
  job          varchar(40),                                   -- faixa(s) do agendador (ex.: 'rapida', 'fora+diaria'); NULL no manual
  range_from   date         NOT NULL,                         -- janela consultada (data de criação da AIH), inclusiva
  range_to     date         NOT NULL,
  started_at   timestamptz  NOT NULL DEFAULT now(),
  finished_at  timestamptz,                                   -- NULL enquanto executa
  status       varchar(12)  NOT NULL DEFAULT 'executando' CHECK (status IN ('executando', 'ok', 'erro')),
  fetched      integer,                                       -- linhas lidas do Oracle
  inserted     integer,
  updated      integer,
  skipped      integer,                                       -- linhas inválidas
  skipped_open integer,                                       -- AIHs ainda ABERTO no MV
  error        varchar(500),
  triggered_by varchar(200)                                   -- nome de quem pediu (só manual)
);

CREATE INDEX IF NOT EXISTS idx_aih_sync_runs_started ON aih_sync_runs (started_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_aih_sync_runs_ok ON aih_sync_runs (started_at DESC) WHERE status = 'ok';

COMMIT;
