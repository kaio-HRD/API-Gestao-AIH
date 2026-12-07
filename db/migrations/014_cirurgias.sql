-- Migration: 014_cirurgias.sql
-- Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/014_cirurgias.sql
-- Rode DEPOIS da 013. Em banco novo NÃO rode: o db/schema.sql já traz esta tabela e estas permissões.
--
-- Cirurgias da AIH (agendamento da cirurgia depois que o CORE/regulação libera):
--   GET   /aihs/:aihId/surgeries        surgeries.read   (todos os perfis)
--   POST  /aihs/:aihId/surgeries        surgeries.write  (TI, Acesso total e NIR)
--   GET   /surgeries/:id                surgeries.read
--   PATCH /surgeries/:id                surgeries.write
--   POST  /surgeries/:id/reschedule     surgeries.write  (remarcar)
-- Quem precisar de outro perfil com surgeries.write (ex.: call center) edita em PUT /roles/:id/permissions (só TI).
-- Pode ser rodada mais de uma vez. Ainda NÃO tem histórico/log de alterações (fica para uma migration futura).

BEGIN;

CREATE TABLE IF NOT EXISTS surgeries (
  id                  serial       PRIMARY KEY,
  aih_id              varchar(11)  NOT NULL REFERENCES aihs (id) ON DELETE RESTRICT,
  surgical_notice     varchar(30),                              -- aviso cirúrgico (opcional)
  scheduled_date      date,
  scheduled_time      time(0),
  surgeon             varchar(200),
  status              varchar(20)  NOT NULL DEFAULT 'Pendente',
  notes               text,
  scheduled_by_id     varchar(100),                             -- quem agendou (usuário logado); NULL enquanto Pendente
  scheduled_by_name   varchar(200),
  rescheduled_from_id integer      REFERENCES surgeries (id) ON DELETE SET NULL,  -- cirurgia que esta substituiu (remarcação)
  created_at          timestamptz  NOT NULL DEFAULT now(),
  updated_at          timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT surgeries_status_chk CHECK (status IN ('Pendente', 'Agendada', 'Realizada', 'Cancelada', 'Remarcada')),
  -- Agendada, Realizada e Remarcada (que já foi Agendada) têm data, hora e cirurgião; Pendente e Cancelada podem não ter.
  CONSTRAINT surgeries_scheduled_chk CHECK (
    status IN ('Pendente', 'Cancelada')
    OR (scheduled_date IS NOT NULL AND scheduled_time IS NOT NULL AND surgeon IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_surgeries_aih  ON surgeries (aih_id, id);
CREATE INDEX IF NOT EXISTS idx_surgeries_date ON surgeries (scheduled_date) WHERE status = 'Agendada';

-- Uma cirurgia ativa (Pendente ou Agendada) por AIH; Realizada, Cancelada e Remarcada são histórico.
CREATE UNIQUE INDEX IF NOT EXISTS uq_surgeries_active_per_aih ON surgeries (aih_id) WHERE status IN ('Pendente', 'Agendada');

DROP TRIGGER IF EXISTS trg_surgeries_updated_at ON surgeries;
CREATE TRIGGER trg_surgeries_updated_at BEFORE UPDATE ON surgeries FOR EACH ROW EXECUTE FUNCTION set_updated_at();

INSERT INTO permissions (code, description) VALUES
  ('surgeries.read',  'Consultar cirurgias (agendamento)'),
  ('surgeries.write', 'NIR: registrar, agendar, remarcar, cancelar e concluir cirurgias')
ON CONFLICT (code) DO NOTHING;

-- Todos os perfis consultam.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
 WHERE p.code = 'surgeries.read'
ON CONFLICT DO NOTHING;

-- Escrita: TI, Acesso total e NIR.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
 WHERE r.code IN ('TI', 'ACESSO_TOTAL', 'NIR') AND p.code = 'surgeries.write'
ON CONFLICT DO NOTHING;

COMMIT;
