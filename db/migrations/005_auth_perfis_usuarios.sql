-- Autenticação e perfis de acesso (RBAC): perfis (roles), permissões, perfil x permissão e usuários.
-- Uso:  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/005_auth_perfis_usuarios.sql
-- Rode DEPOIS da 004. Em banco novo, copie este conteúdo para o db/schema.sql. Faça backup antes.
--
-- Modelo:
--   roles            perfis. `level` define quem pode gerenciar quem: um usuário só cria, edita ou inativa
--                    usuários de perfil com level <= ao seu (assim "Acesso total" nunca mexe em TI).
--   permissions      ações do sistema, por área (ex.: exams.write, checklist.write).
--   role_permissions quais permissões cada perfil tem. Retirar/dar permissão = mexer aqui (só quem tem roles.manage, ou seja, TI).
--   users            usuários. A senha é guardada só como hash (bcrypt/argon2, gerado pela aplicação).
--
-- O primeiro usuário TI NÃO é criado aqui (não se grava senha em migração): crie por script da aplicação.
-- contact_attempts.operator_id (varchar) continua igual: passa a receber users.id (texto) do usuário logado.

BEGIN;

CREATE TABLE IF NOT EXISTS roles (
  id          serial       PRIMARY KEY,
  code        varchar(30)  NOT NULL UNIQUE,                -- uso interno/JWT: TI, ACESSO_TOTAL, PITSTOP, CALLCENTER, NIR
  name        varchar(60)  NOT NULL,
  description varchar(255),
  level       smallint     NOT NULL,                       -- hierarquia de gestão de usuários (maior = mais poder)
  is_system   boolean      NOT NULL DEFAULT false,         -- perfil base: a aplicação não deixa excluir
  created_at  timestamptz  NOT NULL DEFAULT now(),
  updated_at  timestamptz  NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS permissions (
  id          serial       PRIMARY KEY,
  code        varchar(60)  NOT NULL UNIQUE,                -- área.ação, ex.: exams.write
  description varchar(255) NOT NULL
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id       integer NOT NULL REFERENCES roles (id)       ON DELETE CASCADE,
  permission_id integer NOT NULL REFERENCES permissions (id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS users (
  id                   serial       PRIMARY KEY,
  name                 varchar(200) NOT NULL,
  username             varchar(100) NOT NULL,              -- login (matrícula, e-mail ou nome de usuário)
  password_hash        text         NOT NULL,
  role_id              integer      NOT NULL REFERENCES roles (id) ON DELETE RESTRICT,
  active               boolean      NOT NULL DEFAULT true,  -- inativar em vez de excluir (o histórico de contatos aponta para o id)
  must_change_password boolean      NOT NULL DEFAULT true,
  last_login_at        timestamptz,
  created_by           integer      REFERENCES users (id) ON DELETE SET NULL,
  created_at           timestamptz  NOT NULL DEFAULT now(),
  updated_at           timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT users_username_trim_chk CHECK (username = btrim(username) AND username <> '')
);

CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_uq ON users (lower(username));
CREATE INDEX IF NOT EXISTS users_role_idx ON users (role_id);

DROP TRIGGER IF EXISTS trg_roles_updated_at ON roles;
CREATE TRIGGER trg_roles_updated_at BEFORE UPDATE ON roles FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();

/* ------------------------------ perfis ------------------------------ */

INSERT INTO roles (code, name, description, level, is_system) VALUES
  ('TI',           'TI',           'Acesso total, inclusive usuários, perfis e permissões',                               100, true),
  ('ACESSO_TOTAL', 'Acesso total', 'Acesso total às rotinas e a usuários, exceto TI e a edição de permissões',             90, true),
  ('PITSTOP',      'PIT STOP',     'Altera só o pit stop (checklist); consulta as demais etapas',                          10, true),
  ('CALLCENTER',   'Call center',  'Altera só o call center (contatos) e agenda exames (data de agendamento); consulta as demais', 10, true),
  ('NIR',          'NIR',          'Altera só a parte do NIR (exames, consultas e status da AIH); consulta as demais',     10, true)
ON CONFLICT (code) DO NOTHING;

/* ---------------------------- permissões ---------------------------- */

INSERT INTO permissions (code, description) VALUES
  ('dashboard.read',     'Ver o dashboard'),
  ('patients.read',      'Consultar pacientes'),
  ('aihs.read',          'Consultar AIHs'),
  ('exams.read',         'Consultar exames'),
  ('consultations.read', 'Consultar consultas'),
  ('contacts.read',      'Consultar contatos (call center)'),
  ('checklist.read',     'Consultar o checklist do pit stop'),

  ('checklist.write',      'PIT STOP: preencher o checklist (move a AIH para PIT STOP/NIR)'),
  ('contacts.write',       'CALL CENTER: registrar, corrigir e remover contatos'),
  ('exams.schedule',       'CALL CENTER: agendar exame (preencher a data de agendamento e passar para "Em acompanhamento"), sem editar o resto do exame'),
  ('exams.write',          'NIR: criar, editar e remover exames'),
  ('consultations.write',  'NIR: criar, editar e remover consultas'),
  ('aihs.create',          'NIR: cadastrar AIH'),
  ('aihs.status',          'NIR: mudar o status manual da AIH (enviado, liberado, agendada, cancelada...)'),
  ('aihs.duplicate',       'NIR: marcar AIH como duplicada'),

  ('aihs.sync',            'Sincronizar AIHs com o Oracle'),
  ('users.manage',         'Criar, editar, inativar usuários e redefinir senhas (só de perfil com level <= ao seu)'),
  ('roles.manage',         'Editar perfis e as permissões de cada perfil')
ON CONFLICT (code) DO NOTHING;

/* ------------------------ perfil x permissão ------------------------ */

-- Todos os perfis consultam tudo.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
 WHERE p.code LIKE '%.read'
ON CONFLICT DO NOTHING;

-- TI: tudo.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
 WHERE r.code = 'TI'
ON CONFLICT DO NOTHING;

-- Acesso total: tudo, menos editar perfis/permissões.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
 WHERE r.code = 'ACESSO_TOTAL' AND p.code <> 'roles.manage'
ON CONFLICT DO NOTHING;

-- Perfis operacionais: só a escrita da própria etapa.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
  FROM (VALUES
    ('PITSTOP',    'checklist.write'),
    ('CALLCENTER', 'contacts.write'),
    ('CALLCENTER', 'exams.schedule'),
    ('NIR',        'exams.write'),
    ('NIR',        'consultations.write'),
    ('NIR',        'aihs.create'),
    ('NIR',        'aihs.status'),
    ('NIR',        'aihs.duplicate')
  ) AS m (role_code, perm_code)
  JOIN roles r       ON r.code = m.role_code
  JOIN permissions p ON p.code = m.perm_code
ON CONFLICT DO NOTHING;

COMMIT;
