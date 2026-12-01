const router = require('express').Router();
const controller = require('../controllers/contact.controller');
const validate = require('../middlewares/validate');
const schemas = require('../schemas/contact.schemas');

router.get('/patients/:patientId/contacts', validate(schemas.byPatient), controller.list);
router.post('/patients/:patientId/contacts', validate(schemas.create), controller.create);
router.get('/patients/:patientId/contacts/limits', validate(schemas.byPatient), controller.limits);

module.exports = router;
