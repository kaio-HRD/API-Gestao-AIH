-- Migration: 011_procedimentos_das_aihs.sql
-- Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/011_procedimentos_das_aihs.sql
--
-- A partir desta versão a API cadastra em procedures_hight_cost todo procedimento (código SIGTAP) que chega
-- numa AIH (sincronização com o Oracle e criação manual), com high_cost = false.
-- Esta migration faz a carga inicial: cadastra os procedimentos das AIHs que já estão no banco.
-- Códigos já cadastrados (inclusive os de alto custo) não são alterados. Pode ser rodada mais de uma vez.

BEGIN;

INSERT INTO procedures_hight_cost (procedure_code, procedure)
SELECT DISTINCT ON (procedure_code) procedure_code, procedure
FROM aihs
WHERE procedure <> 'Não informado'
ORDER BY procedure_code, created_at DESC            -- fica com o nome da AIH mais recente
ON CONFLICT (procedure_code) DO NOTHING;

COMMIT;