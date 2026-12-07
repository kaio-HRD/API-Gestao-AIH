const router = require('express').Router();
const controller = require('../controllers/surgery.controller');
const validate = require('../middlewares/validate');
const { requirePermission } = require('../middlewares/auth');
const { PERM } = require('../constants/permissions');
const schemas = require('../schemas/surgery.schemas');

router.get('/aihs/:aihId/surgeries', requirePermission(PERM.SURGERIES_READ), validate(schemas.list), controller.list);
router.post('/aihs/:aihId/surgeries', requirePermission(PERM.SURGERIES_WRITE), validate(schemas.create), controller.create);
router.get('/surgeries/:id', requirePermission(PERM.SURGERIES_READ), validate(schemas.byId), controller.getById);
router.patch('/surgeries/:id', requirePermission(PERM.SURGERIES_WRITE), validate(schemas.update), controller.update);
// Histórico de status (tempo em cada status e quem fez): leitura, como o restante de cirurgias.
router.get('/surgeries/:id/status-history', requirePermission(PERM.SURGERIES_READ), validate(schemas.byId), controller.statusHistory);
// Remarcar: a cirurgia atual vira "Remarcada" e nasce uma nova "Agendada" (não há DELETE: cancelar é status).
router.post('/surgeries/:id/reschedule', requirePermission(PERM.SURGERIES_WRITE), validate(schemas.reschedule), controller.reschedule);

module.exports = router;
