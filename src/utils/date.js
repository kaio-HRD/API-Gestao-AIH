const pad = (n) => String(n).padStart(2, '0');

/** DATE do Oracle não tem fuso: o driver devolve Date no fuso local do processo. */
const toYmd = (d) => (d instanceof Date ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : d);

module.exports = { toYmd };
