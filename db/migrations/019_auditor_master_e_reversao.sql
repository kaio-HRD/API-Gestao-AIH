-- 1) Nova permissão para reverter status finais
INSERT INTO permissions (code, description)
VALUES (
  'aihs.revert',
  'AUDITOR MASTER: reverter AIH encerrada ("Cirurgia executada", "Cirurgia cancelada" ou "AIH cancelada") para o status anterior'
)
ON CONFLICT (code) DO NOTHING;

-- 2) Novo perfil AUDITOR_MASTER (level 20: acima do Auditor comum, abaixo de Acesso total e TI)
INSERT INTO roles (code, name, description, level, is_system)
VALUES (
  'AUDITOR_MASTER',
  'Auditor Master',
  'Auditoria com permissão para reverter status finais (cirurgia executada/cancelada ou AIH cancelada) para o status anterior',
  20,
  true
)
ON CONFLICT (code) DO NOTHING;

-- 3) Permissões do AUDITOR_MASTER: todas de leitura (*.read) + aihs.audit + aihs.revert
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
  FROM roles r
  JOIN permissions p
    ON p.code LIKE '%.read'
    OR p.code IN ('aihs.audit', 'aihs.revert')
 WHERE r.code = 'AUDITOR_MASTER'
ON CONFLICT DO NOTHING;

-- 4) TI e ACESSO_TOTAL também recebem aihs.revert
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
  FROM roles r
  JOIN permissions p ON p.code = 'aihs.revert'
 WHERE r.code IN ('TI', 'ACESSO_TOTAL')
ON CONFLICT DO NOTHING;

-- 5) Histórico específico das reversões (guarda o motivo e eventual cirurgia cancelada no estorno)
CREATE TABLE IF NOT EXISTS aih_status_reverts (
  id                  SERIAL PRIMARY KEY,
  aih_id              VARCHAR(11) NOT NULL REFERENCES aihs(id),
  from_status         VARCHAR(60) NOT NULL,
  to_status           VARCHAR(60) NOT NULL,
  reason              VARCHAR(500) NOT NULL,
  canceled_surgery_id INTEGER REFERENCES surgeries(id),
  reverted_by_id      VARCHAR(100),
  reverted_by_name    VARCHAR(200),
  reverted_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_aih_status_reverts_aih_id
  ON aih_status_reverts (aih_id, reverted_at DESC);