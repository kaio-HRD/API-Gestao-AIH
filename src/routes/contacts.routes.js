const router = require('express').Router();
const controller = require('../controllers/contact.controller');
const validate = require('../middlewares/validate');
const schemas = require('../schemas/contact.schemas');

router.get('/aihs/:aihId/contacts', validate(schemas.byAih), controller.list);
router.post('/aihs/:aihId/contacts', validate(schemas.create), controller.create);
router.get('/aihs/:aihId/contacts/limits', validate(schemas.byAih), controller.limits);
router.get('/contacts/:id', validate(schemas.byId), controller.getById);
router.patch('/contacts/:id', validate(schemas.update), controller.update);
router.delete('/contacts/:id', validate(schemas.byId), controller.remove);

module.exports = router;
