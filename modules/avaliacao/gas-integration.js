'use strict';
// Normaliza registos de gasometria vindos de duas fontes para o formato que a interpretação EXISTENTE (v5) espera.
// Este módulo NÃO interpreta: só traduz nomes de campos. A interpretação é feita pela função do v5 (injectada em AvaliacaoService como gasInterpreter).
const num = v => (v === undefined || v === null || v === '' || !isFinite(Number(v)) ? null : Number(v));
// documento do doente do v5: p.gasometrias[]  (o v5 marca fio2Informed quando a FiO₂ foi introduzida explicitamente)
function fromV5Doc(doc) {
  return ((doc && doc.gasometrias) || []).map((g, i) => ({ ref: 'v5:gaso:' + (doc._id || doc.id || '?') + ':' + (g.ts || i), fonte: 'v5', ts: g.ts || null, sampleType: g.sampleType === 'venous' ? 'venous' : 'arterial', fio2Informado: g.fio2Informed === true,
    g: { ph: num(g.ph), pco2: num(g.pco2), po2: num(g.po2), hco3: num(g.hco3), be: num(g.be), na: num(g.na), cl: num(g.cl), k: num(g.k), lactate: num(g.lactate), fio2: g.fio2Informed === true ? num(g.fio2) : null, albumin: num(g.albumin), sao2: num(g.sao2), sampleType: g.sampleType === 'venous' ? 'venous' : 'arterial' } }));
}
// resultado do módulo de gasometria (EDAN i15): params por chave interna (pH, pCO2, pO2, HCO3, BE, SO2, Na, K, Cl, Lac…)
function fromGasModule(r) {
  const p = r.params || {}, v = k => (p[k] ? num(p[k].value) : null); const st = (r.sample_type || r.sampleType || '').toLowerCase();
  return { ref: 'i15:gas:' + r.uuid, fonte: 'i15', ts: r.collected_at || r.resulted_at || r.received_at || null, sampleType: /ven/.test(st) ? 'venous' : 'arterial', fio2Informado: false,
    g: { ph: v('pH'), pco2: v('pCO2'), po2: v('pO2'), hco3: v('HCO3'), be: v('BE'), na: v('Na'), cl: v('Cl'), k: v('K'), lactate: v('Lac'), fio2: null, albumin: null, sao2: v('SO2'), sampleType: /ven/.test(st) ? 'venous' : 'arterial' } };
}
module.exports = { fromV5Doc, fromGasModule };
