-- Esquema PostgreSQL do NIR (PostgreSQL 16).
-- Valores de enum em CHECK constraints: mesmos textos de src/constants/enums.js.

CREATE TABLE patients (
  id          serial       PRIMARY KEY,
  name        varchar(200) NOT NULL,
  cpf         char(11)     NOT NULL UNIQUE,
  prontuario  varchar(20)  NOT NULL UNIQUE,
  birth_date  date         NOT NULL,
  mother_name varchar(200) NOT NULL,
  -- service     varchar(120) NOT NULL,
  created_at  timestamptz  NOT NULL DEFAULT now(),
  updated_at  timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT patients_cpf_digits CHECK (cpf ~ '^[0-9]{11}$'),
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
  created_at     timestamptz  NOT NULL DEFAULT now(),      -- criação da AIH (timestamp completo)
  updated_at     timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT aihs_id_digits CHECK (id ~ '^[0-9]{11}$'),
  CONSTRAINT aihs_origin_chk CHECK (origin IN ('Ambulatorial', 'Urgência')),
  CONSTRAINT aihs_status_chk CHECK (status IN (
    'Novo sem tratativa', 'Em tratativa pelo NIR', 'Pronto envio', 'Enviado ao CORE',
    'Aguardando regulação', 'AIH cancelada', 'AIH duplicada', 'Resolvida (urgência)'
  )),
  -- Regra 5: "Resolvida (urgência)" só vale para origem Urgência (e urgência nasce resolvida, somente leitura)
  CONSTRAINT aihs_urgencia_chk CHECK ((origin = 'Urgência') = (status = 'Resolvida (urgência)'))
);


CREATE TABLE procedures_hight_cost (
  id             varchar(11)  PRIMARY KEY,
  procedure      varchar(255) NOT NULL,
  procedure_code varchar(14)  NOT NULL,                    -- SIGTAP, ex.: 04.07.03.002-6
  cost           varchar(10)  NOT NULL,
  high_cost     boolean      NOT NULL DEFAULT false,
  created_at     timestamptz  NOT NULL DEFAULT now(),      -- criação da AIH (timestamp completo)
  updated_at     timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT procedures_hight_cust_id_digits CHECK (id ~ '^[0-9]{11}$'),
  CONSTRAINT procedures_hight_cust_high_cost_chk CHECK (high_cost IN (true, false))
  -- Regra 5: "Resolvida (urgência)" só vale para origem Urgência (e urgência nasce resolvida, somente leitura)
  CONSTRAINT aihs_urgencia_chk CHECK ((origin = 'Urgência') = (status = 'Resolvida (urgência)'))
);

CREATE TABLE exams (
  id         serial       PRIMARY KEY,
  patient_id integer      NOT NULL REFERENCES patients (id) ON DELETE RESTRICT,
  name       varchar(200) NOT NULL,
  category   varchar(20)  NOT NULL DEFAULT 'Não classificado',
  status     varchar(20)  NOT NULL DEFAULT 'Pendente',
  due_date   date,
  notes      text,
  aih_id     varchar(11) REFERENCES aihs (id) ON DELETE RESTRICT,
  created_at timestamptz  NOT NULL DEFAULT now(),
  updated_at timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT exams_category_chk CHECK (category IN ('Imagem', 'Laboratorial', 'Não classificado')),
  CONSTRAINT exams_status_chk CHECK (status IN ('Pendente', 'Em acompanhamento', 'Concluído'))
);

CREATE TABLE consultations (
  id         serial       PRIMARY KEY,
  patient_id integer      NOT NULL REFERENCES patients (id) ON DELETE RESTRICT,
  specialty  varchar(120) NOT NULL,
  status     varchar(20)  NOT NULL DEFAULT 'Pendente',
  notes      text,
  aih_id     varchar(11) REFERENCES aihs (id) ON DELETE RESTRICT,
  created_at timestamptz  NOT NULL DEFAULT now(),
  updated_at timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT consultations_status_chk CHECK (status IN ('Pendente', 'Em acompanhamento', 'Concluída'))
);

CREATE TABLE contact_attempts (
  id         serial      PRIMARY KEY,
  patient_id integer     NOT NULL REFERENCES patients (id) ON DELETE RESTRICT,
  aih_id     varchar(11) REFERENCES aihs (id) ON DELETE RESTRICT,
  reason     varchar(20) NOT NULL,
  outcome    varchar(20) NOT NULL,
  notes      text        NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT contact_reason_chk CHECK (reason IN ('Exames', 'Consulta', 'Cirurgia', 'Não informado')),
  CONSTRAINT contact_outcome_chk CHECK (outcome IN ('Atendeu', 'Não atendeu', 'Número inválido', 'Agendado', 'Não compareceu'))
);

CREATE TABLE checklist_aihs (
  id         serial       PRIMARY KEY,
  aih_id     varchar(11)  NOT NULL REFERENCES aihs (id) ON DELETE RESTRICT,
  required_fild      boolean      NOT NULL,
  required_fild_obs           varchar(255)      NOT NULL,
  fild_22 boolean  NOT NULL,
  fild_22_obs varchar(255)  NOT NULL,
  opme boolean  NOT NULL,
  opme_obs boolean  NOT NULL,
  personal_document boolean  NOT NULL,
  personal_document_obs varchar(255)  NOT NULL,
  created_at timestamptz  NOT NULL DEFAULT now(),
  updated_at timestamptz  NOT NULL DEFAULT now(),
)

-- Índices
CREATE INDEX idx_aihs_status          ON aihs (status);
CREATE INDEX idx_aihs_patient_id      ON aihs (patient_id);
CREATE INDEX idx_aihs_procedure_code  ON aihs (procedure_code);
CREATE INDEX idx_aihs_created_at      ON aihs (created_at);
CREATE INDEX idx_exams_patient_status ON exams (patient_id, status);
CREATE INDEX idx_consultations_patient_status ON consultations (patient_id, status);
CREATE INDEX idx_contact_attempts_patient_reason ON contact_attempts (patient_id, reason);

-- Apoia a detecção de duplicidade (mesmo paciente + mesmo procedimento em AIHs abertas).
-- As consultas devem repetir este filtro de status (e origin = 'Ambulatorial') para usar o índice.
CREATE INDEX idx_aihs_open_patient_procedure
  ON aihs (patient_id, procedure_code)
  WHERE status NOT IN ('AIH duplicada', 'AIH cancelada');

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
