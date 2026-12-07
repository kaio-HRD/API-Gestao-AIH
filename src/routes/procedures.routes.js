const router = require('express').Router();
const controller = require('../controllers/procedure.controller');
const validate = require('../middlewares/validate');
const { requirePermission } = require('../middlewares/auth');
const { PERM } = require('../constants/permissions');
const schemas = require('../schemas/procedure.schemas');

router.get('/procedures', requirePermission(PERM.PROCEDURES_READ), validate(schemas.list), controller.list);
router.post('/procedures', requirePermission(PERM.PROCEDURES_WRITE), validate(schemas.create), controller.create);
router.patch('/procedures/:id', requirePermission(PERM.PROCEDURES_WRITE), validate(schemas.update), controller.update);

module.exports = router;
