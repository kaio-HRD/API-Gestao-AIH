const { getPool, withActorTransaction } = require('./pool');
const { iso } = require('./helpers');
const { evaluateReturn, sortReturnItems } = require('../../utils/checklistReturn');

const COLS = `id, aih_id, required_field, field_22, opme, personal_document,
  general_obs_nir, general_obs_pit_stop, created_at, updated_at`;

// A coluna field_22 tem esse nome no schema; a API expõe field22.
const mapRow = (r) => r && ({
  id: r.id,
  aihId: r.aih_id,
  requiredField: r.required_field,
  field22: r.field_22,
  opme: r.opme,
  personalDocument: r.personal_document,
  generalObsNir: r.general_obs_nir ?? '',
  generalObsPitStop: r.general_obs_pit_stop ?? '',
  createdAt: iso(r.created_at),
  updatedAt: iso(r.updated_at),
});

// Whitelist: item da API -> coluna de checklist_aihs. Nunca interpolar o valor vindo do cliente.
const ITEM_COLUMN = Object.freeze({
  requiredField: 'required_field',
  field22: 'field_22',
  opme: 'opme',
  personalDocument: 'personal_document',
});

const RETURN_COLS = 'id, aih_id, reason, returned_by_id, returned_by_name, returned_at, resolved_at';

const mapReturn = (r, items) => ({
  id: r.id,
  aihId: r.aih_id,
  returnedAt: iso(r.returned_at),
  returnedBy: r.returned_by_id || r.returned_by_name
    ? { id: r.returned_by_id, name: r.returned_by_name ?? r.returned_by_id }
    : null,
  reason: r.reason,
  resolvedAt: iso(r.resolved_at),
  items: sortReturnItems(items.map((i) => ({ item: i.item, note: i.note }))),
});

/**
 * Devoluções da AIH com os itens (json_agg), da mais recente para a mais antiga. `db` = pool ou client de transação.
 * Com `onlyOpen`, só a devolução aberta (resolved_at IS NULL; o índice único parcial garante no máximo uma).
 */
async function queryReturns(db, aihId, { onlyOpen = false } = {}) {
  const { rows } = await db.query(
    `SELECT r.id, r.aih_id, r.reason, r.returned_by_id, r.returned_by_name, r.returned_at, r.resolved_at,
            COALESCE(json_agg(json_build_object('item', i.item, 'note', i.note)) FILTER (WHERE i.item IS NOT NULL), '[]'::json) AS items
       FROM checklist_returns r
       LEFT JOIN checklist_return_items i ON i.return_id = r.id
      WHERE r.aih_id = $1 ${onlyOpen ? 'AND r.resolved_at IS NULL' : ''}
      GROUP BY r.id
      ORDER BY r.returned_at DESC, r.id DESC`,
    [aihId],
  );
  return rows.map((r) => mapReturn(r, r.items));
}

/** @type {import('../contracts').ChecklistRepository} */
module.exports = {
  async findByAih(aihId) {
    const { rows } = await getPool().query(`SELECT ${COLS} FROM checklist_aihs WHERE aih_id = $1`, [aihId]);
    return mapRow(rows[0]) || null;
  },

  /**
   * Um checklist por AIH (UNIQUE aih_id): cria ou substitui. updated_at: trigger.
   * Com os quatro itens true, a MESMA instrução encerra a devolução aberta (resolved_at = now()): o CTE que
   * modifica dados sempre executa, e o upsert e o encerramento entram juntos ou nenhum entra.
   * Roda numa transação que trava a linha da AIH (a mesma que createReturn trava), então um PUT e uma devolução
   * simultâneos para a mesma AIH são serializados e um não enxerga o estado antigo do outro.
   */
  async upsert(aihId, d) {
    return withActorTransaction(null, async (client) => {
      await client.query('SELECT 1 FROM aihs WHERE id = $1 FOR UPDATE', [aihId]);
      const { rows } = await client.query(
        `WITH up AS (
           INSERT INTO checklist_aihs (aih_id, required_field, field_22, opme, personal_document,
                                       general_obs_nir, general_obs_pit_stop)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (aih_id) DO UPDATE SET
             required_field = EXCLUDED.required_field,
             field_22 = EXCLUDED.field_22,
             opme = EXCLUDED.opme,
             personal_document = EXCLUDED.personal_document,
             general_obs_nir = EXCLUDED.general_obs_nir,
             general_obs_pit_stop = EXCLUDED.general_obs_pit_stop
           RETURNING ${COLS}
         ), resolved AS (
           UPDATE checklist_returns r
              SET resolved_at = now()
             FROM up
            WHERE r.aih_id = up.aih_id AND r.resolved_at IS NULL
              AND up.required_field AND up.field_22 AND up.opme AND up.personal_document
           RETURNING r.id
         )
         SELECT * FROM up`,
        [aihId, d.requiredField, d.field22, d.opme, d.personalDocument,
          d.generalObsNir, d.generalObsPitStop],
      );
      return mapRow(rows[0]);
    });
  },

  async findOpenReturn(aihId) {
    const [open] = await queryReturns(getPool(), aihId, { onlyOpen: true });
    return open ?? null;
  },

  async findReturns(aihId) {
    return queryReturns(getPool(), aihId);
  },

  /**
   * Devolução atômica numa transação com o responsável definido (app.user_id / app.user_name):
   *  1) trava a AIH e o checklist (SELECT ... FOR UPDATE): devoluções e PUTs concorrentes da mesma AIH são serializados;
   *  2) com as linhas travadas, confere as regras (evaluateReturn); se falhar, nada é gravado e volta `blocked`;
   *  3) insere a devolução e os itens, desmarca (false) os itens devolvidos e muda o status da AIH
   *     (o trigger trg_aihs_status_history grava o responsável em aih_status_history).
   * O índice único parcial uq_checklist_returns_open_per_aih é a rede de segurança final (erro 23505 se escapar uma corrida).
   */
  async createReturn(aihId, { reason, items }, actor, { allowedStatuses, toStatus }) {
    return withActorTransaction(actor, async (client) => {
      const { rows: [aih] } = await client.query('SELECT status FROM aihs WHERE id = $1 FOR UPDATE', [aihId]);
      if (!aih) return { created: null, blocked: { code: 'SEM_AIH' } };

      const { rows: [checklistRow] } = await client.query(
        `SELECT ${COLS} FROM checklist_aihs WHERE aih_id = $1 FOR UPDATE`, [aihId],
      );
      const [openReturn] = await queryReturns(client, aihId, { onlyOpen: true });

      const blocked = evaluateReturn({
        status: aih.status, checklist: mapRow(checklistRow) || null, openReturn: openReturn ?? null, items, allowedStatuses,
      });
      if (blocked) return { created: null, blocked };

      // returned_at = now() no banco (DEFAULT); resolved_at fica NULL (devolução aberta)
      const { rows: [row] } = await client.query(
        `INSERT INTO checklist_returns (aih_id, reason, returned_by_id, returned_by_name)
         VALUES ($1, $2, $3, $4)
         RETURNING ${RETURN_COLS}`,
        [aihId, reason, String(actor.id), actor.name ?? null],
      );
      await client.query(
        `INSERT INTO checklist_return_items (return_id, item, note)
         SELECT $1, t.item, t.note FROM unnest($2::text[], $3::text[]) AS t (item, note)`,
        [row.id, items.map((i) => i.item), items.map((i) => i.note)],
      );

      // Desmarca os itens devolvidos; as colunas vêm da whitelist ITEM_COLUMN (evaluateReturn já garantiu que estavam true).
      const reset = items.map((i) => `${ITEM_COLUMN[i.item]} = false`).join(', ');
      await client.query(`UPDATE checklist_aihs SET ${reset} WHERE aih_id = $1`, [aihId]); // updated_at: trigger

      await client.query('UPDATE aihs SET status = $2 WHERE id = $1', [aihId, toStatus]); // histórico: trigger

      return {
        created: mapReturn(row, items),
        transition: { aihId, from: aih.status, to: toStatus },
      };
    });
  },
};
