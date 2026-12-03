const router = require('express').Router();
const controller = require('../controllers/checklist.controller');
const validate = require('../middlewares/validate');
const { requirePermission } = require('../middlewares/auth');
const { PERM } = require('../constants/permissions');
const schemas = require('../schemas/checklist.schemas');

router.get('/aihs/:id/checklist', requirePermission(PERM.CHECKLIST_READ), validate(schemas.byAih), controller.get);
router.put('/aihs/:id/checklist', requirePermission(PERM.CHECKLIST_WRITE), validate(schemas.put), controller.put);

module.exports = router;
