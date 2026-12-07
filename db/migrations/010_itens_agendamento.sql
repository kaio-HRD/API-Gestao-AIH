-- Migration: 010_itens_agendamento.sql
-- Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/010_itens_agendamento.sql
-- Rode DEPOIS da 009. Em banco novo NÃO rode: o db/schema.sql já traz esta tabela. Faça backup antes.
--
-- Itens de agendamento do MV (ITEM_AGENDAMENTO): exames de imagem (tipo I) e itens ambulatoriais (tipo A).
-- A tabela é alimentada pelo sync Oracle -> Postgres (POST /api/scheduling-items/sync ou `npm run sync:items`)
-- e o front lê só daqui (GET /api/scheduling-items), sem depender do Oracle.
-- Depois de rodar a migration, rode o sync uma vez para popular a tabela.

BEGIN;

CREATE TABLE IF NOT EXISTS scheduling_items (
  code        integer      PRIMARY KEY,                   -- CD_ITEM_AGENDAMENTO (código no MV)
  name        varchar(255) NOT NULL,                      -- DS_ITEM_AGENDAMENTO
  type        char(1)      NOT NULL,                      -- TP_ITEM: I = imagem, A = ambulatório
  active      boolean      NOT NULL DEFAULT true,         -- false: o item deixou de vir do MV (SN_ATIVO <> 'S' ou removido)
  synced_at   timestamptz  NOT NULL DEFAULT now(),        -- última vez em que o item veio do Oracle
  created_at  timestamptz  NOT NULL DEFAULT now(),
  updated_at  timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT scheduling_items_type_chk CHECK (type IN ('I', 'A'))
);

CREATE INDEX IF NOT EXISTS idx_scheduling_items_type_active ON scheduling_items (type, active);

DROP TRIGGER IF EXISTS trg_scheduling_items_updated_at ON scheduling_items;
CREATE TRIGGER trg_scheduling_items_updated_at BEFORE UPDATE ON scheduling_items
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMIT;
