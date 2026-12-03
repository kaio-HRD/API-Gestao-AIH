const { patientRepository, aihRepository, examRepository, consultationRepository } = require('../repositories');
const { EXAM_STATUS, CONSULTATION_STATUS } = require('../constants');
const { formatCpf } = require('../utils/text');
const { buildMeta } = require('../utils/pagination');
const { getPatientOrFail } = require('./guards');

const toDto = (p) => ({ ...p, cpf: p.cpf ? formatCpf(p.cpf) : null }); // cpf é opcional

async function list({ search, page, pageSize }) {
  const { items, total } = await patientRepository.findAll({ search, page, pageSize });
  return { data: items.map(toDto), meta: buildMeta({ page, pageSize, total }) };
}

async function getById(id) {
  return { data: toDto(await getPatientOrFail(id)) };
}

function groupBy(items, statusMap) {
  const out = {};
  for (const [key, status] of Object.entries(statusMap)) out[key] = items.filter((i) => i.status === status);
  return out;
}

const counts = (grouped) => Object.fromEntries(Object.entries(grouped).map(([k, v]) => [k, v.length]));

/** Exames e consultas por situação (pendentes, em acompanhamento, concluídos) de todas as AIHs do paciente; cada item traz o aihId. */
async function summary(id) {
  await getPatientOrFail(id);
  const aihIds = (await aihRepository.findByPatient(id)).map((a) => a.id);
  const [exams, consultations] = aihIds.length
    ? await Promise.all([examRepository.findByAihIds(aihIds), consultationRepository.findByAihIds(aihIds)])
    : [[], []];

  const examGroups = groupBy(exams, {
    pendentes: EXAM_STATUS.PENDENTE,
    emAcompanhamento: EXAM_STATUS.EM_ACOMPANHAMENTO,
    concluidos: EXAM_STATUS.CONCLUIDO,
  });
  const consultationGroups = groupBy(consultations, {
    pendentes: CONSULTATION_STATUS.PENDENTE,
    emAcompanhamento: CONSULTATION_STATUS.EM_ACOMPANHAMENTO,
    concluidas: CONSULTATION_STATUS.CONCLUIDA,
  });

  return {
    data: {
      patientId: id,
      counts: { exams: counts(examGroups), consultations: counts(consultationGroups) },
      exams: examGroups,
      consultations: consultationGroups,
    },
  };
}

module.exports = { list, getById, summary };
