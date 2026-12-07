-- Migration: 008_historico_status_aih.sql
-- Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/008_historico_status_aih.sql
--
-- Histórico de status da AIH: uma linha a cada mudança (e uma na criação), para medir o tempo em cada status.
-- Quem altera: o trigger lê as variáveis de sessão app.user_id / app.user_name (set_config local à transação,
-- preenchidas pela API). Sem elas (ex.: sync do Oracle, SQL manual) changed_by_* fica NULL.

BEGIN;

CREATE TABLE IF NOT EXISTS aih_status_history (
  id              bigserial    PRIMARY KEY,
  aih_id          varchar(11)  NOT NULL REFERENCES aihs (id) ON DELETE RESTRICT,
  previous_status varchar(30),                              -- NULL na criação da AIH
  status          varchar(30)  NOT NULL,                    -- status em que a AIH entrou
  changed_at      timestamptz  NOT NULL DEFAULT now(),
  changed_by_id   varchar(100),                             -- usuário logado; NULL em sync/automático/SQL manual
  changed_by_name varchar(200)
);

CREATE INDEX IF NOT EXISTS idx_aih_status_history_aih ON aih_status_history (aih_id, changed_at, id);

CREATE OR REPLACE FUNCTION log_aih_status() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO aih_status_history (aih_id, previous_status, status, changed_at, changed_by_id, changed_by_name)
    VALUES (NEW.id, NULL, NEW.status, NEW.created_at,
            nullif(current_setting('app.user_id', true), ''),
            nullif(current_setting('app.user_name', true), ''));
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO aih_status_history (aih_id, previous_status, status, changed_by_id, changed_by_name)
    VALUES (NEW.id, OLD.status, NEW.status,
            nullif(current_setting('app.user_id', true), ''),
            nullif(current_setting('app.user_name', true), ''));
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_aihs_status_history ON aihs;
CREATE TRIGGER trg_aihs_status_history
  AFTER INSERT OR UPDATE OF status ON aihs
  FOR EACH ROW EXECUTE FUNCTION log_aih_status();

-- Backfill: AIHs que já existem entram com o status atual. O histórico anterior é desconhecido;
-- updated_at é só uma aproximação de quando a AIH entrou no status atual (o tempo anterior não é recuperável).
INSERT INTO aih_status_history (aih_id, previous_status, status, changed_at)
SELECT a.id, NULL, a.status, a.updated_at
FROM aihs a
WHERE NOT EXISTS (SELECT 1 FROM aih_status_history h WHERE h.aih_id = a.id);

COMMIT;
