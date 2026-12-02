/**
 * Dados FICTÍCIOS de exemplo (nomes, CPFs e códigos inventados).
 * O mesmo conteúdo é exportado para db/seed.sql por `npm run db:seed-sql`.
 */
const {
  AIH_STATUS, ORIGIN, EXAM_CATEGORY, EXAM_STATUS, CONSULTATION_STATUS, CONTACT_REASON, CONTACT_OUTCOME, PROCEDURES,
} = require('../../constants');

const patients = [
  { id: 1, prontuario: '100001', name: 'Maria das Dores Silva', cpf: '00000000001', birthDate: '1958-03-14', motherName: 'Joana Pereira da Silva' },
  { id: 2, prontuario: '100002', name: 'José Carlos Oliveira', cpf: '00000000002', birthDate: '1971-09-02', motherName: 'Rita de Cássia Oliveira' },
  { id: 3, prontuario: '100003', name: 'Antônia Ferreira Lima', cpf: '00000000003', birthDate: '1949-12-20', motherName: 'Francisca Ferreira' },
  { id: 4, prontuario: '100004', name: 'Pedro Henrique Souza', cpf: '00000000004', birthDate: '1963-06-08', motherName: 'Marlene Souza' },
  { id: 5, prontuario: '100005', name: 'Luciana Martins Costa', cpf: '00000000005', birthDate: '1980-01-25', motherName: 'Helena Martins' },
  { id: 6, prontuario: '100006', name: 'Raimundo Nonato Alves', cpf: '00000000006', birthDate: '1955-11-30', motherName: 'Benedita Alves' },
  { id: 7, prontuario: '100007', name: 'Carlos Eduardo Ramos', cpf: '00000000007', birthDate: '2010-04-17', motherName: 'Teresa Ramos' },
  { id: 8, prontuario: '100008', name: 'Fernanda Lopes Barbosa', cpf: '00000000008', birthDate: '1992-07-05', motherName: 'Sônia Lopes' },
];

const aihs = [
  // Maria (1): duas AIHs ambulatoriais abertas com o mesmo procedimento -> possibleDuplicate
  { id: '35260000001', patientId: 1, procedure: 'Colecistectomia', procedureCode: '04.07.03.002-6', specialty: 'Cirurgia Geral', doctor: 'Dr. Roberto Almeida', requestedAt: '2026-11-03T12:30:00.000Z', createdAt: '2026-11-03T13:05:00.000Z', origin: ORIGIN.AMBULATORIAL, status: AIH_STATUS.NOVO_SEM_TRATATIVA },
  { id: '35260000007', patientId: 1, procedure: 'Colecistectomia', procedureCode: '04.07.03.002-6', specialty: 'Cirurgia Geral', doctor: 'Dra. Camila Torres', requestedAt: '2026-11-20T14:00:00.000Z', createdAt: '2026-11-20T14:40:00.000Z', origin: ORIGIN.AMBULATORIAL, status: AIH_STATUS.NOVO_SEM_TRATATIVA },
  // José (2): em tratativa, com exame e consulta pendentes
  { id: '35260000002', patientId: 2, procedure: 'Herniorrafia inguinal', procedureCode: '04.07.04.010-0', specialty: 'Cirurgia Geral', doctor: 'Dr. Roberto Almeida', requestedAt: '2026-11-05T11:00:00.000Z', createdAt: '2026-11-05T11:20:00.000Z', origin: ORIGIN.AMBULATORIAL, status: AIH_STATUS.EM_TRATATIVA_NIR },
  // Antônia (3): tudo concluído, pronto para envio
  { id: '35260000003', patientId: 3, procedure: 'Artroplastia total de quadril', procedureCode: '04.08.04.009-0', specialty: 'Ortopedia', doctor: 'Dr. Henrique Duarte', requestedAt: '2026-10-28T13:15:00.000Z', createdAt: '2026-10-28T13:45:00.000Z', origin: ORIGIN.AMBULATORIAL, status: AIH_STATUS.PRONTO_ENVIO },
  // Pedro (4): enviado ao CORE
  { id: '35260000004', patientId: 4, procedure: 'Facoemulsificação com implante de lente intraocular', procedureCode: '04.05.05.037-0', specialty: 'Oftalmologia', doctor: 'Dra. Patrícia Nunes', requestedAt: '2026-10-15T10:00:00.000Z', createdAt: '2026-10-15T10:30:00.000Z', origin: ORIGIN.AMBULATORIAL, status: AIH_STATUS.ENVIADO_CORE },
  // Luciana (5): aguardando regulação
  { id: '35260000005', patientId: 5, procedure: 'Histerectomia total', procedureCode: '04.09.06.013-2', specialty: 'Ginecologia', doctor: 'Dra. Juliana Prado', requestedAt: '2026-10-20T15:00:00.000Z', createdAt: '2026-10-20T15:10:00.000Z', origin: ORIGIN.AMBULATORIAL, status: AIH_STATUS.AGUARDANDO_REGULACAO },
  // Raimundo (6): só AIH de urgência (somente leitura)
  { id: '35260000006', patientId: 6, procedure: 'Revascularização do miocárdio', procedureCode: '04.06.01.064-0', specialty: 'Cardiologia', doctor: 'Dr. Marcelo Vieira', requestedAt: '2026-11-18T02:10:00.000Z', createdAt: '2026-11-18T02:25:00.000Z', origin: ORIGIN.URGENCIA, status: AIH_STATUS.RESOLVIDA_URGENCIA },
  // Carlos (7): em tratativa; um exame pendente (concluí-lo dispara "Pronto envio")
  { id: '35260000008', patientId: 7, procedure: 'Amigdalectomia', procedureCode: '04.04.01.048-2', specialty: 'Otorrinolaringologia', doctor: 'Dr. Felipe Moraes', requestedAt: '2026-11-12T09:00:00.000Z', createdAt: '2026-11-12T09:20:00.000Z', origin: ORIGIN.AMBULATORIAL, status: AIH_STATUS.EM_TRATATIVA_NIR },
  // Fernanda (8): AIH cancelada, 3 tentativas de contato de cirurgia (limite atingido)
  { id: '35260000009', patientId: 8, procedure: 'Prostatectomia', procedureCode: '04.09.01.023-6', specialty: 'Urologia', doctor: 'Dr. André Guimarães', requestedAt: '2026-09-25T12:00:00.000Z', createdAt: '2026-09-25T12:30:00.000Z', origin: ORIGIN.AMBULATORIAL, status: AIH_STATUS.CANCELADA },
];

const exams = [
  { id: 1, patientId: 1, name: 'Ultrassonografia abdominal', category: EXAM_CATEGORY.IMAGEM, status: EXAM_STATUS.PENDENTE, dueDate: '2026-12-10', notes: null },
  { id: 2, patientId: 1, name: 'Hemograma completo', category: EXAM_CATEGORY.LABORATORIAL, status: EXAM_STATUS.CONCLUIDO, dueDate: null, notes: 'Resultado anexado ao prontuário' },
  { id: 3, patientId: 2, name: 'Radiografia de tórax', category: EXAM_CATEGORY.IMAGEM, status: EXAM_STATUS.PENDENTE, dueDate: '2026-12-05', notes: null },
  { id: 4, patientId: 2, name: 'Glicemia de jejum', category: EXAM_CATEGORY.LABORATORIAL, status: EXAM_STATUS.CONCLUIDO, dueDate: null, notes: null },
  { id: 5, patientId: 3, name: 'Radiografia de quadril', category: EXAM_CATEGORY.IMAGEM, status: EXAM_STATUS.CONCLUIDO, dueDate: null, notes: null },
  { id: 6, patientId: 3, name: 'Coagulograma', category: EXAM_CATEGORY.LABORATORIAL, status: EXAM_STATUS.CONCLUIDO, dueDate: null, notes: null },
  { id: 7, patientId: 4, name: 'Biometria ocular', category: EXAM_CATEGORY.IMAGEM, status: EXAM_STATUS.CONCLUIDO, dueDate: null, notes: null },
  { id: 8, patientId: 5, name: 'Papanicolau', category: EXAM_CATEGORY.LABORATORIAL, status: EXAM_STATUS.EM_ACOMPANHAMENTO, dueDate: '2026-12-02', notes: 'Aguardando laudo do laboratório' },
  { id: 9, patientId: 6, name: 'Eletrocardiograma', category: EXAM_CATEGORY.IMAGEM, status: EXAM_STATUS.CONCLUIDO, dueDate: null, notes: null },
  { id: 10, patientId: 7, name: 'Audiometria', category: EXAM_CATEGORY.NAO_CLASSIFICADO, status: EXAM_STATUS.PENDENTE, dueDate: '2026-12-07', notes: null },
  { id: 11, patientId: 8, name: 'Ressonância magnética de pelve', category: EXAM_CATEGORY.IMAGEM, status: EXAM_STATUS.PENDENTE, dueDate: null, notes: 'AIH cancelada: não entra no dashboard' },
];

const consultations = [
  { id: 1, patientId: 1, specialty: 'Anestesiologia', status: CONSULTATION_STATUS.PENDENTE, notes: null },
  { id: 2, patientId: 2, specialty: 'Cardiologia', status: CONSULTATION_STATUS.PENDENTE, notes: 'Risco cirúrgico' },
  { id: 3, patientId: 3, specialty: 'Anestesiologia', status: CONSULTATION_STATUS.CONCLUIDA, notes: null },
  { id: 4, patientId: 4, specialty: 'Oftalmologia', status: CONSULTATION_STATUS.EM_ACOMPANHAMENTO, notes: null },
  { id: 5, patientId: 5, specialty: 'Ginecologia', status: CONSULTATION_STATUS.CONCLUIDA, notes: null },
  { id: 6, patientId: 7, specialty: 'Anestesiologia', status: CONSULTATION_STATUS.CONCLUIDA, notes: null },
];

const contacts = [
  { id: 1, patientId: 1, aihId: '35260000001', reason: CONTACT_REASON.EXAMES, outcome: CONTACT_OUTCOME.NAO_ATENDEU, notes: 'Telefone chamou até cair', createdAt: '2026-11-22T13:00:00.000Z' },
  { id: 2, patientId: 1, aihId: '35260000001', reason: CONTACT_REASON.EXAMES, outcome: CONTACT_OUTCOME.NAO_ATENDEU, notes: 'Segunda tentativa, sem resposta', createdAt: '2026-11-24T13:10:00.000Z' },
  { id: 3, patientId: 2, aihId: '35260000002', reason: CONTACT_REASON.CONSULTA, outcome: CONTACT_OUTCOME.AGENDADO, notes: 'Consulta de cardiologia agendada', createdAt: '2026-11-25T14:00:00.000Z' },
  { id: 4, patientId: 4, aihId: '35260000004', reason: CONTACT_REASON.EXAMES, outcome: CONTACT_OUTCOME.ATENDEU, notes: 'Paciente confirmou exames', createdAt: '2026-10-18T12:00:00.000Z' },
  { id: 5, patientId: 8, aihId: '35260000009', reason: CONTACT_REASON.CIRURGIA, outcome: CONTACT_OUTCOME.NAO_COMPARECEU, notes: 'Cirurgia agendada, não compareceu', createdAt: '2026-10-05T12:00:00.000Z' },
  { id: 6, patientId: 8, aihId: '35260000009', reason: CONTACT_REASON.CIRURGIA, outcome: CONTACT_OUTCOME.NAO_COMPARECEU, notes: 'Reagendada, não compareceu', createdAt: '2026-10-12T12:00:00.000Z' },
  { id: 7, patientId: 8, aihId: '35260000009', reason: CONTACT_REASON.CIRURGIA, outcome: CONTACT_OUTCOME.NAO_COMPARECEU, notes: 'Terceira falta', createdAt: '2026-10-19T12:00:00.000Z' },
];

// Tabela procedures_hight_cost (código SIGTAP -> flag de alto custo)
const procedures = PROCEDURES.map((p) => ({ procedureCode: p.code, procedure: p.name, highCost: p.highCost }));

module.exports = { patients, procedures, aihs, exams, consultations, contacts };
