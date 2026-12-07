/**
 * Linhas no MESMO formato que o select de src/database.js (fetchSchedulingItemsFromOracle) devolve:
 *   CD_ITEM_AGENDAMENTO, DS_ITEM_AGENDAMENTO, TP_ITEM, SN_ATIVO
 *
 * Usadas quando AIH_SYNC_SOURCE=mock. As 17 primeiras são as do MV (descrições idênticas, com os espaços
 * sobrando no fim de alguns nomes); as duas últimas existem só para exercitar regras do service
 * (o campo `_caso` é documentação; o mapRow ignora).
 */
const row = (CD_ITEM_AGENDAMENTO, DS_ITEM_AGENDAMENTO, TP_ITEM) => ({
  CD_ITEM_AGENDAMENTO, DS_ITEM_AGENDAMENTO, TP_ITEM, SN_ATIVO: 'S',
});

const ROWS = [
  row(1, 'CONSULTA MEDICA ESPECIALIZADA VASCULAR', 'A'),
  row(2, 'CONSULTA ESPECIALIZADA EM CIRURGIA GERAL-/BARIATRICA', 'A'),
  row(3, 'CONSULTA CLINICO GERAL', 'A'),
  row(4, 'CONSULTA MEDICA ESPECIALIZADA CIRURGIA GERAL', 'A'),
  row(5, 'CONSULTA MEDICA ESPECIALIZADA EM ORTOPEDIA', 'A'),
  row(6, 'CONSULTA MEDICA ESPECIALIZADA DE GINECOLOGIA', 'A'),
  row(7, 'CONSULTA MEDICA ESPECIALIZA EM CARDIOLOGIA CIRURGICA', 'A'),
  row(8, 'ESCLEROTERAPIA POR VEIAS (UNILATERAL)', 'A'),
  row(9, 'ULTRASSONOGRAFIA DE DOPPLER DE MEMBROS INFERIORES ARTERIAL', 'I'),
  row(11, 'COLONOSCOPIA', 'I'),
  row(12, 'ENDOSCOPIA', 'I'),
  row(13, 'ULTRASSONOGRAFIA DE ARTICULACAO', 'I'),
  row(14, 'ULTRASSONOGRAFIA TRANSVAGINAL', 'I'),
  row(15, 'ULTRASSONOGRAFIA DE ABDOMEM TOTAL ', 'I'),
  row(16, 'ULTRASSON DE BOLSA ESCROTAL', 'I'),
  row(17, 'ELETROCARDIOGRAMA', 'I'),
  row(18, 'CONSULTA ESPECIALIZADA EM GASTROENTEROLOGIA GERAL ', 'A'),

  { _caso: 'repetida no select -> deduplicada pelo código', ...row(3, 'CONSULTA CLINICO GERAL', 'A') },
  { _caso: 'tipo fora de I/A -> ignorada (aparece em meta.skippedReasons)', ...row(90, 'EXAME DE OUTRO TIPO', 'L') },
];

/** Cópias sem `_caso`, como se viessem do Oracle. */
async function fetchMockSchedulingItems() {
  return ROWS.map(({ _caso, ...r }) => ({ ...r }));
}

module.exports = { fetchMockSchedulingItems, ROWS };
