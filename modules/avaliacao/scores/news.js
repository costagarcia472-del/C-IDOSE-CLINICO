'use strict';
// NEWS (RCP, 2012) e NEWS2 (RCP, 2017). Bandas conferidas com o gráfico NEWS2 do Royal College of Physicians.
// Idade mínima: 16 anos (não validado em crianças; o RCP alerta também para a gravidez — confirmar caso a caso).
const { forScoring } = require('../params');
const band = (v, bands) => { for (const b of bands) if (b.test(v)) return b; return null; };
const T = {
  rr:   [{ test: v => v <= 8, p: 3, l: '≤ 8' }, { test: v => v <= 11, p: 1, l: '9–11' }, { test: v => v <= 20, p: 0, l: '12–20' }, { test: v => v <= 24, p: 2, l: '21–24' }, { test: v => v >= 25, p: 3, l: '≥ 25' }],
  spo2s1: [{ test: v => v <= 91, p: 3, l: '≤ 91' }, { test: v => v <= 93, p: 2, l: '92–93' }, { test: v => v <= 95, p: 1, l: '94–95' }, { test: v => v >= 96, p: 0, l: '≥ 96' }],
  sbp:  [{ test: v => v <= 90, p: 3, l: '≤ 90' }, { test: v => v <= 100, p: 2, l: '91–100' }, { test: v => v <= 110, p: 1, l: '101–110' }, { test: v => v <= 219, p: 0, l: '111–219' }, { test: v => v >= 220, p: 3, l: '≥ 220' }],
  hr:   [{ test: v => v <= 40, p: 3, l: '≤ 40' }, { test: v => v <= 50, p: 1, l: '41–50' }, { test: v => v <= 90, p: 0, l: '51–90' }, { test: v => v <= 110, p: 1, l: '91–110' }, { test: v => v <= 130, p: 2, l: '111–130' }, { test: v => v >= 131, p: 3, l: '≥ 131' }],
  temp: [{ test: v => v <= 35.0, p: 3, l: '≤ 35,0' }, { test: v => v <= 36.0, p: 1, l: '35,1–36,0' }, { test: v => v <= 38.0, p: 0, l: '36,1–38,0' }, { test: v => v <= 39.0, p: 1, l: '38,1–39,0' }, { test: v => v >= 39.1, p: 2, l: '≥ 39,1' }],
};
// SpO2 escala 2 (só com ordem médica: insuficiência respiratória hipercápnica confirmada, alvo 88–92 %)
function spo2Scale2(v, onO2) {
  if (v <= 83) return { p: 3, l: '≤ 83' }; if (v <= 85) return { p: 2, l: '84–85' }; if (v <= 87) return { p: 1, l: '86–87' }; if (v <= 92) return { p: 0, l: '88–92' };
  if (!onO2) return { p: 0, l: '≥ 93 em ar ambiente' };
  if (v <= 94) return { p: 1, l: '93–94 com O₂' }; if (v <= 96) return { p: 2, l: '95–96 com O₂' }; return { p: 3, l: '≥ 97 com O₂' };
}
// pontos de UM parâmetro (função pura, usada pelos testes de fronteira)
function pointsFor(param, value, opts) {
  opts = opts || {}; const v = value;
  if (param === 'spo2') return opts.scale === 2 ? spo2Scale2(v, !!opts.onO2) : band(v, T.spo2s1);
  if (param === 'o2') return { p: value ? 2 : 0, l: value ? 'oxigénio suplementar' : 'ar ambiente' };
  if (param === 'avpu') { const confusionScores = opts.version === 'NEWS2'; return value === 'A' ? { p: 0, l: 'Alerta' } : value === 'C' ? (confusionScores ? { p: 3, l: 'Confusão (nova)' } : { p: 0, l: 'Alerta (o NEWS 2012 não pontua confusão)' }) : { p: 3, l: { V: 'Voz', P: 'Dor', U: 'Não responde' }[value] }; }
  return band(v, T[param]);
}
const RESP = { // Resposta clínica e frequência mínima de monitorização conforme o RCP (texto de apoio; o julgamento é do clínico)
  baixo0: { nivel: 'baixo', resposta: 'Pontuação 0: continuar a monitorização de rotina.', monitorizacao: 'No mínimo de 12 em 12 horas.' },
  baixo: { nivel: 'baixo', resposta: 'Pontuação 1–4: avaliação por enfermeiro registado competente, que decide se aumenta a frequência ou escala.', monitorizacao: 'No mínimo de 4–6 em 4–6 horas.' },
  baixoMedio: { nivel: 'baixo-medio', resposta: 'Um parâmetro isolado com 3: revisão urgente por clínico competente em doença aguda (habitualmente médico da enfermaria).', monitorizacao: 'No mínimo de hora a hora até revisão e plano de cuidados documentado.' },
  medio: { nivel: 'medio', resposta: 'Pontuação 5–6: revisão urgente por médico da enfermaria ou equipa de agudos; considerar escalonamento para cuidados críticos.', monitorizacao: 'No mínimo de hora a hora até revisão e plano de cuidados documentado.' },
  alto: { nivel: 'alto', resposta: 'Pontuação ≥ 7: avaliação de emergência por equipa de cuidados críticos; habitualmente transferência para nível de cuidados superior.', monitorizacao: 'Monitorização e registo contínuos.' },
};
function risk(total, anyThree) { const r = total >= 7 ? RESP.alto : total >= 5 ? RESP.medio : anyThree ? RESP.baixoMedio : total >= 1 ? RESP.baixo : RESP.baixo0; return Object.assign({ fonte: 'RCP — critérios publicados do NEWS/NEWS2', pensarSepsis: total >= 5 ? 'Pontuação ≥ 5: se houver suspeita de infecção, considerar sépsis (RCP NEWS2).' : null }, r); }
const ORDER = ['rr', 'spo2', 'o2', 'sbp', 'hr', 'avpu', 'temp'];
function make(version) {
  const id = version === 'NEWS2' ? 'news2' : 'news';
  return {
    id, version: version === 'NEWS2' ? 'RCP-2017' : 'RCP-2012', name: version === 'NEWS2' ? 'NEWS2 — National Early Warning Score 2' : 'NEWS — National Early Warning Score', population: 'adulto', group: 'vitais',
    reference: version === 'NEWS2' ? 'Royal College of Physicians. National Early Warning Score (NEWS) 2. London: RCP, 2017.' : 'Royal College of Physicians. National Early Warning Score (NEWS): Standardising the assessment of acute-illness severity in the NHS. London: RCP, 2012.',
    usesScale2: version === 'NEWS2', partialOk: true, trendNote: 'No NEWS/NEWS2, uma subida da pontuação indica agravamento.', optionalParams: ['dbp'],
    applies(ctx) { if (ctx.age == null) return { ok: false, reason: 'Idade em falta: não é possível confirmar que é adulto (≥ 16 anos).' }; if (ctx.age < 16) return { ok: false, reason: 'Não aplicável: o ' + version + ' é para adultos (≥ 16 anos). Use o PEWS/escala pediátrica.' }; return { ok: true, warnings: ['O RCP recomenda cautela na gravidez (NEWS2 não validado): confirmar caso a caso.'] }; },
    params(ctx) { return ORDER.slice(); },
    compute(vals, ctx) {
      const scale = version === 'NEWS2' && ctx.scale2 ? 2 : 1; const comps = [], warns = []; let total = 0, threes = [];
      ORDER.forEach(p => { const x = vals[p]; if (!x || x.v == null) return; let r;
        if (p === 'spo2') { const s = forScoring('spo2', x.num); r = pointsFor('spo2', s.v, { scale, onO2: vals.o2 && vals.o2.bool }); x.rounded = s.rounded; x.scored = s.v; }
        else if (p === 'o2') r = pointsFor('o2', x.bool); else if (p === 'avpu') r = pointsFor('avpu', x.v, { version });
        else { const s = forScoring(p, x.num); r = pointsFor(p, s.v); x.rounded = s.rounded; x.scored = s.v; }
        comps.push({ param: p, valor: x.v, valorPontuado: x.scored == null ? undefined : x.scored, pontos: r.p, banda: r.l, ts: x.ts, fonte: x.source, obs: x.obs, arredondado: !!x.rounded }); if (r.p === 3 && p !== 'o2') threes.push(p); if (x.rounded) warns.push(PARAMS_LABEL[p] + ': valor arredondado para pontuar (' + x.v + ' → ' + x.scored + ').'); });
      if (version === 'NEWS' && vals.avpu && vals.avpu.v === 'C') warns.push('NEWS (2012) não pontua confusão: "C" tratado como Alerta pela definição do próprio score. O NEWS2 pontua 3.');
      comps.forEach(c => { total += c.pontos; }); return { comps, total, threes, scale, warns };
    },
    risk,
  };
}
const PARAMS_LABEL = { rr: 'Frequência respiratória', spo2: 'SpO₂', sbp: 'TA sistólica', hr: 'Frequência cardíaca', temp: 'Temperatura' };
module.exports = { news: make('NEWS'), news2: make('NEWS2'), pointsFor, risk, T, spo2Scale2 };
