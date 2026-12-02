// Teste de fumaça: sobe a app em porta aleatória e exercita as regras principais.
// Uso: npm run smoke
process.env.NODE_ENV = 'test';
const assert = require('node:assert/strict');
const http = require('node:http');
const app = require('../src/app');

const server = http.createServer(app).listen(0);
const base = `http://127.0.0.1:${server.address().port}/api/`;

async function call(method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('health', async () => {
  const r = await call('GET', '/health');
  assert.equal(r.status, 200);
  assert.equal(r.body.data.status, 'ok');
});

test('dashboard aih-status', async () => {
  const r = await call('GET', '/dashboard/aih-status');
  assert.deepEqual(r.body.data, { novas: 2, emTratativas: 2, prontasEnvio: 1, reguladasCore: 2 });
});

test('dashboard pending-exams ignora urgência e AIH cancelada/duplicada', async () => {
  const r = await call('GET', '/dashboard/pending-exams');
  // Pendentes de pacientes com AIH aberta: Maria (US=Imagem), José (RX=Imagem), Carlos (Audiometria=Não classificado)
  assert.deepEqual(r.body.data, { imagem: 2, laboratorial: 0, naoClassificado: 1, total: 3 });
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
});

test('urgência é somente leitura (409) em AIH, exames, consultas e contatos', async () => {
  const code = 'AIH_URGENCIA_SOMENTE_LEITURA';
  let r = await call('PATCH', '/aihs/35260000006/status', { status: 'Pronto envio' });
  assert.equal(r.status, 409); assert.equal(r.body.error.code, code);
  r = await call('POST', '/aihs/35260000006/duplicate');
  assert.equal(r.status, 409); assert.equal(r.body.error.code, code);
  r = await call('POST', '/patients/6/exams', { name: 'Teste' });
  assert.equal(r.status, 409); assert.equal(r.body.error.code, code);
  r = await call('POST', '/patients/6/consultations', { specialty: 'Cardiologia' });
  assert.equal(r.status, 409);
  r = await call('PATCH', '/exams/9', { status: 'Pendente' });
  assert.equal(r.status, 409);
  r = await call('DELETE', '/exams/9');
  assert.equal(r.status, 409);
  r = await call('POST', '/patients/6/contacts', { reason: 'Exames', outcome: 'Atendeu' });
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
  r = await call('PATCH', '/aihs/35260000011/status', { status: 'Pronto envio' });
  assert.equal(r.body.error.code, 'AIH_DUPLICADA_IRREVERSIVEL');
  r = await call('POST', '/aihs/35260000009/duplicate');
  assert.equal(r.body.error.code, 'AIH_CANCELADA_NAO_DUPLICAVEL');
  r = await call('PATCH', '/aihs/35260000001/status', { status: 'AIH duplicada' });
  assert.equal(r.status, 422);
});

test('transição automática para "Pronto envio" após concluir pendências', async () => {
  // Carlos (7): único exame pendente; consulta já concluída
  let r = await call('PATCH', '/exams/10', { status: 'Concluído' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.meta.aihsPromovidas, [{ aihId: '35260000008', from: 'Em tratativa pelo NIR', to: 'Pronto envio' }]);
  assert.equal((await call('GET', '/aihs/35260000008')).body.data.status, 'Pronto envio');

  // José (2): exame + consulta pendentes -> só promove quando os dois acabarem
  r = await call('PATCH', '/exams/3', { status: 'Concluído' });
  assert.deepEqual(r.body.meta.aihsPromovidas, []);
  r = await call('PATCH', '/consultations/2', { status: 'Concluída' });
  assert.equal(r.body.meta.aihsPromovidas.length, 1);
  assert.equal((await call('GET', '/aihs/35260000002')).body.data.status, 'Pronto envio');
});

test('exames: criar, filtrar, validar e remover', async () => {
  let r = await call('POST', '/patients/1/exams', { name: 'Raio-X', category: 'Imagem' });
  assert.equal(r.status, 201);
  assert.equal(r.body.data.status, 'Pendente');
  const id = r.body.data.id;
  r = await call('GET', '/patients/1/exams?category=Imagem&status=Pendente');
  assert.ok(r.body.data.some((e) => e.id === id));
  assert.equal((await call('PATCH', `/exams/${id}`, {})).status, 422);
  assert.equal((await call('DELETE', `/exams/${id}`)).status, 204);
  assert.equal((await call('DELETE', `/exams/${id}`)).status, 404);
});

test('contatos: limites e 409 LIMITE_TENTATIVAS (sem cancelar a AIH)', async () => {
  let r = await call('GET', '/patients/8/contacts/limits');
  const cir = r.body.data.limits.find((l) => l.reason === 'Cirurgia');
  assert.deepEqual([cir.used, cir.limit, cir.reached], [3, 3, true]);

  r = await call('POST', '/patients/8/contacts', { reason: 'Cirurgia', outcome: 'Não compareceu', aihId: '35260000009' });
  assert.equal(r.status, 409);
  assert.equal(r.body.error.code, 'LIMITE_TENTATIVAS');
  assert.equal(r.body.error.details.canCancelAih, true);
  assert.equal((await call('GET', '/aihs/35260000009')).body.data.status, 'AIH cancelada');

  // Exames: 5 tentativas (Maria já tem 2)
  for (let i = 0; i < 3; i += 1) {
    r = await call('POST', '/patients/1/contacts', { reason: 'Exames', outcome: 'Não atendeu', aihId: '35260000001' });
    assert.equal(r.status, 201);
  }
  assert.equal(r.body.meta.attempts.reached, true);
  r = await call('POST', '/patients/1/contacts', { reason: 'Exames', outcome: 'Atendeu' });
  assert.equal(r.status, 409);

  r = await call('POST', '/patients/2/contacts', { reason: 'Consulta', outcome: 'Atendeu', aihId: '35260000001' });
  assert.equal(r.status, 422); // AIH de outro paciente
});

test('consultas: criar e listar', async () => {
  let r = await call('POST', '/patients/4/consultations', { specialty: 'Anestesiologia' });
  assert.equal(r.status, 201);
  r = await call('GET', '/patients/4/consultations');
  assert.equal(r.body.data.length, 2);
});

test('lookups e GET /patients/:id/aihs', async () => {
  const l = await call('GET', '/lookups');
  assert.equal(l.body.data.aihStatuses.length, 8);
  assert.ok(l.body.data.procedures[0].code);
  const a = await call('GET', '/patients/1/aihs');
  assert.equal(a.body.data.length, 2);
});

test('JSON inválido devolve 400', async () => {
  const res = await fetch(`${base}/aihs`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{oops' });
  assert.equal(res.status, 400);
});

(async () => {
  let failed = 0;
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
