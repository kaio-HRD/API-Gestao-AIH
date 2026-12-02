/**
 * Procedimentos SIGTAP de EXEMPLO (código no formato NN.NN.NN.NNN-N, flag de alto custo).
 * highCost espelha procedures_hight_cost.high_cost (no Postgres vem da tabela; aqui só alimenta o modo memory e o seed).
 * ATENÇÃO: nomes e códigos aqui são ilustrativos. Valide contra a tabela oficial
 * do SIGTAP (DATASUS) antes de usar em produção.
 */
const PROCEDURES = Object.freeze([
  { code: '04.07.03.002-6', name: 'Colecistectomia', highCost: false, specialty: 'Cirurgia Geral' },
  { code: '04.07.04.010-0', name: 'Herniorrafia inguinal', highCost: false, specialty: 'Cirurgia Geral' },
  { code: '04.08.04.009-0', name: 'Artroplastia total de quadril', highCost: true, specialty: 'Ortopedia' },
  { code: '04.05.05.037-0', name: 'Facoemulsificação com implante de lente intraocular', highCost: false, specialty: 'Oftalmologia' },
  { code: '04.09.06.013-2', name: 'Histerectomia total', highCost: false, specialty: 'Ginecologia' },
  { code: '04.06.01.064-0', name: 'Revascularização do miocárdio', highCost: true, specialty: 'Cardiologia' },
  { code: '04.04.01.048-2', name: 'Amigdalectomia', highCost: false, specialty: 'Otorrinolaringologia' },
  { code: '04.09.01.023-6', name: 'Prostatectomia', highCost: false, specialty: 'Urologia' },
]);

module.exports = { PROCEDURES };
