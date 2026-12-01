// Autenticação/autorização: VAZIO por enquanto (deixa tudo passar).
// Aqui entrará a verificação de token (ex.: JWT/OIDC), preenchendo req.user
// e checando perfis (NIR, call center, leitura).
module.exports = function auth(req, res, next) {
  next();
};
