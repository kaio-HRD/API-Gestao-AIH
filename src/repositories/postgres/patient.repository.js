const { getPool } = require('./pool');
const { contains, onlyDigits } = require('./helpers');

// birth_date é DATE: to_char evita o pg converter para Date no fuso local (e voltar um dia).
const COLS = `id, name, cpf, prontuario, to_char(birth_date, 'YYYY-MM-DD') AS birth_date, mother_name`;

const mapRow = (r) => r && ({
  id: r.id,
  name: r.name,
  cpf: r.cpf, // opcional: pode ser null; 11 dígitos sem máscara quando existe
  prontuario: r.prontuario,
  birthDate: r.birth_date,
  motherName: r.mother_name,
});

/** @type {import('../contracts').PatientRepository} */
module.exports = {
  async findAll({ search, page = 1, pageSize = 20 } = {}) {
    const params = [];
    let whereSql = '';

    if (search) {
      params.push(contains(search));
      const ors = [`unaccent(name) ILIKE unaccent($${params.length}::text)`];
      const digits = onlyDigits(search);
      if (digits) { // busca por CPF ou prontuário (só números)
        params.push(`%${digits}%`);
        ors.push(`cpf::text LIKE $${params.length}`, `prontuario LIKE $${params.length}`);
      }
      whereSql = `WHERE ${ors.join(' OR ')}`;
    }

    const limit = Number(pageSize);
    const offset = (Number(page) - 1) * limit;
    const pool = getPool();

    const [itemsRes, countRes] = await Promise.all([
      pool.query(
        `SELECT ${COLS} FROM patients ${whereSql} ORDER BY name, id
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset],
      ),
      pool.query(`SELECT count(*)::int AS total FROM patients ${whereSql}`, params),
    ]);

    return { items: itemsRes.rows.map(mapRow), total: countRes.rows[0].total };
  },

  async findById(id) {
    const { rows } = await getPool().query(`SELECT ${COLS} FROM patients WHERE id = $1`, [id]);
    return mapRow(rows[0]) || null;
  },
};
