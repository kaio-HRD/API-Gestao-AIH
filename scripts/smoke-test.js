// Teste de fumaça: sobe a app em porta aleatória e exercita as regras principais.
// Uso: npm run smoke
process.env.NODE_ENV = 'test';
process.env.REPOSITORY = process.env.SMOKE_REPOSITORY || 'memory'
process.env.AIH_SYNC_SOURCE = 'mock'; // sync de itens de agendamento sem Oracle

const assert = require('node:assert/strict');
const http = require('node:http');
const app = require('../src/app');


const server = http.createServer(app).listen(0);
const base = `http://127.0.0.1:${server.address().port}/api/`;

// Usuários de teste (um por perfil). Em memória já existem (src/repositories/memory/authStore.js);
// no Postgres o smoke test os cria/redefine (senha comum) antes de rodar.
const TEST_PASSWORD = 'Senha@123';
const TEST_USERS = { ti: 'ti', total: 'total', pitstop: 'pitstop', callcenter: 'callcenter', nir: 'nir', auditor: 'auditor' };
const auth = {}; // nome -> { headers, user }

async function rawCall(method, path, body, headers = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

// Sem cabeçalho informado, chama como TI (acesso total). Para outro perfil: call(m, p, body, as('nir')).
const call = (method, path, body, headers) => rawCall(method, path, body, headers ?? as('ti'));
const as = (name) => auth[name].headers;
const bearer = (token) => ({ authorization: `Bearer ${token}` });

async function setupUsers() {
  if (process.env.REPOSITORY === 'postgres') {
    const { userRepository, roleRepository } = require('../src/repositories');
    const { hashPassword } = require('../src/services/auth.service');
    const roles = await roleRepository.findAll();
    const codes = { ti: 'TI', total: 'ACESSO_TOTAL', pitstop: 'PITSTOP', callcenter: 'CALLCENTER', nir: 'NIR', auditor: 'AUDITOR' };
    for (const [username, code] of Object.entries(codes)) {
      let u = await userRepository.findAuthByUsername(username);
      if (!u) u = await userRepository.create({ name: `Teste ${code}`, username, passwordHash: await hashPassword(TEST_PASSWORD), roleId: roles.find((r) => r.code === code).id });
      await userRepository.update(u.id, { active: true, roleId: roles.find((r) => r.code === code).id });
      await userRepository.setPassword(u.id, await hashPassword(TEST_PASSWORD), false);
    }
  }
  for (const username of Object.values(TEST_USERS)) {
    const r = await rawCall('POST', '/auth/login', { username, password: TEST_PASSWORD }, {});
    assert.equal(r.status, 200, `login de ${username} falhou: ${JSON.stringify(r.body)}`);
    auth[username] = { headers: bearer(r.body.data.token), user: r.body.data.user };
  }
}

const ALL_OK = { requiredField: true, field22: true, opme: true, personalDocument: true };
const NONE_OK = { requiredField: false, field22: false, opme: false, personalDocument: false };
const CHECKLIST = {
  requiredField: true, field22: true, opme: false, personalDocument: true, generalObsPitStop: 'Sem OPME',
};

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('health', async () => {
  const r = await call('GET', '/health');
  assert.equal(r.status, 200);
  assert.equal(r.body.data.status, 'ok');
});

test('dashboard aih-status', async () => {
  const r = await call('GET', '/dashboard/aih-status');
  assert.deepEqual(r.body.data, {
    novas: 2,
    emTratativaPitStop: 0,
    emTratativaNir: 2,
    emTratativas: 2,
    prontasEnvio: 1,
    enviadasAguardandoRegulacao: 1,
    aguardandoAgendamento: 1,
    agendadas: 0,
    cirurgiasExecutadas: 0,
    cirurgiasCanceladas: 0,
    reguladasCore: 2,
  });
});

test('dashboard pending-exams ignora urgência e AIH cancelada/duplicada', async () => {
  const r = await call('GET', '/dashboard/pending-exams');
  // Pendentes de pacientes com AIH aberta: Maria (US=Imagem), José (RX=Imagem), Carlos (Audiometria=Outros)
  assert.deepEqual(r.body.data, { imagem: 2, laboratorial: 0, outros: 1, total: 3 });
});

test('dashboard pending-consultations: só pendentes de AIH aberta, por especialidade', async () => {
  const r = await call('GET', '/dashboard/pending-consultations');
  assert.equal(r.status, 200);
  // Pendentes de AIH aberta: Anestesiologia (AIH ...001) e Cardiologia (AIH ...002). As demais estão concluídas/Agendado.
  assert.deepEqual(r.body.data, {
    total: 2,
    porEspecialidade: [
      { especialidade: 'Anestesiologia', total: 1 },
      { especialidade: 'Cardiologia', total: 1 },
    ],
  });
  // perfis só de leitura também enxergam o dashboard; sem token é 401
  assert.equal((await call('GET', '/dashboard/pending-consultations', undefined, as('callcenter'))).status, 200);
  assert.equal((await rawCall('GET', '/dashboard/pending-consultations', undefined, {})).status, 401);
});

test('GET /aihs com paginação, filtro e possibleDuplicate', async () => {
  const r = await call('GET', '/aihs?pageSize=2&page=1&sort=createdAt:desc');
  assert.equal(r.body.data.length, 2);
  assert.equal(r.body.meta.total, 9);
  const all = await call('GET', '/aihs?pageSize=100');
  const dups = all.body.data.filter((a) => a.possibleDuplicate).map((a) => a.id).sort();
  assert.deepEqual(dups, ['35260000001', '35260000007']);
  const f = await call('GET', '/aihs?search=colecistectomia&status=Novo%20sem%20tratativa');
  assert.equal(f.body.data.length, 2);
  const byDate = await call('GET', '/aihs?createdFrom=2026-11-18&createdTo=2026-11-18');
  assert.deepEqual(byDate.body.data.map((a) => a.id), ['35260000006']);
});

test('pageSize acima de 100 é limitado', async () => {
  const r = await call('GET', '/aihs?pageSize=500');
  assert.equal(r.body.meta.pageSize, 100);
});

test('GET /aihs: highCost (alto custo) vem da tabela procedures_hight_cost', async () => {
  const hi = await call('GET', '/aihs?highCost=true&pageSize=100');
  assert.deepEqual(hi.body.data.map((a) => a.id).sort(), ['35260000003', '35260000006']);
  assert.ok(hi.body.data.every((a) => a.highCost === true));
  const lo = await call('GET', '/aihs?highCost=false&pageSize=100');
  assert.equal(lo.body.meta.total, 7);
  assert.ok(lo.body.data.every((a) => a.highCost === false));
  assert.equal((await call('GET', '/aihs?highCost=talvez')).status, 422);
  assert.equal((await call('GET', '/aihs/35260000003')).body.data.highCost, true);
  assert.equal((await call('GET', '/aihs/35260000001')).body.data.highCost, false);
});

test('GET /aihs: ordenação (padrão createdAt desc, asc/desc, patient) e filtros', async () => {
  const first = async (q) => (await call('GET', `/aihs?${q}`)).body.data[0].id;
  assert.equal(await first('pageSize=100'), '35260000007'); // mais recente primeiro
  assert.equal(await first('sort=createdAt:asc'), '35260000009'); // mais antiga primeiro
  assert.equal(await first('sort=id:desc'), '35260000009');
  assert.equal(await first('sort=patient:desc'), '35260000006'); // Raimundo
  assert.equal(await first('sort=highCost:desc'), '35260000003'); // alto custo primeiro (desempate por id)
  const ids = async (q) => (await call('GET', `/aihs?${q}`)).body.data.map((a) => a.id).sort();
  assert.deepEqual(await ids('procedure=herniorrafia'), ['35260000002']);
  assert.deepEqual(await ids('specialty=cirurgia%20geral'), ['35260000001', '35260000002', '35260000007']);
  assert.deepEqual(await ids('search=jose'), ['35260000002']); // nome "José", sem acento
  assert.deepEqual(await ids('search=0407030026'), ['35260000001', '35260000007']); // código SIGTAP só com dígitos
});

test('POST /aihs não aceita mais "cost" (alto custo vem do procedimento)', async () => {
  const r = await call('POST', '/aihs', {
    id: '35260000099', patientId: 1, procedureCode: '04.07.03.002-6', specialty: 'Cirurgia Geral',
    doctor: 'Dr. Teste', requestedAt: '2026-11-30T10:00:00Z', origin: 'Ambulatorial', cost: 'Alto',
  });
  assert.equal(r.status, 422);
});

test('validação devolve 422 com details', async () => {
  const r = await call('GET', '/aihs?status=Qualquer');
  assert.equal(r.status, 422);
  assert.equal(r.body.error.code, 'VALIDATION_ERROR');
});

test('404 para paciente e rota inexistente', async () => {
  assert.equal((await call('GET', '/patients/999')).status, 404);
  assert.equal((await call('GET', '/nada')).body.error.code, 'ROUTE_NOT_FOUND');
});

test('GET /patients busca por nome (sem acento) e por CPF', async () => {
  assert.equal((await call('GET', '/patients?search=jose')).body.data[0].name, 'José Carlos Oliveira');
  assert.equal((await call('GET', '/patients?search=000.000.000-03')).body.data[0].id, 3);
});

test('GET /patients/:id e summary', async () => {
  const p = await call('GET', '/patients/1');
  assert.equal(p.body.data.cpf, '000.000.000-01');
  const s = await call('GET', '/patients/2/summary');
  assert.equal(s.body.data.counts.exams.pendentes, 1);
  assert.equal(s.body.data.counts.consultations.pendentes, 1);
  assert.equal(s.body.data.exams.pendentes[0].aihId, '35260000002'); // cada item traz a sua AIH
  // Maria tem duas AIHs: o resumo junta os itens das duas
  const maria = await call('GET', '/patients/1/summary');
  assert.equal(maria.body.data.counts.exams.pendentes, 1);
});

test('urgência é somente leitura (409) em AIH, exames, consultas e contatos', async () => {
  const code = 'AIH_URGENCIA_SOMENTE_LEITURA';
  let r = await call('PATCH', '/aihs/35260000006/status', { status: 'Pronto para envio' });
  assert.equal(r.status, 409); assert.equal(r.body.error.code, code);
  r = await call('POST', '/aihs/35260000006/duplicate');
  assert.equal(r.status, 409); assert.equal(r.body.error.code, code);
  r = await call('POST', '/aihs/35260000006/exams', { name: 'Teste' });
  assert.equal(r.status, 409); assert.equal(r.body.error.code, code);
  r = await call('POST', '/aihs/35260000006/consultations', { specialty: 'Cardiologia' });
  assert.equal(r.status, 409);
  r = await call('PATCH', '/exams/9', { status: 'Pendente' });
  assert.equal(r.status, 409);
  r = await call('DELETE', '/exams/9');
  assert.equal(r.status, 409);
  r = await call('POST', '/aihs/35260000006/contacts', { reason: 'Exames', outcome: 'Atendeu' });
  assert.equal(r.status, 409); assert.equal(r.body.error.code, code);
  r = await call('PUT', '/aihs/35260000006/checklist', CHECKLIST);
  assert.equal(r.status, 409); assert.equal(r.body.error.code, code);
});

test('"Resolvida (urgência)" não vale para ambulatorial (422)', async () => {
  const r = await call('PATCH', '/aihs/35260000001/status', { status: 'Resolvida (urgência)' });
  assert.equal(r.status, 422);
  assert.equal(r.body.error.code, 'STATUS_INVALIDO_PARA_ORIGEM');
});

test('POST /aihs: createdAt do servidor, possibleDuplicate e conflito de número', async () => {
  const body = {
    id: '35260000010', patientId: 3, procedureCode: '0407040100', specialty: 'Cirurgia Geral',
    doctor: 'Dr. Teste', requestedAt: '2026-11-30T10:00:00Z', origin: 'Ambulatorial',
  };
  let r = await call('POST', '/aihs', body);
  assert.equal(r.status, 201);
  assert.equal(r.body.data.status, 'Novo sem tratativa');
  assert.equal(r.body.data.procedure, 'Herniorrafia inguinal');
  assert.equal(r.body.data.procedureCode, '04.07.04.010-0');
  assert.ok(r.body.data.createdAt);
  assert.equal(r.body.meta.possibleDuplicate, false);

  r = await call('POST', '/aihs', { ...body, id: '35260000011' });
  assert.equal(r.status, 201);
  assert.equal(r.body.meta.possibleDuplicate, true);

  r = await call('POST', '/aihs', body);
  assert.equal(r.status, 409);
  assert.equal(r.body.error.code, 'AIH_JA_EXISTE');

  r = await call('POST', '/aihs', { ...body, id: '35260000012', origin: 'Urgência', createdAt: 'x' });
  assert.equal(r.status, 422); // campo desconhecido (strict)
  r = await call('POST', '/aihs', { ...body, id: '35260000012', origin: 'Urgência' });
  assert.equal(r.body.data.status, 'Resolvida (urgência)');
});

test('duplicate: fecha, é irreversível e não vale para cancelada', async () => {
  let r = await call('POST', '/aihs/35260000011/duplicate');
  assert.equal(r.status, 200);
  assert.equal(r.body.data.status, 'AIH duplicada');
  r = await call('POST', '/aihs/35260000011/duplicate');
  assert.equal(r.body.error.code, 'AIH_JA_DUPLICADA');
  r = await call('PATCH', '/aihs/35260000011/status', { status: 'Pronto para envio' });
  assert.equal(r.body.error.code, 'AIH_DUPLICADA_IRREVERSIVEL');
  r = await call('POST', '/aihs/35260000009/duplicate');
  assert.equal(r.body.error.code, 'AIH_CANCELADA_NAO_DUPLICAVEL');
  r = await call('PATCH', '/aihs/35260000001/status', { status: 'AIH duplicada' });
  assert.equal(r.status, 422);
});

test('transição automática para "Pronto para envio" após concluir pendências', async () => {
  // Carlos (7): único exame pendente; consulta já concluída
  let r = await call('PATCH', '/exams/10', { status: 'Concluído' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.meta.aihsPromovidas, [{ aihId: '35260000008', from: 'Em tratativa pelo NIR', to: 'Pronto para envio' }]);
  assert.equal((await call('GET', '/aihs/35260000008')).body.data.status, 'Pronto para envio');

  // José (2): exame + consulta pendentes -> só promove quando os dois acabarem
  r = await call('PATCH', '/exams/3', { status: 'Concluído' });
  assert.deepEqual(r.body.meta.aihsPromovidas, []);
  r = await call('PATCH', '/consultations/2', { status: 'Concluída', scheduledAt: '2026-12-03' });
  assert.equal(r.body.meta.aihsPromovidas.length, 1);
  assert.equal((await call('GET', '/aihs/35260000002')).body.data.status, 'Pronto para envio');
});

test('excluir o último pendente também promove a AIH (e só a AIH do item)', async () => {
  // Maria (1) tem duas AIHs; os itens pendentes estão na 35260000001 (exame 1 e consulta 1)
  // setup: checklist todo OK leva a AIH 1 de "Novo sem tratativa" direto a "Em tratativa pelo NIR" (passa pelo PIT STOP)
  let r = await call('PUT', '/aihs/35260000001/checklist', ALL_OK);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.meta.aihStatusAlterado, { aihId: '35260000001', from: 'Novo sem tratativa', to: 'Em tratativa pelo NIR' });

  r = await call('DELETE', '/exams/1');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.meta.aihsPromovidas, []); // ainda há a consulta pendente

  r = await call('DELETE', '/consultations/1');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.meta.aihsPromovidas, [{ aihId: '35260000001', from: 'Em tratativa pelo NIR', to: 'Pronto para envio' }]);
  assert.equal((await call('GET', '/aihs/35260000001')).body.data.status, 'Pronto para envio');
  // a outra AIH da Maria não foi tocada
  assert.equal((await call('GET', '/aihs/35260000007')).body.data.status, 'Novo sem tratativa');
});

test('checklist (pit-stop): GET 404 antes, PUT cria e substitui, validação e urgência', async () => {
  let r = await call('GET', '/aihs/35260000002/checklist');
  assert.equal(r.status, 404);

  r = await call('PUT', '/aihs/35260000002/checklist', CHECKLIST);
  assert.equal(r.status, 200);
  assert.deepEqual(
    [r.body.data.aihId, r.body.data.requiredField, r.body.data.opme, r.body.data.generalObsPitStop, r.body.data.generalObsNir],
    ['35260000002', true, false, 'Sem OPME', ''],
  );
  const id = r.body.data.id;

  r = await call('PUT', '/aihs/35260000002/checklist', { ...CHECKLIST, opme: true, generalObsPitStop: 'Prótese anexada' });
  assert.equal(r.body.data.id, id); // substitui o mesmo registro (um por AIH)
  r = await call('GET', '/aihs/35260000002/checklist');
  assert.deepEqual([r.body.data.opme, r.body.data.generalObsPitStop], [true, 'Prótese anexada']);

  // seed: a AIH 35260000003 já tem checklist
  assert.equal((await call('GET', '/aihs/35260000003/checklist')).body.data.personalDocument, false);

  assert.equal((await call('PUT', '/aihs/35260000002/checklist', { requiredField: true })).status, 422); // faltam itens
  assert.equal((await call('PUT', '/aihs/35260000002/checklist', { ...CHECKLIST, extra: 1 })).status, 422); // strict
  assert.equal((await call('PUT', '/aihs/35260000002/checklist', { ...CHECKLIST, generalObsPitStop: 'x'.repeat(256) })).status, 422);
  assert.equal((await call('GET', '/aihs/99999999999/checklist')).status, 404);
});

test('contatos: registram o responsável (usuário logado)', async () => {
  const me = { id: String(auth.callcenter.user.id), name: auth.callcenter.user.name };
  let r = await call('POST', '/aihs/35260000003/contacts', { reason: 'Exames', outcome: 'Atendeu' }, as('callcenter'));
  assert.equal(r.status, 201);
  assert.deepEqual(r.body.data.operator, me);
  const id = r.body.data.id;
  assert.deepEqual((await call('GET', `/contacts/${id}`)).body.data.operator, me);
  assert.deepEqual((await call('GET', '/aihs/35260000003/contacts')).body.data[0].operator, me);

  // corrigir o resultado (por outro usuário) não troca o responsável
  r = await call('PATCH', `/contacts/${id}`, { notes: 'corrigido' }, as('total'));
  assert.deepEqual(r.body.data.operator, me);

  // o responsável não vem do corpo
  r = await call('POST', '/aihs/35260000003/contacts', { reason: 'Exames', outcome: 'Atendeu', operator: { id: 'x' } });
  assert.equal(r.status, 422);

  // cabeçalhos X-User-Id não valem mais: o responsável é o do token
  r = await call('POST', '/aihs/35260000003/contacts', { reason: 'Exames', outcome: 'Atendeu' }, { ...as('ti'), 'x-user-id': 'falso' });
  assert.equal(r.body.data.operator.id, String(auth.ti.user.id));

  // registros antigos (seed) não têm responsável
  assert.equal((await call('GET', '/contacts/1')).body.data.operator, null);
});

test('contatos: requisições simultâneas não passam do limite', async () => {
  // AIH 35260000005 (Luciana): 0 tentativas de "Cirurgia" (limite 3). 8 requisições ao mesmo tempo.
  const rs = await Promise.all(Array.from({ length: 8 }, () =>
    call('POST', '/aihs/35260000005/contacts', { reason: 'Cirurgia', outcome: 'Não compareceu' })));
  assert.equal(rs.filter((r) => r.status === 201).length, 3);
  assert.equal(rs.filter((r) => r.status === 409).length, 5);
  const lim = (await call('GET', '/aihs/35260000005/contacts/limits')).body.data.limits.find((l) => l.reason === 'Cirurgia');
  assert.equal(lim.used, 3);
});

test('exames: criar, filtrar, validar e remover', async () => {
  // A AIH 1 chega aqui em "Pronto para envio" (testes anteriores apagaram os itens pendentes).
  // Por isso criar um exame pendente a rebaixa, e remover o último pendente a promove de novo.
  const REBAIXA = { aihId: '35260000001', from: 'Pronto para envio', to: 'Em tratativa pelo NIR' };
  const PROMOVE = { aihId: '35260000001', from: 'Em tratativa pelo NIR', to: 'Pronto para envio' };

  let r = await call('POST', '/aihs/35260000001/exams', { name: 'Raio-X', category: 'Imagem' });
  assert.equal(r.status, 201);
  assert.equal(r.body.data.status, 'Pendente');
  assert.equal(r.body.data.aihId, '35260000001');
  assert.equal(r.body.data.patientId, undefined); // exame pertence à AIH, não ao paciente
  assert.deepEqual(r.body.meta, { aihStatusAlterado: REBAIXA, aihsPromovidas: [] });
  const id = r.body.data.id;

  r = await call('GET', '/aihs/35260000001/exams?category=Imagem&status=Pendente');
  assert.ok(r.body.data.some((e) => e.id === id));
  // a outra AIH da Maria (35260000007) não enxerga os exames da 35260000001
  assert.equal((await call('GET', '/aihs/35260000007/exams')).body.data.length, 0);
  assert.equal((await call('GET', '/aihs/99999999999/exams')).status, 404);
  assert.equal((await call('PATCH', `/exams/${id}`, {})).status, 422);

  r = await call('DELETE', `/exams/${id}`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, {
    data: null,
    meta: { aihStatusAlterado: PROMOVE, aihsPromovidas: [PROMOVE] },
  });
  assert.equal((await call('GET', '/aihs/35260000001')).body.data.status, 'Pronto para envio');
  assert.equal((await call('DELETE', `/exams/${id}`)).status, 404);
});

test('contatos: limites e 409 LIMITE_TENTATIVAS (por AIH, sem cancelar a AIH)', async () => {
  let r = await call('GET', '/aihs/35260000009/contacts/limits');
  const cir = r.body.data.limits.find((l) => l.reason === 'Cirurgia');
  assert.deepEqual([cir.used, cir.limit, cir.reached], [3, 3, true]);
  assert.equal(r.body.data.aihId, '35260000009');

  r = await call('POST', '/aihs/35260000009/contacts', { reason: 'Cirurgia', outcome: 'Não compareceu' });
  assert.equal(r.status, 409);
  assert.equal(r.body.error.code, 'LIMITE_TENTATIVAS');
  assert.equal(r.body.error.details.canCancelAih, true);
  assert.equal(r.body.error.details.aihId, '35260000009');
  assert.equal((await call('GET', '/aihs/35260000009')).body.data.status, 'AIH cancelada');

  // Exames: 5 tentativas na AIH 35260000001 (já tem 2)
  for (let i = 0; i < 3; i += 1) {
    r = await call('POST', '/aihs/35260000001/contacts', { reason: 'Exames', outcome: 'Não atendeu' });
    assert.equal(r.status, 201);
  }
  assert.equal(r.body.meta.attempts.reached, true);
  r = await call('POST', '/aihs/35260000001/contacts', { reason: 'Exames', outcome: 'Atendeu' });
  assert.equal(r.status, 409);

  // O limite é por AIH: a outra AIH da Maria (35260000007) tem as suas 5 tentativas livres
  r = await call('POST', '/aihs/35260000007/contacts', { reason: 'Exames', outcome: 'Atendeu' });
  assert.equal(r.status, 201);
  assert.deepEqual([r.body.meta.attempts.used, r.body.meta.attempts.remaining], [1, 4]);
  const other = (await call('GET', '/aihs/35260000007/contacts/limits')).body.data.limits.find((l) => l.reason === 'Exames');
  assert.equal(other.used, 1);

  // aihId não vem mais no corpo (está na rota); AIH inexistente = 404
  r = await call('POST', '/aihs/35260000001/contacts', { reason: 'Consulta', outcome: 'Atendeu', aihId: '35260000007' });
  assert.equal(r.status, 422);
  assert.equal((await call('POST', '/aihs/99999999999/contacts', { reason: 'Consulta', outcome: 'Atendeu' })).status, 404);
  assert.equal((await call('GET', '/aihs/99999999999/contacts')).status, 404);
  assert.equal((await call('GET', '/aihs/99999999999/contacts/limits')).status, 404);
});

test('consultas: criar e listar', async () => {
  let r = await call('POST', '/aihs/35260000004/consultations', { specialty: 'Anestesiologia' });
  assert.equal(r.status, 201);
  assert.equal(r.body.data.aihId, '35260000004');
  r = await call('GET', '/aihs/35260000004/consultations');
  assert.equal(r.body.data.length, 2);
});

test('exames: GET /exams/:id', async () => {
  let r = await call('GET', '/exams/2');
  assert.equal(r.status, 200);
  assert.equal(r.body.data.id, 2);
  assert.equal(r.body.data.aihId, '35260000001');
  assert.equal((await call('GET', '/exams/999999')).status, 404);
  assert.equal((await call('GET', '/exams/abc')).status, 422);
});

test('consultas: GET e DELETE /consultations/:id', async () => {
  let r = await call('POST', '/aihs/35260000005/consultations', { specialty: 'Cardiologia' });
  assert.equal(r.status, 201);
  const id = r.body.data.id;
  assert.equal((await call('GET', `/consultations/${id}`)).body.data.specialty, 'Cardiologia');
  r = await call('DELETE', `/consultations/${id}`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.meta.aihsPromovidas, []);
  assert.equal((await call('GET', `/consultations/${id}`)).status, 404);
  assert.equal((await call('DELETE', `/consultations/${id}`)).status, 404);
});

test('contatos: GET, PATCH e DELETE /contacts/:id (remover libera tentativa)', async () => {
  const used = async () => (await call('GET', '/aihs/35260000004/contacts/limits')).body.data.limits.find((l) => l.reason === 'Consulta').used;
  const before = await used();

  let r = await call('POST', '/aihs/35260000004/contacts', { reason: 'Consulta', outcome: 'Não atendeu', notes: 'Caixa postal' });
  assert.equal(r.status, 201);
  const id = r.body.data.id;
  assert.equal(await used(), before + 1);
  assert.equal((await call('GET', `/contacts/${id}`)).body.data.notes, 'Caixa postal');

  r = await call('PATCH', `/contacts/${id}`, { outcome: 'Agendado', notes: 'Retornou a ligação' });
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.data.outcome, r.body.data.notes, r.body.data.reason], ['Agendado', 'Retornou a ligação', 'Consulta']);
  assert.equal(r.body.meta.attempts.used, before + 1);

  assert.equal((await call('PATCH', `/contacts/${id}`, {})).status, 422);                          // nada para atualizar
  assert.equal((await call('PATCH', `/contacts/${id}`, { reason: 'Cirurgia' })).status, 422);       // motivo é imutável
  assert.equal((await call('PATCH', `/contacts/${id}`, { outcome: 'Inexistente' })).status, 422);

  assert.equal((await call('DELETE', `/contacts/${id}`)).status, 204);
  assert.equal(await used(), before);
  assert.equal((await call('GET', `/contacts/${id}`)).status, 404);
  assert.equal((await call('PATCH', `/contacts/${id}`, { notes: 'x' })).status, 404);
  assert.equal((await call('DELETE', `/contacts/${id}`)).status, 404);
});

test('pit stop: ao marcar um item vai para PIT STOP; com todos marcados vai para NIR (vazia), nunca para "Pronto para envio"', async () => {
  const aih = '35260000007'; // Maria, "Novo sem tratativa", sem exames nem consultas
  const status = async () => (await call('GET', `/aihs/${aih}`)).body.data.status;
  assert.equal(await status(), 'Novo sem tratativa');

  // nenhum item marcado: o status não muda
  let r = await call('PUT', `/aihs/${aih}/checklist`, NONE_OK);
  assert.equal(r.status, 200);
  assert.equal(r.body.meta.aihStatusAlterado, null);
  assert.equal(await status(), 'Novo sem tratativa');

  // ao menos um item marcado: Em tratativa pelo PIT STOP
  r = await call('PUT', `/aihs/${aih}/checklist`, CHECKLIST);
  assert.deepEqual(r.body.meta.aihStatusAlterado, { aihId: aih, from: 'Novo sem tratativa', to: 'Em tratativa pelo PIT STOP' });
  assert.equal(await status(), 'Em tratativa pelo PIT STOP');

  // todos marcados: Em tratativa pelo NIR, ainda sem exames e consultas
  r = await call('PUT', `/aihs/${aih}/checklist`, { ...CHECKLIST, opme: true });
  assert.deepEqual(r.body.meta.aihStatusAlterado, { aihId: aih, from: 'Em tratativa pelo PIT STOP', to: 'Em tratativa pelo NIR' });
  assert.equal(await status(), 'Em tratativa pelo NIR');
  assert.equal((await call('GET', `/aihs/${aih}/exams`)).body.data.length, 0);
  assert.equal((await call('GET', `/aihs/${aih}/consultations`)).body.data.length, 0);

  // repetir o PUT não muda nada; desmarcar itens depois não rebaixa o status
  r = await call('PUT', `/aihs/${aih}/checklist`, { ...CHECKLIST, opme: true });
  assert.equal(r.body.meta.aihStatusAlterado, null);
  r = await call('PUT', `/aihs/${aih}/checklist`, NONE_OK);
  assert.equal(r.body.meta.aihStatusAlterado, null);
  assert.equal(await status(), 'Em tratativa pelo NIR');
});

test('AIH vazia não é promovida: só com ao menos um item e nenhum pendente', async () => {
  const aih = '35260000007'; // "Em tratativa pelo NIR" e vazia (teste anterior)
  const status = async () => (await call('GET', `/aihs/${aih}`)).body.data.status;

  // criar e apagar o único exame deixa a AIH vazia: continua em tratativa
  let r = await call('POST', `/aihs/${aih}/exams`, { name: 'Hemograma', category: 'Laboratorial' });
  assert.equal(r.status, 201);
  const examId = r.body.data.id;
  r = await call('DELETE', `/exams/${examId}`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.meta.aihsPromovidas, []);
  assert.equal(await status(), 'Em tratativa pelo NIR');

  // com um item e nenhum pendente: promove
  r = await call('POST', `/aihs/${aih}/exams`, { name: 'Hemograma', category: 'Laboratorial' });
  const id = r.body.data.id;
  r = await call('PATCH', `/exams/${id}`, { status: 'Concluído', scheduledAt: '2026-12-01T09:30:00Z' });
  assert.deepEqual(r.body.meta.aihsPromovidas, [{ aihId: aih, from: 'Em tratativa pelo NIR', to: 'Pronto para envio' }]);
  assert.equal(await status(), 'Pronto para envio');
});

test('exames e consultas: dueDate saiu; scheduledAt é opcional ao criar e obrigatório fora de "Pendente"', async () => {
  const aih = '35260000004';
  // dueDate não existe mais (schema strict)
  let r = await call('POST', `/aihs/${aih}/exams`, { name: 'X', dueDate: '2026-12-10' });
  assert.equal(r.status, 422);

  // criar sem data: ok (Pendente)
  r = await call('POST', `/aihs/${aih}/exams`, { name: 'Tomografia', category: 'Imagem' });
  assert.equal(r.status, 201);
  assert.equal(r.body.data.scheduledAt, null);
  const id = r.body.data.id;

  // criar já fora de Pendente sem data: 422
  r = await call('POST', `/aihs/${aih}/exams`, { name: 'Y', status: 'Concluído' });
  assert.equal(r.status, 422); assert.equal(r.body.error.code, 'AGENDAMENTO_OBRIGATORIO');

  // sair de Pendente sem data: 422; com data: ok; depois não dá para apagar a data
  r = await call('PATCH', `/exams/${id}`, { status: 'Agendado' });
  assert.equal(r.status, 422); assert.equal(r.body.error.code, 'AGENDAMENTO_OBRIGATORIO');
  r = await call('PATCH', `/exams/${id}`, { status: 'Agendado', scheduledAt: '2026-12-15T08:00:00-03:00' });
  assert.equal(r.status, 200); assert.equal(r.body.data.scheduledAt, '2026-12-15T11:00:00.000Z'); // normalizado para UTC
  assert.equal((await call('PATCH', `/exams/${id}`, { scheduledAt: '2026-12-15' })).status, 422); // exame exige data e hora
  r = await call('PATCH', `/exams/${id}`, { status: 'Concluído' }); // usa a data já gravada
  assert.equal(r.status, 200);
  r = await call('PATCH', `/exams/${id}`, { scheduledAt: null });
  assert.equal(r.status, 422);

  // consultas: mesma regra
  r = await call('POST', `/aihs/${aih}/consultations`, { specialty: 'Cardiologia' });
  assert.equal(r.status, 201); assert.equal(r.body.data.scheduledAt, null);
  const cid = r.body.data.id;
  r = await call('PATCH', `/consultations/${cid}`, { status: 'Concluída' });
  assert.equal(r.status, 422); assert.equal(r.body.error.code, 'AGENDAMENTO_OBRIGATORIO');
  r = await call('PATCH', `/consultations/${cid}`, { status: 'Concluída', scheduledAt: '2026-12-16' });
  assert.equal(r.status, 200);
});

test('observação: PATCH altera/limpa notes em exame e consulta', async () => {
  let r = await call('PATCH', '/exams/2', { notes: 'Laudo conferido' });
  assert.equal(r.status, 200); assert.equal(r.body.data.notes, 'Laudo conferido');
  r = await call('PATCH', '/exams/2', { notes: null });
  assert.equal(r.body.data.notes, null);
  r = await call('PATCH', '/consultations/2', { notes: 'Risco cirúrgico atualizado' });
  assert.equal(r.status, 200); assert.equal(r.body.data.notes, 'Risco cirúrgico atualizado');
});

test('"Pronto para envio" volta para "Em tratativa pelo NIR" quando entra item pendente', async () => {
  const aih = '35260000003'; // Pronto para envio, itens todos concluídos
  const status = async () => (await call('GET', `/aihs/${aih}`)).body.data.status;
  assert.equal(await status(), 'Pronto para envio');

  // item já concluído não rebaixa
  let r = await call('POST', `/aihs/${aih}/exams`, { name: 'Eco', status: 'Concluído', scheduledAt: '2026-12-01T09:30:00Z' });
  assert.equal(r.status, 201); assert.equal(r.body.meta.aihStatusAlterado, null);
  assert.equal(await status(), 'Pronto para envio');

  // exame pendente novo rebaixa
  r = await call('POST', `/aihs/${aih}/exams`, { name: 'Raio-X de coluna' });
  assert.equal(r.status, 201);
  assert.deepEqual(r.body.meta.aihStatusAlterado, { aihId: aih, from: 'Pronto para envio', to: 'Em tratativa pelo NIR' });
  assert.deepEqual(r.body.meta.aihsPromovidas, []);
  assert.equal(await status(), 'Em tratativa pelo NIR');
  const examId = r.body.data.id;

  // concluir o pendente promove de novo
  r = await call('PATCH', `/exams/${examId}`, { status: 'Concluído', scheduledAt: '2026-12-02T14:00:00Z' });
  assert.deepEqual(r.body.meta.aihsPromovidas, [{ aihId: aih, from: 'Em tratativa pelo NIR', to: 'Pronto para envio' }]);

  // consulta pendente nova também rebaixa; reabrir item concluído idem
  r = await call('POST', `/aihs/${aih}/consultations`, { specialty: 'Cardiologia' });
  assert.equal(r.body.meta.aihStatusAlterado.to, 'Em tratativa pelo NIR');
  await call('DELETE', `/consultations/${r.body.data.id}`);
  assert.equal(await status(), 'Pronto para envio');
  r = await call('PATCH', `/exams/${examId}`, { status: 'Pendente' });
  assert.equal(r.body.meta.aihStatusAlterado.to, 'Em tratativa pelo NIR');

  // restaura "Pronto para envio": o teste de fluxo manual parte desse estado
  r = await call('PATCH', `/exams/${examId}`, { status: 'Concluído' }); // scheduledAt já está gravado
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.meta.aihsPromovidas, [{ aihId: aih, from: 'Em tratativa pelo NIR', to: 'Pronto para envio' }]);
  assert.equal(await status(), 'Pronto para envio');
});

test('lookups e GET /patients/:id/aihs', async () => {
  const l = await call('GET', '/lookups');
  assert.equal(l.body.data.aihStatuses.length, 12);
  assert.ok(l.body.data.procedures[0].code);
  const a = await call('GET', '/patients/1/aihs');
  assert.equal(a.body.data.length, 2);
});

test('JSON inválido devolve 400', async () => {
  const res = await fetch(`${base}/aihs`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{oops' });
  assert.equal(res.status, 400);
});

test('cirurgias: registrar, agendar, remarcar, cancelar e concluir (AIH liberada pela regulação)', async () => {
  const AIH = '35260000005'; // Aguardando agendamento (liberada pelo CORE)
  const nir = (m, p, b) => call(m, p, b, as('nir'));

  // AIH ainda não liberada / urgência / inexistente
  let r = await nir('POST', '/aihs/35260000001/surgeries', {});
  assert.equal(r.status, 409); assert.equal(r.body.error.code, 'AIH_NAO_LIBERADA_PARA_CIRURGIA');
  r = await nir('POST', '/aihs/35260000006/surgeries', {});
  assert.equal(r.status, 409); assert.equal(r.body.error.code, 'AIH_URGENCIA_SOMENTE_LEITURA');
  assert.equal((await nir('POST', '/aihs/99999999999/surgeries', {})).status, 404);

  // validação do corpo: hora inválida, status não criável, campos que a API preenche sozinha
  assert.equal((await nir('POST', `/aihs/${AIH}/surgeries`, { scheduledTime: '25:00' })).status, 422);
  assert.equal((await nir('POST', `/aihs/${AIH}/surgeries`, { status: 'Remarcada' })).status, 422);
  assert.equal((await nir('POST', `/aihs/${AIH}/surgeries`, { scheduledBy: { id: '1', name: 'x' } })).status, 422);
  r = await nir('POST', `/aihs/${AIH}/surgeries`, { status: 'Agendada', scheduledDate: '2026-12-20' }); // falta hora e cirurgião
  assert.equal(r.status, 422); assert.equal(r.body.error.code, 'AGENDAMENTO_OBRIGATORIO');

  // call center consulta, mas não escreve
  assert.equal((await call('POST', `/aihs/${AIH}/surgeries`, {}, as('callcenter'))).status, 403);
  assert.equal((await call('GET', `/aihs/${AIH}/surgeries`, undefined, as('callcenter'))).status, 200);

  // cria Pendente (aviso cirúrgico opcional); só uma ativa por AIH
  r = await nir('POST', `/aihs/${AIH}/surgeries`, { surgicalNotice: '778899' });
  assert.equal(r.status, 201);
  const id = r.body.data.id;
  assert.equal(r.body.data.status, 'Pendente'); assert.equal(r.body.data.scheduledBy, null);
  assert.equal(r.body.data.surgicalNotice, '778899'); assert.equal(r.body.data.scheduledDate, null);
  r = await nir('POST', `/aihs/${AIH}/surgeries`, {});
  assert.equal(r.status, 409); assert.equal(r.body.error.code, 'CIRURGIA_ATIVA_EXISTENTE');

  // Pendente -> Agendada exige data, hora e cirurgião; quem agendou é o usuário logado
  r = await nir('PATCH', `/surgeries/${id}`, { status: 'Agendada' });
  assert.equal(r.status, 422); assert.equal(r.body.error.code, 'AGENDAMENTO_OBRIGATORIO');
  assert.equal((await nir('PATCH', `/surgeries/${id}`, { status: 'Realizada' })).status, 409); // não pula etapa
  r = await nir('PATCH', `/surgeries/${id}`, { status: 'Agendada', scheduledDate: '2026-12-20', scheduledTime: '08:30', surgeon: 'Dra. Juliana Prado', notes: 'jejum de 8h' });
  assert.equal(r.status, 200);
  assert.equal(r.body.data.status, 'Agendada'); assert.equal(r.body.data.scheduledTime, '08:30');
  assert.equal(r.body.data.scheduledBy.name, auth.nir.user.name);

  // Agendada: data/hora só mudam remarcando; o resto (cirurgião, observação) pode
  r = await nir('PATCH', `/surgeries/${id}`, { scheduledTime: '09:00' });
  assert.equal(r.status, 409); assert.equal(r.body.error.code, 'USE_REMARCAR');
  assert.equal((await nir('PATCH', `/surgeries/${id}`, { status: 'Remarcada' })).status, 409); // Remarcada só pela rota própria
  assert.equal((await nir('PATCH', `/surgeries/${id}`, { surgeon: 'Dr. Roberto Almeida' })).body.data.surgeon, 'Dr. Roberto Almeida');

  // Remarcar: a antiga vira Remarcada, nasce uma nova Agendada que aponta para ela
  r = await nir('POST', `/surgeries/${id}/reschedule`, { scheduledDate: '2026-12-20', scheduledTime: '08:30' });
  assert.equal(r.status, 422); assert.equal(r.body.error.code, 'REMARCACAO_SEM_MUDANCA');
  r = await nir('POST', `/surgeries/${id}/reschedule`, { scheduledDate: '2026-12-27', scheduledTime: '10:00', notes: 'paciente pediu outra data' });
  assert.equal(r.status, 201);
  const id2 = r.body.data.id;
  assert.notEqual(id2, id);
  assert.equal(r.body.data.status, 'Agendada'); assert.equal(r.body.data.rescheduledFromId, id);
  assert.equal(r.body.data.surgeon, 'Dr. Roberto Almeida'); assert.equal(r.body.data.surgicalNotice, '778899'); // mantidos
  assert.equal(r.body.meta.previous.id, id); assert.equal(r.body.meta.previous.status, 'Remarcada');
  r = await nir('POST', `/surgeries/${id}/reschedule`, { scheduledDate: '2027-01-05', scheduledTime: '10:00' });
  assert.equal(r.status, 409); assert.equal(r.body.error.code, 'REMARCACAO_INVALIDA'); // a antiga já foi remarcada
  r = await nir('PATCH', `/surgeries/${id}`, { status: 'Cancelada' });
  assert.equal(r.status, 409); assert.equal(r.body.error.code, 'CIRURGIA_ENCERRADA');
  assert.equal((await nir('PATCH', `/surgeries/${id}`, { notes: 'remarcada a pedido' })).status, 200); // encerrada: só observação/aviso

  // Cancelada e Realizada
  r = await nir('PATCH', `/surgeries/${id2}`, { status: 'Realizada' });
  assert.equal(r.status, 200); assert.equal(r.body.data.status, 'Realizada');
  assert.equal((await nir('PATCH', `/surgeries/${id2}`, { status: 'Cancelada' })).status, 409);
  r = await nir('POST', `/aihs/${AIH}/surgeries`, {}); // sem ativa: pode abrir outra e cancelar
  assert.equal(r.status, 201);
  r = await nir('PATCH', `/surgeries/${r.body.data.id}`, { status: 'Cancelada' });
  assert.equal(r.body.data.status, 'Cancelada');
  assert.equal((await nir('POST', `/surgeries/${id2}/reschedule`, { scheduledDate: '2027-01-05', scheduledTime: '10:00' })).status, 409); // Realizada

  r = await call('GET', `/aihs/${AIH}/surgeries`);
  assert.deepEqual(r.body.data.map((s) => s.status), ['Remarcada', 'Realizada', 'Cancelada']);
  assert.equal(r.body.meta.total, 3);
  assert.equal((await call('GET', `/surgeries/${id}`)).body.data.id, id);
  assert.equal((await call('GET', '/surgeries/999999')).status, 404);
  assert.ok((await call('GET', '/lookups')).body.data.surgeryStatuses.includes('Remarcada'));

  // histórico de status: tempo em cada status e quem fez (só mudança de status gera linha; editar observação não)
  const hist = async (sid, role = 'ti') => (await call('GET', `/surgeries/${sid}/status-history`, undefined, as(role)));
  r = await hist(id);
  assert.equal(r.status, 200);
  let d = r.body.data;
  assert.equal(d.surgeryId, id); assert.equal(d.aihId, AIH); assert.equal(d.currentStatus, 'Remarcada');
  assert.deepEqual(d.periods.map((x) => x.status), ['Pendente', 'Agendada', 'Remarcada']);
  assert.deepEqual(d.periods.map((x) => x.previousStatus), [null, 'Pendente', 'Agendada']);
  assert.equal(d.periods[0].changedBy.name, auth.nir.user.name); // quem lançou
  assert.equal(d.periods[0].leftAt, d.periods[1].enteredAt);     // uma passagem fecha quando a próxima abre
  assert.equal(d.periods[2].leftAt, null);                       // status final: passagem aberta
  assert.ok(d.periods.every((x) => x.durationSeconds >= 0));
  assert.deepEqual(d.totalsByStatus.map((t) => [t.status, t.visits]), [['Pendente', 1], ['Agendada', 1], ['Remarcada', 1]]);
  assert.equal(d.removedAt, null);
  r = await hist(id2, 'callcenter'); // todos os perfis consultam
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.data.periods.map((x) => x.status), ['Agendada', 'Realizada']); // nasceu da remarcação, já Agendada
  assert.equal(r.body.data.currentStatus, 'Realizada');
  assert.equal((await hist(999999)).status, 404);
});

test('fluxo manual: enviado -> liberado -> agendado -> cirurgia; transições fora do fluxo dão 409', async () => {
  const patch = (aih, status) => call('PATCH', `/aihs/${aih}/status`, { status });
  const next = async (aih) => (await call('GET', `/aihs/${aih}`)).body.data.allowedNextStatuses;

  // Pronto para envio -> Enviado aguardando regulação (não pode pular etapas nem ser pedido pelo status automático)
  assert.deepEqual(await next('35260000003'), ['Enviado aguardando regulação', 'AIH cancelada']);
  let r = await patch('35260000003', 'Agendada');
  assert.equal(r.status, 409); assert.equal(r.body.error.code, 'TRANSICAO_STATUS_INVALIDA');
  assert.deepEqual(r.body.error.details.allowed, ['Enviado aguardando regulação', 'AIH cancelada']);
  r = await patch('35260000003', 'Enviado aguardando regulação');
  assert.equal(r.status, 200); assert.equal(r.body.data.status, 'Enviado aguardando regulação');

  // Enviado -> Aguardando agendamento (liberado pela regulação)
  r = await patch('35260000004', 'Aguardando agendamento');
  assert.equal(r.status, 200);

  // Aguardando agendamento -> Agendada -> Cirurgia executada
  r = await patch('35260000005', 'Agendada');
  assert.equal(r.status, 200);
  assert.deepEqual(await next('35260000005'), ['Cirurgia executada', 'Cirurgia cancelada']);
  r = await patch('35260000005', 'AIH cancelada'); // depois de agendada o desfecho é da cirurgia
  assert.equal(r.status, 409);
  r = await patch('35260000005', 'Cirurgia executada');
  assert.equal(r.status, 200); assert.equal(r.body.data.status, 'Cirurgia executada');

  // status finais: nada mais muda; os automáticos nunca são pedidos à mão
  assert.deepEqual(await next('35260000005'), []);
  assert.equal((await patch('35260000005', 'Cirurgia cancelada')).status, 409);
  assert.equal((await patch('35260000001', 'Em tratativa pelo PIT STOP')).status, 409);
  assert.equal((await patch('35260000001', 'Pronto para envio')).status, 409);
  assert.equal((await call('POST', '/aihs/35260000005/duplicate')).body.error.code, 'AIH_FINALIZADA_NAO_DUPLICAVEL');
  assert.deepEqual(await next('35260000006'), []); // urgência
});

/* ------------------------- autenticação e permissões ------------------------- */

test('auth: sem token 401; /health e login são públicos; token inválido 401', async () => {
  let r = await rawCall('GET', '/aihs', undefined, {});
  assert.equal(r.status, 401); assert.equal(r.body.error.code, 'TOKEN_AUSENTE');
  assert.equal((await rawCall('GET', '/health', undefined, {})).status, 200);
  r = await rawCall('GET', '/aihs', undefined, bearer('abc.def.ghi'));
  assert.equal(r.status, 401); assert.equal(r.body.error.code, 'TOKEN_INVALIDO');
  r = await rawCall('GET', '/aihs', undefined, { 'x-user-id': 'dev' }); // cabeçalhos de dev não existem mais
  assert.equal(r.status, 401);
});

test('auth: login errado 401 genérico, 429 após 5 falhas, /auth/me sem hash', async () => {
  let r = await rawCall('POST', '/auth/login', { username: 'ti', password: 'errada' }, {});
  assert.equal(r.status, 401); assert.equal(r.body.error.code, 'CREDENCIAIS_INVALIDAS');
  r = await rawCall('POST', '/auth/login', { username: 'naoexiste', password: 'qualquer' }, {});
  assert.equal(r.status, 401); assert.equal(r.body.error.code, 'CREDENCIAIS_INVALIDAS'); // mesma resposta
  for (let i = 0; i < 5; i += 1) { // 5 falhas liberam a resposta 401; a 6ª tentativa já é barrada
    assert.equal((await rawCall('POST', '/auth/login', { username: 'forcabruta', password: 'x' }, {})).status, 401);
  }
  r = await rawCall('POST', '/auth/login', { username: 'forcabruta', password: 'x' }, {});
  assert.equal(r.status, 429); assert.equal(r.body.error.code, 'MUITAS_TENTATIVAS');
  assert.equal((await rawCall('POST', '/auth/login', { username: 'ti' }, {})).status, 422);

  r = await call('GET', '/auth/me');
  assert.equal(r.status, 200);
  assert.equal(r.body.data.role.code, 'TI');
  assert.ok(r.body.data.permissions.includes('roles.manage'));
  assert.equal(JSON.stringify(r.body).includes('password'), false);
  assert.equal((await rawCall('POST', '/auth/login', { username: 'TI', password: TEST_PASSWORD }, {})).status, 200); // login sem diferenciar maiúsculas
});

test('permissões: matriz por perfil (403 x liberado)', async () => {
  // [metodo, caminho, corpo, perfis que PODEM]. Corpo vazio/ids inexistentes: o que passa da permissão cai em 422/404, nunca grava.
  const ALL = ['ti', 'total', 'pitstop', 'callcenter', 'nir', 'auditor'];
  const READ = ALL;
  const rows = [
    ['GET', '/dashboard/aih-status', undefined, READ],
    ['GET', '/patients', undefined, READ],
    ['GET', '/aihs', undefined, READ],
    ['GET', '/aihs/35260000001/exams', undefined, READ],
    ['GET', '/aihs/35260000001/consultations', undefined, READ],
    ['GET', '/aihs/35260000001/contacts', undefined, READ],
    ['GET', '/aihs/35260000002/checklist', undefined, READ],
    ['GET', '/lookups', undefined, READ],
    ['GET', '/scheduling-items', undefined, READ],
    ['POST', '/scheduling-items/sync', { invalido: true }, ['ti', 'total']], // corpo inválido: passa da permissão e cai em 422, sem sincronizar
    ['POST', '/aihs', {}, ['ti', 'total', 'nir']],
    ['PATCH', '/aihs/99999999999/status', { status: 'AIH cancelada' }, ['ti', 'total', 'nir', 'auditor']], // auditor passa da rota (aihs.audit); a regra de quais status vale está no service
    ['POST', '/aihs/99999999999/duplicate', undefined, ['ti', 'total', 'nir']],
    ['PUT', '/aihs/99999999999/checklist', {}, ['ti', 'total', 'pitstop']],
    ['GET', '/aihs/35260000001/checklist/returns', undefined, READ], // histórico de devoluções: todos consultam
    ['POST', '/aihs/99999999999/checklist/return', { items: [{ item: 'opme' }] }, ['ti', 'total', 'nir']], // AIH inexistente: passa da permissão e cai em 404, sem gravar
    ['POST', '/aihs/35260000001/exams', {}, ['ti', 'total', 'nir']],
    ['DELETE', '/exams/999999', undefined, ['ti', 'total', 'nir']],
    ['PATCH', '/exams/999999', {}, ['ti', 'total', 'nir', 'callcenter']], // callcenter: só agenda (regra no service)
    ['POST', '/aihs/35260000001/consultations', {}, ['ti', 'total', 'nir']],
    ['DELETE', '/consultations/999999', undefined, ['ti', 'total', 'nir']],
    ['GET', '/aihs/35260000001/surgeries', undefined, READ],
    ['POST', '/aihs/35260000001/surgeries', {}, ['ti', 'total', 'nir']], // AIH ainda não liberada: passa da permissão e cai em 409, sem gravar
    ['GET', '/surgeries/999999/status-history', undefined, READ],
    ['PATCH', '/surgeries/999999', { notes: 'x' }, ['ti', 'total', 'nir']],
    ['POST', '/surgeries/999999/reschedule', { scheduledDate: '2026-12-20', scheduledTime: '08:00' }, ['ti', 'total', 'nir']],
    ['POST', '/aihs/35260000001/contacts', {}, ['ti', 'total', 'callcenter']],
    ['DELETE', '/contacts/999999', undefined, ['ti', 'total', 'callcenter']],
    ['GET', '/users', undefined, ['ti', 'total']],
    ['GET', '/roles', undefined, ['ti', 'total']],
    ['GET', '/permissions', undefined, ['ti']],
    ['PUT', '/roles/999999/permissions', { permissions: [] }, ['ti']],
  ];
  for (const [method, path, body, allowed] of rows) {
    for (const role of ALL) {
      const r = await call(method, path, body, as(role));
      const denied = r.status === 403;
      assert.equal(denied, !allowed.includes(role), `${role} ${method} ${path}: status ${r.status} ${JSON.stringify(r.body?.error ?? '')}`);
    }
  }
  // O sync com o Oracle é só de TI e Acesso total (aqui só confere quem é barrado; não dispara o sync)
  for (const role of ['pitstop', 'callcenter', 'nir', 'auditor']) {
    assert.equal((await call('POST', '/aihs/sync', {}, as(role))).status, 403);
  }
});

test('call center agenda exame: só data e "Agendado"; o resto é do NIR', async () => {
  // NIR cadastra um exame pendente (AIH 35260000008: ambulatorial)
  let r = await call('POST', '/aihs/35260000008/exams', { name: 'Hemograma completo', category: 'Laboratorial' }, as('nir'));
  assert.equal(r.status, 201);
  const id = r.body.data.id;
  const cc = (patch) => call('PATCH', `/exams/${id}`, patch, as('callcenter'));

  r = await cc({ name: 'Outro nome' });
  assert.equal(r.status, 403); assert.equal(r.body.error.code, 'CAMPO_SEM_PERMISSAO');
  assert.equal((await cc({ notes: 'obs' })).status, 403);
  r = await cc({ status: 'Agendado' }); // sem data: não pode
  assert.equal(r.status, 422); assert.equal(r.body.error.code, 'AGENDAMENTO_OBRIGATORIO');
  r = await cc({ status: 'Concluído', scheduledAt: '2026-12-10T14:00:00Z' }); // concluir é do NIR
  assert.equal(r.status, 403); assert.equal(r.body.error.code, 'STATUS_SEM_PERMISSAO');
  r = await cc({ scheduledAt: null });
  assert.equal(r.status, 403);

  r = await cc({ status: 'Agendado', scheduledAt: '2026-12-10T14:00:00Z' }); // opção (a)
  assert.equal(r.status, 200);
  assert.equal(r.body.data.status, 'Agendado');
  assert.equal(r.body.data.scheduledAt, '2026-12-10T14:00:00.000Z');
  assert.equal(r.body.data.name, 'Hemograma completo');

  r = await cc({ scheduledAt: '2026-12-12T09:00:00Z' }); // reagendar
  assert.equal(r.status, 200); assert.equal(r.body.data.scheduledAt, '2026-12-12T09:00:00.000Z');
  assert.equal((await cc({ status: 'Pendente' })).status, 403); // não volta para Pendente

  // NIR conclui; depois disso o call center não mexe mais
  assert.equal((await call('PATCH', `/exams/${id}`, { status: 'Concluído' }, as('nir'))).status, 200);
  r = await cc({ scheduledAt: '2026-12-20T09:00:00Z' });
  assert.equal(r.status, 403); assert.equal(r.body.error.code, 'EXAME_CONCLUIDO_SEM_PERMISSAO');

  // NIR edita o exame inteiro; call center não cria nem apaga
  assert.equal((await call('PATCH', `/exams/${id}`, { name: 'Hemograma' }, as('nir'))).status, 200);
  assert.equal((await call('POST', '/aihs/35260000008/exams', { name: 'x' }, as('callcenter'))).status, 403);
  assert.equal((await call('DELETE', `/exams/${id}`, undefined, as('callcenter'))).status, 403);
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const idOf = (u) => String(auth[u].user.id);

test('histórico de exame: lançamento, agendamento, conclusão, quem fez e o tempo em cada status', async () => {
  // NIR lança o exame (AIH 35260000008: ambulatorial)
  let r = await call('POST', '/aihs/35260000008/exams', { name: 'Tomografia de crânio', category: 'Imagem' }, as('nir'));
  assert.equal(r.status, 201);
  const id = r.body.data.id;
  const history = async (as_ = 'ti') => (await call('GET', `/exams/${id}/status-history`, undefined, as(as_)));

  r = await history();
  assert.equal(r.status, 200);
  let d = r.body.data;
  assert.equal(d.examId, id); assert.equal(d.aihId, '35260000008'); assert.equal(d.currentStatus, 'Pendente');
  assert.equal(d.periods.length, 1);
  assert.equal(d.periods[0].status, 'Pendente'); assert.equal(d.periods[0].previousStatus, null);
  assert.equal(d.periods[0].leftAt, null); // passagem atual
  assert.deepEqual(d.periods[0].changedBy, { id: idOf('nir'), name: auth.nir.user.name }); // quem lançou
  assert.equal(d.removedAt, null); assert.equal(d.removedBy, null);

  // editar só a observação não é mudança de status: não gera linha
  assert.equal((await call('PATCH', `/exams/${id}`, { notes: 'urgente' }, as('nir'))).status, 200);
  assert.equal((await history()).body.data.periods.length, 1);

  // call center agenda: Pendente -> Agendado
  await sleep(1100); // para a duração em "Pendente" ser de pelo menos 1 s
  r = await call('PATCH', `/exams/${id}`, { status: 'Agendado', scheduledAt: '2026-12-10T14:00:00Z' }, as('callcenter'));
  assert.equal(r.status, 200);
  d = (await history()).body.data;
  assert.equal(d.currentStatus, 'Agendado');
  assert.deepEqual(d.periods.map((p) => p.status), ['Pendente', 'Agendado']);
  assert.equal(d.periods[0].leftAt, d.periods[1].enteredAt); // uma passagem termina onde a próxima começa
  assert.equal(d.periods[1].previousStatus, 'Pendente');
  assert.deepEqual(d.periods[1].changedBy, { id: idOf('callcenter'), name: auth.callcenter.user.name }); // quem agendou
  const pendingSeconds = Math.round((Date.parse(d.periods[1].enteredAt) - Date.parse(d.periods[0].enteredAt)) / 1000);
  assert.equal(d.periods[0].durationSeconds, pendingSeconds);
  assert.ok(d.periods[0].durationSeconds >= 1, 'tempo pendente -> agendado');

  // reagendar (só a data) também não gera linha
  assert.equal((await call('PATCH', `/exams/${id}`, { scheduledAt: '2026-12-12T09:00:00Z' }, as('callcenter'))).status, 200);
  assert.equal((await history()).body.data.periods.length, 2);

  // NIR conclui: Agendado -> Concluído
  assert.equal((await call('PATCH', `/exams/${id}`, { status: 'Concluído' }, as('nir'))).status, 200);
  d = (await history()).body.data;
  assert.equal(d.currentStatus, 'Concluído');
  assert.deepEqual(d.periods.map((p) => p.status), ['Pendente', 'Agendado', 'Concluído']);
  assert.deepEqual(d.periods[2].changedBy, { id: idOf('nir'), name: auth.nir.user.name }); // quem concluiu
  assert.equal(d.periods[2].leftAt, null);
  assert.ok(d.periods.every((p) => p.durationSeconds >= 0));
  assert.deepEqual(d.totalsByStatus.map((t) => [t.status, t.visits]), [['Pendente', 1], ['Agendado', 1], ['Concluído', 1]]);

  // reabrir (NIR): o exame volta a "Pendente" e o total de "Pendente" soma as duas passagens
  assert.equal((await call('PATCH', `/exams/${id}`, { status: 'Pendente' }, as('nir'))).status, 200);
  d = (await history()).body.data;
  assert.deepEqual(d.totalsByStatus.map((t) => [t.status, t.visits]), [['Pendente', 2], ['Agendado', 1], ['Concluído', 1]]);
  assert.equal(d.totalsByStatus[0].totalSeconds, d.periods[0].durationSeconds + d.periods[3].durationSeconds);

  // todo perfil lê o histórico; sem token 401
  for (const who of ['pitstop', 'callcenter', 'total']) assert.equal((await history(who)).status, 200);
  assert.equal((await rawCall('GET', `/exams/${id}/status-history`)).status, 401);

  // remover: o histórico fica, com 'Removido' e quem removeu; a última passagem fecha na remoção
  assert.equal((await call('DELETE', `/exams/${id}`, undefined, as('nir'))).status, 200);
  assert.equal((await call('GET', `/exams/${id}`)).status, 404);
  r = await history();
  assert.equal(r.status, 200);
  d = r.body.data;
  assert.equal(d.currentStatus, 'Removido');
  assert.deepEqual(d.removedBy, { id: idOf('nir'), name: auth.nir.user.name });
  assert.equal(d.periods.length, 4);
  assert.ok(d.periods.every((p) => p.status !== 'Removido')); // 'Removido' não vira passagem
  assert.equal(d.periods[3].leftAt, d.removedAt); // a duração da última passagem para na remoção

  // exame do seed (sem responsável) e ids inexistentes/inválidos
  r = await call('GET', '/exams/1/status-history');
  assert.equal(r.status, 200); assert.equal(r.body.data.periods[0].changedBy, null);
  assert.equal((await call('GET', '/exams/999999/status-history')).status, 404);
  assert.equal((await call('GET', '/exams/abc/status-history')).status, 422);
});

test('histórico de consulta: lançamento, agendamento, conclusão, quem fez e remoção', async () => {
  let r = await call('POST', '/aihs/35260000008/consultations', { specialty: 'Cardiologia' }, as('nir'));
  assert.equal(r.status, 201);
  const id = r.body.data.id;
  const history = async (as_ = 'ti') => (await call('GET', `/consultations/${id}/status-history`, undefined, as(as_)));

  let d = (await history()).body.data;
  assert.equal(d.consultationId, id); assert.equal(d.aihId, '35260000008'); assert.equal(d.currentStatus, 'Pendente');
  assert.equal(d.periods.length, 1);
  assert.deepEqual(d.periods[0].changedBy, { id: idOf('nir'), name: auth.nir.user.name }); // quem lançou

  // só observação não gera linha
  assert.equal((await call('PATCH', `/consultations/${id}`, { notes: 'risco cirúrgico' }, as('nir'))).status, 200);
  assert.equal((await history()).body.data.periods.length, 1);

  assert.equal((await call('PATCH', `/consultations/${id}`, { status: 'Agendado', scheduledAt: '2026-12-15' }, as('nir'))).status, 200);
  assert.equal((await call('PATCH', `/consultations/${id}`, { status: 'Concluída' }, as('nir'))).status, 200);
  d = (await history()).body.data;
  assert.equal(d.currentStatus, 'Concluída');
  assert.deepEqual(d.periods.map((p) => p.status), ['Pendente', 'Agendado', 'Concluída']);
  assert.equal(d.periods[0].leftAt, d.periods[1].enteredAt);
  assert.equal(d.periods[2].previousStatus, 'Agendado');
  assert.equal(d.periods[2].leftAt, null);
  assert.deepEqual(d.totalsByStatus.map((t) => [t.status, t.visits]), [['Pendente', 1], ['Agendado', 1], ['Concluída', 1]]);

  // criada já agendada: uma linha só (sem passagem por "Pendente")
  r = await call('POST', '/aihs/35260000008/consultations', { specialty: 'Anestesiologia', status: 'Agendado', scheduledAt: '2026-12-16' }, as('nir'));
  const id2 = r.body.data.id;
  d = (await call('GET', `/consultations/${id2}/status-history`)).body.data;
  assert.deepEqual(d.periods.map((p) => [p.status, p.previousStatus]), [['Agendado', null]]);
  assert.equal((await call('DELETE', `/consultations/${id2}`, undefined, as('nir'))).status, 200);

  // todo perfil lê; sem token 401
  for (const who of ['pitstop', 'callcenter']) assert.equal((await history(who)).status, 200);
  assert.equal((await rawCall('GET', `/consultations/${id}/status-history`)).status, 401);

  // remover mantém o histórico
  assert.equal((await call('DELETE', `/consultations/${id}`, undefined, as('nir'))).status, 200);
  assert.equal((await call('GET', `/consultations/${id}`)).status, 404);
  d = (await history()).body.data;
  assert.equal(d.currentStatus, 'Removido');
  assert.deepEqual(d.removedBy, { id: idOf('nir'), name: auth.nir.user.name });
  assert.equal(d.periods.length, 3);
  assert.equal(d.periods[2].leftAt, d.removedAt);

  assert.equal((await call('GET', '/consultations/999999/status-history')).status, 404);
  assert.equal((await call('GET', '/consultations/abc/status-history')).status, 422);
});

test('usuários: hierarquia (Acesso total não mexe em TI), senha provisória e inativação', async () => {
  const roles = (await call('GET', '/roles')).body.data;
  const role = (code) => roles.find((x) => x.code === code);
  assert.equal(roles.length, 6);
  const totalRoles = (await call('GET', '/roles', undefined, as('total'))).body.data.map((x) => x.code);
  assert.deepEqual(totalRoles.sort(), ['ACESSO_TOTAL', 'AUDITOR', 'CALLCENTER', 'NIR', 'PITSTOP']); // TI não aparece

  // Acesso total: lista sem TI; não cria nem edita TI
  const list = (await call('GET', '/users', undefined, as('total'))).body.data;
  assert.ok(list.length > 0 && list.every((u) => u.role.code !== 'TI'));
  let r = await call('POST', '/users', { name: 'X', username: 'novo.ti', password: 'SenhaForte1', roleId: role('TI').id }, as('total'));
  assert.equal(r.status, 403); assert.equal(r.body.error.code, 'HIERARQUIA_INSUFICIENTE');
  r = await call('PATCH', `/users/${auth.ti.user.id}`, { active: false }, as('total'));
  assert.equal(r.status, 403);
  assert.equal((await call('POST', `/users/${auth.ti.user.id}/reset-password`, { password: 'SenhaForte1' }, as('total'))).status, 403);
  assert.equal((await call('GET', `/users/${auth.ti.user.id}`, undefined, as('total'))).status, 403);
  assert.equal((await call('GET', '/users', undefined, as('nir'))).status, 403);

  // cria usuário NIR (senha provisória)
  const login = `maria.${Date.now()}`;
  r = await call('POST', '/users', { name: 'Maria Teste', username: login, password: 'Provisoria1', roleId: role('NIR').id }, as('total'));
  assert.equal(r.status, 201);
  assert.equal(r.body.data.mustChangePassword, true);
  assert.equal(JSON.stringify(r.body).includes('Provisoria1'), false);
  const uid = r.body.data.id;
  r = await call('POST', '/users', { name: 'Outra', username: login.toUpperCase(), password: 'Provisoria1', roleId: role('NIR').id }, as('total'));
  assert.equal(r.status, 409); assert.equal(r.body.error.code, 'USUARIO_JA_EXISTE'); // sem diferenciar maiúsculas
  assert.equal((await call('POST', '/users', { name: 'Fraca', username: `${login}2`, password: '123', roleId: role('NIR').id }, as('total'))).status, 422);

  // login com senha provisória: só pode trocar a senha
  r = await rawCall('POST', '/auth/login', { username: login, password: 'Provisoria1' }, {});
  assert.equal(r.status, 200); assert.equal(r.body.data.user.mustChangePassword, true);
  const oldToken = r.body.data.token;
  r = await rawCall('GET', '/aihs', undefined, bearer(oldToken));
  assert.equal(r.status, 403); assert.equal(r.body.error.code, 'SENHA_TROCA_OBRIGATORIA');
  assert.equal((await rawCall('GET', '/auth/me', undefined, bearer(oldToken))).status, 200);
  r = await rawCall('POST', '/auth/change-password', { currentPassword: 'errada123', newPassword: 'NovaSenha123' }, bearer(oldToken));
  assert.equal(r.status, 422); assert.equal(r.body.error.code, 'SENHA_ATUAL_INCORRETA');
  assert.equal((await rawCall('POST', '/auth/change-password', { currentPassword: 'Provisoria1', newPassword: 'curta' }, bearer(oldToken))).status, 422);
  assert.equal((await rawCall('POST', '/auth/change-password', { currentPassword: 'Provisoria1', newPassword: 'Provisoria1' }, bearer(oldToken))).status, 422);
  r = await rawCall('POST', '/auth/change-password', { currentPassword: 'Provisoria1', newPassword: 'NovaSenha123' }, bearer(oldToken));
  assert.equal(r.status, 200);
  const token = r.body.data.token;
  assert.equal((await rawCall('GET', '/aihs', undefined, bearer(oldToken))).status, 401); // token antigo invalidado
  assert.equal((await rawCall('GET', '/aihs', undefined, bearer(token))).status, 200);
  assert.equal((await rawCall('POST', '/aihs/35260000001/contacts', { reason: 'Exames', outcome: 'Atendeu' }, bearer(token))).status, 403); // NIR não faz contato

  // redefinir senha: volta a exigir troca e derruba o token
  assert.equal((await call('POST', `/users/${uid}/reset-password`, { password: 'Reset12345' }, as('total'))).status, 200);
  assert.equal((await rawCall('GET', '/aihs', undefined, bearer(token))).status, 401);
  assert.equal((await rawCall('POST', '/auth/login', { username: login, password: 'Reset12345' }, {})).body.data.user.mustChangePassword, true);

  // Acesso total não promove ninguém a TI; muda o perfil dentro do que pode e inativa
  assert.equal((await call('PATCH', `/users/${uid}`, { roleId: role('TI').id }, as('total'))).status, 403);
  r = await call('PATCH', `/users/${uid}`, { roleId: role('CALLCENTER').id }, as('total'));
  assert.equal(r.status, 200); assert.equal(r.body.data.role.code, 'CALLCENTER');
  const live = (await rawCall('POST', '/auth/login', { username: login, password: 'Reset12345' }, {})).body.data.token;
  r = await call('PATCH', `/users/${uid}`, { active: false }, as('total'));
  assert.equal(r.status, 200); assert.equal(r.body.data.active, false);
  r = await rawCall('GET', '/aihs', undefined, bearer(live)); // vale na hora
  assert.equal(r.status, 401); assert.equal(r.body.error.code, 'USUARIO_INATIVO');
  r = await rawCall('POST', '/auth/login', { username: login, password: 'Reset12345' }, {});
  assert.equal(r.status, 403); assert.equal(r.body.error.code, 'USUARIO_INATIVO');
  assert.equal((await call('PATCH', `/users/${uid}`, {}, as('total'))).status, 422);
  assert.equal((await call('GET', '/users/999999')).status, 404);
});

test('usuários: o último TI ativo não pode se bloquear nem se rebaixar', async () => {
  const roles = (await call('GET', '/roles')).body.data;
  const ti = roles.find((x) => x.code === 'TI');
  const nir = roles.find((x) => x.code === 'NIR');
  // cria um segundo TI e o inativa, para sobrar só o TI de teste ativo (se não houver outros TIs no banco)
  const r = await call('POST', '/users', { name: 'TI 2', username: `ti2.${Date.now()}`, password: 'SenhaForte1', roleId: ti.id });
  assert.equal(r.status, 201);
  assert.equal((await call('PATCH', `/users/${r.body.data.id}`, { active: false })).status, 200); // há outro TI ativo: pode

  const activeTis = (await call('GET', `/users?roleId=${ti.id}&active=true`)).body.data;
  if (activeTis.length === 1) {
    const only = activeTis[0].id; // é o TI de teste (quem está chamando)
    let b = await call('PATCH', `/users/${only}`, { active: false });
    assert.equal(b.status, 409); assert.equal(b.body.error.code, 'ULTIMO_TI_ATIVO');
    b = await call('PATCH', `/users/${only}`, { roleId: nir.id });
    assert.equal(b.status, 409); assert.equal(b.body.error.code, 'ULTIMO_TI_ATIVO');
    assert.equal((await call('PATCH', `/users/${only}`, { name: 'Teste TI' })).status, 200); // mudar o nome pode
  }
});

test('perfis: só TI edita permissões; TI é imutável; mudança vale na hora', async () => {
  const roles = (await call('GET', '/roles')).body.data;
  const byCode = (c) => roles.find((x) => x.code === c);
  const perms = (await call('GET', '/permissions')).body.data;
  assert.equal(perms.length, 24); // 18 + procedures.read/write (migration 012) + surgeries.read/write (migration 014) + aihs.audit (migration 016) + checklist.return (migration 017)
  assert.equal(perms.find((p) => p.code === 'checklist.return')?.description, 'NIR: devolver o checklist ao PIT STOP indicando os itens incorretos');

  const cc = byCode('CALLCENTER');
  assert.deepEqual(cc.permissions.filter((p) => !p.endsWith('.read')).sort(), ['contacts.write', 'exams.schedule']);
  assert.deepEqual(byCode('NIR').permissions.filter((p) => !p.endsWith('.read')).sort(),
    ['aihs.create', 'aihs.duplicate', 'aihs.status', 'checklist.return', 'consultations.write', 'exams.write', 'surgeries.write']);
  assert.deepEqual(byCode('PITSTOP').permissions.filter((p) => !p.endsWith('.read')), ['checklist.write']); // PIT STOP não ganha checklist.return
  assert.deepEqual(roles.filter((x) => x.permissions.includes('checklist.return')).map((x) => x.code).sort(), ['ACESSO_TOTAL', 'NIR', 'TI']);
  assert.deepEqual(byCode('AUDITOR').permissions.filter((p) => !p.endsWith('.read')), ['aihs.audit']); // consulta tudo; só aihs.audit escreve
  assert.deepEqual(roles.filter((x) => x.permissions.includes('aihs.audit')).map((x) => x.code).sort(), ['ACESSO_TOTAL', 'AUDITOR', 'TI']);
  assert.ok(!byCode('ACESSO_TOTAL').permissions.includes('roles.manage'));
  assert.ok(byCode('ACESSO_TOTAL').permissions.includes('aihs.sync'));
  // procedimentos: todos os perfis consultam; só TI e Acesso total escrevem
  assert.ok(roles.every((x) => x.permissions.includes('procedures.read')));
  assert.deepEqual(roles.filter((x) => x.permissions.includes('procedures.write')).map((x) => x.code).sort(), ['ACESSO_TOTAL', 'TI']);

  let r = await call('PUT', `/roles/${cc.id}/permissions`, { permissions: [] }, as('total')); // Acesso total não edita perfis
  assert.equal(r.status, 403);
  r = await call('PUT', `/roles/${byCode('TI').id}/permissions`, { permissions: ['aihs.read'] });
  assert.equal(r.status, 409); assert.equal(r.body.error.code, 'PERFIL_TI_IMUTAVEL');
  r = await call('PUT', `/roles/${cc.id}/permissions`, { permissions: ['nao.existe'] });
  assert.equal(r.status, 422);

  // retira exams.schedule do call center: o agendamento passa a ser barrado, sem precisar novo login
  const without = cc.permissions.filter((p) => p !== 'exams.schedule');
  r = await call('PUT', `/roles/${cc.id}/permissions`, { permissions: without });
  assert.equal(r.status, 200); assert.ok(!r.body.data.permissions.includes('exams.schedule'));
  r = await call('PATCH', '/exams/999999', { scheduledAt: '2026-12-10T14:00:00Z' }, as('callcenter'));
  assert.equal(r.status, 403); assert.equal(r.body.error.code, 'SEM_PERMISSAO');
  r = await call('PUT', `/roles/${cc.id}/permissions`, { permissions: cc.permissions }); // restaura
  assert.equal(r.status, 200);
  assert.notEqual((await call('PATCH', '/exams/999999', { scheduledAt: '2026-12-10T14:00:00Z' }, as('callcenter'))).status, 403);
});

test('histórico de status: registra cada mudança, o responsável e o tempo em cada status', async () => {
  // AIH criada aqui mesmo (isolada dos testes anteriores, que movem as AIHs do seed): nasce "Novo sem tratativa";
  // o PIT STOP marca só 1 item -> "Em tratativa pelo PIT STOP"
  const aih = '35260000013';
  let r = await call('POST', '/aihs', {
    id: aih, patientId: 5, procedureCode: '0407040100', specialty: 'Cirurgia Geral',
    doctor: 'Dr. Teste', requestedAt: '2026-11-30T10:00:00Z', origin: 'Ambulatorial',
  });
  assert.equal(r.status, 201);
  assert.equal(r.body.data.status, 'Novo sem tratativa');

  r = await call('GET', `/aihs/${aih}/status-history`);
  assert.equal(r.status, 200);
  assert.equal(r.body.data.periods.length, 1);
  assert.equal(r.body.data.periods[0].status, 'Novo sem tratativa');
  assert.equal(r.body.data.periods[0].leftAt, null); // passagem atual
  assert.deepEqual(r.body.data.periods[0].changedBy, { id: String(auth.ti.user.id), name: auth.ti.user.name }); // quem cadastrou a AIH

  r = await call('PUT', `/aihs/${aih}/checklist`, { ...NONE_OK, requiredField: true }, as('pitstop'));
  assert.equal(r.status, 200);
  assert.equal(r.body.meta.aihStatusAlterado.to, 'Em tratativa pelo PIT STOP');

  r = await call('GET', `/aihs/${aih}/status-history`);
  assert.equal(r.status, 200);
  const { periods, totalsByStatus, currentStatus } = r.body.data;
  assert.equal(currentStatus, 'Em tratativa pelo PIT STOP');
  assert.deepEqual(periods.map((p) => p.status), ['Novo sem tratativa', 'Em tratativa pelo PIT STOP']);
  assert.equal(periods[0].leftAt, periods[1].enteredAt); // uma passagem termina onde a próxima começa
  assert.equal(periods[1].leftAt, null);
  assert.equal(periods[1].previousStatus, 'Novo sem tratativa');
  assert.equal(periods[1].changedBy.id, String(auth.pitstop.user.id)); // quem marcou o checklist
  assert.equal(periods[1].changedBy.name, auth.pitstop.user.name);
  assert.ok(periods.every((p) => p.durationSeconds >= 0));
  assert.deepEqual(totalsByStatus.map((t) => [t.status, t.visits]), [['Novo sem tratativa', 1], ['Em tratativa pelo PIT STOP', 1]]);

  // PUT que não muda o status (mais itens, ainda sem os 4) não gera linha nova
  r = await call('PUT', `/aihs/${aih}/checklist`, { ...NONE_OK, requiredField: true, opme: true }, as('pitstop'));
  assert.equal(r.status, 200);
  assert.equal((await call('GET', `/aihs/${aih}/status-history`)).body.data.periods.length, 2);

  // AIH inexistente: 404
  assert.equal((await call('GET', '/aihs/99999999999/status-history')).status, 404);
});

test('itens de agendamento: lista com filtros (type, active, search) e validação', async () => {
  if (process.env.REPOSITORY === 'postgres') return; // as contagens abaixo são do seed em memória
  let r = await call('GET', '/scheduling-items', undefined, as('callcenter')); // qualquer perfil logado lê
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.data.map((i) => i.code), [11, 3, 99]); // por nome
  assert.deepEqual(r.body.data[0], { code: 11, name: 'COLONOSCOPIA', type: 'I', typeLabel: 'Imagem', active: true });
  assert.equal(r.body.data[1].typeLabel, 'Ambulatório');
  assert.equal(r.body.meta.total, 3);

  assert.deepEqual((await call('GET', '/scheduling-items?type=I')).body.data.map((i) => i.code), [11]);
  assert.deepEqual((await call('GET', '/scheduling-items?type=A')).body.data.map((i) => i.code), [3, 99]);
  assert.deepEqual((await call('GET', '/scheduling-items?search=clínico')).body.data.map((i) => i.code), [3]); // sem acento
  assert.deepEqual((await call('GET', '/scheduling-items?search=99')).body.data.map((i) => i.code), [99]);      // pelo código
  assert.deepEqual((await call('GET', '/scheduling-items?active=false')).body.data, []);

  r = await call('GET', '/scheduling-items?type=X&active=talvez');
  assert.equal(r.status, 422);
  assert.deepEqual(r.body.error.details.map((d) => d.path).sort(), ['active', 'type']);
});

test('itens de agendamento: sync (fonte mock) só para TI/Acesso total, popula, desativa e é idempotente', async () => {
  if (process.env.REPOSITORY === 'postgres') return; // grava na tabela: só roda no seed em memória
  for (const role of ['pitstop', 'callcenter', 'nir', 'auditor']) {
    assert.equal((await call('POST', '/scheduling-items/sync', undefined, as(role))).status, 403, role);
  }
  assert.equal((await call('POST', '/scheduling-items/sync', { x: 1 }, as('total'))).status, 422); // corpo não aceita campos

  let r = await call('POST', '/scheduling-items/sync', undefined, as('total'));
  assert.equal(r.status, 200);
  // 19 linhas do mock: 17 itens + 1 repetida (descartada) + 1 de tipo L (pulada). Seed: 3 e 11 já existiam; 99 some do MV.
  assert.deepEqual(r.body.data, { fetched: 19, inserted: 15, updated: 2, deactivated: 1, skipped: 1 });
  assert.equal(r.body.meta.skippedReasons.length, 1);

  r = await call('GET', '/scheduling-items');
  assert.equal(r.body.data.length, 17);
  assert.equal((await call('GET', '/scheduling-items?type=I')).body.data.length, 8);
  assert.equal((await call('GET', '/scheduling-items?type=A')).body.data.length, 9);
  assert.ok(r.body.data.every((i) => i.name === i.name.trim() && i.active)); // espaços do fim removidos
  assert.deepEqual((await call('GET', '/scheduling-items?active=false')).body.data.map((i) => i.code), [99]);
  assert.equal((await call('GET', '/scheduling-items?active=all')).body.data.length, 18);

  r = await call('POST', '/scheduling-items/sync');
  assert.deepEqual(r.body.data, { fetched: 19, inserted: 0, updated: 17, deactivated: 0, skipped: 1 });
});

test('auditor: baixa direta de "Novo sem tratativa" para "Cirurgia executada" (e só isso)', async () => {
  const body = (id) => ({
    id, patientId: 3, procedureCode: '0407040100', specialty: 'Cirurgia Geral',
    doctor: 'Dr. Teste', requestedAt: '2026-11-30T10:00:00Z', origin: 'Ambulatorial',
  });
  const A = '35260000090'; // vai ser auditada
  const B = '35260000091'; // sai de "Novo sem tratativa" pelo checklist: o auditor não pode mais
  assert.equal((await call('POST', '/aihs', body(A), as('nir'))).status, 201);
  assert.equal((await call('POST', '/aihs', body(B), as('nir'))).status, 201);

  // allowedNextStatuses depende de quem pergunta (aihs.status x aihs.audit)
  const next = async (id, role) => (await call('GET', `/aihs/${id}`, undefined, as(role))).body.data.allowedNextStatuses;
  assert.deepEqual(await next(A, 'auditor'), ['Cirurgia executada']);
  assert.deepEqual(await next(A, 'nir'), ['AIH cancelada']);
  assert.deepEqual(await next(A, 'pitstop'), []);
  assert.deepEqual((await next(A, 'total')).sort(), ['AIH cancelada', 'Cirurgia executada']);
  assert.deepEqual((await next(A, 'ti')).sort(), ['AIH cancelada', 'Cirurgia executada']);

  // o auditor NÃO ganha as transições manuais (cancelar etc.) nem pula para outros status
  const patch = (id, status, role) => call('PATCH', `/aihs/${id}/status`, { status }, as(role));
  for (const status of ['AIH cancelada', 'Em tratativa pelo NIR', 'Pronto para envio', 'Agendada', 'Cirurgia cancelada']) {
    const r = await patch(A, status, 'auditor');
    assert.equal(r.status, 409, status); assert.equal(r.body.error.code, 'TRANSICAO_STATUS_INVALIDA');
    assert.deepEqual(r.body.error.details.allowed, ['Cirurgia executada']);
  }
  // e o NIR (aihs.status, sem aihs.audit) não faz a baixa direta
  let r = await patch(A, 'Cirurgia executada', 'nir');
  assert.equal(r.status, 409); assert.equal(r.body.error.code, 'TRANSICAO_STATUS_INVALIDA');
  assert.deepEqual(r.body.error.details.allowed, ['AIH cancelada']);
  // perfis sem nenhuma das duas permissões são barrados na rota
  for (const role of ['pitstop', 'callcenter']) assert.equal((await patch(A, 'Cirurgia executada', role)).status, 403, role);

  // baixa direta pelo auditor
  r = await patch(A, 'Cirurgia executada', 'auditor');
  assert.equal(r.status, 200); assert.equal(r.body.data.status, 'Cirurgia executada');
  assert.deepEqual(await next(A, 'auditor'), []); // final
  assert.equal((await patch(A, 'Cirurgia executada', 'auditor')).status, 409);
  assert.equal((await patch(A, 'AIH cancelada', 'ti')).status, 409);

  // o histórico registra o auditor como responsável
  const h = (await call('GET', `/aihs/${A}/status-history`, undefined, as('auditor'))).body.data;
  const last = h.periods[h.periods.length - 1];
  assert.equal(h.currentStatus, 'Cirurgia executada');
  assert.equal(last.status, 'Cirurgia executada'); assert.equal(last.previousStatus, 'Novo sem tratativa');
  assert.equal(String(last.changedBy.id), String(auth.auditor.user.id));

  // só vale a partir de "Novo sem tratativa": depois do PIT STOP o auditor não pode mais
  assert.equal((await call('PUT', `/aihs/${B}/checklist`, CHECKLIST, as('pitstop'))).status, 200);
  assert.equal((await call('GET', `/aihs/${B}`)).body.data.status, 'Em tratativa pelo PIT STOP');
  r = await patch(B, 'Cirurgia executada', 'auditor');
  assert.equal(r.status, 409); assert.equal(r.body.error.code, 'TRANSICAO_STATUS_INVALIDA');
  assert.deepEqual(r.body.error.details.allowed, []);
  assert.deepEqual(await next(B, 'auditor'), []);

  // urgência segue somente leitura, inclusive para o auditor
  r = await patch('35260000006', 'Cirurgia executada', 'auditor');
  assert.equal(r.status, 409); assert.equal(r.body.error.code, 'AIH_URGENCIA_SOMENTE_LEITURA');
  assert.deepEqual(await next('35260000006', 'auditor'), []);

  // o auditor só consulta o resto: não cadastra, não marca duplicada, não mexe em exames
  assert.equal((await call('POST', '/aihs', body('35260000093'), as('auditor'))).status, 403);
  assert.equal((await call('POST', `/aihs/${B}/duplicate`, undefined, as('auditor'))).status, 403);
  assert.equal((await call('POST', `/aihs/${B}/exams`, { name: 'X', category: 'Imagem' }, as('auditor'))).status, 403);
  assert.equal((await call('GET', '/aihs', undefined, as('auditor'))).status, 200);
});

/* ------------------- devolução do checklist ao PIT STOP (migration 017) ------------------- */
// Cada teste cria as próprias AIHs (35260000100 a 35260000104), sem depender do estado deixado pelos outros.

const AIH_DEVOLUCAO = (id, origin = 'Ambulatorial') => ({
  id, patientId: 3, procedureCode: '0407040100', specialty: 'Cirurgia Geral',
  doctor: 'Dr. Teste', requestedAt: '2026-11-30T10:00:00Z', origin,
});
const novaAih = async (id, origin) => {
  const r = await call('POST', '/aihs', AIH_DEVOLUCAO(id, origin), as('nir'));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return id;
};
const enviarChecklist = (id, body, role = 'pitstop') => call('PUT', `/aihs/${id}/checklist`, body, as(role));
const devolver = (id, body, role = 'nir') => call('POST', `/aihs/${id}/checklist/return`, body, as(role));
const statusDa = async (id) => (await call('GET', `/aihs/${id}`)).body.data.status;
const checklistDa = async (id) => (await call('GET', `/aihs/${id}/checklist`)).body.data;
const devolucoesDa = async (id, role = 'nir') => (await call('GET', `/aihs/${id}/checklist/returns`, undefined, as(role))).body;

test('devolução do checklist: fluxo completo (devolve, PIT STOP reenvia, encerra) e segunda rodada preserva a primeira', async () => {
  const A = await novaAih('35260000100');

  // PIT STOP marca os quatro itens: a AIH vai para o NIR; sem devolução e sem histórico
  let r = await enviarChecklist(A, ALL_OK);
  assert.equal(r.status, 200);
  assert.equal(await statusDa(A), 'Em tratativa pelo NIR');
  let c = await checklistDa(A);
  assert.equal(c.pendingReturn, null);
  assert.deepEqual([c.requiredField, c.field22, c.opme, c.personalDocument], [true, true, true, true]); // resposta atual preservada
  assert.deepEqual(await devolucoesDa(A), { data: [], meta: { total: 0 } });

  // NIR devolve opme e personalDocument (enviados fora da ordem do checklist), com motivo e notas
  r = await devolver(A, {
    reason: 'Documentos ilegíveis',
    items: [{ item: 'personalDocument', note: 'Cartão SUS ilegível' }, { item: 'opme', note: 'Falta cotação' }],
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const first = r.body.data;
  assert.equal(typeof first.id, 'number');
  assert.equal(first.aihId, A);
  assert.ok(!Number.isNaN(Date.parse(first.returnedAt)));
  assert.equal(String(first.returnedBy.id), String(auth.nir.user.id)); // o responsável sai do usuário logado
  assert.equal(first.returnedBy.name, auth.nir.user.name);
  assert.equal(first.reason, 'Documentos ilegíveis');
  assert.equal(first.resolvedAt, null);
  assert.deepEqual(first.items, [{ item: 'opme', note: 'Falta cotação' }, { item: 'personalDocument', note: 'Cartão SUS ilegível' }]); // ordem canônica
  assert.deepEqual(r.body.meta, { aihStatusAlterado: { aihId: A, from: 'Em tratativa pelo NIR', to: 'Em tratativa pelo PIT STOP' } });

  // AIH volta ao PIT STOP; itens devolvidos viram false e os demais seguem true; pendingReturn preenchido
  assert.equal(await statusDa(A), 'Em tratativa pelo PIT STOP');
  c = await checklistDa(A);
  assert.deepEqual([c.requiredField, c.field22, c.opme, c.personalDocument], [true, true, false, false]);
  assert.deepEqual(c.pendingReturn, first);

  // histórico de status: o NIR é o responsável pela volta ao PIT STOP
  let h = (await call('GET', `/aihs/${A}/status-history`)).body.data;
  let last = h.periods[h.periods.length - 1];
  assert.equal(h.currentStatus, 'Em tratativa pelo PIT STOP');
  assert.equal(last.status, 'Em tratativa pelo PIT STOP'); assert.equal(last.previousStatus, 'Em tratativa pelo NIR');
  assert.equal(String(last.changedBy.id), String(auth.nir.user.id));

  // reenvio parcial (opme sim, documento não): a devolução continua aberta e a AIH continua no PIT STOP
  r = await enviarChecklist(A, { ...ALL_OK, personalDocument: false });
  assert.equal(r.status, 200);
  assert.equal(r.body.meta.aihStatusAlterado, null);
  assert.equal(await statusDa(A), 'Em tratativa pelo PIT STOP');
  assert.deepEqual((await checklistDa(A)).pendingReturn, first);
  assert.equal((await devolucoesDa(A)).data[0].resolvedAt, null);

  // reenvio dos quatro itens: encerra a devolução e a AIH volta para o NIR (responsável: PIT STOP)
  r = await enviarChecklist(A, ALL_OK);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.meta.aihStatusAlterado, { aihId: A, from: 'Em tratativa pelo PIT STOP', to: 'Em tratativa pelo NIR' });
  assert.equal(await statusDa(A), 'Em tratativa pelo NIR');
  assert.equal((await checklistDa(A)).pendingReturn, null);
  h = (await call('GET', `/aihs/${A}/status-history`)).body.data;
  last = h.periods[h.periods.length - 1];
  assert.equal(String(last.changedBy.id), String(auth.pitstop.user.id));

  // GET do histórico: uma devolução, agora resolvida, com tudo que foi registrado
  let list = await devolucoesDa(A);
  assert.equal(list.meta.total, 1);
  const firstResolved = list.data[0];
  assert.equal(firstResolved.id, first.id);
  assert.ok(firstResolved.resolvedAt && !Number.isNaN(Date.parse(firstResolved.resolvedAt)));
  assert.deepEqual({ ...firstResolved, resolvedAt: null }, first); // só resolvedAt mudou

  // segunda rodada: nova devolução (sem motivo e sem nota); a primeira fica íntegra
  r = await devolver(A, { items: [{ item: 'requiredField' }] });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const second = r.body.data;
  assert.notEqual(second.id, first.id);
  assert.equal(second.reason, null);
  assert.deepEqual(second.items, [{ item: 'requiredField', note: null }]);
  assert.equal(second.resolvedAt, null);
  assert.equal(await statusDa(A), 'Em tratativa pelo PIT STOP');
  c = await checklistDa(A);
  assert.deepEqual([c.requiredField, c.field22, c.opme, c.personalDocument], [false, true, true, true]);

  list = await devolucoesDa(A, 'pitstop'); // todos os perfis consultam; mais recente primeiro
  assert.equal(list.meta.total, 2);
  assert.deepEqual(list.data.map((d) => d.id), [second.id, first.id]);
  assert.deepEqual(list.data[0], second);
  assert.deepEqual(list.data[1], firstResolved); // primeira rodada preservada integralmente

  // o PIT STOP reenvia e a segunda rodada também é encerrada; continuam duas no histórico
  assert.equal((await enviarChecklist(A, ALL_OK)).status, 200);
  list = await devolucoesDa(A);
  assert.equal(list.meta.total, 2);
  assert.ok(list.data[0].resolvedAt);
  assert.deepEqual(list.data[1], firstResolved);
  assert.equal(await statusDa(A), 'Em tratativa pelo NIR');
});

test('devolução do checklist: regras de status, checklist, itens e devolução aberta', async () => {
  // checklist inexistente: 404 (AIH nova ainda não tem checklist)
  const A = await novaAih('35260000101');
  let r = await devolver(A, { items: [{ item: 'opme' }] });
  assert.equal(r.status, 404); assert.equal(r.body.error.code, 'NOT_FOUND');
  assert.equal((await devolver('99999999999', { items: [{ item: 'opme' }] })).status, 404); // AIH inexistente
  assert.equal((await call('GET', '/aihs/99999999999/checklist/returns')).status, 404);

  // status que não permite: Novo sem tratativa (checklist vazio) e Em tratativa pelo PIT STOP (sem devolução aberta)
  assert.equal((await enviarChecklist(A, NONE_OK)).status, 200);
  r = await devolver(A, { items: [{ item: 'opme' }] });
  assert.equal(r.status, 409); assert.equal(r.body.error.code, 'AIH_STATUS_NAO_PERMITE_DEVOLUCAO');
  assert.deepEqual(r.body.error.details, { status: 'Novo sem tratativa', allowed: ['Em tratativa pelo NIR'] });
  assert.equal((await enviarChecklist(A, { ...NONE_OK, requiredField: true })).status, 200);
  r = await devolver(A, { items: [{ item: 'requiredField' }] });
  assert.equal(r.status, 409); assert.equal(r.body.error.code, 'AIH_STATUS_NAO_PERMITE_DEVOLUCAO');
  assert.equal(r.body.error.details.status, 'Em tratativa pelo PIT STOP');
  assert.deepEqual(r.body.error.details.allowed, ['Em tratativa pelo NIR']);
  assert.equal((await devolucoesDa(A)).meta.total, 0); // nada foi gravado

  // item não marcado pelo PIT STOP: 422 (desmarcar depois não rebaixa o status, então a AIH segue no NIR)
  const B = await novaAih('35260000102');
  assert.equal((await enviarChecklist(B, ALL_OK)).status, 200);
  assert.equal((await enviarChecklist(B, { ...ALL_OK, opme: false })).status, 200);
  assert.equal(await statusDa(B), 'Em tratativa pelo NIR');
  r = await devolver(B, { items: [{ item: 'opme' }] });
  assert.equal(r.status, 422); assert.equal(r.body.error.code, 'ITEM_NAO_MARCADO_PELO_PITSTOP');
  assert.deepEqual(r.body.error.details.map((d) => d.item), ['opme']);
  r = await devolver(B, { items: [{ item: 'requiredField', note: 'ok' }, { item: 'opme' }, { item: 'personalDocument' }] }); // só opme é inválido
  assert.equal(r.status, 422); assert.equal(r.body.error.code, 'ITEM_NAO_MARCADO_PELO_PITSTOP');
  assert.deepEqual(r.body.error.details.map((d) => d.item), ['opme']);
  // nada foi gravado: status, checklist e histórico intactos
  assert.equal(await statusDa(B), 'Em tratativa pelo NIR');
  const cb = await checklistDa(B);
  assert.deepEqual([cb.requiredField, cb.field22, cb.opme, cb.personalDocument, cb.pendingReturn], [true, true, false, true, null]);
  assert.equal((await devolucoesDa(B)).meta.total, 0);

  // devolução válida e, com ela aberta, nova tentativa: 409 DEVOLUCAO_ABERTA_EXISTENTE
  r = await devolver(B, { items: [{ item: 'requiredField', note: 'Campo 3 vazio' }] });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const open = r.body.data;
  r = await devolver(B, { items: [{ item: 'field22' }] });
  assert.equal(r.status, 409); assert.equal(r.body.error.code, 'DEVOLUCAO_ABERTA_EXISTENTE');
  assert.equal(r.body.error.details.returnId, open.id);
  const lb = await devolucoesDa(B);
  assert.equal(lb.meta.total, 1);
  assert.deepEqual(lb.data[0], open);
  assert.deepEqual((await checklistDa(B)).pendingReturn, open);

  // AIH de urgência: somente leitura (a regra vem antes de qualquer outra)
  const U = await novaAih('35260000104', 'Urgência');
  r = await devolver(U, { items: [{ item: 'opme' }] });
  assert.equal(r.status, 409); assert.equal(r.body.error.code, 'AIH_URGENCIA_SOMENTE_LEITURA');
});

test('devolução do checklist: validação do corpo (422) e do responsável', async () => {
  const C = await novaAih('35260000103');
  assert.equal((await enviarChecklist(C, ALL_OK)).status, 200);
  const invalid = async (body, label) => {
    const r = await devolver(C, body);
    assert.equal(r.status, 422, `${label}: ${r.status} ${JSON.stringify(r.body)}`);
    assert.equal(r.body.error.code, 'VALIDATION_ERROR', label);
  };
  await invalid({ items: [] }, 'items vazio');
  await invalid({}, 'sem items');
  await invalid({ reason: 'x' }, 'sem items (só motivo)');
  await invalid({ items: [{ item: 'opme' }, { item: 'opme', note: 'repetido' }] }, 'itens duplicados');
  await invalid({ items: [{ item: 'cpf' }] }, 'item inválido');
  await invalid({ items: [{ note: 'sem item' }] }, 'item ausente');
  await invalid({ items: [{ item: 'opme', extra: 1 }] }, 'campo extra no item');
  await invalid({ items: [{ item: 'opme' }], extra: 1 }, 'campo extra no corpo');
  await invalid({ items: [{ item: 'opme' }], returnedBy: { id: '1', name: 'Fulano' } }, 'responsável no corpo (só vem de req.user)');
  await invalid({ items: [{ item: 'opme' }], reason: 'x'.repeat(501) }, 'motivo acima de 500');
  await invalid({ items: [{ item: 'opme', note: 'x'.repeat(256) }] }, 'nota acima de 255');
  assert.equal((await call('POST', '/aihs/abc/checklist/return', { items: [{ item: 'opme' }] }, as('nir'))).status, 422); // número da AIH inválido
  // limites aceitos: motivo com 500 e nota com 255 caracteres
  const r = await devolver(C, { reason: 'x'.repeat(500), items: [{ item: 'field22', note: 'y'.repeat(255) }] });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.data.reason.length, 500);
  assert.equal(r.body.data.items[0].note.length, 255);
  assert.equal(r.body.data.returnedBy.name, auth.nir.user.name);
  // nada das tentativas inválidas foi gravado: só esta devolução
  assert.equal((await devolucoesDa(C)).meta.total, 1);
});

test('devolução do checklist: só NIR, Acesso total e TI devolvem; a volta NIR -> PIT STOP não existe por PATCH', async () => {
  const D = await novaAih('35260000105');
  assert.equal((await enviarChecklist(D, ALL_OK)).status, 200);
  const body = { items: [{ item: 'opme', note: 'Falta cotação' }] };
  for (const role of ['pitstop', 'callcenter', 'auditor']) {
    const r = await devolver(D, body, role);
    assert.equal(r.status, 403, `${role}: ${r.status}`);
  }
  assert.equal((await rawCall('POST', `/aihs/${D}/checklist/return`, body, {})).status, 401); // sem token
  assert.equal(await statusDa(D), 'Em tratativa pelo NIR'); // nenhum 403 gravou nada
  assert.equal((await devolucoesDa(D)).meta.total, 0);

  // PATCH /aihs/:id/status NÃO leva do NIR para o PIT STOP, nem para quem tem acesso total
  for (const role of ['nir', 'total', 'ti']) {
    const r = await call('PATCH', `/aihs/${D}/status`, { status: 'Em tratativa pelo PIT STOP' }, as(role));
    assert.equal(r.status, 409, role); assert.equal(r.body.error.code, 'TRANSICAO_STATUS_INVALIDA', role);
    assert.ok(!r.body.error.details.allowed.includes('Em tratativa pelo PIT STOP'), role);
  }
  assert.equal(await statusDa(D), 'Em tratativa pelo NIR');

  // Acesso total e TI devolvem (a segunda devolução só é possível depois de a primeira ser encerrada)
  let r = await devolver(D, body, 'total');
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(String(r.body.data.returnedBy.id), String(auth.total.user.id));
  assert.equal((await enviarChecklist(D, ALL_OK)).status, 200);
  r = await devolver(D, body, 'ti');
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(String(r.body.data.returnedBy.id), String(auth.ti.user.id));
  assert.equal((await devolucoesDa(D)).meta.total, 2);
});

(async () => {
  let failed = 0;
  await setupUsers();
  for (const [name, fn] of tests) {
    try {
      await fn();
      console.log(`  ok   ${name}`);
    } catch (err) {
      failed += 1;
      console.log(`  FAIL ${name}\n       ${err.message.split('\n').join('\n       ')}`);
    }
  }
  server.close();
  console.log(failed ? `\n${failed} teste(s) falharam` : `\n${tests.length} testes passaram`);
  process.exit(failed ? 1 : 0);
})();
