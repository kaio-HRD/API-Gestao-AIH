const { COST } = require('./enums');

/**
 * Procedimentos SIGTAP de EXEMPLO (código no formato NN.NN.NN.NNN-N, custo padrão).
 * ATENÇÃO: nomes e códigos aqui são ilustrativos. Valide contra a tabela oficial
 * do SIGTAP (DATASUS) antes de usar em produção.
 */
const PROCEDURES = Object.freeze([
  { code: '04.07.03.002-6', name: 'Colecistectomia', defaultCost: COST.MEDIO, specialty: 'Cirurgia Geral' },
  { code: '04.07.04.010-0', name: 'Herniorrafia inguinal', defaultCost: COST.BAIXO, specialty: 'Cirurgia Geral' },
  { code: '04.08.04.009-0', name: 'Artroplastia total de quadril', defaultCost: COST.ALTO, specialty: 'Ortopedia' },
  { code: '04.05.05.037-0', name: 'Facoemulsificação com implante de lente intraocular', defaultCost: COST.MEDIO, specialty: 'Oftalmologia' },
  { code: '04.09.06.013-2', name: 'Histerectomia total', defaultCost: COST.MEDIO, specialty: 'Ginecologia' },
  { code: '04.06.01.064-0', name: 'Revascularização do miocárdio', defaultCost: COST.ALTO, specialty: 'Cardiologia' },
  { code: '04.04.01.048-2', name: 'Amigdalectomia', defaultCost: COST.BAIXO, specialty: 'Otorrinolaringologia' },
  { code: '04.09.01.023-6', name: 'Prostatectomia', defaultCost: COST.MEDIO, specialty: 'Urologia' },
]);

module.exports = { PROCEDURES };
