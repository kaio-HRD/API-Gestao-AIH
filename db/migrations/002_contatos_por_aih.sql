-- Migração para bancos JÁ criados (db/schema.sql só roda na primeira subida).
-- Uso:  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/002_contatos_por_aih.sql
-- Rode DEPOIS da 001. Em banco novo NÃO rode: o schema.sql já está atualizado. Faça backup antes.
--
-- Contatos (contact_attempts) passam a pertencer à AIH: aih_id NOT NULL e patient_id removido.
-- O limite de tentativas passa a ser contado por AIH e motivo (antes: por paciente e motivo).
--
-- Contatos antigos sem aih_id são ligados à AIH ambulatorial aberta mais recente do paciente (senão, à AIH mais
-- recente de qualquer tipo). Pacientes com mais de uma AIH aberta e contatos sem AIH aparecem em NOTICE para
-- conferência manual. Tudo roda numa transação: se sobrar contato sem AIH, desfaz.
-- Atenção: contatos antigos que já tinham aih_id continuam nela, então a contagem de cada AIH pode ficar menor
-- do que a contagem antiga do paciente (é o efeito esperado da mudança de regra).

BEGIN;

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
    SELECT c.patient_id, count(DISTINCT c.id) AS contatos, count(DISTINCT a.id) AS aihs_abertas
      FROM contact_attempts c
      JOIN aihs a ON a.patient_id = c.patient_id
                 AND a.origin = 'Ambulatorial' AND a.status NOT IN ('AIH duplicada', 'AIH cancelada')
     WHERE c.aih_id IS NULL
     GROUP BY c.patient_id HAVING count(DISTINCT a.id) > 1
  LOOP
    RAISE NOTICE 'Paciente % tem % contato(s) sem AIH e % AIHs abertas: foram ligados à mais recente; confira.', r.patient_id, r.contatos, r.aihs_abertas;
  END LOOP;
END $$;

UPDATE contact_attempts c
   SET aih_id = t.aih_id
  FROM _aih_alvo t
 WHERE c.aih_id IS NULL AND t.patient_id = c.patient_id;

ALTER TABLE contact_attempts ALTER COLUMN aih_id SET NOT NULL;   -- falha (e desfaz tudo) se algum contato ficou sem AIH

DROP INDEX IF EXISTS idx_contact_attempts_patient_reason;
ALTER TABLE contact_attempts DROP COLUMN patient_id;
CREATE INDEX IF NOT EXISTS idx_contact_attempts_aih_reason ON contact_attempts (aih_id, reason);

COMMIT;
