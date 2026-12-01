const { aihRepository, examRepository } = require('../repositories');
const {
  AIH_STATUS, EXAM_CATEGORY, EXAM_STATUS, OPEN_AIH_CRITERIA, CORE_REGULATION_STATUSES,
} = require('../constants');

async function aihStatus() {
  const rows = await aihRepository.countByStatus();
  const count = (status) => rows.find((r) => r.status === status)?.count ?? 0;
  return {
    data: {
      novas: count(AIH_STATUS.NOVO_SEM_TRATATIVA),
      emTratativas: count(AIH_STATUS.EM_TRATATIVA_NIR),
      prontasEnvio: count(AIH_STATUS.PRONTO_ENVIO),
      reguladasCore: CORE_REGULATION_STATUSES.reduce((sum, s) => sum + count(s), 0),
    },
  };
}

/** Exames pendentes por categoria, só de pacientes com AIH ambulatorial aberta (cada paciente conta uma vez). */
async function pendingExams() {
  const patientIds = await aihRepository.distinctPatientIds(OPEN_AIH_CRITERIA);
  const rows = patientIds.length
    ? await examRepository.countByCategory({ status: EXAM_STATUS.PENDENTE, patientIds })
    : [];
  const count = (category) => rows.find((r) => r.category === category)?.count ?? 0;

  const imagem = count(EXAM_CATEGORY.IMAGEM);
  const laboratorial = count(EXAM_CATEGORY.LABORATORIAL);
  const naoClassificado = count(EXAM_CATEGORY.NAO_CLASSIFICADO);
  return { data: { imagem, laboratorial, naoClassificado, total: imagem + laboratorial + naoClassificado } };
}

module.exports = { aihStatus, pendingExams };
