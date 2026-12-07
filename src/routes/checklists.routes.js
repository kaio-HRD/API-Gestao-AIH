const router = require('express').Router();
const controller = require('../controllers/checklist.controller');
const validate = require('../middlewares/validate');
const { requirePermission } = require('../middlewares/auth');
const { PERM } = require('../constants/permissions');
const schemas = require('../schemas/checklist.schemas');

// Caminhos fixos (/checklist/return e /checklist/returns) são irmãos de /checklist, não filhos de um :param: não há conflito de ordem,
// mas as rotas mais específicas ficam declaradas junto, antes de qualquer curinga futuro.
router.get('/aihs/:id/checklist', requirePermission(PERM.CHECKLIST_READ), validate(schemas.byAih), controller.get);
router.get('/aihs/:id/checklist/returns', requirePermission(PERM.CHECKLIST_READ), validate(schemas.byAih), controller.listReturns);
router.put('/aihs/:id/checklist', requirePermission(PERM.CHECKLIST_WRITE), validate(schemas.put), controller.put);
// Devolução ao PIT STOP: só NIR, Acesso total e TI (checklist.return). O PIT STOP não ganha permissão nova.
router.post('/aihs/:id/checklist/return', requirePermission(PERM.CHECKLIST_RETURN), validate(schemas.returnCreate), controller.returnToPitStop);

module.exports = router;
