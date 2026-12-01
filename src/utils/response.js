/** Envelope de sucesso: { data, meta? }. Os services devolvem { data, meta? }. */
function send(res, result, status = 200) {
  const body = { data: result.data };
  if (result.meta !== undefined) body.meta = result.meta;
  return res.status(status).json(body);
}

module.exports = { send };
