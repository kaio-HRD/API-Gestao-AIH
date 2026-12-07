-- Migration: 015_historico_status_cirurgias.sql
-- Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/015_historico_status_cirurgias.sql
-- Rode DEPOIS da 014. Em banco novo NÃO rode: o db/schema.sql já traz esta tabela e este trigger.
--
-- Histórico de status das cirurgias, igual ao de exames e consultas (migration 013): uma linha na criação, uma a cada
-- mudança de status e uma na remoção ('Removido', só aparece se alguém apagar a linha por SQL). Serve para medir o tempo
-- em cada status (Pendente -> Agendada -> Realizada) e saber QUEM fez cada mudança.
--   * o trigger lê app.user_id / app.user_name (set_config local à transação, preenchidos pela API);
--     sem eles (SQL manual) changed_by_* fica NULL;
--   * sem FK para surgeries: o histórico sobrevive à remoção da cirurgia.
-- Rode antes de subir a versão da API que expõe GET /surgeries/:id/status-history.

BEGIN;

CREATE TABLE IF NOT EXISTS surgery_status_history (
  id              bigserial    PRIMARY KEY,
  surgery_id      integer      NOT NULL,                    -- sem FK: o histórico sobrevive à remoção da cirurgia
  aih_id          varchar(11)  NOT NULL REFERENCES aihs (id) ON DELETE RESTRICT,
  previous_status varchar(20),                              -- NULL na criação da cirurgia
  status          varchar(20)  NOT NULL,                    -- status em que a cirurgia entrou; 'Removido' = apagada
  changed_at      timestamptz  NOT NULL DEFAULT now(),
  changed_by_id   varchar(100),                             -- usuário logado; NULL em SQL manual/registros anteriores
  changed_by_name varchar(200)
);

CREATE INDEX IF NOT EXISTS idx_surgery_status_history_surgery ON surgery_status_history (surgery_id, changed_at, id);
CREATE INDEX IF NOT EXISTS idx_surgery_status_history_aih     ON surgery_status_history (aih_id);

CREATE OR REPLACE FUNCTION log_surgery_status() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO surgery_status_history (surgery_id, aih_id, previous_status, status, changed_at, changed_by_id, changed_by_name)
    VALUES (NEW.id, NEW.aih_id, NULL, NEW.status, NEW.created_at,
            nullif(current_setting('app.user_id', true), ''),
            nullif(current_setting('app.user_name', true), ''));
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      INSERT INTO surgery_status_history (surgery_id, aih_id, previous_status, status, changed_by_id, changed_by_name)
      VALUES (NEW.id, NEW.aih_id, OLD.status, NEW.status,
              nullif(current_setting('app.user_id', true), ''),
              nullif(current_setting('app.user_name', true), ''));
    END IF;
  ELSE -- DELETE
    INSERT INTO surgery_status_history (surgery_id, aih_id, previous_status, status, changed_by_id, changed_by_name)
    VALUES (OLD.id, OLD.aih_id, OLD.status, 'Removido',
            nullif(current_setting('app.user_id', true), ''),
            nullif(current_setting('app.user_name', true), ''));
  END IF;
  RETURN NULL; -- trigger AFTER: o retorno é ignorado
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_surgeries_status_history ON surgeries;
CREATE TRIGGER trg_surgeries_status_history
  AFTER INSERT OR DELETE OR UPDATE OF status ON surgeries
  FOR EACH ROW EXECUTE FUNCTION log_surgery_status();

-- Cirurgias que já existem entram com o status atual; o histórico anterior é desconhecido e não é recuperável.
-- changed_at aproxima quando a cirurgia entrou no status atual: created_at se ainda está 'Pendente' e updated_at nas demais.
-- Quem fez fica NULL. Só entra cirurgia sem nenhuma linha no histórico.
INSERT INTO surgery_status_history (surgery_id, aih_id, previous_status, status, changed_at)
SELECT s.id, s.aih_id, NULL, s.status, CASE WHEN s.status = 'Pendente' THEN s.created_at ELSE s.updated_at END
FROM surgeries s
WHERE NOT EXISTS (SELECT 1 FROM surgery_status_history h WHERE h.surgery_id = s.id);

COMMIT;
