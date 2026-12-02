-- GERADO por `npm run db:seed-sql` a partir de src/repositories/memory/seed.js. Não edite à mão.
-- Dados fictícios.

BEGIN;

INSERT INTO patients (id, prontuario, name, cpf, birth_date, mother_name) VALUES
  (1, '100001', 'Maria das Dores Silva', '00000000001', '1958-03-14', 'Joana Pereira da Silva'),
  (2, '100002', 'José Carlos Oliveira', '00000000002', '1971-09-02', 'Rita de Cássia Oliveira'),
  (3, '100003', 'Antônia Ferreira Lima', '00000000003', '1949-12-20', 'Francisca Ferreira'),
  (4, '100004', 'Pedro Henrique Souza', '00000000004', '1963-06-08', 'Marlene Souza'),
  (5, '100005', 'Luciana Martins Costa', '00000000005', '1980-01-25', 'Helena Martins'),
  (6, '100006', 'Raimundo Nonato Alves', '00000000006', '1955-11-30', 'Benedita Alves'),
  (7, '100007', 'Carlos Eduardo Ramos', '00000000007', '2010-04-17', 'Teresa Ramos'),
  (8, '100008', 'Fernanda Lopes Barbosa', '00000000008', '1992-07-05', 'Sônia Lopes');

SELECT setval(pg_get_serial_sequence('patients', 'id'), (SELECT max(id) FROM patients));

INSERT INTO procedures_hight_cost (procedure_code, procedure, high_cost) VALUES
  ('04.07.03.002-6', 'Colecistectomia', false),
  ('04.07.04.010-0', 'Herniorrafia inguinal', false),
  ('04.08.04.009-0', 'Artroplastia total de quadril', true),
  ('04.05.05.037-0', 'Facoemulsificação com implante de lente intraocular', false),
  ('04.09.06.013-2', 'Histerectomia total', false),
  ('04.06.01.064-0', 'Revascularização do miocárdio', true),
  ('04.04.01.048-2', 'Amigdalectomia', false),
  ('04.09.01.023-6', 'Prostatectomia', false);

INSERT INTO aihs (id, patient_id, procedure, procedure_code, specialty, doctor, requested_at, origin, status, created_at) VALUES
  ('35260000001', 1, 'Colecistectomia', '04.07.03.002-6', 'Cirurgia Geral', 'Dr. Roberto Almeida', '2026-11-03T12:30:00.000Z', 'Ambulatorial', 'Novo sem tratativa', '2026-11-03T13:05:00.000Z'),
  ('35260000007', 1, 'Colecistectomia', '04.07.03.002-6', 'Cirurgia Geral', 'Dra. Camila Torres', '2026-11-20T14:00:00.000Z', 'Ambulatorial', 'Novo sem tratativa', '2026-11-20T14:40:00.000Z'),
  ('35260000002', 2, 'Herniorrafia inguinal', '04.07.04.010-0', 'Cirurgia Geral', 'Dr. Roberto Almeida', '2026-11-05T11:00:00.000Z', 'Ambulatorial', 'Em tratativa pelo NIR', '2026-11-05T11:20:00.000Z'),
  ('35260000003', 3, 'Artroplastia total de quadril', '04.08.04.009-0', 'Ortopedia', 'Dr. Henrique Duarte', '2026-10-28T13:15:00.000Z', 'Ambulatorial', 'Pronto envio', '2026-10-28T13:45:00.000Z'),
  ('35260000004', 4, 'Facoemulsificação com implante de lente intraocular', '04.05.05.037-0', 'Oftalmologia', 'Dra. Patrícia Nunes', '2026-10-15T10:00:00.000Z', 'Ambulatorial', 'Enviado ao CORE', '2026-10-15T10:30:00.000Z'),
  ('35260000005', 5, 'Histerectomia total', '04.09.06.013-2', 'Ginecologia', 'Dra. Juliana Prado', '2026-10-20T15:00:00.000Z', 'Ambulatorial', 'Aguardando regulação', '2026-10-20T15:10:00.000Z'),
  ('35260000006', 6, 'Revascularização do miocárdio', '04.06.01.064-0', 'Cardiologia', 'Dr. Marcelo Vieira', '2026-11-18T02:10:00.000Z', 'Urgência', 'Resolvida (urgência)', '2026-11-18T02:25:00.000Z'),
  ('35260000008', 7, 'Amigdalectomia', '04.04.01.048-2', 'Otorrinolaringologia', 'Dr. Felipe Moraes', '2026-11-12T09:00:00.000Z', 'Ambulatorial', 'Em tratativa pelo NIR', '2026-11-12T09:20:00.000Z'),
  ('35260000009', 8, 'Prostatectomia', '04.09.01.023-6', 'Urologia', 'Dr. André Guimarães', '2026-09-25T12:00:00.000Z', 'Ambulatorial', 'AIH cancelada', '2026-09-25T12:30:00.000Z');

INSERT INTO exams (id, patient_id, name, category, status, due_date, notes) VALUES
  (1, 1, 'Ultrassonografia abdominal', 'Imagem', 'Pendente', '2026-12-10', NULL),
  (2, 1, 'Hemograma completo', 'Laboratorial', 'Concluído', NULL, 'Resultado anexado ao prontuário'),
  (3, 2, 'Radiografia de tórax', 'Imagem', 'Pendente', '2026-12-05', NULL),
  (4, 2, 'Glicemia de jejum', 'Laboratorial', 'Concluído', NULL, NULL),
  (5, 3, 'Radiografia de quadril', 'Imagem', 'Concluído', NULL, NULL),
  (6, 3, 'Coagulograma', 'Laboratorial', 'Concluído', NULL, NULL),
  (7, 4, 'Biometria ocular', 'Imagem', 'Concluído', NULL, NULL),
  (8, 5, 'Papanicolau', 'Laboratorial', 'Em acompanhamento', '2026-12-02', 'Aguardando laudo do laboratório'),
  (9, 6, 'Eletrocardiograma', 'Imagem', 'Concluído', NULL, NULL),
  (10, 7, 'Audiometria', 'Não classificado', 'Pendente', '2026-12-07', NULL),
  (11, 8, 'Ressonância magnética de pelve', 'Imagem', 'Pendente', NULL, 'AIH cancelada: não entra no dashboard');

SELECT setval(pg_get_serial_sequence('exams', 'id'), (SELECT max(id) FROM exams));

INSERT INTO consultations (id, patient_id, specialty, status, notes) VALUES
  (1, 1, 'Anestesiologia', 'Pendente', NULL),
  (2, 2, 'Cardiologia', 'Pendente', 'Risco cirúrgico'),
  (3, 3, 'Anestesiologia', 'Concluída', NULL),
  (4, 4, 'Oftalmologia', 'Em acompanhamento', NULL),
  (5, 5, 'Ginecologia', 'Concluída', NULL),
  (6, 7, 'Anestesiologia', 'Concluída', NULL);

SELECT setval(pg_get_serial_sequence('consultations', 'id'), (SELECT max(id) FROM consultations));

INSERT INTO contact_attempts (id, patient_id, aih_id, reason, outcome, notes, created_at) VALUES
  (1, 1, '35260000001', 'Exames', 'Não atendeu', 'Telefone chamou até cair', '2026-11-22T13:00:00.000Z'),
  (2, 1, '35260000001', 'Exames', 'Não atendeu', 'Segunda tentativa, sem resposta', '2026-11-24T13:10:00.000Z'),
  (3, 2, '35260000002', 'Consulta', 'Agendado', 'Consulta de cardiologia agendada', '2026-11-25T14:00:00.000Z'),
  (4, 4, '35260000004', 'Exames', 'Atendeu', 'Paciente confirmou exames', '2026-10-18T12:00:00.000Z'),
  (5, 8, '35260000009', 'Cirurgia', 'Não compareceu', 'Cirurgia agendada, não compareceu', '2026-10-05T12:00:00.000Z'),
  (6, 8, '35260000009', 'Cirurgia', 'Não compareceu', 'Reagendada, não compareceu', '2026-10-12T12:00:00.000Z'),
  (7, 8, '35260000009', 'Cirurgia', 'Não compareceu', 'Terceira falta', '2026-10-19T12:00:00.000Z');

SELECT setval(pg_get_serial_sequence('contact_attempts', 'id'), (SELECT max(id) FROM contact_attempts));

COMMIT;
