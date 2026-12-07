-- Migration: 016_perfil_auditor.sql
-- Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/016_perfil_auditor.sql
-- Rode DEPOIS da 015. Em banco novo NÃO rode: o db/schema.sql já traz este perfil e esta permissão.
--
-- Perfil AUDITOR: revisa as AIHs dos hospitais e dá baixa direto em "Cirurgia executada" quando a AIH ainda está
-- "Novo sem tratativa" (sem passar por PIT STOP, NIR e regulação).
--   PATCH /aihs/:id/status   aihs.status OU aihs.audit
--     * aihs.status (NIR, Acesso total, TI): transições manuais do fluxo, como antes;
--     * aihs.audit  (AUDITOR, Acesso total, TI): somente "Novo sem tratativa" -> "Cirurgia executada".
-- O AUDITOR consulta tudo (*.read) e NÃO recebe aihs.status: não cancela, não envia, não marca duplicada.
-- Quem mudou o status fica registrado em aih_status_history (changed_by_*), como em qualquer outra mudança.
-- Level 10, igual aos demais perfis operacionais. TI pode ajustar em PUT /roles/:id/permissions.
-- Pode ser rodada mais de uma vez.

BEGIN;

INSERT INTO roles (code, name, description, level, is_system) VALUES
  ('AUDITOR', 'Auditor', 'Revisa as AIHs dos hospitais: só muda "Novo sem tratativa" direto para "Cirurgia executada"; consulta as demais', 10, true)
ON CONFLICT (code) DO NOTHING;

INSERT INTO permissions (code, description) VALUES
  ('aihs.audit', 'AUDITOR: passar a AIH de "Novo sem tratativa" direto para "Cirurgia executada" (revisão das AIHs dos hospitais)')
ON CONFLICT (code) DO NOTHING;

-- Todos os perfis consultam tudo: garante as leituras do novo perfil.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
 WHERE r.code = 'AUDITOR' AND p.code LIKE '%.read'
ON CONFLICT DO NOTHING;

-- Escrita: AUDITOR (próprio perfil) e TI / Acesso total (que têm "tudo", menos roles.manage no Acesso total).
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
 WHERE r.code IN ('AUDITOR', 'TI', 'ACESSO_TOTAL') AND p.code = 'aihs.audit'
ON CONFLICT DO NOTHING;

COMMIT;
