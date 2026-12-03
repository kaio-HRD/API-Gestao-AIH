const router = require('express').Router();
const controller = require('../controllers/auth.controller');
const validate = require('../middlewares/validate');
const schemas = require('../schemas/auth.schemas');

// Públicas
const publicRouter = require('express').Router();
publicRouter.post('/auth/login', validate(schemas.login), controller.login);

// Exigem login, mas funcionam com senha provisória (para poder trocá-la)
router.get('/auth/me', controller.me);
router.post('/auth/change-password', validate(schemas.changePassword), controller.changePassword);

module.exports = { publicRouter, router };
