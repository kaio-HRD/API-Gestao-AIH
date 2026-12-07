/**
 * Perfis e permissões. Fonte da verdade no Postgres: db/migrations/005_auth_perfis_usuarios.sql (+ 019).
 * Este arquivo espelha a mesma matriz para o repositório em memória (dev/smoke test) e dá nome às constantes.
 * Se mudar a matriz na migration, mude aqui também.
 */

const ROLE = Object.freeze({
  TI: 'TI',
  ACESSO_TOTAL: 'ACESSO_TOTAL',
  AUDITOR_MASTER: 'AUDITOR_MASTER',
  PITSTOP: 'PITSTOP',
  CALLCENTER: 'CALLCENTER',
  NIR: 'NIR',
  AUDITOR: 'AUDITOR',
});

const PERM = Object.freeze({
  DASHBOARD_READ: 'dashboard.read',
  PATIENTS_READ: 'patients.read',
  AIHS_READ: 'aihs.read',
  EXAMS_READ: 'exams.read',
  CONSULTATIONS_READ: 'consultations.read',
  CONTACTS_READ: 'contacts.read',
  CHECKLIST_READ: 'checklist.read',
  PROCEDURES_READ: 'procedures.read',
  SURGERIES_READ: 'surgeries.read',
  CHECKLIST_WRITE: 'checklist.write',
  CHECKLIST_RETURN: 'checklist.return',
  CONTACTS_WRITE: 'contacts.write',
  EXAMS_SCHEDULE: 'exams.schedule',
  EXAMS_WRITE: 'exams.write',
  CONSULTATIONS_WRITE: 'consultations.write',
  AIHS_CREATE: 'aihs.create',
  AIHS_STATUS: 'aihs.status',
  AIHS_DUPLICATE: 'aihs.duplicate',
  AIHS_AUDIT: 'aihs.audit',
  AIHS_REVERT: 'aihs.revert',
  AIHS_SYNC: 'aihs.sync',
  PROCEDURES_WRITE: 'procedures.write',
  SURGERIES_WRITE: 'surgeries.write',
  USERS_MANAGE: 'users.manage',
  ROLES_MANAGE: 'roles.manage',
});

const PERMISSION_DESCRIPTIONS = Object.freeze({
  [PERM.DASHBOARD_READ]: 'Ver o dashboard',
  [PERM.PATIENTS_READ]: 'Consultar pacientes',
  [PERM.AIHS_READ]: 'Consultar AIHs',
  [PERM.EXAMS_READ]: 'Consultar exames',
  [PERM.CONSULTATIONS_READ]: 'Consultar consultas',
  [PERM.CONTACTS_READ]: 'Consultar contatos (call center)',
  [PERM.CHECKLIST_READ]: 'Consultar o checklist do pit stop',
  [PERM.PROCEDURES_READ]: 'Consultar procedimentos (SIGTAP) e se são de alto custo',
  [PERM.SURGERIES_READ]: 'Consultar cirurgias (agendamento)',
  [PERM.CHECKLIST_WRITE]: 'PIT STOP: preencher o checklist (move a AIH para PIT STOP/NIR)',
  [PERM.CHECKLIST_RETURN]: 'NIR: devolver o checklist ao PIT STOP indicando os itens incorretos',
  [PERM.CONTACTS_WRITE]: 'CALL CENTER: registrar, corrigir e remover contatos',
  [PERM.EXAMS_SCHEDULE]: 'CALL CENTER: agendar exame (data de agendamento e "AGENDADO"), sem editar o resto do exame',
  [PERM.EXAMS_WRITE]: 'NIR: criar, editar e remover exames',
  [PERM.CONSULTATIONS_WRITE]: 'NIR: criar, editar e remover consultas',
  [PERM.AIHS_CREATE]: 'NIR: cadastrar AIH',
  [PERM.AIHS_STATUS]: 'NIR: mudar o status manual da AIH',
  [PERM.AIHS_DUPLICATE]: 'NIR: marcar AIH como duplicada',
  [PERM.AIHS_AUDIT]: 'AUDITOR: passar a AIH de "Novo sem tratativa" direto para "Cirurgia executada" (revisão das AIHs dos hospitais)',
  [PERM.AIHS_REVERT]: 'AUDITOR MASTER: reverter AIH encerrada ("Cirurgia executada", "Cirurgia cancelada" ou "AIH cancelada") para o status anterior',
  [PERM.AIHS_SYNC]: 'Sincronizar AIHs com o Oracle',
  [PERM.PROCEDURES_WRITE]: 'Cadastrar procedimentos e marcar/desmarcar alto custo',
  [PERM.SURGERIES_WRITE]: 'NIR: registrar, agendar, remarcar, cancelar e concluir cirurgias',
  [PERM.USERS_MANAGE]: 'Criar, editar, inativar usuários e redefinir senhas (só de perfil com level <= ao seu)',
  [PERM.ROLES_MANAGE]: 'Editar perfis e as permissões de cada perfil',
});

const ALL = Object.values(PERM);
const READS = ALL.filter((c) => c.endsWith('.read'));

const ROLES = Object.freeze([
  { code: ROLE.TI, name: 'TI', description: 'Acesso total, inclusive usuários, perfis e permissões', level: 100, isSystem: true },
  { code: ROLE.ACESSO_TOTAL, name: 'Acesso total', description: 'Acesso total às rotinas e a usuários, exceto TI e a edição de permissões', level: 90, isSystem: true },
  { code: ROLE.AUDITOR_MASTER, name: 'Auditor Master', description: 'Auditoria com permissão para reverter status finais (cirurgia executada/cancelada ou AIH cancelada) para o status anterior', level: 20, isSystem: true },
  { code: ROLE.PITSTOP, name: 'PIT STOP', description: 'Altera só o pit stop (checklist); consulta as demais etapas', level: 10, isSystem: true },
  { code: ROLE.CALLCENTER, name: 'Call center', description: 'Altera só o call center (contatos) e agenda exames; consulta as demais', level: 10, isSystem: true },
  { code: ROLE.NIR, name: 'NIR', description: 'Altera só a parte do NIR (exames, consultas e status da AIH); consulta as demais', level: 10, isSystem: true },
  { code: ROLE.AUDITOR, name: 'Auditor', description: 'Revisa as AIHs dos hospitais: só muda "Novo sem tratativa" direto para "Cirurgia executada"; consulta as demais', level: 10, isSystem: true },
]);

/** perfil -> permissões (mesma matriz das migrations 005..019). */
const ROLE_PERMISSIONS = Object.freeze({
  [ROLE.TI]: ALL,
  [ROLE.ACESSO_TOTAL]: ALL.filter((c) => c !== PERM.ROLES_MANAGE),
  [ROLE.AUDITOR_MASTER]: [...READS, PERM.AIHS_AUDIT, PERM.AIHS_REVERT],
  [ROLE.PITSTOP]: [...READS, PERM.CHECKLIST_WRITE],
  [ROLE.CALLCENTER]: [...READS, PERM.CONTACTS_WRITE, PERM.EXAMS_SCHEDULE],
  [ROLE.NIR]: [...READS, PERM.EXAMS_WRITE, PERM.CONSULTATIONS_WRITE, PERM.AIHS_CREATE, PERM.AIHS_STATUS, PERM.AIHS_DUPLICATE, PERM.SURGERIES_WRITE, PERM.CHECKLIST_RETURN],
  [ROLE.AUDITOR]: [...READS, PERM.AIHS_AUDIT],
});

module.exports = { ROLE, PERM, PERMISSION_DESCRIPTIONS, ROLES, ROLE_PERMISSIONS };