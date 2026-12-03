const { z } = require('zod');

// bcrypt só usa os primeiros 72 bytes: acima disso a senha seria truncada em silêncio.
const password = z.string()
  .min(8, 'A senha deve ter pelo menos 8 caracteres')
  .refine((v) => Buffer.byteLength(v, 'utf8') <= 72, 'A senha deve ter no máximo 72 bytes');

module.exports = {
  password,
  login: {
    body: z.object({
      username: z.string().trim().min(1).max(100),
      password: z.string().min(1).max(200),
    }).strict(),
  },
  changePassword: {
    body: z.object({
      currentPassword: z.string().min(1).max(200),
      newPassword: password,
    }).strict(),
  },
};
