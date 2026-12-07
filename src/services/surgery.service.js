const { surgeryRepository } = require('../repositories');
const {
  SURGERY_STATUS, SURGERY_ACTIVE_STATUSES, SURGERY_STATUS_TRANSITIONS, SURGERY_SCHEDULE_REQUIRED_STATUSES,
  SURGERY_CLOSED_EDITABLE_FIELDS, SURGERY_ALLOWED_AIH_STATUSES, STATUS_HISTORY_REMOVED,
} = require('../constants');
const { NotFoundError, ConflictError, ValidationError } = require('../utils/AppError');
const { buildStatusPeriods } = require('../utils/statusHistory');
const { getAihOrFail, assertAihWritable } = require('./guards');

/** Quem agendou = usuário logado (req.user); nunca vem do corpo da requisição. */
const actorOf = (user) => ({ id: String(user.id), name: user.name ?? String(user.id) });

const isActive = (s) => SURGERY_ACTIVE_STATUSES.includes(s.status);

/** Agendada exige data e hora; Realizada exige data (cirurgião é opcional). Recebe o estado FINAL (já com o patch aplicado). */
function assertScheduleData(s) {
  if (!SURGERY_SCHEDULE_REQUIRED_STATUSES.includes(s.status)) return;
  const required = s.status === SURGERY_STATUS.AGENDADA
    ? ['scheduledDate', 'scheduledTime']
    : ['scheduledDate'];
  const missing = required.filter((f) => !s[f]);
  if (missing.length) {
    throw new ValidationError(
      `Informe ${missing.join(', ')} para o status "${s.status}"`,
      missing.map((path) => ({ in: 'body', path, message: 'Obrigatório para este status' })),
      'AGENDAMENTO_OBRIGATORIO',
    );
  }
}

async function assertNoActiveSurgery(aihId) {
  const active = (await surgeryRepository.findByAih(aihId)).find(isActive);
  if (active) throw activeConflict(aihId, active);
}

const activeConflict = (aihId, active) => new ConflictError(
  'CIRURGIA_ATIVA_EXISTENTE',
  `A AIH ${aihId} já tem a cirurgia ${active.id} em andamento (${active.status}). Altere, cancele ou remarque essa antes de criar outra.`,
  { aihId, surgeryId: active ? active.id : undefined, status: active ? active.status : undefined },
);

async function list(aihId) {
  await getAihOrFail(aihId);
  const items = await surgeryRepository.findByAih(aihId);
  return { data: items, meta: { total: items.length } };
}

async function getById(id) {
  const surgery = await surgeryRepository.findById(id);
  if (!surgery) throw new NotFoundError('Cirurgia', id);
  return { data: surgery };
}

/** Carrega a cirurgia e a sua AIH; barra escrita em AIH de urgência (regra 1). */
async function loadWritable(id) {
  const surgery = await surgeryRepository.findById(id);
  if (!surgery) throw new NotFoundError('Cirurgia', id);
  assertAihWritable(await getAihOrFail(surgery.aihId)); // regra 1
  return surgery;
}

async function create(aihId, body, user) {
  const aih = await getAihOrFail(aihId);
  assertAihWritable(aih); // regra 1
  if (!SURGERY_ALLOWED_AIH_STATUSES.includes(aih.status)) {
    throw new ConflictError(
      'AIH_NAO_LIBERADA_PARA_CIRURGIA',
      `A AIH ${aih.id} está em "${aih.status}". A cirurgia só pode ser registrada depois da liberação da regulação (${SURGERY_ALLOWED_AIH_STATUSES.join(' ou ')}).`,
      { aihId: aih.id, status: aih.status, allowed: SURGERY_ALLOWED_AIH_STATUSES },
    );
  }
  await assertNoActiveSurgery(aihId);
  assertScheduleData(body);

  let created;
  try {
    created = await surgeryRepository.create({
      aihId,
      surgicalNotice: body.surgicalNotice ?? null,
      scheduledDate: body.scheduledDate ?? null,
      scheduledTime: body.scheduledTime ?? null,
      surgeon: body.surgeon ?? null,
      status: body.status,
      notes: body.notes ?? null,
      scheduledBy: body.status === SURGERY_STATUS.AGENDADA ? actorOf(user) : null,
      rescheduledFromId: null,
    }, actorOf(user)); // `user` = responsável pelo lançamento no histórico de status
  } catch (err) {
    if (err && err.code === '23505') throw activeConflict(aihId, null); // duas requisições ao mesmo tempo
    throw err;
  }
  return { data: created };
}

async function update(id, patch, user) {
  const surgery = await loadWritable(id);
  const changes = { ...patch };
  if (changes.status === surgery.status) delete changes.status; // mesmo status: nada a transicionar
  if (!Object.keys(changes).length) return { data: surgery };

  // Cirurgia encerrada (Realizada/Cancelada/Remarcada): só aviso cirúrgico e observação.
  if (!isActive(surgery)) {
    const blocked = Object.keys(changes).filter((k) => !SURGERY_CLOSED_EDITABLE_FIELDS.includes(k));
    if (blocked.length) {
      throw new ConflictError(
        'CIRURGIA_ENCERRADA',
        `A cirurgia ${surgery.id} está "${surgery.status}" e só permite alterar: ${SURGERY_CLOSED_EDITABLE_FIELDS.join(', ')}.`,
        { status: surgery.status, blocked, editable: SURGERY_CLOSED_EDITABLE_FIELDS },
      );
    }
  }

  // Data e hora de cirurgia já agendada só mudam remarcando (a data antiga fica registrada).
  if (surgery.status === SURGERY_STATUS.AGENDADA) {
    const dateChanged = changes.scheduledDate !== undefined && changes.scheduledDate !== surgery.scheduledDate;
    const timeChanged = changes.scheduledTime !== undefined && changes.scheduledTime !== surgery.scheduledTime;
    if (dateChanged || timeChanged) {
      throw new ConflictError(
        'USE_REMARCAR',
        `Para mudar a data ou a hora de uma cirurgia agendada use POST /surgeries/${surgery.id}/reschedule.`,
        { surgeryId: surgery.id },
      );
    }
  }

  if (changes.status !== undefined) {
    const allowed = SURGERY_STATUS_TRANSITIONS[surgery.status] ?? [];
    if (!allowed.includes(changes.status)) {
      throw new ConflictError(
        'TRANSICAO_STATUS_INVALIDA',
        changes.status === SURGERY_STATUS.REMARCADA
          ? `Para remarcar use POST /surgeries/${surgery.id}/reschedule: o status "Remarcada" é gravado por essa rota.`
          : `A cirurgia "${surgery.status}" não pode ir para "${changes.status}".`,
        { from: surgery.status, to: changes.status, allowed },
      );
    }
  }

  assertScheduleData({ ...surgery, ...changes });
  if (changes.status === SURGERY_STATUS.AGENDADA) changes.scheduledBy = actorOf(user); // quem agendou

  return { data: await surgeryRepository.update(id, changes, actorOf(user)) }; // `user` = responsável pela mudança de status
}

/**
 * Remarcar: a cirurgia (que precisa estar Agendada) vira "Remarcada" e nasce uma nova "Agendada" com a nova data/hora,
 * apontando para a antiga em `rescheduledFromId`. Responde 201 com a nova em `data` e a antiga em `meta.previous`.
 */
async function reschedule(id, body, user) {
  const surgery = await loadWritable(id);
  if (surgery.status !== SURGERY_STATUS.AGENDADA) {
    throw new ConflictError(
      'REMARCACAO_INVALIDA',
      `Só é possível remarcar cirurgia "Agendada"; a cirurgia ${surgery.id} está "${surgery.status}".`,
      { status: surgery.status },
    );
  }
  if (body.scheduledDate === surgery.scheduledDate && body.scheduledTime === surgery.scheduledTime) {
    throw new ValidationError(
      'Informe uma data ou uma hora diferente da atual',
      [{ in: 'body', path: 'scheduledDate', message: 'Igual à data e hora atuais' }],
      'REMARCACAO_SEM_MUDANCA',
    );
  }

  const result = await surgeryRepository.reschedule(id, {
    surgicalNotice: body.surgicalNotice ?? surgery.surgicalNotice,
    scheduledDate: body.scheduledDate,
    scheduledTime: body.scheduledTime,
    surgeon: body.surgeon ?? surgery.surgeon,
    notes: body.notes ?? null,
    scheduledBy: actorOf(user),
  }, actorOf(user)); // as duas linhas do histórico (antiga Remarcada, nova Agendada) levam quem remarcou
  if (!result) {
    throw new ConflictError('REMARCACAO_INVALIDA', 'A cirurgia mudou de status enquanto era remarcada. Consulte e tente de novo.');
  }
  return { data: result.created, meta: { previous: result.previous } };
}

/**
 * Histórico de status da cirurgia e o tempo em cada status (mesmo formato do de exames e consultas). A primeira passagem
 * é o lançamento (`changedBy` = quem lançou). Tempo de espera pelo agendamento = tempo em `Pendente`; tempo até a
 * cirurgia = tempo em `Agendada`. Realizada, Cancelada e Remarcada são status finais: a passagem fica aberta
 * (`leftAt: null`) e a duração dela cresce até agora, então ignore-a nas contas. 404 só se o id nunca existiu.
 */
async function getStatusHistory(id) {
  const [surgery, entries] = await Promise.all([
    surgeryRepository.findById(id),
    surgeryRepository.findStatusHistory(id),
  ]);
  if (!surgery && !entries.length) throw new NotFoundError('Cirurgia', id);
  const { periods, totalsByStatus, removed } = buildStatusPeriods(entries, { terminalStatus: STATUS_HISTORY_REMOVED });
  return {
    data: {
      surgeryId: id,
      aihId: surgery ? surgery.aihId : entries[0].aihId,
      currentStatus: surgery ? surgery.status : STATUS_HISTORY_REMOVED,
      periods,
      totalsByStatus,
      removedAt: removed ? removed.at : null,
      removedBy: removed ? removed.by : null,
    },
  };
}

module.exports = { list, getById, create, update, reschedule, getStatusHistory };