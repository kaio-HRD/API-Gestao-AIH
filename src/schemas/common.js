const { z } = require('zod');
const { DEFAULT_PAGE, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } = require('../constants');

const intId = z.coerce.number().int().positive();
const aihNumber = z.string().regex(/^\d{1,11}$/, 'Número da AIH deve ter de 1 a 11 dígitos');
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use o formato YYYY-MM-DD').refine(
  (v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v),
  'Data inválida',
);
const dateTime = z.string().datetime({ offset: true, message: 'Use data e hora ISO 8601 (ex.: 2026-11-30T14:30:00Z)' });
const sigtapCode = z.string().regex(/^\d{2}\.?\d{2}\.?\d{2}\.?\d{3}-?\d$/, 'Código SIGTAP inválido (ex.: 04.07.03.002-6)');
const optionalText = (max = 2000) => z.string().trim().max(max);

/** page=1, pageSize=20, máximo 100 (valores acima do máximo são limitados a 100). */
const paginationQuery = {
  page: z.coerce.number().int().min(1).default(DEFAULT_PAGE),
  pageSize: z.coerce.number().int().min(1).default(DEFAULT_PAGE_SIZE).transform((n) => Math.min(n, MAX_PAGE_SIZE)),
};

module.exports = { intId, aihNumber, dateOnly, dateTime, sigtapCode, optionalText, paginationQuery };
