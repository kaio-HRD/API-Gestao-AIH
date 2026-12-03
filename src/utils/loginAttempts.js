// Limite de tentativas de login erradas (força bruta): 5 falhas por usuário + IP em 15 minutos.
// Em memória, por processo: basta para uma instância só. Com várias instâncias, troque por Redis/tabela.
const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60 * 1000;

const failures = new Map(); // chave -> { count, first }

const keyOf = (username, ip) => `${String(username).toLowerCase()}|${ip || ''}`;

function purge(now) {
  for (const [k, v] of failures) if (now - v.first > WINDOW_MS) failures.delete(k);
}

/** Segundos até poder tentar de novo (0 = liberado). */
function blockedFor(username, ip, now = Date.now()) {
  purge(now);
  const f = failures.get(keyOf(username, ip));
  if (!f || f.count < MAX_FAILURES) return 0;
  return Math.ceil((f.first + WINDOW_MS - now) / 1000);
}

function recordFailure(username, ip, now = Date.now()) {
  const key = keyOf(username, ip);
  const f = failures.get(key);
  if (!f || now - f.first > WINDOW_MS) failures.set(key, { count: 1, first: now });
  else f.count += 1;
}

const reset = (username, ip) => failures.delete(keyOf(username, ip));

module.exports = { blockedFor, recordFailure, reset, MAX_FAILURES, WINDOW_MS };
