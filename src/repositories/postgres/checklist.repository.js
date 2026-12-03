const { getPool } = require('./pool');
const { iso } = require('./helpers');

const COLS = `id, aih_id, required_fild, required_fild_obs, fild_22, fild_22_obs, opme, opme_obs,
  personal_document, personal_document_obs, created_at, updated_at`;

// As colunas required_fild / fild_22 têm esses nomes no schema; a API expõe requiredField / field22.
const mapRow = (r) => r && ({
  id: r.id,
  aihId: r.aih_id,
  requiredField: r.required_fild,
  requiredFieldObs: r.required_fild_obs,
  field22: r.fild_22,
  field22Obs: r.fild_22_obs,
  opme: r.opme,
  opmeObs: r.opme_obs,
  personalDocument: r.personal_document,
  personalDocumentObs: r.personal_document_obs,
  createdAt: iso(r.created_at),
  updatedAt: iso(r.updated_at),
});

/** @type {import('../contracts').ChecklistRepository} */
module.exports = {
  async findByAih(aihId) {
    const { rows } = await getPool().query(`SELECT ${COLS} FROM checklist_aihs WHERE aih_id = $1`, [aihId]);
    return mapRow(rows[0]) || null;
  },

  // Um checklist por AIH (UNIQUE aih_id): cria ou substitui. updated_at: trigger.
  async upsert(aihId, d) {
    const { rows } = await getPool().query(
      `INSERT INTO checklist_aihs (aih_id, required_fild, required_fild_obs, fild_22, fild_22_obs,
                                   opme, opme_obs, personal_document, personal_document_obs)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (aih_id) DO UPDATE SET
         required_fild = EXCLUDED.required_fild, required_fild_obs = EXCLUDED.required_fild_obs,
         fild_22 = EXCLUDED.fild_22, fild_22_obs = EXCLUDED.fild_22_obs,
         opme = EXCLUDED.opme, opme_obs = EXCLUDED.opme_obs,
         personal_document = EXCLUDED.personal_document,
         personal_document_obs = EXCLUDED.personal_document_obs
       RETURNING ${COLS}`,
      [aihId, d.requiredField, d.requiredFieldObs, d.field22, d.field22Obs,
        d.opme, d.opmeObs, d.personalDocument, d.personalDocumentObs],
    );
    return mapRow(rows[0]);
  },
};
