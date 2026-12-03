
const {
  fetchAihsFromOracle,
  toYmd
} = require('./database');

async function main() {
  try {
    const resultado = await fetchAihsFromOracle({
      from: toYmd(new Date('2026-01-01')),
      to: toYmd(new Date('2026-12-31'))
    });

    console.log('Registros encontrados:', resultado.length);
    console.table(resultado);

  } catch (error) {
    console.error('Erro ao consultar Oracle:', error);
  }
}

main();
