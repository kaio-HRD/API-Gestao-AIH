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
      emTratativaPitStop: count(AIH_STATUS.EM_TRATATIVA_PIT_STOP),
      emTratativaNir: count(AIH_STATUS.EM_TRATATIVA_NIR),
      emTratativas: count(AIH_STATUS.EM_TRATATIVA_PIT_STOP) + count(AIH_STATUS.EM_TRATATIVA_NIR), // PIT STOP + NIR
      prontasEnvio: count(AIH_STATUS.PRONTO_ENVIO),
      enviadasAguardandoRegulacao: count(AIH_STATUS.ENVIADO_AGUARDANDO_REGULACAO),
      aguardandoAgendamento: count(AIH_STATUS.AGUARDANDO_AGENDAMENTO),
      agendadas: count(AIH_STATUS.AGENDADA),
      cirurgiasExecutadas: count(AIH_STATUS.CIRURGIA_EXECUTADA),
      cirurgiasCanceladas: count(AIH_STATUS.CIRURGIA_CANCELADA),
      reguladasCore: CORE_REGULATION_STATUSES.reduce((sum, s) => sum + count(s), 0), // enviadas + aguardando agendamento
    },
  };
}

/** Exames pendentes por categoria, só de AIHs ambulatoriais abertas. */
async function pendingExams() {
  const aihIds = await aihRepository.listOpenIds(OPEN_AIH_CRITERIA);
  const rows = aihIds.length
    ? await examRepository.countByCategory({ status: EXAM_STATUS.PENDENTE, aihIds })
    : [];
  const count = (category) => rows.find((r) => r.category === category)?.count ?? 0;

  const imagem = count(EXAM_CATEGORY.IMAGEM);
  const laboratorial = count(EXAM_CATEGORY.LABORATORIAL);
  const naoClassificado = count(EXAM_CATEGORY.NAO_CLASSIFICADO);
  return { data: { imagem, laboratorial, naoClassificado, total: imagem + laboratorial + naoClassificado } };
}

module.exports = { aihStatus, pendingExams };
