const { CHECKLIST_ITEM_VALUES } = require('../constants/enums');

/**
 * Pré-condições da devolução do checklist (POST /aihs/:id/checklist/return). Função pura: os repositórios
 * (memória e Postgres) a chamam DENTRO da transação/seção crítica, com a AIH e o checklist já travados, e o service
 * converte o resultado em erro HTTP. Assim a ordem das regras fica em um único lugar e vale também sob concorrência.
 *
 * Ordem: checklist existe -> não há devolução aberta -> status da AIH permite -> itens estão marcados (true).
 * (A devolução aberta vem antes do status porque, com ela aberta, a AIH já está em PIT STOP: o erro útil é "já devolvido".)
 *
 * @param {{
 *   status: string,
 *   checklist: import('../types').ChecklistAih|null,
 *   openReturn: {id: number}|null,
 *   items: {item: string}[],
 *   allowedStatuses: readonly string[],
 * }} ctx
 * @returns {null | {code: 'SEM_CHECKLIST'}
 *   | {code: 'DEVOLUCAO_ABERTA', returnId: number}
 *   | {code: 'STATUS', status: string}
 *   | {code: 'ITENS', invalidItems: string[]}} null = pode devolver
 */
function evaluateReturn({ status, checklist, openReturn, items, allowedStatuses }) {
  if (!checklist) return { code: 'SEM_CHECKLIST' };
  if (openReturn) return { code: 'DEVOLUCAO_ABERTA', returnId: openReturn.id };
  if (!allowedStatuses.includes(status)) return { code: 'STATUS', status };
  const invalidItems = items.map((i) => i.item).filter((item) => checklist[item] !== true);
  if (invalidItems.length) return { code: 'ITENS', invalidItems };
  return null;
}

/** Os quatro itens do checklist estão true. */
const isChecklistComplete = (c) => CHECKLIST_ITEM_VALUES.every((item) => c[item] === true);

/** Itens devolvidos na ordem canônica do checklist (a mesma do enum), não na ordem do corpo da requisição. */
const sortReturnItems = (items) =>
  [...items].sort((a, b) => CHECKLIST_ITEM_VALUES.indexOf(a.item) - CHECKLIST_ITEM_VALUES.indexOf(b.item));

module.exports = { evaluateReturn, isChecklistComplete, sortReturnItems };
