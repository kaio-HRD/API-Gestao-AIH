const router = require('express').Router();
const controller = require('../controllers/aih.controller');
const validate = require('../middlewares/validate');
const schemas = require('../schemas/aih.schemas');

router.get('/aihs', validate(schemas.list), controller.list);
router.post('/aihs', validate(schemas.create), controller.create);
router.post('/aihs/sync', validate(schemas.sync), controller.sync);
router.get('/aihs/:id', validate(schemas.byId), controller.getById);
router.patch('/aihs/:id/status', validate(schemas.updateStatus), controller.updateStatus);
router.post('/aihs/:id/duplicate', validate(schemas.byId), controller.markDuplicate);

module.exports = router;
