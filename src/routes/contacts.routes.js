const router = require('express').Router();
const controller = require('../controllers/contact.controller');
const validate = require('../middlewares/validate');
const { requirePermission } = require('../middlewares/auth');
const { PERM } = require('../constants/permissions');
const schemas = require('../schemas/contact.schemas');

router.get('/aihs/:aihId/contacts', requirePermission(PERM.CONTACTS_READ), validate(schemas.byAih), controller.list);
router.post('/aihs/:aihId/contacts', requirePermission(PERM.CONTACTS_WRITE), validate(schemas.create), controller.create);
router.get('/aihs/:aihId/contacts/limits', requirePermission(PERM.CONTACTS_READ), validate(schemas.byAih), controller.limits);
router.get('/contacts/:id', requirePermission(PERM.CONTACTS_READ), validate(schemas.byId), controller.getById);
router.patch('/contacts/:id', requirePermission(PERM.CONTACTS_WRITE), validate(schemas.update), controller.update);
router.delete('/contacts/:id', requirePermission(PERM.CONTACTS_WRITE), validate(schemas.byId), controller.remove);

module.exports = router;
