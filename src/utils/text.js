/** minúsculas, sem acentos, sem espaços nas pontas (busca tolerante). */
const normalize = (s = '') =>
  String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

const onlyDigits = (s = '') => String(s).replace(/\D/g, '');

const formatCpf = (digits = '') =>
  String(digits).replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');

module.exports = { normalize, onlyDigits, formatCpf };
