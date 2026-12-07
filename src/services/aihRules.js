const {
  ORIGIN, OPEN_AIH_CRITERIA, MANUAL_STATUS_TRANSITIONS, AUDIT_STATUS_TRANSITIONS, REVERTIBLE_AIH_STATUSES,
} = require('../constants');
const { PERM } = require('../constants/permissions');

const isUrgencia = (aih) => aih.origin === ORIGIN.URGENCIA;

/** AIH ambulatorial aberta = origem Ambulatorial e status fora de duplicada/cancelada. */
const isOpenOutpatient = (aih) =>
  aih.origin === OPEN_AIH_CRITERIA.origin && !OPEN_AIH_CRITERIA.excludeStatuses.includes(aih.status);

/**
 * Próximos status que ESTE usuário pode pedir em PATCH /aihs/:id/status. Duas permissões independentes:
 *  - `aihs.status` (NIR, Acesso total, TI): transições manuais do fluxo (MANUAL_STATUS_TRANSITIONS);
 *  - `aihs.audit` (AUDITOR, AUDITOR_MASTER, Acesso total, TI): transições de auditoria (AUDIT_STATUS_TRANSITIONS).
 * Urgência/internação é somente leitura (lista vazia). `user.permissions` vem de req.user.
 */
function allowedStatusTransitions(aih, user) {
  if (isUrgencia(aih)) return [];
  const perms = user?.permissions ?? [];
  const allowed = new Set();
  if (perms.includes(PERM.AIHS_STATUS)) (MANUAL_STATUS_TRANSITIONS[aih.status] ?? []).forEach((s) => allowed.add(s));
  if (perms.includes(PERM.AIHS_AUDIT)) (AUDIT_STATUS_TRANSITIONS[aih.status] ?? []).forEach((s) => allowed.add(s));
  return [...allowed];
}

/** Indica para o front se o usuário logado pode chamar POST /aihs/:id/revert nessa AIH. */
function canRevertAih(aih, user) {
  if (isUrgencia(aih)) return false;
  if (!(user?.permissions ?? []).includes(PERM.AIHS_REVERT)) return false;
  return REVERTIBLE_AIH_STATUSES.includes(aih.status);
}

const duplicateKey = (patientId, procedureCode) => `${patientId}|${procedureCode}`;

module.exports = { isUrgencia, isOpenOutpatient, duplicateKey, allowedStatusTransitions, canRevertAih };