const router = require('express').Router();
const { authenticate, requirePasswordChanged } = require('../middlewares/auth');
const auth = require('./auth.routes');

// Cada arquivo declara seus caminhos completos (ex.: /patients/:patientId/exams).

// 1) Públicas (sem token)
router.use(require('./health.routes'));
router.use(auth.publicRouter);

// 2) Exigem login (token Bearer)
router.use(authenticate);
router.use(auth.router); // /auth/me e /auth/change-password: valem mesmo com senha provisória

// 3) Exigem login e senha já trocada; cada rota confere a sua permissão (requirePermission)
router.use(requirePasswordChanged);
router.use(require('./dashboard.routes'));
router.use(require('./patients.routes'));
router.use(require('./aihs.routes'));
router.use(require('./checklists.routes'));
router.use(require('./exams.routes'));
router.use(require('./consultations.routes'));
router.use(require('./surgeries.routes'));
router.use(require('./contacts.routes'));
router.use(require('./lookups.routes'));
router.use(require('./procedures.routes'));
router.use(require('./schedulingItems.routes'));
router.use(require('./users.routes'));

module.exports = router;
