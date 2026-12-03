const router = require('express').Router();
const controller = require('../controllers/user.controller');
const validate = require('../middlewares/validate');
const { requirePermission } = require('../middlewares/auth');
const { PERM } = require('../constants/permissions');
const schemas = require('../schemas/user.schemas');

const manageUsers = requirePermission(PERM.USERS_MANAGE);
const manageRoles = requirePermission(PERM.ROLES_MANAGE);

router.get('/users', manageUsers, validate(schemas.list), controller.list);
router.post('/users', manageUsers, validate(schemas.create), controller.create);
router.get('/users/:id', manageUsers, validate(schemas.byId), controller.getById);
router.patch('/users/:id', manageUsers, validate(schemas.update), controller.update);
router.post('/users/:id/reset-password', manageUsers, validate(schemas.resetPassword), controller.resetPassword);

router.get('/roles', requirePermission(PERM.USERS_MANAGE, PERM.ROLES_MANAGE), controller.listRoles);
router.get('/permissions', manageRoles, controller.listPermissions);
router.put('/roles/:id/permissions', manageRoles, validate(schemas.setRolePermissions), controller.setRolePermissions);

module.exports = router;
