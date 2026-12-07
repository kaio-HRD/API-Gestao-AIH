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
  CONSTRAINT aihs_origin_chk CHECK (origin IN ('Ambulatorial', 'Urgência', 'Internação')),
  CONSTRAINT aihs_status_chk CHECK (status IN (
    'Novo sem tratativa', 'Em tratativa pelo PIT STOP', 'Em tratativa pelo NIR', 'Pronto para envio',
    'Enviado aguardando regulação', 'Aguardando agendamento', 'Agendada', 'Cirurgia executada', 'Cirurgia cancelada',
    'AIH cancelada', 'AIH duplicada', 'Resolvida (urgência)'
  )),
  -- Regra 5: "Resolvida (urgência)" só vale para origem Urgência (e urgência nasce resolvida, somente leitura)
  CONSTRAINT aihs_urgencia_chk CHECK ((origin = 'Urgência' OR origin = 'Internação') = (status = 'Resolvida (urgência)'))
);


-- Procedimentos SIGTAP. Sem lista fixa: nasce vazia e é alimentada pelas AIHs (sync Oracle e POST /aihs, com
-- high_cost = false) e por POST /procedures. Quem marca alto custo é PATCH /procedures/:id.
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
  category   varchar(20)  NOT NULL DEFAULT 'outros',  -- Imagem, Laboratorial, outros
  status     varchar(20)  NOT NULL DEFAULT 'Pendente',
  scheduled_at timestamptz,                                -- data e hora do agendamento: opcional ao criar, obrigatória fora de 'Pendente'
  notes      text,
  created_at timestamptz  NOT NULL DEFAULT now(),
  updated_at timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT exams_category_chk CHECK (category IN ('Imagem', 'Laboratorial', 'outros')),
  CONSTRAINT exams_status_chk CHECK (status IN ('Pendente', 'Agendado', 'Concluído')),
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
  CONSTRAINT consultations_status_chk CHECK (status IN ('Pendente', 'Agendado', 'Concluída')),
  CONSTRAINT consultations_scheduled_chk CHECK (status = 'Pendente' OR scheduled_at IS NOT NULL)
);

-- Cirurgias da AIH (mesmo conteúdo de db/migrations/014_cirurgias.sql). Uma ativa (Pendente/Agendada) por AIH; o resto é histórico.
CREATE TABLE surgeries (
  id                  SERIAL PRIMARY KEY,
  aih_id              VARCHAR(11) NOT NULL REFERENCES aihs(id) ON DELETE RESTRICT, 
  surgical_notice     VARCHAR(30),                              -- aviso cirúrgico (opcional)
  scheduled_date      DATE,
  scheduled_time      TIME,
  surgeon             VARCHAR(200),
  status              VARCHAR(20) NOT NULL DEFAULT 'Pendente'
    CHECK (status IN ('Pendente', 'Agendada', 'Realizada', 'Cancelada', 'Remarcada')),
  notes               TEXT,
  scheduled_by_id     VARCHAR(100),
  scheduled_by_name   VARCHAR(200),
  rescheduled_from_id INTEGER REFERENCES surgeries(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- Agendada: exige data e hora (cirurgião é opcional)
  -- Realizada: exige apenas data (hora e cirurgião opcionais para permitir a baixa do auditor)
  CONSTRAINT surgeries_schedule_chk CHECK (
    (status <> 'Agendada' OR (scheduled_date IS NOT NULL AND scheduled_time IS NOT NULL))
    AND (status <> 'Realizada' OR scheduled_date IS NOT NULL)
  )
);

-- Apenas uma cirurgia ativa (Pendente ou Agendada) por AIH; "Realizada" pelo auditor não conflita
CREATE UNIQUE INDEX IF NOT EXISTS uq_surgeries_active_per_aih
  ON surgeries (aih_id)
  WHERE status IN ('Pendente', 'Agendada');

CREATE INDEX IF NOT EXISTS idx_surgeries_aih_id ON surgeries (aih_id);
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
  required_field        boolean      NOT NULL,
  field_22              boolean      NOT NULL,
  opme                  boolean      NOT NULL,
  general_obs_nir         text,
  general_obs_pit_stop    text,
  personal_document     boolean      NOT NULL,
  created_at            timestamptz  NOT NULL DEFAULT now(),
  updated_at            timestamptz  NOT NULL DEFAULT now()
);

-- Devolução do checklist ao PIT STOP pelo NIR (mesmo conteúdo de db/migrations/017_devolucao_checklist.sql).
-- Uma linha por rodada; resolved_at NULL = devolução aberta (no máximo uma por AIH, ver uq_checklist_returns_open_per_aih).
-- A devolução é encerrada quando o PIT STOP reenvia os quatro itens como true.
CREATE TABLE checklist_returns (
  id               serial        PRIMARY KEY,
  aih_id           varchar(11)   NOT NULL REFERENCES aihs (id) ON DELETE RESTRICT,
  reason           text,                                       -- motivo geral (opcional; máx. 500 caracteres validados na API)
  returned_by_id   varchar(100),                               -- usuário logado (NIR) que devolveu
  returned_by_name varchar(200),
  returned_at      timestamptz   NOT NULL DEFAULT now(),
  resolved_at      timestamptz                                 -- NULL = devolução aberta; preenchido quando o PIT STOP reenvia os quatro itens
);

CREATE TABLE checklist_return_items (
  return_id integer      NOT NULL REFERENCES checklist_returns (id) ON DELETE CASCADE,
  item      varchar(30)  NOT NULL,
  note      varchar(255),                                      -- observação do NIR sobre este item (opcional)
  PRIMARY KEY (return_id, item),
  CONSTRAINT checklist_return_items_item_chk CHECK (item IN ('requiredField', 'field22', 'opme', 'personalDocument'))
);

-- Histórico de status da AIH (uma linha por mudança; alimentado pelo trigger trg_aihs_status_history, ver abaixo).
CREATE TABLE aih_status_history (
  id              bigserial    PRIMARY KEY,
  aih_id          varchar(11)  NOT NULL REFERENCES aihs (id) ON DELETE RESTRICT,
  previous_status varchar(30),                              -- NULL na criação da AIH
  status          varchar(30)  NOT NULL,                    -- status em que a AIH entrou
  changed_at      timestamptz  NOT NULL DEFAULT now(),
  changed_by_id   varchar(100),                             -- usuário logado; NULL em sync/automático/SQL manual
  changed_by_name varchar(200)
);
CREATE INDEX idx_aih_status_history_aih ON aih_status_history (aih_id, changed_at, id);

-- Histórico de status dos exames e das consultas (mesmo conteúdo de db/migrations/013_historico_status_exames_consultas.sql).
-- Uma linha na criação, uma a cada mudança de status e uma na remoção ('Removido' só existe aqui, não é status do item).
-- Sem FK para exams/consultations: o histórico sobrevive à remoção do item. Alimentado pelos triggers abaixo.
CREATE TABLE exam_status_history (
  id              bigserial    PRIMARY KEY,
  exam_id         integer      NOT NULL,                    -- sem FK: o histórico sobrevive à remoção do exame
  aih_id          varchar(11)  NOT NULL REFERENCES aihs (id) ON DELETE RESTRICT,
  previous_status varchar(20),                              -- NULL na criação do exame
  status          varchar(20)  NOT NULL,                    -- status em que o exame entrou; 'Removido' = exame apagado
  changed_at      timestamptz  NOT NULL DEFAULT now(),
  changed_by_id   varchar(100),                             -- usuário logado; NULL em SQL manual/registros anteriores
  changed_by_name varchar(200)
);
CREATE INDEX idx_exam_status_history_exam ON exam_status_history (exam_id, changed_at, id);
CREATE INDEX idx_exam_status_history_aih  ON exam_status_history (aih_id);

CREATE TABLE consultation_status_history (
  id              bigserial    PRIMARY KEY,
  consultation_id integer      NOT NULL,                    -- sem FK: o histórico sobrevive à remoção da consulta
  aih_id          varchar(11)  NOT NULL REFERENCES aihs (id) ON DELETE RESTRICT,
  previous_status varchar(20),                              -- NULL na criação da consulta
  status          varchar(20)  NOT NULL,                    -- status em que a consulta entrou; 'Removido' = consulta apagada
  changed_at      timestamptz  NOT NULL DEFAULT now(),
  changed_by_id   varchar(100),                             -- usuário logado; NULL em SQL manual/registros anteriores
  changed_by_name varchar(200)
);
CREATE INDEX idx_consultation_status_history_consultation ON consultation_status_history (consultation_id, changed_at, id);
CREATE INDEX idx_consultation_status_history_aih          ON consultation_status_history (aih_id);

-- Histórico de status das cirurgias (mesmo conteúdo de db/migrations/015_historico_status_cirurgias.sql).
CREATE TABLE surgery_status_history (
  id              bigserial    PRIMARY KEY,
  surgery_id      integer      NOT NULL,                    -- sem FK: o histórico sobrevive à remoção da cirurgia
  aih_id          varchar(11)  NOT NULL REFERENCES aihs (id) ON DELETE RESTRICT,
  previous_status varchar(20),                              -- NULL na criação da cirurgia
  status          varchar(20)  NOT NULL,                    -- status em que a cirurgia entrou; 'Removido' = apagada
  changed_at      timestamptz  NOT NULL DEFAULT now(),
  changed_by_id   varchar(100),                             -- usuário logado; NULL em SQL manual/registros anteriores
  changed_by_name varchar(200)
);
CREATE INDEX idx_surgery_status_history_surgery ON surgery_status_history (surgery_id, changed_at, id);
CREATE INDEX idx_surgery_status_history_aih     ON surgery_status_history (aih_id);

-- Índices
CREATE INDEX idx_aihs_status          ON aihs (status);
CREATE INDEX idx_aihs_patient_id      ON aihs (patient_id);
CREATE INDEX idx_aihs_procedure_code  ON aihs (procedure_code);
CREATE INDEX idx_aihs_created_at      ON aihs (created_at);
CREATE INDEX idx_exams_aih_status ON exams (aih_id, status);
CREATE INDEX idx_consultations_aih_status ON consultations (aih_id, status);
CREATE INDEX idx_contact_attempts_aih_reason ON contact_attempts (aih_id, reason);
CREATE INDEX idx_surgeries_aih  ON surgeries (aih_id, id);
CREATE INDEX idx_surgeries_date ON surgeries (scheduled_date) WHERE status = 'Agendada';
CREATE UNIQUE INDEX uq_checklist_returns_open_per_aih ON checklist_returns (aih_id) WHERE resolved_at IS NULL;  -- no máximo uma devolução aberta por AIH
CREATE INDEX idx_checklist_returns_aih ON checklist_returns (aih_id, returned_at);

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
CREATE TRIGGER trg_surgeries_updated_at        BEFORE UPDATE ON surgeries        FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_contact_attempts_updated_at BEFORE UPDATE ON contact_attempts FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_procedures_hight_cost_updated_at BEFORE UPDATE ON procedures_hight_cost FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_checklist_aihs_updated_at BEFORE UPDATE ON checklist_aihs FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Registra no histórico a criação da AIH e toda mudança de status. Quem alterou vem das variáveis de sessão
-- app.user_id / app.user_name (a API as define por transação); sem elas fica NULL (ex.: sync do Oracle).
CREATE OR REPLACE FUNCTION log_aih_status() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO aih_status_history (aih_id, previous_status, status, changed_at, changed_by_id, changed_by_name)
    VALUES (NEW.id, NULL, NEW.status, NEW.created_at,
            nullif(current_setting('app.user_id', true), ''),
            nullif(current_setting('app.user_name', true), ''));
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO aih_status_history (aih_id, previous_status, status, changed_by_id, changed_by_name)
    VALUES (NEW.id, OLD.status, NEW.status,
            nullif(current_setting('app.user_id', true), ''),
            nullif(current_setting('app.user_name', true), ''));
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_aihs_status_history AFTER INSERT OR UPDATE OF status ON aihs FOR EACH ROW EXECUTE FUNCTION log_aih_status();

-- Histórico de status de exames e consultas: criação, mudança de status e remoção. Quem fez vem das mesmas variáveis
-- de sessão app.user_id / app.user_name; sem elas fica NULL. Só mudança de status gera linha (editar a observação
-- ou a data de agendamento não gera).
CREATE OR REPLACE FUNCTION log_exam_status() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO exam_status_history (exam_id, aih_id, previous_status, status, changed_at, changed_by_id, changed_by_name)
    VALUES (NEW.id, NEW.aih_id, NULL, NEW.status, NEW.created_at,
            nullif(current_setting('app.user_id', true), ''),
            nullif(current_setting('app.user_name', true), ''));
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      INSERT INTO exam_status_history (exam_id, aih_id, previous_status, status, changed_by_id, changed_by_name)
      VALUES (NEW.id, NEW.aih_id, OLD.status, NEW.status,
              nullif(current_setting('app.user_id', true), ''),
              nullif(current_setting('app.user_name', true), ''));
    END IF;
  ELSE -- DELETE
    INSERT INTO exam_status_history (exam_id, aih_id, previous_status, status, changed_by_id, changed_by_name)
    VALUES (OLD.id, OLD.aih_id, OLD.status, 'Removido',
            nullif(current_setting('app.user_id', true), ''),
            nullif(current_setting('app.user_name', true), ''));
  END IF;
  RETURN NULL; -- trigger AFTER: o retorno é ignorado
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_exams_status_history AFTER INSERT OR DELETE OR UPDATE OF status ON exams FOR EACH ROW EXECUTE FUNCTION log_exam_status();

CREATE OR REPLACE FUNCTION log_consultation_status() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO consultation_status_history (consultation_id, aih_id, previous_status, status, changed_at, changed_by_id, changed_by_name)
    VALUES (NEW.id, NEW.aih_id, NULL, NEW.status, NEW.created_at,
            nullif(current_setting('app.user_id', true), ''),
            nullif(current_setting('app.user_name', true), ''));
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      INSERT INTO consultation_status_history (consultation_id, aih_id, previous_status, status, changed_by_id, changed_by_name)
      VALUES (NEW.id, NEW.aih_id, OLD.status, NEW.status,
              nullif(current_setting('app.user_id', true), ''),
              nullif(current_setting('app.user_name', true), ''));
    END IF;
  ELSE -- DELETE
    INSERT INTO consultation_status_history (consultation_id, aih_id, previous_status, status, changed_by_id, changed_by_name)
    VALUES (OLD.id, OLD.aih_id, OLD.status, 'Removido',
            nullif(current_setting('app.user_id', true), ''),
            nullif(current_setting('app.user_name', true), ''));
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_consultations_status_history AFTER INSERT OR DELETE OR UPDATE OF status ON consultations FOR EACH ROW EXECUTE FUNCTION log_consultation_status();

-- Histórico de status das cirurgias: criação, mudança de status e remoção (mesmas variáveis de sessão).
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
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_surgeries_status_history AFTER INSERT OR DELETE OR UPDATE OF status ON surgeries FOR EACH ROW EXECUTE FUNCTION log_surgery_status();

-- ===== Autenticação e perfis (mesmo conteúdo de db/migrations/005_auth_perfis_usuarios.sql) =====
-- O primeiro usuário TI NÃO é criado aqui: use `npm run user:create-ti`.

CREATE TABLE IF NOT EXISTS roles (
  id          serial       PRIMARY KEY,
  code        varchar(30)  NOT NULL UNIQUE,                -- uso interno/JWT: TI, ACESSO_TOTAL, PITSTOP, CALLCENTER, NIR, AUDITOR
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
  ('NIR',          'NIR',          'Altera só a parte do NIR (exames, consultas e status da AIH); consulta as demais',     10, true),
  ('AUDITOR',      'Auditor',      'Revisa as AIHs dos hospitais: só muda "Novo sem tratativa" direto para "Cirurgia executada"; consulta as demais', 10, true)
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
  ('procedures.read',    'Consultar procedimentos (SIGTAP) e se são de alto custo'),
  ('surgeries.read',     'Consultar cirurgias (agendamento)'),

  ('checklist.write',      'PIT STOP: preencher o checklist (move a AIH para PIT STOP/NIR)'),
  ('checklist.return',     'NIR: devolver o checklist ao PIT STOP indicando os itens incorretos'),
  ('contacts.write',       'CALL CENTER: registrar, corrigir e remover contatos'),
  ('exams.schedule',       'CALL CENTER: agendar exame (preencher a data de agendamento e passar para "Agendado"), sem editar o resto do exame'),
  ('exams.write',          'NIR: criar, editar e remover exames'),
  ('consultations.write',  'NIR: criar, editar e remover consultas'),
  ('aihs.create',          'NIR: cadastrar AIH'),
  ('aihs.status',          'NIR: mudar o status manual da AIH (enviado, liberado, agendada, cancelada...)'),
  ('aihs.duplicate',       'NIR: marcar AIH como duplicada'),
  ('aihs.audit',           'AUDITOR: passar a AIH de "Novo sem tratativa" direto para "Cirurgia executada" (revisão das AIHs dos hospitais)'),

  ('aihs.sync',            'Sincronizar AIHs com o Oracle'),
  ('procedures.write',     'Cadastrar procedimentos e marcar/desmarcar alto custo'),
  ('surgeries.write',      'NIR: registrar, agendar, remarcar, cancelar e concluir cirurgias'),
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
    ('NIR',        'aihs.duplicate'),
    ('NIR',        'surgeries.write'),
    ('NIR',        'checklist.return'),
    ('AUDITOR',    'aihs.audit')
  ) AS m (role_code, perm_code)
  JOIN roles r       ON r.code = m.role_code
  JOIN permissions p ON p.code = m.perm_code
ON CONFLICT DO NOTHING;


-- Histórico das sincronizações Oracle -> Postgres (migration 009)
CREATE TABLE IF NOT EXISTS aih_sync_runs (
  id           bigserial    PRIMARY KEY,
  source       varchar(10)  NOT NULL CHECK (source IN ('agendado', 'intervalo', 'manual')),
  job          varchar(40),                                   -- faixa(s) do agendador (ex.: 'rapida', 'fora+diaria'); NULL no manual
  range_from   date         NOT NULL,                         -- janela consultada (data de criação da AIH), inclusiva
  range_to     date         NOT NULL,
  started_at   timestamptz  NOT NULL DEFAULT now(),
  finished_at  timestamptz,                                   -- NULL enquanto executa
  status       varchar(12)  NOT NULL DEFAULT 'executando' CHECK (status IN ('executando', 'ok', 'erro')),
  fetched      integer,                                       -- linhas lidas do Oracle
  inserted     integer,
  updated      integer,
  skipped      integer,                                       -- linhas inválidas
  skipped_open integer,                                       -- AIHs ainda ABERTO no MV
  error        varchar(500),
  triggered_by varchar(200)                                   -- nome de quem pediu (só manual)
);

CREATE INDEX IF NOT EXISTS idx_aih_sync_runs_started ON aih_sync_runs (started_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_aih_sync_runs_ok ON aih_sync_runs (started_at DESC) WHERE status = 'ok';


-- Itens de agendamento do MV: exame de imagem (I) e ambulatório (A) (migration 010)
CREATE TABLE scheduling_items (
  code        integer      PRIMARY KEY,                   -- CD_ITEM_AGENDAMENTO (código no MV)
  name        varchar(255) NOT NULL,                      -- DS_ITEM_AGENDAMENTO
  type        char(1)      NOT NULL,                      -- TP_ITEM: I = imagem, A = ambulatório
  active      boolean      NOT NULL DEFAULT true,         -- false: o item deixou de vir do MV (SN_ATIVO <> 'S' ou removido)
  synced_at   timestamptz  NOT NULL DEFAULT now(),        -- última vez em que o item veio do Oracle
  created_at  timestamptz  NOT NULL DEFAULT now(),
  updated_at  timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT scheduling_items_type_chk CHECK (type IN ('I', 'A'))
);

CREATE INDEX idx_scheduling_items_type_active ON scheduling_items (type, active);

CREATE TRIGGER trg_scheduling_items_updated_at BEFORE UPDATE ON scheduling_items FOR EACH ROW EXECUTE FUNCTION set_updated_at();
