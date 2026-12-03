-- Esquema PostgreSQL do NIR (PostgreSQL 16).
-- Valores de enum em CHECK constraints: mesmos textos de src/constants/enums.js.

CREATE EXTENSION IF NOT EXISTS unaccent;

CREATE TABLE patients (
  id          serial       PRIMARY KEY,
  name        varchar(200) NOT NULL,
  cpf         char(11),                                    -- opcional (nem todo paciente tem CPF); não é chave
  prontuario  varchar(20)  NOT NULL UNIQUE,
  birth_date  date         NOT NULL,
  mother_name varchar(200) NOT NULL,
  city        varchar(120),                                -- município de residência (Oracle)
  created_at  timestamptz  NOT NULL DEFAULT now(),
  updated_at  timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT patients_cpf_digits CHECK (cpf IS NULL OR cpf ~ '^[0-9]{11}$'),
  CONSTRAINT patients_prontuario_unique UNIQUE (prontuario)
);

CREATE TABLE aihs (
  id             varchar(11)  PRIMARY KEY,
  patient_id     integer      NOT NULL REFERENCES patients (id) ON DELETE RESTRICT,
  procedure      varchar(255) NOT NULL,
  procedure_code varchar(14)  NOT NULL,                    -- SIGTAP, ex.: 04.07.03.002-6
  specialty      varchar(120) NOT NULL,                    -- especialidade solicitante
  doctor         varchar(200) NOT NULL,                    -- médico solicitante
  requested_at   timestamptz  NOT NULL,                    -- data e hora da solicitação
  origin         varchar(20)  NOT NULL,
  status         varchar(30)  NOT NULL DEFAULT 'Novo sem tratativa',
  attendance_id  integer,                                  -- ATEND_AIH (Oracle)
  unit_code      integer,                                  -- CD_UNIDADE (Oracle)
  unit_name      varchar(120),                             -- UNIDADE_HOSPITALAR (Oracle)
  source_status  varchar(20),                              -- STATUS_AIH no MV: ASSINADO/ABERTO/FECHADO/CANCELADO
  created_at     timestamptz  NOT NULL DEFAULT now(),      -- criação da AIH (timestamp completo)
  updated_at     timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT aihs_id_digits CHECK (id ~ '^[0-9]{1,11}$'),
  CONSTRAINT aihs_origin_chk CHECK (origin IN ('Ambulatorial', 'Urgência')),
  CONSTRAINT aihs_status_chk CHECK (status IN (
    'Novo sem tratativa', 'Em tratativa pelo PIT STOP', 'Em tratativa pelo NIR', 'Pronto para envio',
    'Enviado aguardando regulação', 'Aguardando agendamento', 'Agendada', 'Cirurgia executada', 'Cirurgia cancelada',
    'AIH cancelada', 'AIH duplicada', 'Resolvida (urgência)'
  )),
  -- Regra 5: "Resolvida (urgência)" só vale para origem Urgência (e urgência nasce resolvida, somente leitura)
  CONSTRAINT aihs_urgencia_chk CHECK ((origin = 'Urgência') = (status = 'Resolvida (urgência)'))
);


CREATE TABLE procedures_hight_cost (
  id             serial       PRIMARY KEY,
  procedure      varchar(255) NOT NULL,
  procedure_code varchar(14)  NOT NULL UNIQUE,             -- SIGTAP, ex.: 04.07.03.002-6
  cost           varchar(10),
  high_cost      boolean      NOT NULL DEFAULT false,
  created_at     timestamptz  NOT NULL DEFAULT now(),
  updated_at     timestamptz  NOT NULL DEFAULT now()
);

-- Exames e consultas pertencem à AIH (o paciente é obtido por aihs.patient_id).
CREATE TABLE exams (
  id         serial       PRIMARY KEY,
  aih_id     varchar(11)  NOT NULL REFERENCES aihs (id) ON DELETE RESTRICT,
  name       varchar(200) NOT NULL,
  category   varchar(20)  NOT NULL DEFAULT 'Não classificado',
  status     varchar(20)  NOT NULL DEFAULT 'Pendente',
  scheduled_at timestamptz,                                -- data e hora do agendamento: opcional ao criar, obrigatória fora de 'Pendente'
  notes      text,
  created_at timestamptz  NOT NULL DEFAULT now(),
  updated_at timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT exams_category_chk CHECK (category IN ('Imagem', 'Laboratorial', 'Não classificado')),
  CONSTRAINT exams_status_chk CHECK (status IN ('Pendente', 'Em acompanhamento', 'Concluído')),
  CONSTRAINT exams_scheduled_chk CHECK (status = 'Pendente' OR scheduled_at IS NOT NULL)
);

CREATE TABLE consultations (
  id         serial       PRIMARY KEY,
  aih_id     varchar(11)  NOT NULL REFERENCES aihs (id) ON DELETE RESTRICT,
  specialty  varchar(120) NOT NULL,
  status     varchar(20)  NOT NULL DEFAULT 'Pendente',
  scheduled_at date,                                       -- data de agendamento: opcional ao criar, obrigatória fora de 'Pendente'
  notes      text,
  created_at timestamptz  NOT NULL DEFAULT now(),
  updated_at timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT consultations_status_chk CHECK (status IN ('Pendente', 'Em acompanhamento', 'Concluída')),
  CONSTRAINT consultations_scheduled_chk CHECK (status = 'Pendente' OR scheduled_at IS NOT NULL)
);

-- Contatos (call center) pertencem à AIH (o paciente é obtido por aihs.patient_id); o limite de tentativas é por AIH e motivo.
CREATE TABLE contact_attempts (
  id         serial      PRIMARY KEY,
  aih_id     varchar(11) NOT NULL REFERENCES aihs (id) ON DELETE RESTRICT,
  reason     varchar(20) NOT NULL,
  outcome    varchar(20) NOT NULL,
  notes      text        NOT NULL DEFAULT '',
  operator_id   varchar(100),                              -- quem registrou (usuário logado); NULL em registros antigos
  operator_name varchar(200),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT contact_reason_chk CHECK (reason IN ('Exames', 'Consulta', 'Cirurgia', 'Não informado')),
  CONSTRAINT contact_outcome_chk CHECK (outcome IN ('Atendeu', 'Não atendeu', 'Número inválido', 'Agendado', 'Não compareceu'))
);

CREATE TABLE checklist_aihs (
  id                    serial       PRIMARY KEY,
  aih_id                varchar(11)  NOT NULL UNIQUE REFERENCES aihs (id) ON DELETE RESTRICT,  -- um checklist por AIH
  required_fild         boolean      NOT NULL,
  required_fild_obs     varchar(255) NOT NULL DEFAULT '',
  fild_22               boolean      NOT NULL,
  fild_22_obs           varchar(255) NOT NULL DEFAULT '',
  opme                  boolean      NOT NULL,
  opme_obs              varchar(255) NOT NULL DEFAULT '',
  personal_document     boolean      NOT NULL,
  personal_document_obs varchar(255) NOT NULL DEFAULT '',
  created_at            timestamptz  NOT NULL DEFAULT now(),
  updated_at            timestamptz  NOT NULL DEFAULT now()
);

-- Índices
CREATE INDEX idx_aihs_status          ON aihs (status);
CREATE INDEX idx_aihs_patient_id      ON aihs (patient_id);
CREATE INDEX idx_aihs_procedure_code  ON aihs (procedure_code);
CREATE INDEX idx_aihs_created_at      ON aihs (created_at);
CREATE INDEX idx_exams_aih_status ON exams (aih_id, status);
CREATE INDEX idx_consultations_aih_status ON consultations (aih_id, status);
CREATE INDEX idx_contact_attempts_aih_reason ON contact_attempts (aih_id, reason);

-- Apoia a detecção de duplicidade (mesmo paciente + mesmo procedimento em AIHs abertas).
-- As consultas devem repetir este filtro de status (e origin = 'Ambulatorial') para usar o índice.
CREATE INDEX idx_aihs_open_patient_procedure
  ON aihs (patient_id, procedure_code)
  WHERE status NOT IN ('AIH duplicada', 'AIH cancelada', 'Cirurgia executada', 'Cirurgia cancelada');

-- updated_at automático
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_patients_updated_at         BEFORE UPDATE ON patients         FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_aihs_updated_at             BEFORE UPDATE ON aihs             FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_exams_updated_at            BEFORE UPDATE ON exams            FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_consultations_updated_at    BEFORE UPDATE ON consultations    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_contact_attempts_updated_at BEFORE UPDATE ON contact_attempts FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_procedures_hight_cost_updated_at BEFORE UPDATE ON procedures_hight_cost FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_checklist_aihs_updated_at BEFORE UPDATE ON checklist_aihs FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ===== Autenticação e perfis (mesmo conteúdo de db/migrations/005_auth_perfis_usuarios.sql) =====
-- O primeiro usuário TI NÃO é criado aqui: use `npm run user:create-ti`.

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
