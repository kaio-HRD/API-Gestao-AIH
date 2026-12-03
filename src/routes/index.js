const router = require('express').Router();

// Cada arquivo declara seus caminhos completos (ex.: /patients/:patientId/exams).
router.use(require('./health.routes'));
router.use(require('./dashboard.routes'));
router.use(require('./patients.routes'));
router.use(require('./aihs.routes'));
router.use(require('./checklists.routes'));
router.use(require('./exams.routes'));
router.use(require('./consultations.routes'));
router.use(require('./contacts.routes'));
router.use(require('./lookups.routes'));

module.exports = router;
