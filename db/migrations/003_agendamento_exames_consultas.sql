-- Migração para bancos JÁ criados (db/schema.sql só roda na primeira subida). Em banco novo NÃO rode.
-- Uso:  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/003_agendamento_exames_consultas.sql
--
-- 1) exames: remove due_date (vencimento não é mais usado) e ganha scheduled_at (data de agendamento);
-- 2) consultas: ganha scheduled_at;
-- 3) regra: scheduled_at é opcional ao criar, mas obrigatório fora de 'Pendente'.
--
-- due_date NÃO é copiado para scheduled_at: vencimento e agendamento são coisas diferentes.
-- As constraints entram NOT VALID: linhas antigas fora de 'Pendente' e sem data continuam existindo, mas só
-- podem ser alteradas depois de receberem a data. Para listar e corrigir:
--   SELECT id, aih_id, status FROM exams WHERE status <> 'Pendente' AND scheduled_at IS NULL;
--   SELECT id, aih_id, status FROM consultations WHERE status <> 'Pendente' AND scheduled_at IS NULL;
-- Depois de preencher, valide: ALTER TABLE exams VALIDATE CONSTRAINT exams_scheduled_chk; (idem consultations).

BEGIN;

ALTER TABLE exams ADD COLUMN IF NOT EXISTS scheduled_at date;
ALTER TABLE exams DROP COLUMN IF EXISTS due_date;
ALTER TABLE consultations ADD COLUMN IF NOT EXISTS scheduled_at date;

ALTER TABLE exams ADD CONSTRAINT exams_scheduled_chk
  CHECK (status = 'Pendente' OR scheduled_at IS NOT NULL) NOT VALID;
ALTER TABLE consultations ADD CONSTRAINT consultations_scheduled_chk
  CHECK (status = 'Pendente' OR scheduled_at IS NOT NULL) NOT VALID;

COMMIT;
