const env = require('../config/env');

/**
 * Identifica quem está chamando a API e preenche `req.user = { id, name }` (ou `null`).
 * Hoje NÃO existe verificação de credencial: o middleware não bloqueia nenhuma rota. Só a gravação do
 * responsável pelo contato (POST /aihs/:aihId/contacts) exige `req.user` (401 se vier vazio).
 *
 * - Fora de produção: aceita os cabeçalhos `X-User-Id` / `X-User-Name` (para testar pelo Swagger/curl)
 *   e, sem eles, usa um operador de desenvolvimento. Esses cabeçalhos NÃO são confiáveis.
 * - Em produção: `req.user` fica `null` até a verificação real do token entrar em `resolveUser`
 *   (JWT/OIDC: validar assinatura e ler id, nome e perfil das claims).
 */
const DEV_USER = Object.freeze({ id: 'dev', name: 'Operador (desenvolvimento)' });

function resolveUser(req) {
  if (env.NODE_ENV === 'production') {
    // TODO: validar o token do cabeçalho Authorization e devolver { id, name } a partir das claims.
    return null;
  }
  const id = String(req.get('x-user-id') || '').trim().slice(0, 100);
  const name = String(req.get('x-user-name') || '').trim().slice(0, 200);
  if (id) return { id, name: name || id };
  return DEV_USER;
}

module.exports = function auth(req, _res, next) {
  req.user = resolveUser(req);
  next();
};
