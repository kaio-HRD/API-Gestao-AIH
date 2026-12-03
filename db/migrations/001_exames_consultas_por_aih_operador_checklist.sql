-- Migração para bancos JÁ criados com o schema antigo (db/schema.sql só roda na primeira subida).
-- Uso:  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/001_exames_consultas_por_aih_operador_checklist.sql
-- Em banco novo NÃO rode: o schema.sql já está atualizado.
--
-- 1) exames/consultas passam a pertencer à AIH (aih_id NOT NULL; patient_id removido);
-- 2) contact_attempts ganha operator_id / operator_name (quem registrou);
-- 3) checklist_aihs ganha UNIQUE(aih_id) (um checklist por AIH).
--
-- Registros antigos não tinham aih_id. O backfill usa, para cada paciente, a AIH ambulatorial aberta
-- mais recente (senão, a AIH mais recente de qualquer tipo). Pacientes com mais de uma AIH candidata são
-- listados em NOTICE para conferência manual. Tudo roda numa transação: se sobrar item sem AIH, desfaz.

BEGIN;

-- ---------- 1) exames e consultas ----------
CREATE TEMP TABLE _aih_alvo ON COMMIT DROP AS
SELECT DISTINCT ON (patient_id) patient_id, id AS aih_id
  FROM aihs
 ORDER BY patient_id,
          (origin = 'Ambulatorial' AND status NOT IN ('AIH duplicada', 'AIH cancelada')) DESC,
          created_at DESC, id DESC;

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT patient_id, count(*) AS n
      FROM aihs
     WHERE origin = 'Ambulatorial' AND status NOT IN ('AIH duplicada', 'AIH cancelada')
     GROUP BY patient_id HAVING count(*) > 1
  LOOP
    RAISE NOTICE 'Paciente % tem % AIHs abertas: exames/consultas antigos foram ligados à mais recente; confira.', r.patient_id, r.n;
  END LOOP;
END $$;

UPDATE exams e         SET aih_id = t.aih_id FROM _aih_alvo t WHERE e.aih_id IS NULL AND t.patient_id = e.patient_id;
UPDATE consultations c SET aih_id = t.aih_id FROM _aih_alvo t WHERE c.aih_id IS NULL AND t.patient_id = c.patient_id;

ALTER TABLE exams         ALTER COLUMN aih_id SET NOT NULL;   -- falha (e desfaz tudo) se algum item ficou sem AIH
ALTER TABLE consultations ALTER COLUMN aih_id SET NOT NULL;

DROP INDEX IF EXISTS idx_exams_patient_status;
DROP INDEX IF EXISTS idx_consultations_patient_status;
ALTER TABLE exams         DROP COLUMN patient_id;
ALTER TABLE consultations DROP COLUMN patient_id;
CREATE INDEX IF NOT EXISTS idx_exams_aih_status         ON exams (aih_id, status);
CREATE INDEX IF NOT EXISTS idx_consultations_aih_status ON consultations (aih_id, status);

-- ---------- 2) responsável pelo contato ----------
ALTER TABLE contact_attempts ADD COLUMN IF NOT EXISTS operator_id   varchar(100);
ALTER TABLE contact_attempts ADD COLUMN IF NOT EXISTS operator_name varchar(200);

-- ---------- 3) checklist: um por AIH ----------
-- Se já houver mais de uma linha por AIH, mantém a mais recente.
DELETE FROM checklist_aihs c
 USING checklist_aihs n
 WHERE c.aih_id = n.aih_id AND (c.updated_at, c.id) < (n.updated_at, n.id);
ALTER TABLE checklist_aihs ADD CONSTRAINT checklist_aihs_aih_id_key UNIQUE (aih_id);

COMMIT;
