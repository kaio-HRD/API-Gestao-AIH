/**
 * Dados FICTÍCIOS de exemplo (nomes, CPFs e códigos inventados).
 * O mesmo conteúdo é exportado para db/seed.sql por `npm run db:seed-sql`.
 */
const {
  AIH_STATUS, ORIGIN, EXAM_CATEGORY, EXAM_STATUS, CONSULTATION_STATUS, CONTACT_REASON, CONTACT_OUTCOME,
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
  { id: '35260000004', patientId: 4, procedure: 'Facoemulsificação com implante de lente intraocular', procedureCode: '04.05.05.037-0', specialty: 'Oftalmologia', doctor: 'Dra. Patrícia Nunes', requestedAt: '2026-10-15T10:00:00.000Z', createdAt: '2026-10-15T10:30:00.000Z', origin: ORIGIN.AMBULATORIAL, status: AIH_STATUS.ENVIADO_AGUARDANDO_REGULACAO },
  // Luciana (5): aguardando regulação
  { id: '35260000005', patientId: 5, procedure: 'Histerectomia total', procedureCode: '04.09.06.013-2', specialty: 'Ginecologia', doctor: 'Dra. Juliana Prado', requestedAt: '2026-10-20T15:00:00.000Z', createdAt: '2026-10-20T15:10:00.000Z', origin: ORIGIN.AMBULATORIAL, status: AIH_STATUS.AGUARDANDO_AGENDAMENTO },
  // Raimundo (6): só AIH de urgência (somente leitura)
  { id: '35260000006', patientId: 6, procedure: 'Revascularização do miocárdio', procedureCode: '04.06.01.064-0', specialty: 'Cardiologia', doctor: 'Dr. Marcelo Vieira', requestedAt: '2026-11-18T02:10:00.000Z', createdAt: '2026-11-18T02:25:00.000Z', origin: ORIGIN.URGENCIA, status: AIH_STATUS.RESOLVIDA_URGENCIA },
  // Carlos (7): em tratativa; um exame pendente (concluí-lo dispara "Pronto para envio")
  { id: '35260000008', patientId: 7, procedure: 'Amigdalectomia', procedureCode: '04.04.01.048-2', specialty: 'Otorrinolaringologia', doctor: 'Dr. Felipe Moraes', requestedAt: '2026-11-12T09:00:00.000Z', createdAt: '2026-11-12T09:20:00.000Z', origin: ORIGIN.AMBULATORIAL, status: AIH_STATUS.EM_TRATATIVA_NIR },
  // Fernanda (8): AIH cancelada, 3 tentativas de contato de cirurgia (limite atingido)
  { id: '35260000009', patientId: 8, procedure: 'Prostatectomia', procedureCode: '04.09.01.023-6', specialty: 'Urologia', doctor: 'Dr. André Guimarães', requestedAt: '2026-09-25T12:00:00.000Z', createdAt: '2026-09-25T12:30:00.000Z', origin: ORIGIN.AMBULATORIAL, status: AIH_STATUS.CANCELADA },
];

// Exames e consultas pertencem à AIH (aihId). Maria (paciente 1) tem duas AIHs: os itens ficam na 35260000001.
const exams = [
  { id: 1, aihId: '35260000001', name: 'Ultrassonografia abdominal', category: EXAM_CATEGORY.IMAGEM, status: EXAM_STATUS.PENDENTE, scheduledAt: '2026-12-10T12:00:00.000Z', notes: null },
  { id: 2, aihId: '35260000001', name: 'Hemograma completo', category: EXAM_CATEGORY.LABORATORIAL, status: EXAM_STATUS.CONCLUIDO, scheduledAt: '2026-11-20T12:00:00.000Z', notes: 'Resultado anexado ao prontuário' },
  { id: 3, aihId: '35260000002', name: 'Radiografia de tórax', category: EXAM_CATEGORY.IMAGEM, status: EXAM_STATUS.PENDENTE, scheduledAt: '2026-12-05T12:00:00.000Z', notes: null },
  { id: 4, aihId: '35260000002', name: 'Glicemia de jejum', category: EXAM_CATEGORY.LABORATORIAL, status: EXAM_STATUS.CONCLUIDO, scheduledAt: '2026-11-20T12:00:00.000Z', notes: null },
  { id: 5, aihId: '35260000003', name: 'Radiografia de quadril', category: EXAM_CATEGORY.IMAGEM, status: EXAM_STATUS.CONCLUIDO, scheduledAt: '2026-11-20T12:00:00.000Z', notes: null },
  { id: 6, aihId: '35260000003', name: 'Coagulograma', category: EXAM_CATEGORY.LABORATORIAL, status: EXAM_STATUS.CONCLUIDO, scheduledAt: '2026-11-20T12:00:00.000Z', notes: null },
  { id: 7, aihId: '35260000004', name: 'Biometria ocular', category: EXAM_CATEGORY.IMAGEM, status: EXAM_STATUS.CONCLUIDO, scheduledAt: '2026-11-20T12:00:00.000Z', notes: null },
  { id: 8, aihId: '35260000005', name: 'Papanicolau', category: EXAM_CATEGORY.LABORATORIAL, status: EXAM_STATUS.AGENDADO, scheduledAt: '2026-12-02T12:00:00.000Z', notes: 'Aguardando laudo do laboratório' },
  { id: 9, aihId: '35260000006', name: 'Eletrocardiograma', category: EXAM_CATEGORY.IMAGEM, status: EXAM_STATUS.CONCLUIDO, scheduledAt: '2026-11-20T12:00:00.000Z', notes: null },
  { id: 10, aihId: '35260000008', name: 'Audiometria', category: EXAM_CATEGORY.OUTROS, status: EXAM_STATUS.PENDENTE, scheduledAt: '2026-12-07T12:00:00.000Z', notes: null },
  { id: 11, aihId: '35260000009', name: 'Ressonância magnética de pelve', category: EXAM_CATEGORY.IMAGEM, status: EXAM_STATUS.PENDENTE, scheduledAt: null, notes: 'AIH cancelada: não entra no dashboard' },
];

const consultations = [
  { id: 1, aihId: '35260000001', specialty: 'Anestesiologia', status: CONSULTATION_STATUS.PENDENTE, scheduledAt: null, notes: null },
  { id: 2, aihId: '35260000002', specialty: 'Cardiologia', status: CONSULTATION_STATUS.PENDENTE, scheduledAt: null, notes: 'Risco cirúrgico' },
  { id: 3, aihId: '35260000003', specialty: 'Anestesiologia', status: CONSULTATION_STATUS.CONCLUIDA, scheduledAt: '2026-11-22', notes: null },
  { id: 4, aihId: '35260000004', specialty: 'Oftalmologia', status: CONSULTATION_STATUS.AGENDADO, scheduledAt: '2026-11-22', notes: null },
  { id: 5, aihId: '35260000005', specialty: 'Ginecologia', status: CONSULTATION_STATUS.CONCLUIDA, scheduledAt: '2026-11-22', notes: null },
  { id: 6, aihId: '35260000008', specialty: 'Anestesiologia', status: CONSULTATION_STATUS.CONCLUIDA, scheduledAt: '2026-11-22', notes: null },
];

const contacts = [
  { id: 1, aihId: '35260000001', reason: CONTACT_REASON.EXAMES, outcome: CONTACT_OUTCOME.NAO_ATENDEU, notes: 'Telefone chamou até cair', createdAt: '2026-11-22T13:00:00.000Z' },
  { id: 2, aihId: '35260000001', reason: CONTACT_REASON.EXAMES, outcome: CONTACT_OUTCOME.NAO_ATENDEU, notes: 'Segunda tentativa, sem resposta', createdAt: '2026-11-24T13:10:00.000Z' },
  { id: 3, aihId: '35260000002', reason: CONTACT_REASON.CONSULTA, outcome: CONTACT_OUTCOME.AGENDADO, notes: 'Consulta de cardiologia agendada', createdAt: '2026-11-25T14:00:00.000Z' },
  { id: 4, aihId: '35260000004', reason: CONTACT_REASON.EXAMES, outcome: CONTACT_OUTCOME.ATENDEU, notes: 'Paciente confirmou exames', createdAt: '2026-10-18T12:00:00.000Z' },
  { id: 5, aihId: '35260000009', reason: CONTACT_REASON.CIRURGIA, outcome: CONTACT_OUTCOME.NAO_COMPARECEU, notes: 'Cirurgia agendada, não compareceu', createdAt: '2026-10-05T12:00:00.000Z' },
  { id: 6, aihId: '35260000009', reason: CONTACT_REASON.CIRURGIA, outcome: CONTACT_OUTCOME.NAO_COMPARECEU, notes: 'Reagendada, não compareceu', createdAt: '2026-10-12T12:00:00.000Z' },
  { id: 7, aihId: '35260000009', reason: CONTACT_REASON.CIRURGIA, outcome: CONTACT_OUTCOME.NAO_COMPARECEU, notes: 'Terceira falta', createdAt: '2026-10-19T12:00:00.000Z' },
];

// Checklist (pit-stop) da AIH: um por AIH. Só a AIH 35260000003 (Pronto para envio) tem o seu preenchido.
const checklists = [
  {
    id: 1, aihId: '35260000003',
    requiredField: true, 
    field22: true, 
    opme: true, 
    personalDocument: false, 
    generalObsNir: '', 
    generalObsPitStop: 'Falta cópia do cartão SUS', 
    createdAt: '2026-11-10T12:00:00.000Z', updatedAt: '2026-11-10T12:00:00.000Z',
  },
];

// Tabela procedures_hight_cost (código SIGTAP -> flag de alto custo).
// SÓ DADOS DE EXEMPLO do modo memory e do db/seed.sql de desenvolvimento (as AIHs fictícias acima usam estes códigos).
// Em produção a tabela nasce vazia e é alimentada pelas AIHs e por POST /procedures; nada daqui é regra do sistema.
const procedures = [
  { procedureCode: '04.07.03.002-6', procedure: 'Colecistectomia', highCost: false },
  { procedureCode: '04.07.04.010-0', procedure: 'Herniorrafia inguinal', highCost: false },
  { procedureCode: '04.08.04.009-0', procedure: 'Artroplastia total de quadril', highCost: true },
  { procedureCode: '04.05.05.037-0', procedure: 'Facoemulsificação com implante de lente intraocular', highCost: false },
  { procedureCode: '04.09.06.013-2', procedure: 'Histerectomia total', highCost: false },
  { procedureCode: '04.06.01.064-0', procedure: 'Revascularização do miocárdio', highCost: true },
  { procedureCode: '04.04.01.048-2', procedure: 'Amigdalectomia', highCost: false },
  { procedureCode: '04.09.01.023-6', procedure: 'Prostatectomia', highCost: false },
];

// Itens de agendamento (no Postgres: tabela scheduling_items, alimentada pelo sync do Oracle).
// O seed é pequeno de propósito: o sync (mock) insere os demais, atualiza o 3 e o 11 e desativa o 99.
const schedulingItems = [
  { code: 3, name: 'CONSULTA CLINICO GERAL', type: 'A', active: true },
  { code: 11, name: 'COLONOSCOPIA', type: 'I', active: true },
  { code: 99, name: 'ITEM ANTIGO REMOVIDO DO MV', type: 'A', active: true },
];

module.exports = { patients, procedures, aihs, exams, consultations, contacts, checklists, schedulingItems };
