/** Fatia um array (usado só pelos repositórios em memória; no Postgres vira LIMIT/OFFSET). */
function paginate(items, page, pageSize) {
  const start = (page - 1) * pageSize;
  return items.slice(start, start + pageSize);
}

function buildMeta({ page, pageSize, total }) {
  return { page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
}

module.exports = { paginate, buildMeta };
