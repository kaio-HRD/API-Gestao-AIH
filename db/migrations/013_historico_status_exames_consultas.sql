-- Migration: 013_historico_status_exames_consultas.sql
-- Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/013_historico_status_exames_consultas.sql
--
-- Histórico de status dos exames e das consultas: uma linha na criação do item, uma a cada mudança de status e uma
-- na remoção. Serve para medir o tempo em cada status (Pendente -> Agendado -> Concluído/Concluída) e saber QUEM
-- lançou e quem mudou cada etapa. Mesmo mecanismo do histórico de status da AIH (migration 008):
--   * o trigger lê as variáveis de sessão app.user_id / app.user_name (set_config local à transação, preenchidas pela
--     API em queryAsActor). Sem elas (ex.: SQL manual) changed_by_* fica NULL;
--   * o histórico NÃO tem FK para exams/consultations: ele sobrevive à remoção do item (exam_id/consultation_id ficam
--     como referência solta). Ao apagar o item, o trigger grava uma última linha com status = 'Removido', que fecha
--     o tempo da última passagem (sem ela, um item apagado pareceria "ainda pendente" para sempre).
--     'Removido' não é um status do item: só existe no histórico.
--
-- Rode antes de subir a versão da API que grava o responsável: ela consulta estas tabelas.

BEGIN;

/* ------------------------------- exames ------------------------------- */

CREATE TABLE IF NOT EXISTS exam_status_history (
  id              bigserial    PRIMARY KEY,
  exam_id         integer      NOT NULL,                    -- sem FK: o histórico sobrevive à remoção do exame
  aih_id          varchar(11)  NOT NULL REFERENCES aihs (id) ON DELETE RESTRICT,
  previous_status varchar(20),                              -- NULL na criação do exame
  status          varchar(20)  NOT NULL,                    -- status em que o exame entrou; 'Removido' = exame apagado
  changed_at      timestamptz  NOT NULL DEFAULT now(),
  changed_by_id   varchar(100),                             -- usuário logado; NULL em SQL manual/registros anteriores
  changed_by_name varchar(200)
);

CREATE INDEX IF NOT EXISTS idx_exam_status_history_exam ON exam_status_history (exam_id, changed_at, id);
CREATE INDEX IF NOT EXISTS idx_exam_status_history_aih  ON exam_status_history (aih_id);

CREATE OR REPLACE FUNCTION log_exam_status() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO exam_status_history (exam_id, aih_id, previous_status, status, changed_at, changed_by_id, changed_by_name)
    VALUES (NEW.id, NEW.aih_id, NULL, NEW.status, NEW.created_at,
            nullif(current_setting('app.user_id', true), ''),
            nullif(current_setting('app.user_name', true), ''));
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      INSERT INTO exam_status_history (exam_id, aih_id, previous_status, status, changed_by_id, changed_by_name)
      VALUES (NEW.id, NEW.aih_id, OLD.status, NEW.status,
              nullif(current_setting('app.user_id', true), ''),
              nullif(current_setting('app.user_name', true), ''));
    END IF;
  ELSE -- DELETE
    INSERT INTO exam_status_history (exam_id, aih_id, previous_status, status, changed_by_id, changed_by_name)
    VALUES (OLD.id, OLD.aih_id, OLD.status, 'Removido',
            nullif(current_setting('app.user_id', true), ''),
            nullif(current_setting('app.user_name', true), ''));
  END IF;
  RETURN NULL; -- trigger AFTER: o retorno é ignorado
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_exams_status_history ON exams;
CREATE TRIGGER trg_exams_status_history
  AFTER INSERT OR DELETE OR UPDATE OF status ON exams
  FOR EACH ROW EXECUTE FUNCTION log_exam_status();

/* ----------------------------- consultas ----------------------------- */

CREATE TABLE IF NOT EXISTS consultation_status_history (
  id              bigserial    PRIMARY KEY,
  consultation_id integer      NOT NULL,                    -- sem FK: o histórico sobrevive à remoção da consulta
  aih_id          varchar(11)  NOT NULL REFERENCES aihs (id) ON DELETE RESTRICT,
  previous_status varchar(20),                              -- NULL na criação da consulta
  status          varchar(20)  NOT NULL,                    -- status em que a consulta entrou; 'Removido' = consulta apagada
  changed_at      timestamptz  NOT NULL DEFAULT now(),
  changed_by_id   varchar(100),                             -- usuário logado; NULL em SQL manual/registros anteriores
  changed_by_name varchar(200)
);

CREATE INDEX IF NOT EXISTS idx_consultation_status_history_consultation ON consultation_status_history (consultation_id, changed_at, id);
CREATE INDEX IF NOT EXISTS idx_consultation_status_history_aih          ON consultation_status_history (aih_id);

CREATE OR REPLACE FUNCTION log_consultation_status() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO consultation_status_history (consultation_id, aih_id, previous_status, status, changed_at, changed_by_id, changed_by_name)
    VALUES (NEW.id, NEW.aih_id, NULL, NEW.status, NEW.created_at,
            nullif(current_setting('app.user_id', true), ''),
            nullif(current_setting('app.user_name', true), ''));
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      INSERT INTO consultation_status_history (consultation_id, aih_id, previous_status, status, changed_by_id, changed_by_name)
      VALUES (NEW.id, NEW.aih_id, OLD.status, NEW.status,
              nullif(current_setting('app.user_id', true), ''),
              nullif(current_setting('app.user_name', true), ''));
    END IF;
  ELSE -- DELETE
    INSERT INTO consultation_status_history (consultation_id, aih_id, previous_status, status, changed_by_id, changed_by_name)
    VALUES (OLD.id, OLD.aih_id, OLD.status, 'Removido',
            nullif(current_setting('app.user_id', true), ''),
            nullif(current_setting('app.user_name', true), ''));
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_consultations_status_history ON consultations;
CREATE TRIGGER trg_consultations_status_history
  AFTER INSERT OR DELETE OR UPDATE OF status ON consultations
  FOR EACH ROW EXECUTE FUNCTION log_consultation_status();

/* ------------------------------ backfill ------------------------------ */

-- Itens que já existem entram com o status atual; o histórico anterior é desconhecido e não é recuperável.
-- changed_at é uma aproximação de quando o item entrou no status atual: created_at se ainda está 'Pendente'
-- (nunca saiu de lá) e updated_at nos demais (a última alteração costuma ser a mudança de status, mas pode ter
-- sido só uma edição de observação). Quem fez fica NULL. Só entra item sem nenhuma linha no histórico.
INSERT INTO exam_status_history (exam_id, aih_id, previous_status, status, changed_at)
SELECT e.id, e.aih_id, NULL, e.status, CASE WHEN e.status = 'Pendente' THEN e.created_at ELSE e.updated_at END
FROM exams e
WHERE NOT EXISTS (SELECT 1 FROM exam_status_history h WHERE h.exam_id = e.id);

INSERT INTO consultation_status_history (consultation_id, aih_id, previous_status, status, changed_at)
SELECT c.id, c.aih_id, NULL, c.status, CASE WHEN c.status = 'Pendente' THEN c.created_at ELSE c.updated_at END
FROM consultations c
WHERE NOT EXISTS (SELECT 1 FROM consultation_status_history h WHERE h.consultation_id = c.id);

COMMIT;
