class AppError extends Error {
  /**
   * @param {number} status HTTP status
   * @param {string} code código estável para o cliente
   * @param {string} message
   * @param {any} [details]
   */
  constructor(status, code, message, details) {
    super(message);
    this.name = this.constructor.name;
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

class NotFoundError extends AppError {
  constructor(resource = 'Recurso', id) {
    super(404, 'NOT_FOUND', id !== undefined ? `${resource} ${id} não encontrado(a)` : `${resource} não encontrado(a)`);
  }
}

class ConflictError extends AppError {
  constructor(code = 'CONFLICT', message = 'Conflito com o estado atual do recurso', details) {
    super(409, code, message, details);
  }
}

class ValidationError extends AppError {
  constructor(message = 'Dados de entrada inválidos', details, code = 'VALIDATION_ERROR') {
    super(422, code, message, details);
  }
}

class UnauthorizedError extends AppError {
  constructor(code = 'AUTENTICACAO_NECESSARIA', message = 'Autenticação necessária') {
    super(401, code, message);
  }
}

class ForbiddenError extends AppError {
  constructor(code = 'SEM_PERMISSAO', message = 'Você não tem permissão para esta ação', details) {
    super(403, code, message, details);
  }
}

class NotImplementedError extends AppError {
  constructor(what) {
    super(501, 'NOT_IMPLEMENTED', `Repositório PostgreSQL ainda não implementado: ${what}`);
  }
}

module.exports = { AppError, NotFoundError, ConflictError, ValidationError, UnauthorizedError, ForbiddenError, NotImplementedError };
