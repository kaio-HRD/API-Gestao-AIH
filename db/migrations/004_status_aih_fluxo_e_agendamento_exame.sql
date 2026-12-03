-- Migração para bancos JÁ criados. Rode DEPOIS da 003. Em banco novo NÃO rode (schema.sql já está atualizado).
-- Uso:  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/004_status_aih_fluxo_e_agendamento_exame.sql
--
-- 1) exams.scheduled_at passa de date para timestamptz (data e hora). Datas antigas viram 00:00 no fuso da sessão do banco.
-- 2) Novo fluxo de status da AIH:
--      'Pronto envio'         -> 'Pronto para envio'            (renomeado)
--      'Enviado ao CORE'      -> 'Enviado aguardando regulação' (renomeado)
--      'Aguardando regulação' -> 'Enviado aguardando regulação' (o antigo equivalia a "enviada, esperando a regulação")
--    Novos: 'Em tratativa pelo PIT STOP', 'Aguardando agendamento', 'Agendada', 'Cirurgia executada', 'Cirurgia cancelada'.
--    AIHs hoje em 'Em tratativa pelo NIR' continuam como estão (o checklist antigo exigia os 4 itens para chegar lá).
-- 3) O índice de duplicidade passa a ignorar também 'Cirurgia executada' e 'Cirurgia cancelada'.

BEGIN;

ALTER TABLE exams ALTER COLUMN scheduled_at TYPE timestamptz USING scheduled_at::timestamptz;

ALTER TABLE aihs DROP CONSTRAINT IF EXISTS aihs_status_chk;
UPDATE aihs SET status = 'Pronto para envio'            WHERE status = 'Pronto envio';
UPDATE aihs SET status = 'Enviado aguardando regulação' WHERE status IN ('Enviado ao CORE', 'Aguardando regulação');
ALTER TABLE aihs ALTER COLUMN status SET DEFAULT 'Novo sem tratativa';
ALTER TABLE aihs ADD CONSTRAINT aihs_status_chk CHECK (status IN (
  'Novo sem tratativa', 'Em tratativa pelo PIT STOP', 'Em tratativa pelo NIR', 'Pronto para envio',
  'Enviado aguardando regulação', 'Aguardando agendamento', 'Agendada', 'Cirurgia executada', 'Cirurgia cancelada',
  'AIH cancelada', 'AIH duplicada', 'Resolvida (urgência)'
));

DROP INDEX IF EXISTS idx_aihs_open_patient_procedure;
CREATE INDEX idx_aihs_open_patient_procedure
  ON aihs (patient_id, procedure_code)
  WHERE status NOT IN ('AIH duplicada', 'AIH cancelada', 'Cirurgia executada', 'Cirurgia cancelada');

COMMIT;
