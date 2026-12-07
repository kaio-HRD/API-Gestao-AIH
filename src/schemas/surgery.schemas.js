const { z } = require('zod');
const { SURGERY_STATUS, SURGERY_STATUS_VALUES } = require('../constants');
const { intId, aihNumber, dateOnly, optionalText } = require('./common');

const timeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use o formato HH:MM (24h)');
const surgicalNotice = z.string().trim().min(1).max(30);
const surgeon = z.string().trim().min(1).max(200);

module.exports = {
  byId: { params: z.object({ id: intId }) },
  list: { params: z.object({ aihId: aihNumber }) },
  create: {
    params: z.object({ aihId: aihNumber }),
    body: z
      .object({
        surgicalNotice: surgicalNotice.optional(),
        scheduledDate: dateOnly.optional(),
        scheduledTime: timeOfDay.optional(),
        surgeon: surgeon.optional(),
        // Pendente (padrão) = liberada pelo CORE, ainda sem data; Agendada = já com data e hora.
        status: z.enum([SURGERY_STATUS.PENDENTE, SURGERY_STATUS.AGENDADA]).default(SURGERY_STATUS.PENDENTE),
        notes: optionalText().optional(),
      })
      .strict(),
  },
  update: {
    params: z.object({ id: intId }),
    body: z
      .object({
        surgicalNotice: surgicalNotice.nullable().optional(),
        scheduledDate: dateOnly.nullable().optional(),
        scheduledTime: timeOfDay.nullable().optional(),
        surgeon: surgeon.nullable().optional(),
        status: z.enum(SURGERY_STATUS_VALUES).optional(), // Remarcada é barrada no service (use /reschedule)
        notes: optionalText().nullable().optional(),
      })
      .strict()
      .refine((o) => Object.keys(o).length > 0, 'Informe ao menos um campo para atualizar'),
  },
  reschedule: {
    params: z.object({ id: intId }),
    body: z
      .object({
        scheduledDate: dateOnly,
        scheduledTime: timeOfDay,
        surgeon: surgeon.optional(),               // omitido = mantém o cirurgião
        surgicalNotice: surgicalNotice.optional(), // omitido = mantém o aviso cirúrgico
        notes: optionalText().optional(),          // vai só para a nova cirurgia (ex.: motivo da remarcação)
      })
      .strict(),
  },
};