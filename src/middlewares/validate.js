const { ValidationError } = require('../utils/AppError');

/**
 * Valida params, query e body com Zod e substitui req.* pelos valores já
 * convertidos (ex.: "5" -> 5). Uso: validate({ params, query, body }).
 */
module.exports = function validate(schemas) {
  return (req, _res, next) => {
    const details = [];

    for (const part of ['params', 'query', 'body']) {
      if (!schemas[part]) continue;
      const result = schemas[part].safeParse(req[part] ?? {});
      if (result.success) {
        req[part] = result.data;
      } else {
        for (const issue of result.error.issues) {
          details.push({ in: part, path: issue.path.join('.'), message: issue.message });
        }
      }
    }

    if (details.length) return next(new ValidationError('Dados de entrada inválidos', details));
    return next();
  };
};
