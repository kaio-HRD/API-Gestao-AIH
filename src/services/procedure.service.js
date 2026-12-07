const { NotFoundError, ConflictError } = require('../utils/AppError');
const { normalizeProcedureCode } = require('../utils/sigtap');
const { procedureRepository } = require('../repositories');

const toApi = (p) => ({
  id: p.id,
  procedureCode: p.procedureCode,
  procedure: p.procedure,
  highCost: p.highCost,
  createdAt: p.createdAt,
  updatedAt: p.updatedAt,
});

/** GET /procedures. Sem paginação (como /scheduling-items): devolve todos do filtro, ordenados por nome. */
async function list({ highCost, search } = {}) {
  const items = await procedureRepository.findAll({ highCost, search: search || undefined });
  return { data: items.map(toApi), meta: { total: items.length } };
}

/**
 * POST /procedures. Para o procedimento que ainda não chegou por nenhuma AIH.
 * Os que chegam pelas AIHs (sync Oracle e POST /aihs) já são cadastrados sozinhos com highCost = false.
 */
async function create(body) {
  const procedureCode = normalizeProcedureCode(body.procedureCode);
  try {
    const created = await procedureRepository.create({
      procedureCode,
      procedure: body.procedure,
      highCost: body.highCost ?? false,
    });
    return { data: toApi(created) };
  } catch (err) {
    if (err.code === '23505') {
      throw new ConflictError('PROCEDIMENTO_JA_CADASTRADO', `O procedimento ${procedureCode} já está cadastrado`, { procedureCode });
    }
    throw err;
  }
}

/** PATCH /procedures/:id. O código SIGTAP não muda (é a chave usada pelas AIHs). */
async function update(id, patch) {
  const updated = await procedureRepository.update(id, patch);
  if (!updated) throw new NotFoundError('Procedimento', id);
  return { data: toApi(updated) };
}

module.exports = { list, create, update };
