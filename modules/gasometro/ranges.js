'use strict';
// Intervalos de referência e críticos PADRÃO (convenção geral para gasometria arterial de adulto).
// Estes valores são CONFIGURÁVEIS e NÃO foram validados institucionalmente: o laboratório deve rever e aprovar.
const profile = require('./profile');
const BUILTIN = {
  pH:      { unit: '',       ref: [7.35, 7.45], crit: [7.20, 7.60] },
  pCO2:    { unit: 'mmHg',   ref: [35, 45],     crit: [20, 70] },
  pO2:     { unit: 'mmHg',   ref: [80, 100],    crit: [40, null] },
  HCO3:    { unit: 'mmol/L', ref: [22, 26],     crit: [10, 40] },
  BE:      { unit: 'mmol/L', ref: [-2, 2],      crit: [-10, 10] },
  SO2:     { unit: '%',      ref: [95, 100],    crit: [75, null] },
  Na:      { unit: 'mmol/L', ref: [135, 145],    crit: [120, 160] },
  K:       { unit: 'mmol/L', ref: [3.5, 5.0],   crit: [2.5, 6.5] },
  Ca:      { unit: 'mmol/L', ref: [1.12, 1.32], crit: [0.8, 1.6] },
  Cl:      { unit: 'mmol/L', ref: [98, 107],    crit: [80, 120] },
  Lac:     { unit: 'mmol/L', ref: [0.5, 2.0],   crit: [null, 4.0] },
  Glu:     { unit: 'mmol/L', ref: [3.9, 5.6],   crit: [2.8, 22] },
  Hb:      { unit: 'g/dL',   ref: [12, 17],     crit: [6, 20] },
  Hct:     { unit: '%',      ref: [36, 50],     crit: [18, 60] },
};
// nome devolvido pelo equipamento (normalizado) -> chave interna
const BUILTIN_ALIASES = {
  PH: 'pH', PCO2: 'pCO2', PO2: 'pO2', HCO3: 'HCO3', 'HCO3-': 'HCO3', HCO3ACT: 'HCO3', BE: 'BE', BEB: 'BE', BEECF: 'BE',
  SO2: 'SO2', SAO2: 'SO2', NA: 'Na', 'NA+': 'Na', K: 'K', 'K+': 'K', CA: 'Ca', 'CA++': 'Ca', 'CA2+': 'Ca', CL: 'Cl', 'CL-': 'Cl',
  LAC: 'Lac', LACTATO: 'Lac', LACTATE: 'Lac', GLU: 'Glu', GLICOSE: 'Glu', GLUCOSE: 'Glu', HB: 'Hb', THB: 'Hb', HCT: 'Hct',
};
// Valores vêm do ficheiro de perfil (config/edan-i15.profile.json); os embutidos servem de reserva.
const DEFAULTS = Object.assign({}, BUILTIN, profile.get().ranges || {});
const ALIASES = Object.assign({}, BUILTIN_ALIASES, profile.get().analyteAliases || {});
function canon(code, name, custom) {
  const norm = s => String(s || '').toUpperCase().replace(/[\s_]/g, '');
  const m = Object.assign({}, ALIASES, custom || {});
  return m[norm(code)] || m[norm(name)] || null;
}
// Devolve 'critico' | 'fora' | 'normal' | 'sem-ref' para um valor numérico
function classify(key, value, ranges) {
  const r = (ranges || DEFAULTS)[key];
  const v = parseFloat(String(value).replace(',', '.'));
  if (!r || isNaN(v)) return 'sem-ref';
  if ((r.crit[0] != null && v < r.crit[0]) || (r.crit[1] != null && v > r.crit[1])) return 'critico';
  if (v < r.ref[0] || v > r.ref[1]) return 'fora';
  return 'normal';
}
module.exports = { DEFAULTS, ALIASES, canon, classify };
