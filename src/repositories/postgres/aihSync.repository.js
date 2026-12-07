const { getPool } = require('./pool');
const { UNKNOWN_PROCEDURE_NAME } = require('../../constants');

/**
 * Grava no Postgres o lote vindo do Oracle, numa única transação:
 *   1) paciente: upsert por prontuario (chave de negócio);
 *   2) procedimento: cadastra o código SIGTAP em procedures_hight_cost se ainda não existir
 *      (high_cost = false; quem marca alto custo é a equipe, depois). Linha existente nunca é alterada;
 *   3) AIH: upsert por id (número da AIH).
 *
 * O status do NIR é preservado: na reimportação só se atualiza o que o MV controla
 * (dados clínicos/cadastrais e source_status). Única mudança de status automática:
 * AIH cancelada no MV -> "AIH cancelada" (exceto se já duplicada/cancelada). Urgência e Internação ficam
 * sempre "Resolvida (urgência)" (constraint aihs_urgencia_chk), então nunca mudam de status aqui.
 *
 * @param {Array<{patient: object, aih: object}>} records  (ver aihSync.service.js)
 * @returns {Promise<{inserted: number, updated: number}>}
 */
async function upsertBatch(records) {
  const client = await getPool().connect();
  let inserted = 0;
  let updated = 0;
  const seenProcedures = new Set(); // evita repetir o INSERT para o mesmo código dentro do lote
  try {
    await client.query('BEGIN');

    for (const { patient, aih } of records) {
      const p = await client.query(
        `INSERT INTO patients (prontuario, name, cpf, birth_date, mother_name, city)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (prontuario) DO UPDATE SET
           name = EXCLUDED.name,
           cpf = COALESCE(EXCLUDED.cpf, patients.cpf),
           birth_date = EXCLUDED.birth_date,
           mother_name = EXCLUDED.mother_name,
           city = EXCLUDED.city
         RETURNING id`,
        [patient.prontuario, patient.name, patient.cpf, patient.birthDate, patient.motherName, patient.city],
      );

      if (aih.procedure !== UNKNOWN_PROCEDURE_NAME && !seenProcedures.has(aih.procedureCode)) {
        seenProcedures.add(aih.procedureCode);
        await client.query(
          `INSERT INTO procedures_hight_cost (procedure_code, procedure)
           VALUES ($1, $2)
           ON CONFLICT (procedure_code) DO NOTHING`,
          [aih.procedureCode, aih.procedure],
        );
      }

      const a = await client.query(
        `INSERT INTO aihs (id, patient_id, procedure, procedure_code, specialty, doctor, requested_at,
                           origin, status, attendance_id, unit_code, unit_name, source_status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         ON CONFLICT (id) DO UPDATE SET
           patient_id = EXCLUDED.patient_id,
           procedure = EXCLUDED.procedure,
           procedure_code = EXCLUDED.procedure_code,
           specialty = EXCLUDED.specialty,
           doctor = EXCLUDED.doctor,
           requested_at = EXCLUDED.requested_at,
           attendance_id = EXCLUDED.attendance_id,
           unit_code = EXCLUDED.unit_code,
           unit_name = EXCLUDED.unit_name,
           source_status = EXCLUDED.source_status,
           status = CASE
             WHEN aihs.origin NOT IN ('Urgência', 'Internação')
              AND EXCLUDED.source_status = 'CANCELADO'
              AND aihs.status NOT IN ('AIH duplicada', 'AIH cancelada', 'Cirurgia executada', 'Cirurgia cancelada')
             THEN 'AIH cancelada'
             ELSE aihs.status
           END
         RETURNING (xmax = 0) AS inserted`,
        [aih.id, p.rows[0].id, aih.procedure, aih.procedureCode, aih.specialty, aih.doctor, aih.requestedAt,
          aih.origin, aih.status, aih.attendanceId, aih.unitCode, aih.unitName, aih.sourceStatus],
      );
      if (a.rows[0].inserted) inserted += 1; else updated += 1;
    }

    await client.query('COMMIT');
    return { inserted, updated };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { upsertBatch };
