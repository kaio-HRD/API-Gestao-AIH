const router = require('express').Router();
const controller = require('../controllers/schedulingItem.controller');
const validate = require('../middlewares/validate');
const { requirePermission } = require('../middlewares/auth');
const { PERM } = require('../constants/permissions');
const schemas = require('../schemas/schedulingItem.schemas');

// Lista de opções para o front (como /lookups): qualquer usuário logado.
router.get('/scheduling-items', validate(schemas.list), controller.list);
// Busca no Oracle e grava no Postgres: mesma permissão do sync de AIHs (TI e Acesso total).
router.post('/scheduling-items/sync', requirePermission(PERM.AIHS_SYNC), validate(schemas.sync), controller.sync);

module.exports = router;
