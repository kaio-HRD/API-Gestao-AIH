-- Migration: 006_obs_checklist.sql
-- Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/006_obs_checklist.sql
-- Run AFTER 005. In a new database, copy this content to db/schema.sql. Make a backup first.
-- Adicionando campo de obs geral para o nir e para o pit stop no checklist da AIH. 

BEGIN;
ALTER TABLE checklist_aihs ADD COLUMN IF NOT EXISTS general_obs_nir text;
ALTER TABLE checklist_aihs ADD COLUMN IF NOT EXISTS general_obs_pit_stop text;
COMMIT;
