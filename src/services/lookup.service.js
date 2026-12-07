const C = require('../constants');
const { procedureRepository } = require('../repositories');

async function getLookups() {
  // Procedimentos: tabela procedures_hight_cost (alimentada pelas AIHs e por POST /procedures), não há lista fixa.
  const procedures = await procedureRepository.findAll();
  return {
    data: {
      aihStatuses: C.AIH_STATUS_VALUES,
      origins: C.ORIGIN_VALUES,
      specialties: C.SPECIALTIES,
      procedures: procedures.map(({ procedureCode, procedure, highCost }) => ({
        code: procedureCode, name: procedure, highCost,
      })),
      examCategories: C.EXAM_CATEGORY_VALUES,
      examStatuses: C.EXAM_STATUS_VALUES,
      consultationStatuses: C.CONSULTATION_STATUS_VALUES,
      surgeryStatuses: C.SURGERY_STATUS_VALUES,
      contactReasons: C.CONTACT_REASON_VALUES,
      contactOutcomes: C.CONTACT_OUTCOME_VALUES,
    },
  };
}

module.exports = { getLookups };
