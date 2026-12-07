const env = require('../config/env');
const { SCHEDULING_ITEM_TYPE_VALUES, SCHEDULING_ITEM_TYPE_LABEL } = require('../constants');
const { AppError } = require('../utils/AppError');
const { schedulingItemRepository } = require('../repositories');

/** Fonte das linhas: Oracle (MV) ou mock (mesma chave AIH_SYNC_SOURCE do sync de AIHs). */
function fetchRows() {
  if (env.AIH_SYNC_SOURCE === 'mock') return require('../mocks/oracleSchedulingItemRows').fetchMockSchedulingItems();
  return require('../database').fetchSchedulingItemsFromOracle();
}

const toApi = (item) => ({
  code: item.code,
  name: item.name,
  type: item.type,
  typeLabel: SCHEDULING_ITEM_TYPE_LABEL[item.type],
  active: item.active,
});

/**
 * GET /scheduling-items. Lê só do banco do NIR (nunca do Oracle).
 * active: 'true' (padrão, só os ativos) | 'false' (só os desativados) | 'all'.
 */
async function list({ type, active = 'true', search } = {}) {
  const items = await schedulingItemRepository.findAll({
    type,
    active: active === 'all' ? undefined : active === 'true',
    search: search || undefined,
  });
  return { data: items.map(toApi), meta: { total: items.length } };
}

/** Uma linha de ITEM_AGENDAMENTO -> item do NIR. Retorna { skip } se inválida ou de outro tipo. */
function mapRow(row) {
  const code = Number(row.CD_ITEM_AGENDAMENTO);
  if (!Number.isInteger(code) || code <= 0) return { skip: `Item com código inválido: ${row.CD_ITEM_AGENDAMENTO}` };

  const name = String(row.DS_ITEM_AGENDAMENTO ?? '').replace(/\s+/g, ' ').trim().slice(0, 255);
  if (!name) return { skip: `Item ${code} sem descrição` };

  // O select não filtra o tipo: só imagem (I) e ambulatório (A) interessam ao NIR.
  const type = String(row.TP_ITEM ?? '').trim().toUpperCase();
  if (!SCHEDULING_ITEM_TYPE_VALUES.includes(type)) return { skip: `Item ${code} com tipo fora de I/A: "${row.TP_ITEM}"` };

  // O select já traz só SN_ATIVO = 'S'; se vier 'N' (select alterado), o item é gravado como desativado.
  const active = String(row.SN_ATIVO ?? 'S').trim().toUpperCase() === 'S';
  return { item: { code, name, type, active } };
}

let running = false;

/**
 * Oracle (MV) -> tabela scheduling_items. Idempotente: pode rodar quantas vezes quiser.
 * Itens que estavam ativos e não vieram desta vez ficam `active = false` (nunca são apagados).
 */
async function sync() {
  if (running) throw new AppError(409, 'SYNC_EM_ANDAMENTO', 'Já existe uma sincronização de itens de agendamento em andamento');
  running = true;
  try {
    const rows = await fetchRows();

    const items = [];
    const skipped = [];
    const seen = new Set();
    for (const row of rows) {
      const m = mapRow(row);
      if (m.skip) { skipped.push(m.skip); continue; }
      if (seen.has(m.item.code)) continue; // mesma linha repetida no select
      seen.add(m.item.code);
      items.push(m.item);
    }

    // Trava de segurança: um select vazio (view quebrada, usuário sem acesso...) desativaria TODOS os itens.
    if (!items.length) {
      throw new AppError(502, 'ITENS_AGENDAMENTO_VAZIO',
        'O Oracle não devolveu nenhum item de agendamento (tipo I ou A); nada foi alterado', { fetched: rows.length });
    }

    const { inserted, updated, deactivated } = await schedulingItemRepository.syncAll(items);
    return {
      data: { fetched: rows.length, inserted, updated, deactivated, skipped: skipped.length },
      meta: skipped.length ? { skippedReasons: skipped.slice(0, 50) } : undefined,
    };
  } finally {
    running = false;
  }
}

module.exports = { list, sync, mapRow, fetchRows };
