const { z } = require('zod');
const { aihNumber, optionalText } = require('./common');

const obs = optionalText(255).default('');

module.exports = {
  byAih: { params: z.object({ id: aihNumber }) },
  // PUT substitui o checklist inteiro: os quatro itens são obrigatórios; observação é opcional (máx. 255).
  put: {
    params: z.object({ id: aihNumber }),
    body: z
      .object({
        requiredField: z.boolean(),
        requiredFieldObs: obs,
        field22: z.boolean(),
        field22Obs: obs,
        opme: z.boolean(),
        opmeObs: obs,
        personalDocument: z.boolean(),
        personalDocumentObs: obs,
      })
      .strict(),
  },
};
