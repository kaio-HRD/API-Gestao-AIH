-- Remove eventual CHECK antiga de surgeries que exija surgeon ou scheduled_time em "Realizada"
-- e ajusta a regra:
--   - Agendada: exige scheduled_date e scheduled_time (surgeon passa a ser opcional)
--   - Realizada: exige scheduled_date (scheduled_time e surgeon opcionais, permitindo baixa do auditor)
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'surgeries'::regclass
       AND contype = 'c'
       AND (
         pg_get_constraintdef(oid) ILIKE '%surgeon%'
         OR pg_get_constraintdef(oid) ILIKE '%scheduled_time%'
       )
  LOOP
    EXECUTE format('ALTER TABLE surgeries DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE surgeries
  ADD CONSTRAINT surgeries_schedule_chk CHECK (
    (status <> 'Agendada' OR (scheduled_date IS NOT NULL AND scheduled_time IS NOT NULL))
    AND (status <> 'Realizada' OR scheduled_date IS NOT NULL)
  );