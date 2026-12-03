const router = require('express').Router();
const controller = require('../controllers/consultation.controller');
const validate = require('../middlewares/validate');
const schemas = require('../schemas/consultation.schemas');

router.get('/aihs/:aihId/consultations', validate(schemas.list), controller.list);
router.post('/aihs/:aihId/consultations', validate(schemas.create), controller.create);
router.get('/consultations/:id', validate(schemas.byId), controller.getById);
router.patch('/consultations/:id', validate(schemas.update), controller.update);
router.delete('/consultations/:id', validate(schemas.byId), controller.remove);

module.exports = router;
