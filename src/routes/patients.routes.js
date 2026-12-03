const router = require('express').Router();
const controller = require('../controllers/patient.controller');
const validate = require('../middlewares/validate');
const { requirePermission } = require('../middlewares/auth');
const { PERM } = require('../constants/permissions');
const schemas = require('../schemas/patient.schemas');

router.get('/patients', requirePermission(PERM.PATIENTS_READ), validate(schemas.list), controller.list);
router.get('/patients/:id', requirePermission(PERM.PATIENTS_READ), validate(schemas.byId), controller.getById);
router.get('/patients/:id/summary', requirePermission(PERM.PATIENTS_READ), validate(schemas.byId), controller.summary);
router.get('/patients/:id/aihs', requirePermission(PERM.PATIENTS_READ), validate(schemas.byId), controller.aihs);

module.exports = router;
