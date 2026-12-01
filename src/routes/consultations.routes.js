const router = require('express').Router();
const controller = require('../controllers/consultation.controller');
const validate = require('../middlewares/validate');
const schemas = require('../schemas/consultation.schemas');

router.get('/patients/:patientId/consultations', validate(schemas.list), controller.list);
router.post('/patients/:patientId/consultations', validate(schemas.create), controller.create);
router.patch('/consultations/:id', validate(schemas.update), controller.update);

module.exports = router;
