/**
 * Linhas FICTÍCIAS no MESMO formato que o select de src/database.js devolve (oracledb, OUT_FORMAT_OBJECT):
 *   AIH, DATA_AIH, COD_PROCEDIMENTO, PROCEDIMENTO, SOLICITANTE, ESPEC_PRINCIPAL_SOLICITANTE, STATUS_AIH,
 *   ORIGEM_AIH, CD_UNIDADE, UNIDADE_HOSPITALAR, NOME_PACIENTE, DATA_NASCIMENTO, NOME_MAE, CPF, PRONTUARIO,
 *   ATEND_AIH, MUNICIPIO_RESIDENCIA
 *
 * Usadas quando AIH_SYNC_SOURCE=mock. Cada linha exercita uma regra de aihSync.service.js (campo `_caso`
 * é só documentação; o mapRow ignora). As datas são relativas a "hoje", então a janela padrão
 * (AIH_SYNC_DAYS_BACK) sempre encontra dados.
 */
const fs = require('node:fs');
const path = require('node:path');
const env = require('../config/env');
const { toYmd } = require('../utils/date');

const daysAgo = (n, h = 10, m = 30) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(h, m, 0, 0);
  return d;
};
const birth = (y, mo, d) => new Date(y, mo - 1, d);

const base = {
  ORIGEM_AIH: 'INTERNAÇÃO',
  CD_UNIDADE: 1,
  UNIDADE_HOSPITALAR: 'HOSPITAL REGIONAL DE DOURADOS',
  STATUS_AIH: 'ASSINADO',
};

const ROWS = [
  { _caso: 'normal: paciente novo, CPF formatado com pontuação',
    ...base, AIH: 35269000001, DATA_AIH: daysAgo(1), COD_PROCEDIMENTO: '0407030026', PROCEDIMENTO: 'COLECISTECTOMIA',
    SOLICITANTE: 'DR. ROBERTO ALMEIDA', ESPEC_PRINCIPAL_SOLICITANTE: 'CIRURGIA GERAL', ATEND_AIH: 900001,
    NOME_PACIENTE: 'ANA BEATRIZ MOCK', DATA_NASCIMENTO: birth(1975, 5, 21), NOME_MAE: 'LUCIA MOCK', CPF: '123.456.789-09',
    PRONTUARIO: 200001, MUNICIPIO_RESIDENCIA: 'DOURADOS' },

  { _caso: 'duplicada pelo JOIN do editor: mesma AIH repetida -> deve ser deduplicada',
    ...base, AIH: 35269000001, DATA_AIH: daysAgo(1), COD_PROCEDIMENTO: '0407030026', PROCEDIMENTO: 'COLECISTECTOMIA',
    SOLICITANTE: 'DR. ROBERTO ALMEIDA', ESPEC_PRINCIPAL_SOLICITANTE: 'CIRURGIA GERAL', ATEND_AIH: 900001,
    NOME_PACIENTE: 'ANA BEATRIZ MOCK', DATA_NASCIMENTO: birth(1975, 5, 21), NOME_MAE: 'LUCIA MOCK', CPF: '12345678909',
    PRONTUARIO: 200001, MUNICIPIO_RESIDENCIA: 'DOURADOS' },

  { _caso: 'paciente JÁ existente no seed (prontuário 100001) + mesmo procedimento aberto -> possibleDuplicate na tela; cidade preenchida',
    ...base, AIH: 35269000002, DATA_AIH: daysAgo(2), COD_PROCEDIMENTO: '0407030026', PROCEDIMENTO: 'COLECISTECTOMIA',
    SOLICITANTE: 'DRA. CAMILA TORRES', ESPEC_PRINCIPAL_SOLICITANTE: 'CIRURGIA GERAL', ATEND_AIH: 900002,
    NOME_PACIENTE: 'Maria das Dores Silva', DATA_NASCIMENTO: birth(1958, 3, 14), NOME_MAE: 'Joana Pereira da Silva', CPF: '00000000001',
    PRONTUARIO: 100001, MUNICIPIO_RESIDENCIA: 'ITAPORÃ' },

  { _caso: 'procedimento de ALTO CUSTO (código existe em procedures_hight_cost) -> highCost=true na API',
    ...base, AIH: 35269000003, DATA_AIH: daysAgo(3), COD_PROCEDIMENTO: '0408040090', PROCEDIMENTO: 'ARTROPLASTIA TOTAL DE QUADRIL',
    SOLICITANTE: 'DR. HENRIQUE DUARTE', ESPEC_PRINCIPAL_SOLICITANTE: 'ORTOPEDIA', ATEND_AIH: 900003, STATUS_AIH: 'FECHADO',
    NOME_PACIENTE: 'JOÃO PAULO MOCK', DATA_NASCIMENTO: birth(1960, 11, 2), NOME_MAE: 'CLARA MOCK', CPF: '98765432100',
    PRONTUARIO: 200002, MUNICIPIO_RESIDENCIA: 'FÁTIMA DO SUL' },

  { _caso: 'cancelada no MV (CANCELADO) -> entra como "AIH cancelada"',
    ...base, AIH: 35269000004, DATA_AIH: daysAgo(4), COD_PROCEDIMENTO: '0409010236', PROCEDIMENTO: 'PROSTATECTOMIA',
    SOLICITANTE: 'DR. ANDRÉ GUIMARÃES', ESPEC_PRINCIPAL_SOLICITANTE: 'UROLOGIA', ATEND_AIH: 900004, STATUS_AIH: 'CANCELADO',
    NOME_PACIENTE: 'CARLOS MOCK', DATA_NASCIMENTO: birth(1950, 1, 9), NOME_MAE: 'ROSA MOCK', CPF: '11122233344',
    PRONTUARIO: 200003, MUNICIPIO_RESIDENCIA: 'DOURADOS' },

  { _caso: 'CPF com 10 dígitos (zero à esquerda perdido) -> repõe zero; sem município; status ABERTO',
    ...base, AIH: 35269000005, DATA_AIH: daysAgo(5), COD_PROCEDIMENTO: '0404010482', PROCEDIMENTO: 'AMIGDALECTOMIA',
    SOLICITANTE: 'DR. FELIPE MORAES', ESPEC_PRINCIPAL_SOLICITANTE: 'OTORRINOLARINGOLOGIA', ATEND_AIH: 900005, STATUS_AIH: 'ABERTO',
    NOME_PACIENTE: 'PEDRO MOCK', DATA_NASCIMENTO: birth(2012, 8, 30), NOME_MAE: 'TEREZA MOCK', CPF: '1234567890',
    PRONTUARIO: 200004, MUNICIPIO_RESIDENCIA: null },

  { _caso: 'CPF nulo e mãe nula -> cpf NULL, mãe "Não informado"; nascimento nulo -> 1900-01-01',
    ...base, AIH: 35269000006, DATA_AIH: daysAgo(6), COD_PROCEDIMENTO: '0405050370', PROCEDIMENTO: 'FACOEMULSIFICAÇÃO COM IMPLANTE DE LENTE',
    SOLICITANTE: 'DRA. PATRÍCIA NUNES', ESPEC_PRINCIPAL_SOLICITANTE: 'OFTALMOLOGIA', ATEND_AIH: 900006,
    NOME_PACIENTE: 'SEM DADOS MOCK', DATA_NASCIMENTO: null, NOME_MAE: null, CPF: null,
    PRONTUARIO: 200005, MUNICIPIO_RESIDENCIA: 'DOURADOS' },

  { _caso: 'origem URGENCIA (o select real só traz TP_ATENDIMENTO=I; aqui testa o ramo) -> "Resolvida (urgência)"',
    ...base, ORIGEM_AIH: 'URGENCIA', AIH: 35269000007, DATA_AIH: daysAgo(1, 3, 10), COD_PROCEDIMENTO: '0406010640', PROCEDIMENTO: 'REVASCULARIZAÇÃO DO MIOCÁRDIO',
    SOLICITANTE: 'DR. MARCELO VIEIRA', ESPEC_PRINCIPAL_SOLICITANTE: 'CARDIOLOGIA', ATEND_AIH: 900007,
    NOME_PACIENTE: 'RAIMUNDO MOCK', DATA_NASCIMENTO: birth(1955, 11, 30), NOME_MAE: 'BENEDITA MOCK', CPF: '55566677788',
    PRONTUARIO: 200006, MUNICIPIO_RESIDENCIA: 'DOURADOS' },

  { _caso: 'texto longo do procedimento (>255) -> truncado em 255',
    ...base, AIH: 35269000008, DATA_AIH: daysAgo(2, 15, 0), COD_PROCEDIMENTO: '0409060132', PROCEDIMENTO: 'HISTERECTOMIA TOTAL '.repeat(30),
    SOLICITANTE: 'DRA. JULIANA PRADO', ESPEC_PRINCIPAL_SOLICITANTE: 'GINECOLOGIA', ATEND_AIH: 900008,
    NOME_PACIENTE: 'LUCIANA MOCK', DATA_NASCIMENTO: birth(1982, 2, 14), NOME_MAE: 'HELENA MOCK', CPF: '22233344455',
    PRONTUARIO: 200007, MUNICIPIO_RESIDENCIA: 'DOURADOS' },

  // ---- linhas inválidas: devem ser puladas (aparecem em meta.skippedReasons) ----
  { _caso: 'INVÁLIDA: número de AIH não numérico', ...base, AIH: 'ABC123', DATA_AIH: daysAgo(1), COD_PROCEDIMENTO: '0407030026', PROCEDIMENTO: 'X',
    NOME_PACIENTE: 'INVALIDA 1', PRONTUARIO: 299001 },
  { _caso: 'INVÁLIDA: sem prontuário', ...base, AIH: 35269000090, DATA_AIH: daysAgo(1), COD_PROCEDIMENTO: '0407030026', PROCEDIMENTO: 'X',
    NOME_PACIENTE: 'INVALIDA 2', PRONTUARIO: null },
  { _caso: 'INVÁLIDA: sem código de procedimento', ...base, AIH: 35269000091, DATA_AIH: daysAgo(1), COD_PROCEDIMENTO: null, PROCEDIMENTO: 'X',
    NOME_PACIENTE: 'INVALIDA 3', PRONTUARIO: 299003 },
  { _caso: 'INVÁLIDA: data da AIH inválida', ...base, AIH: 35269000092, DATA_AIH: 'não é data', COD_PROCEDIMENTO: '0407030026', PROCEDIMENTO: 'X',
    NOME_PACIENTE: 'INVALIDA 4', PRONTUARIO: 299004 },

  { _caso: 'FORA DA JANELA padrão (30 dias atrás): só entra com from/to maiores',
    ...base, AIH: 35269000010, DATA_AIH: daysAgo(30), COD_PROCEDIMENTO: '0409010236', PROCEDIMENTO: 'PROSTATECTOMIA',
    SOLICITANTE: 'DR. ANDRÉ GUIMARÃES', ESPEC_PRINCIPAL_SOLICITANTE: 'UROLOGIA', ATEND_AIH: 900010,
    NOME_PACIENTE: 'ANTIGO MOCK', DATA_NASCIMENTO: birth(1948, 6, 6), NOME_MAE: 'ANTIGA MOCK', CPF: '33344455566',
    PRONTUARIO: 200008, MUNICIPIO_RESIDENCIA: 'DOURADOS' },
];

function loadRows() {
  if (env.AIH_SYNC_MOCK_FILE) {
    const file = path.resolve(env.AIH_SYNC_MOCK_FILE);
    return JSON.parse(fs.readFileSync(file, 'utf8')); // datas como ISO; DATA_NASCIMENTO como 'YYYY-MM-DD'
  }
  return ROWS;
}

/**
 * Imita o filtro do Oracle: DATA_AIH entre from e to (YYYY-MM-DD, inclusivos). Devolve cópias sem `_caso`.
 * Linha com data inválida não passa por filtro algum e segue adiante, para o mapRow poder rejeitá-la.
 */
async function fetchMockAihs({ from, to }) {
  return loadRows()
    .filter((r) => {
      const date = r.DATA_AIH instanceof Date ? r.DATA_AIH : new Date(r.DATA_AIH);
      if (Number.isNaN(date.getTime())) return true;
      const day = toYmd(date);
      return day >= from && day <= to;
    })
    .map(({ _caso, ...row }) => row);
}

module.exports = { fetchMockAihs, ROWS };
