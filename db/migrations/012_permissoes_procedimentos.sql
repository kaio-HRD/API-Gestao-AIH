-- Migration: 012_permissoes_procedimentos.sql
-- Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/012_permissoes_procedimentos.sql
-- Rode DEPOIS da 011. Em banco novo NÃO rode: o db/schema.sql já traz estas permissões.
--
-- Rotas de procedimentos (SIGTAP / alto custo):
--   GET   /procedures        procedures.read   (todos os perfis, como as demais consultas)
--   POST  /procedures        procedures.write  (TI e Acesso total)
--   PATCH /procedures/:id    procedures.write  (TI e Acesso total)
-- Quem precisar de outro perfil com procedures.write edita em PUT /roles/:id/permissions (só TI).
-- Pode ser rodada mais de uma vez.

BEGIN;

INSERT INTO permissions (code, description) VALUES
  ('procedures.read',  'Consultar procedimentos (SIGTAP) e se são de alto custo'),
  ('procedures.write', 'Cadastrar procedimentos e marcar/desmarcar alto custo')
ON CONFLICT (code) DO NOTHING;

-- Todos os perfis consultam.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
 WHERE p.code = 'procedures.read'
ON CONFLICT DO NOTHING;

-- Escrita: TI e Acesso total.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
 WHERE r.code IN ('TI', 'ACESSO_TOTAL') AND p.code = 'procedures.write'
ON CONFLICT DO NOTHING;

COMMIT;