const env = require('../config/env');
const { AIH_STATUS, ORIGIN, UNKNOWN_PROCEDURE_NAME } = require('../constants');
const { AppError } = require('../utils/AppError');
const { onlyDigits } = require('../utils/text');
const { normalizeProcedureCode } = require('../utils/sigtap');
const { toYmd } = require('../utils/date');

/** Fonte das linhas: Oracle (MV) ou mock. Carregada sob demanda para o mock não exigir o driver oracledb. */
function fetchRows(range) {
  if (env.AIH_SYNC_SOURCE === 'mock') return require('../mocks/oracleAihRows').fetchMockAihs(range);
  return require('../database').fetchAihsFromOracle(range);
}

/**
 * ORIGEM_AIH (Oracle) -> origem do NIR.
 * O select hoje filtra só TP_ATENDIMENTO = 'I' (INTERNAÇÃO). O NIR só conhece
 * Ambulatorial | Urgência; internação entra como Ambulatorial (editável pelo NIR).
 * CONFIRMAR essa regra: se internação deve ser tratada de outra forma, ajuste aqui.
 */
const ORIGIN_MAP = {
  INTERNACAO: ORIGIN.INTERNAÇÃO,
  AMBULATORIO: ORIGIN.AMBULATORIAL,
  URGENCIA: ORIGIN.URGENCIA,
};

const normKey = (v) =>
  String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();

const MAX = { procedure: 255, specialty: 120, doctor: 200, name: 200, city: 120, unit: 120 };
const cut = (v, n) => (v == null ? null : String(v).trim().slice(0, n) || null);

let running = false;

/** Uma linha do select -> { patient, aih } no formato do banco do NIR. Retorna { skip } se inválida. */
function mapRow(row) {
  const id = String(row.AIH ?? '');
  if (!/^\d{1,11}$/.test(id)) return { skip: `AIH inválida: ${row.AIH}` };

  // AIH ainda ABERTA no MV é rascunho do médico: só entra no NIR depois de fechada/assinada (ou cancelada).
  // Não é erro: é contada à parte (skippedOpen) e entra no sync seguinte ao fechamento, se ainda estiver na janela.
  if (normKey(row.STATUS_AIH) === 'ABERTO') return { skip: `AIH ${id} ainda aberta`, open: true };

  const prontuario = String(row.PRONTUARIO ?? '').trim();
  if (!prontuario) return { skip: `AIH ${id} sem prontuário` };

  const procedureCode = normalizeProcedureCode(row.COD_PROCEDIMENTO ?? '');
  if (!row.COD_PROCEDIMENTO || procedureCode.length > 14) return { skip: `AIH ${id} com procedimento inválido` };

  const origin = ORIGIN_MAP[normKey(row.ORIGEM_AIH)] ?? ORIGIN.AMBULATORIAL;
  const sourceStatus = String(row.STATUS_AIH ?? '').toUpperCase();

  // Regra 5: urgência e internação nasce "Resolvida (urgência)"; ambulatorial: cancelada no MV -> cancelada.
  let status = AIH_STATUS.NOVO_SEM_TRATATIVA;
  if (origin === ORIGIN.URGENCIA || origin === ORIGIN.INTERNAÇÃO) status = AIH_STATUS.RESOLVIDA_URGENCIA;
  else if (sourceStatus === 'CANCELADO') status = AIH_STATUS.CANCELADA;

  // CPF: 11 dígitos (repõe zeros à esquerda perdidos); fora disso, null
  let cpf = onlyDigits(row.CPF ?? '');
  if (cpf.length >= 9 && cpf.length < 11) cpf = cpf.padStart(11, '0');
  cpf = cpf.length === 11 ? cpf : null;

  const requestedAt = row.DATA_AIH instanceof Date ? row.DATA_AIH : new Date(row.DATA_AIH);
  if (Number.isNaN(requestedAt.getTime())) return { skip: `AIH ${id} com data inválida` };

  return {
    patient: {
      prontuario,
      name: cut(row.NOME_PACIENTE, MAX.name) ?? 'Não informado',
      cpf,
      birthDate: toYmd(row.DATA_NASCIMENTO) || '1900-01-01',
      motherName: cut(row.NOME_MAE, MAX.name) ?? 'Não informado',
      city: cut(row.MUNICIPIO_RESIDENCIA, MAX.city),
    },
    aih: {
      id,
      procedure: cut(row.PROCEDIMENTO, MAX.procedure) ?? UNKNOWN_PROCEDURE_NAME,
      procedureCode,
      specialty: cut(row.ESPEC_PRINCIPAL_SOLICITANTE, MAX.specialty) ?? 'Não informado',
      doctor: cut(row.SOLICITANTE, MAX.doctor) ?? 'Não informado',
      requestedAt: requestedAt.toISOString(),
      origin,
      status,
      attendanceId: row.ATEND_AIH ?? null,
      unitCode: row.CD_UNIDADE ?? null,
      unitName: cut(row.UNIDADE_HOSPITALAR, MAX.unit),
      sourceStatus: sourceStatus || null,
    },
  };
}

function defaultRange() {
  const to = new Date();
  const from = new Date(Date.now() - env.AIH_SYNC_DAYS_BACK * 86400000);
  return { from: toYmd(from), to: toYmd(to) };
}

/**
 * Registro de cada execução em aih_sync_runs (alimenta /aihs/sync/status e /aihs/sync/history).
 * Falha ao registrar NUNCA derruba o sync: só vai para o log.
 */
const runs = () => require('../repositories/postgres/aihSyncRun.repository');
async function safeRun(label, fn) {
  try { return await fn(); } catch (err) { console.error(`[sync AIH] histórico (${label}) falhou:`, err.message); return null; }
}

let lastPurgeDay = '';
async function purgeOldRuns() {
  const today = toYmd(new Date());
  if (today === lastPurgeDay) return;
  lastPurgeDay = today;
  await safeRun('limpeza', () => runs().purge(env.AIH_SYNC_MONITOR.retentionDays));
}

/** Ao subir a API: execuções que ficaram "executando" por queda do servidor viram erro. */
async function recoverInterruptedRuns() {
  if (env.REPOSITORY !== 'postgres') return 0;
  return (await safeRun('recuperação', () => runs().closeInterrupted())) ?? 0;
}

/**
 * Oracle (MV) -> tabelas patients/aihs do Postgres. Idempotente: pode rodar quantas vezes quiser.
 * @param {{from?: string, to?: string}} [params]
 * @param {{source?: 'manual'|'agendado'|'intervalo', job?: string, actor?: {name?: string}}} [ctx]  só para o histórico
 */
async function sync({ from, to } = {}, ctx = {}) {
  if (env.REPOSITORY !== 'postgres') {
    throw new AppError(409, 'SYNC_REQUER_POSTGRES', 'A sincronização exige REPOSITORY=postgres');
  }
  if (running) throw new AppError(409, 'SYNC_EM_ANDAMENTO', 'Já existe uma sincronização em andamento');

  const range = { ...defaultRange(), ...(from && { from }), ...(to && { to }) };
  if (range.from > range.to) {
    throw new AppError(422, 'PERIODO_INVALIDO', '"from" não pode ser posterior a "to"');
  }

  running = true;
  const runId = await safeRun('início', () => runs().start({
    source: ctx.source || 'manual', job: ctx.job, from: range.from, to: range.to, triggeredBy: ctx.actor?.name,
  }));
  try {
    const rows = await fetchRows(range);

    const records = [];
    const skipped = [];
    let skippedOpen = 0;
    const seen = new Set();
    for (const row of rows) {
      const m = mapRow(row);
      if (m.open) { skippedOpen += 1; continue; }
      if (m.skip) { skipped.push(m.skip); continue; }
      if (seen.has(m.aih.id)) continue; // o join com os campos do editor pode repetir a AIH
      seen.add(m.aih.id);
      records.push(m);
    }

    // carregado aqui para não exigir o driver pg quando REPOSITORY=memory
    const { upsertBatch } = require('../repositories/postgres/aihSync.repository');
    const { inserted, updated } = await upsertBatch(records);

    const data = { ...range, fetched: rows.length, inserted, updated, skipped: skipped.length, skippedOpen };
    if (runId) await safeRun('fim', () => runs().finish(runId, data));
    await purgeOldRuns();

    return {
      data,
      meta: skipped.length ? { skippedReasons: skipped.slice(0, 50) } : undefined,
    };
  } catch (err) {
    if (runId) await safeRun('erro', () => runs().fail(runId, err.message));
    throw err;
  } finally {
    running = false;
  }
}

module.exports = { sync, mapRow, recoverInterruptedRuns };
