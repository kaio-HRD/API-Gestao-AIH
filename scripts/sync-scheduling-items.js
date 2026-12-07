// Sincroniza os itens de agendamento (Oracle MV -> tabela scheduling_items do Postgres).
//
//   npm run sync:items                 lê do Oracle (credenciais do .env) e grava no Postgres (DATABASE_URL)
//   npm run sync:items:mock            usa dados fictícios no lugar do Oracle
//   npm run sync:items -- --dry-run    só mostra como cada linha vira item (não grava nada; precisa de Oracle ou --mock)
//
// Usa o MESMO caminho de POST /api/scheduling-items/sync (service), então o resultado é idêntico.
process.env.REPOSITORY = 'postgres';
if (process.argv.includes('--mock')) process.env.AIH_SYNC_SOURCE = 'mock';

const dryRun = process.argv.includes('--dry-run');

(async () => {
  const service = require('../src/services/schedulingItem.service');

  if (dryRun) {
    const rows = await service.fetchRows();
    console.log(`${rows.length} linhas lidas\n`);
    const seen = new Set();
    for (const row of rows) {
      const m = service.mapRow(row);
      if (m.skip) { console.log(`  PULADA    ${m.skip}`); continue; }
      if (seen.has(m.item.code)) { console.log(`  REPETIDA  item ${m.item.code} (ignorada)`); continue; }
      seen.add(m.item.code);
      console.log(`  OK        ${String(m.item.code).padStart(4)} | ${m.item.type} | ${m.item.active ? 'ativo' : 'inativo'} | ${m.item.name}`);
    }
    return;
  }

  const { data, meta } = await service.sync();
  console.log('Resultado:', JSON.stringify(data));
  if (meta?.skippedReasons) console.log('Puladas:', meta.skippedReasons);
})()
  .catch((e) => { console.error('Falhou:', e.message); process.exitCode = 1; })
  .finally(async () => {
    if (!dryRun) await require('../src/repositories/postgres/pool').getPool().end().catch(() => {});
  });
