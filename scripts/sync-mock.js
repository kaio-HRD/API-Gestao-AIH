// Sincronização Oracle -> Postgres com dados MOCK (não toca no Oracle).
//
//   npm run sync:mock:dry                       só mostra como cada linha vira paciente/AIH (sem banco)
//   npm run sync:mock                           grava no Postgres (DATABASE_URL do .env)
//   npm run sync:mock -- --from 2026-10-01 --to 2026-12-31
//   npm run sync:mock -- --export               grava data/mock-aihs.json para você editar
//   AIH_SYNC_MOCK_FILE=data/mock-aihs.json npm run sync:mock    usa o seu JSON
//
// Usa o MESMO caminho do endpoint POST /api/aihs/sync (mapRow + upsertBatch); só a fonte das linhas muda.
process.env.AIH_SYNC_SOURCE = 'mock';
process.env.REPOSITORY = 'postgres';

const fs = require('node:fs');
const path = require('node:path');

const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };

(async () => {
  if (flag('export')) {
    const { ROWS } = require('../src/mocks/oracleAihRows');
    const file = path.join(__dirname, '..', 'data', 'mock-aihs.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(ROWS, null, 2));
    console.log(`Gravado ${file} (${ROWS.length} linhas). Edite e rode com AIH_SYNC_MOCK_FILE=data/mock-aihs.json`);
    return;
  }

  const { sync, mapRow } = require('../src/services/aihSync.service');
  const { fetchMockAihs } = require('../src/mocks/oracleAihRows');
  const { toYmd } = require('../src/utils/date');
  const from = opt('from');
  const to = opt('to');

  if (flag('dry-run')) {
    const d = new Date(); const back = new Date(Date.now() - (Number(process.env.AIH_SYNC_DAYS_BACK) || 7) * 86400000);
    const range = { from: from || toYmd(back), to: to || toYmd(d) };
    const rows = await fetchMockAihs(range);
    console.log(`Janela ${range.from} → ${range.to}: ${rows.length} linhas do "Oracle"\n`);
    const seen = new Set();
    for (const row of rows) {
      const m = mapRow(row);
      if (m.skip) { console.log(`  PULADA   ${m.skip}`); continue; }
      if (seen.has(m.aih.id)) { console.log(`  DUPLICADA no select (ignorada) AIH ${m.aih.id}`); continue; }
      seen.add(m.aih.id);
      console.log(`  OK       AIH ${m.aih.id} | ${m.aih.status} | ${m.aih.origin} | ${m.aih.procedureCode} | ${m.patient.name} (pront. ${m.patient.prontuario}, cpf ${m.patient.cpf})`);
    }
    return;
  }

  try {
    const { data, meta } = await sync({ ...(from && { from }), ...(to && { to }) });
    console.log('Resultado:', JSON.stringify(data));
    if (meta?.skippedReasons) console.log('Puladas:', meta.skippedReasons);
  } finally {
    await require('../src/repositories/postgres/pool').getPool().end();
  }
})().catch((e) => { console.error('Falhou:', e.message); process.exit(1); });
