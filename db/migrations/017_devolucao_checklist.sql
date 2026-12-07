-- Migration: 017_devolucao_checklist.sql
-- Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/017_devolucao_checklist.sql
-- Rode DEPOIS da 016. Em banco novo NÃO rode: o db/schema.sql já traz estas tabelas, índices e esta permissão.
--
-- Devolução do checklist ao PIT STOP pelo NIR: o NIR aponta os itens que o PIT STOP marcou como verificados mas
-- estão incorretos, e a AIH volta para "Em tratativa pelo PIT STOP". Cada devolução é uma rodada permanente
-- (quem devolveu, quando, motivo e itens); a devolução é encerrada (resolved_at) quando o PIT STOP reenvia os
-- quatro itens como true em PUT /aihs/:id/checklist.
--   checklist_returns        uma linha por rodada (resolved_at NULL = devolução aberta; no máximo uma aberta por AIH)
--   checklist_return_items   itens devolvidos na rodada, com a observação de cada um
-- Permissão nova: checklist.return (POST /aihs/:id/checklist/return) para NIR, Acesso total e TI.
-- O PIT STOP NÃO ganha permissão nova: a volta NIR -> PIT STOP só existe por este endpoint (não é transição manual).
-- A mudança de status continua registrada em aih_status_history pelo trigger (responsável via app.user_id / app.user_name).
-- Pode ser rodada mais de uma vez.

BEGIN;

CREATE TABLE IF NOT EXISTS checklist_returns (
  id               serial        PRIMARY KEY,
  aih_id           varchar(11)   NOT NULL REFERENCES aihs (id) ON DELETE RESTRICT,
  reason           text,                                       -- motivo geral (opcional; máx. 500 caracteres validados na API)
  returned_by_id   varchar(100),                               -- usuário logado (NIR) que devolveu
  returned_by_name varchar(200),
  returned_at      timestamptz   NOT NULL DEFAULT now(),
  resolved_at      timestamptz                                 -- NULL = devolução aberta; preenchido quando o PIT STOP reenvia os quatro itens
);

CREATE TABLE IF NOT EXISTS checklist_return_items (
  return_id integer      NOT NULL REFERENCES checklist_returns (id) ON DELETE CASCADE,
  item      varchar(30)  NOT NULL,
  note      varchar(255),                                      -- observação do NIR sobre este item (opcional)
  PRIMARY KEY (return_id, item),
  CONSTRAINT checklist_return_items_item_chk CHECK (item IN ('requiredField', 'field22', 'opme', 'personalDocument'))
);

-- No máximo UMA devolução aberta por AIH (a regra vale mesmo sob concorrência).
CREATE UNIQUE INDEX IF NOT EXISTS uq_checklist_returns_open_per_aih ON checklist_returns (aih_id) WHERE resolved_at IS NULL;
-- Histórico de devoluções da AIH, da mais recente para a mais antiga.
CREATE INDEX IF NOT EXISTS idx_checklist_returns_aih ON checklist_returns (aih_id, returned_at);

INSERT INTO permissions (code, description) VALUES
  ('checklist.return', 'NIR: devolver o checklist ao PIT STOP indicando os itens incorretos')
ON CONFLICT (code) DO NOTHING;

-- NIR (próprio perfil) e TI / Acesso total (que têm "tudo", menos roles.manage no Acesso total).
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
 WHERE r.code IN ('NIR', 'TI', 'ACESSO_TOTAL') AND p.code = 'checklist.return'
ON CONFLICT DO NOTHING;

COMMIT;
