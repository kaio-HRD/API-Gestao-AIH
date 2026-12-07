const router = require('express').Router();
const controller = require('../controllers/consultation.controller');
const validate = require('../middlewares/validate');
const { requirePermission } = require('../middlewares/auth');
const { PERM } = require('../constants/permissions');
const schemas = require('../schemas/consultation.schemas');

router.get('/aihs/:aihId/consultations', requirePermission(PERM.CONSULTATIONS_READ), validate(schemas.list), controller.list);
router.post('/aihs/:aihId/consultations', requirePermission(PERM.CONSULTATIONS_WRITE), validate(schemas.create), controller.create);
router.get('/consultations/:id', requirePermission(PERM.CONSULTATIONS_READ), validate(schemas.byId), controller.getById);
router.patch('/consultations/:id', requirePermission(PERM.CONSULTATIONS_WRITE), validate(schemas.update), controller.update);
router.delete('/consultations/:id', requirePermission(PERM.CONSULTATIONS_WRITE), validate(schemas.byId), controller.remove);
// Histórico de status (tempo em cada status e quem fez): leitura, como o restante de consultas. Funciona também para consulta removida.
router.get('/consultations/:id/status-history', requirePermission(PERM.CONSULTATIONS_READ), validate(schemas.byId), controller.statusHistory);

module.exports = router;
