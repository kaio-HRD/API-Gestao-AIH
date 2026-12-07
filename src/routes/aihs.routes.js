const router = require('express').Router();
const controller = require('../controllers/aih.controller');
const validate = require('../middlewares/validate');
const { requirePermission } = require('../middlewares/auth');
const { PERM } = require('../constants/permissions');
const schemas = require('../schemas/aih.schemas');

router.get('/aihs', requirePermission(PERM.AIHS_READ), validate(schemas.list), controller.list);
router.post('/aihs', requirePermission(PERM.AIHS_CREATE), validate(schemas.create), controller.create);
router.post('/aihs/sync', requirePermission(PERM.AIHS_SYNC), validate(schemas.sync), controller.sync);
// declaradas antes de /aihs/:id
router.get('/aihs/sync/status', requirePermission(PERM.AIHS_READ), controller.syncStatus);
router.get('/aihs/sync/history', requirePermission(PERM.AIHS_SYNC), validate(schemas.syncHistory), controller.syncHistory);
router.get('/aihs/:id', requirePermission(PERM.AIHS_READ), validate(schemas.byId), controller.getById);
router.patch('/aihs/:id/status', requirePermission(PERM.AIHS_STATUS, PERM.AIHS_AUDIT), validate(schemas.updateStatus), controller.updateStatus);
router.post('/aihs/:id/revert', requirePermission(PERM.AIHS_REVERT), validate(schemas.revert), controller.revert);
router.get('/aihs/:id/reverts', requirePermission(PERM.AIHS_READ), validate(schemas.byId), controller.listReverts);
router.get('/aihs/:id/status-history', requirePermission(PERM.AIHS_READ), validate(schemas.byId), controller.statusHistory);
router.post('/aihs/:id/duplicate', requirePermission(PERM.AIHS_DUPLICATE), validate(schemas.byId), controller.markDuplicate);

module.exports = router;