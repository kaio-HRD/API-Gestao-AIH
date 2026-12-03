-- Migration: 007_removendo_obs_checklist.sql
-- Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/007_removendo_obs_checklist.sql
-- Run AFTER 006. In a new database, copy this content to db/schema.sql. Make a backup first.
-- Removendo campos de obs geral para o nir e para o pit stop no checklist da AIH.

BEGIN;
ALTER TABLE checklist_aihs DROP COLUMN IF EXISTS required_field_obs;
ALTER TABLE checklist_aihs DROP COLUMN IF EXISTS required_fild_obs;
ALTER TABLE checklist_aihs DROP COLUMN IF EXISTS field_22_obs;
ALTER TABLE checklist_aihs DROP COLUMN IF EXISTS fild_22_obs;
ALTER TABLE checklist_aihs DROP COLUMN IF EXISTS opme_obs;
ALTER TABLE checklist_aihs DROP COLUMN IF EXISTS personal_document_obs;
COMMIT;
