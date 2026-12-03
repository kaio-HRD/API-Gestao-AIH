const oracledb = require('oracledb');
const env = require('./config/env');
const { toYmd } = require('./utils/date');

oracledb.outFormat = oracledb.OUT_FORMAT_OBJECT;

// Modo Thick só é necessário para Oracle anterior à 12.1 (ORACLE_CLIENT_LIB_DIR).
// No modo Thin (padrão do node-oracledb 6+) não precisa de Instant Client.
let thickInitialized = false;
function initThickIfNeeded() {
  if (thickInitialized || !env.ORACLE_CLIENT_LIB_DIR) return;
  oracledb.initOracleClient({ libDir: env.ORACLE_CLIENT_LIB_DIR });
  thickInitialized = true;
}

async function getConnectionOracle() {
  initThickIfNeeded();
  const connection = await oracledb.getConnection({
    user: env.ORACLE_USER,
    password: env.ORACLE_PASSWORD,
    connectString: env.ORACLE_CONNECT_STRING,
  });
  if (env.ORACLE_CALL_TIMEOUT_MS > 0) connection.callTimeout = env.ORACLE_CALL_TIMEOUT_MS;
  return connection;
}

const sql = `
WITH PRESTADOR_ESP AS (
    -- Prestador e sua especialidade principal
    SELECT
        PR.CD_PRESTADOR,
        PR.NM_PRESTADOR NOME,
        ESPC.CD_ESPECIALID,
        ESPC.DS_ESPECIALID ESPECIALIDADE,
        EM.SN_ESPECIAL_PRINCIPAL
    FROM DBAMV.PRESTADOR PR
    INNER JOIN (
        SELECT
            CD_PRESTADOR,
            CD_ESPECIALID,
            SN_ESPECIAL_PRINCIPAL,
            ROW_NUMBER() OVER (
                PARTITION BY CD_PRESTADOR
                ORDER BY CASE
                    WHEN SN_ESPECIAL_PRINCIPAL = 'S' THEN 0
                    ELSE 1
                END
            ) AS RN
        FROM DBAMV.ESP_MED
    ) EM
        ON PR.CD_PRESTADOR = EM.CD_PRESTADOR
        AND EM.RN = 1
    INNER JOIN DBAMV.ESPECIALID ESPC
        ON EM.CD_ESPECIALID = ESPC.CD_ESPECIALID
),

LISTA_AIH AS (
    -- Documentos clínicos AIH
    SELECT
        DOCUMENTO.DH_CRIACAO DATA_AIH,
        DOCUMENTO.CD_DOCUMENTO_CLINICO AIH,

        -- Origem do atendimento
        DECODE(
            A.TP_ATENDIMENTO,
            'I', 'INTERNAÇÃO',
            'U', 'URGENCIA',
            'A', 'AMBULATORIO'
        ) ORIGEM_AIH,

        OA.DS_ORI_ATE ORIGEM_ATENDIMENTO,

        -- Atendimento e paciente
        A.CD_ATENDIMENTO ATENDIMENTO,
        A.CD_PACIENTE PRONTUARIO,

        -- Unidade e setor
        A.CD_MULTI_EMPRESA CD_UNIDADE,
        ME.DS_MULTI_EMPRESA UNIDADE_HOSPITALAR,

        --A.CD_SETOR CD_SETOR_SOLICITANTE,
        --S.NM_SETOR SETOR_SOLICITANTE,

        -- Prestador
        DOCUMENTO.CD_PRESTADOR CD_PRESTADOR_DOC,
        PT.NOME NOME_PRESTADOR,
        PT.ESPECIALIDADE ESPECIALIDADE_PRESTADOR,

        -- Conteúdo do campo do procedimento
        -- Extrai o conteúdo localizado após o delimitador ||
        TRIM(
            REGEXP_SUBSTR(
                SUBSTR(
                    DBMS_LOB.SUBSTR(ERC.LO_CONTEUDO, 4000, 1),
                    INSTR(
                        DBMS_LOB.SUBSTR(ERC.LO_CONTEUDO, 4000, 1),
                        '||'
                    ) + 2
                ),
                '^[[:space:]]*[0-9]+'
            )
        ) COD_PROCEDIMENTO,

        TRIM(
            REGEXP_REPLACE(
                SUBSTR(
                    DBMS_LOB.SUBSTR(ERC.LO_CONTEUDO, 4000, 1),
                    INSTR(
                        DBMS_LOB.SUBSTR(ERC.LO_CONTEUDO, 4000, 1),
                        '||'
                    ) + 2
                ),
                '^[[:space:]]*[0-9]+[[:space:]]*',
                ''
            )
        ) PROCEDIMENTO,

        DOCUMENTO.TP_STATUS STATUS

    FROM ATENDIME A

    INNER JOIN DBAMV.PW_DOCUMENTO_CLINICO DOCUMENTO
        ON A.CD_PACIENTE = DOCUMENTO.CD_PACIENTE
        AND A.CD_ATENDIMENTO = DOCUMENTO.CD_ATENDIMENTO

    INNER JOIN PW_EDITOR_CLINICO EDC
        ON DOCUMENTO.CD_DOCUMENTO_CLINICO = EDC.CD_DOCUMENTO_CLINICO

    INNER JOIN EDITOR.EDITOR_REGISTRO_CAMPO ERC
        ON ERC.CD_REGISTRO = EDC.CD_EDITOR_REGISTRO

    INNER JOIN EDITOR.EDITOR_CAMPO EC
        ON EC.CD_CAMPO = ERC.CD_CAMPO

    -- Prestador e especialidade
    INNER JOIN PRESTADOR_ESP PT
        ON DOCUMENTO.CD_PRESTADOR = PT.CD_PRESTADOR

    -- Origem do atendimento
    LEFT JOIN DBAMV.ORI_ATE OA
        ON OA.CD_ORI_ATE = A.CD_ORI_ATE

    -- Unidade hospitalar
    LEFT JOIN DBAMV.MULTI_EMPRESAS ME
        ON ME.CD_MULTI_EMPRESA = A.CD_MULTI_EMPRESA

    -- Setor do atendimento
    --LEFT JOIN DBAMV.SETOR S
        --ON S.CD_SETOR = A.CD_SETOR

    WHERE 1 = 1

        -- Apenas documentos AIH
        AND DOCUMENTO.CD_OBJETO = 574

        -- Campo específico do procedimento
        AND EC.CD_CAMPO IN (
            SELECT CD_CAMPO
            FROM EDITOR.EDITOR_CAMPO
            WHERE DS_IDENTIFICADOR = 'COD_PROCEDIMENTO_164'
        )

        AND DOCUMENTO.CD_PACIENTE IS NOT NULL
        AND DOCUMENTO.CD_ATENDIMENTO IS NOT NULL

        -- Período de criação da AIH
        AND DOCUMENTO.DH_CRIACAO >= TO_DATE(:data_inicio, 'YYYY-MM-DD')
        AND DOCUMENTO.DH_CRIACAO <  TO_DATE(:data_fim, 'YYYY-MM-DD') + 1

        -- Status dos documentos
        AND DOCUMENTO.TP_STATUS IN (
            'CANCELADO',
            'ASSINADO',
            'ABERTO',
            'FECHADO'
        )

        -- Tipo de atendimento
        AND A.TP_ATENDIMENTO IN ('I', 'U', 'A')

        -- Empresas
        AND A.CD_MULTI_EMPRESA IN (1, 2)
),

BASE AS (
    SELECT
        -- DADOS AIH
        LA.AIH,
        LA.DATA_AIH DATA_AIH,
        LA.COD_PROCEDIMENTO,
        LA.PROCEDIMENTO,
        LA.NOME_PRESTADOR SOLICITANTE,
        LA.ESPECIALIDADE_PRESTADOR ESPEC_PRINCIPAL_SOLICITANTE,
        LA.STATUS STATUS_AIH,

        -- ORIGEM DO ATENDIMENTO
        LA.ORIGEM_AIH,
        LA.ORIGEM_ATENDIMENTO,

        -- UNIDADE E SETOR SOLICITANTE
        LA.CD_UNIDADE,
        LA.UNIDADE_HOSPITALAR,


        -- DADOS DO PACIENTE
        NVL(
            PC.NM_SOCIAL_PACIENTE,
            PC.NM_PACIENTE
        ) NOME_PACIENTE,

        TRUNC(PC.DT_NASCIMENTO) DATA_NASCIMENTO,
        PC.NM_MAE NOME_MAE,
        PC.NR_CPF CPF,
        LA.PRONTUARIO,
        LA.ATENDIMENTO ATEND_AIH,
        CID.NM_CIDADE MUNICIPIO_RESIDENCIA

    FROM LISTA_AIH LA

    INNER JOIN PACIENTE PC
        ON PC.CD_PACIENTE = LA.PRONTUARIO

    LEFT JOIN DBAMV.CIDADE CID
        ON CID.CD_CIDADE = PC.CD_CIDADE
)

SELECT
    -- DADOS AIH
    AIH,
    DATA_AIH,
    COD_PROCEDIMENTO,
    PROCEDIMENTO,
    SOLICITANTE,
    ESPEC_PRINCIPAL_SOLICITANTE,
    STATUS_AIH,

    -- ORIGEM DO ATENDIMENTO
    ORIGEM_AIH,
    --ORIGEM_ATENDIMENTO,

    -- UNIDADE E SETOR SOLICITANTE
    CD_UNIDADE,
    UNIDADE_HOSPITALAR,


    NOME_PACIENTE,
    DATA_NASCIMENTO,
    NOME_MAE,
    CPF,
    PRONTUARIO,
    ATEND_AIH,
    MUNICIPIO_RESIDENCIA

FROM BASE

ORDER BY DATA_AIH
`


const sql_v1 = `
WITH PRESTADOR_ESP AS (
    -- Prestador e sua especialidade principal
    SELECT
        PR.CD_PRESTADOR,
        PR.NM_PRESTADOR NOME,
        ESPC.CD_ESPECIALID,
        ESPC.DS_ESPECIALID ESPECIALIDADE,
        EM.SN_ESPECIAL_PRINCIPAL
    FROM DBAMV.PRESTADOR PR
    INNER JOIN (
        SELECT
            CD_PRESTADOR,
            CD_ESPECIALID,
            SN_ESPECIAL_PRINCIPAL,
            ROW_NUMBER() OVER (
                PARTITION BY CD_PRESTADOR
                ORDER BY CASE
                    WHEN SN_ESPECIAL_PRINCIPAL = 'S' THEN 0
                    ELSE 1
                END
            ) AS RN
        FROM DBAMV.ESP_MED
    ) EM
        ON PR.CD_PRESTADOR = EM.CD_PRESTADOR
        AND EM.RN = 1
    INNER JOIN DBAMV.ESPECIALID ESPC
        ON EM.CD_ESPECIALID = ESPC.CD_ESPECIALID
),

LISTA_AIH AS (
    -- Documentos Clínicos AIH
    SELECT
        DOCUMENTO.DH_CRIACAO DATA_AIH,
        DOCUMENTO.CD_DOCUMENTO_CLINICO AIH,

        DECODE(
            A.TP_ATENDIMENTO,
            'I', 'INTERNAÇÃO',
            'U', 'URGENCIA',
            'A', 'AMBULATORIO'
        ) ORIGEM_AIH,

        A.CD_ATENDIMENTO ATENDIMENTO,
        A.CD_PACIENTE PRONTUARIO,

        PT.NOME NOME_PRESTADOR,
        PT.ESPECIALIDADE ESPECIALIDADE_PRESTADOR,
-- Código do procedimento
TRIM(
    REGEXP_SUBSTR(
        DBMS_LOB.SUBSTR(ERC.LO_CONTEUDO, 4000, 1),
        '\|\|[[:space:]]*([0-9]+)',
        1,
        1,
        NULL,
        1
    )
) AS COD_PROCEDIMENTO,

-- Descrição do procedimento
TRIM(
    REGEXP_REPLACE(
        DBMS_LOB.SUBSTR(ERC.LO_CONTEUDO, 4000, 1),
        '^.*?\|\|[[:space:]]*[0-9]+[[:space:]]*',
        '',
        1,
        1,
        'n'
    )
) AS PROCEDIMENTO,
        

        DOCUMENTO.TP_STATUS STATUS

    FROM ATENDIME A

    INNER JOIN DBAMV.PW_DOCUMENTO_CLINICO DOCUMENTO
        ON A.CD_PACIENTE = DOCUMENTO.CD_PACIENTE
        AND A.CD_ATENDIMENTO = DOCUMENTO.CD_ATENDIMENTO

    INNER JOIN PW_EDITOR_CLINICO EDC
        ON DOCUMENTO.CD_DOCUMENTO_CLINICO = EDC.CD_DOCUMENTO_CLINICO

    INNER JOIN EDITOR.EDITOR_REGISTRO_CAMPO ERC
        ON ERC.CD_REGISTRO = EDC.CD_EDITOR_REGISTRO

    INNER JOIN EDITOR.EDITOR_CAMPO EC
        ON EC.CD_CAMPO = ERC.CD_CAMPO

    INNER JOIN PRESTADOR_ESP PT
        ON DOCUMENTO.CD_PRESTADOR = PT.CD_PRESTADOR

    WHERE 1 = 1

        -- Apenas documentos AIH
        AND DOCUMENTO.CD_OBJETO = 574

        -- Campo específico do procedimento
        AND EC.CD_CAMPO IN (
            SELECT CD_CAMPO
            FROM EDITOR.EDITOR_CAMPO
            WHERE DS_IDENTIFICADOR = 'COD_PROCEDIMENTO_164'
        )

        AND DOCUMENTO.CD_PACIENTE IS NOT NULL
        AND DOCUMENTO.CD_ATENDIMENTO IS NOT NULL

        -- Período de criação da AIH
        AND TRUNC(DOCUMENTO.DH_CRIACAO) BETWEEN
            TO_DATE('27/11/2026', 'DD/MM/YYYY')
            AND TO_DATE('31/12/2026', 'DD/MM/YYYY')

        -- Status dos documentos
        AND DOCUMENTO.TP_STATUS IN (
            'CANCELADO',
            'ASSINADO',
            'ABERTO',
            'FECHADO'
        )

        -- Tipo de atendimento
        AND A.TP_ATENDIMENTO IN ('I')

        -- Empresas
        AND A.CD_MULTI_EMPRESA IN (1, 2)
),

BASE AS (
    SELECT
        -- DADOS AIH
        LA.AIH,
        TRUNC(LA.DATA_AIH) DATA_AIH,
        LA.COD_PROCEDIMENTO,
        LA.PROCEDIMENTO,
        LA.NOME_PRESTADOR SOLICITANTE,
        LA.ESPECIALIDADE_PRESTADOR ESPEC_PRINCIPAL_SOLICITANTE,
        LA.STATUS STATUS_AIH,

        -- DADOS DO PACIENTE
        NVL(
            PC.NM_SOCIAL_PACIENTE,
            PC.NM_PACIENTE
        ) NOME_PACIENTE,

        TRUNC(PC.DT_NASCIMENTO) DATA_NASCIMENTO,
        PC.NM_MAE NOME_MAE,
        PC.NR_CPF CPF,
        LA.PRONTUARIO,
        LA.ATENDIMENTO ATEND_AIH,
        CID.NM_CIDADE MUNICIPIO_RESIDENCIA

    FROM LISTA_AIH LA

    INNER JOIN PACIENTE PC
        ON PC.CD_PACIENTE = LA.PRONTUARIO

    LEFT JOIN DBAMV.CIDADE CID
        ON CID.CD_CIDADE = PC.CD_CIDADE
)

SELECT
    -- DADOS AIH
    AIH,
    DATA_AIH,
    COD_PROCEDIMENTO,
    PROCEDIMENTO,
    SOLICITANTE,
    ESPEC_PRINCIPAL_SOLICITANTE,
    STATUS_AIH,

    -- DADOS DO PACIENTE
    NOME_PACIENTE,
    DATA_NASCIMENTO,
    NOME_MAE,
    CPF,
    PRONTUARIO,
    ATEND_AIH,
    MUNICIPIO_RESIDENCIA

FROM BASE

ORDER BY DATA_AIH
`
/**
 * Executa o select de AIHs no Oracle (MV). from/to: 'YYYY-MM-DD', inclusivos.
 * Linhas no formato do select: AIH, DATA_AIH, COD_PROCEDIMENTO, PROCEDIMENTO, ...
 */
async function fetchAihsFromOracle({ from, to }) {
  const connection = await getConnectionOracle();
  try {
    const result = await connection.execute(sql, { data_inicio: from, data_fim: to });
    return result.rows;
  } finally {
    await connection.close().catch(() => {});
  }
}

module.exports = { oracledb, getConnectionOracle, fetchAihsFromOracle, sql, toYmd };
