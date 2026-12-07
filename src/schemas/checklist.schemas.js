const { z } = require('zod');
const { aihNumber, optionalText } = require('./common');
const { CHECKLIST_ITEM_VALUES } = require('../constants');

const obs = optionalText(255).default('');

module.exports = {
  byAih: { params: z.object({ id: aihNumber }) },
  // PUT substitui o checklist inteiro: os quatro itens são obrigatórios; observações gerais são opcionais (máx. 255).
  put: {
    params: z.object({ id: aihNumber }),
    body: z
      .object({
        requiredField: z.boolean(),
        field22: z.boolean(),
        opme: z.boolean(),
        personalDocument: z.boolean(),
        generalObsNir: obs,
        generalObsPitStop: obs,
      })
      .strict(),
  },
  // POST /aihs/:id/checklist/return: o NIR aponta os itens verificados pelo PIT STOP que estão incorretos.
  // O responsável (returnedBy) NUNCA vem do corpo: sai do usuário logado (req.user); .strict() barrava qualquer campo extra.
  returnCreate: {
    params: z.object({ id: aihNumber }),
    body: z
      .object({
        reason: optionalText(500).optional(), // motivo geral (máx. 500)
        items: z
          .array(
            z
              .object({
                item: z.enum(CHECKLIST_ITEM_VALUES), // requiredField | field22 | opme | personalDocument
                note: optionalText(255).optional(), // observação do item (máx. 255)
              })
              .strict(),
          )
          .min(1, 'Informe ao menos um item')
          .refine((items) => new Set(items.map((i) => i.item)).size === items.length, 'Itens duplicados'),
      })
      .strict(),
  },
};