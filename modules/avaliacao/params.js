'use strict';
// Parâmetros observáveis. Os intervalos são de PLAUSIBILIDADE (apanhar erros de introdução); NÃO são critérios clínicos.
const PARAMS = {
  rr:   { label: 'Frequência respiratória', unit: 'rpm', type: 'num', min: 3, max: 80, int: true, group: 'vitais' },
  spo2: { label: 'SpO₂', unit: '%', type: 'num', min: 30, max: 100, int: true, group: 'vitais' },
  o2:   { label: 'Oxigénio suplementar', type: 'bool', group: 'vitais' },
  sbp:  { label: 'TA sistólica', unit: 'mmHg', type: 'num', min: 30, max: 350, int: true, group: 'vitais' },
  dbp:  { label: 'TA diastólica', unit: 'mmHg', type: 'num', min: 10, max: 250, int: true, group: 'vitais' },
  hr:   { label: 'Frequência cardíaca', unit: 'bpm', type: 'num', min: 15, max: 300, int: true, group: 'vitais' },
  temp: { label: 'Temperatura', unit: '°C', type: 'num', min: 25, max: 45, dec: 1, group: 'vitais' },
  avpu: { label: 'Nível de consciência (ACVPU)', type: 'enum', values: ['A', 'C', 'V', 'P', 'U'], group: 'vitais' },
  gcs_e: { label: 'Glasgow — abertura dos olhos', type: 'enum', values: ['1', '2', '3', '4', 'NT'], group: 'glasgow' },
  gcs_v: { label: 'Glasgow — resposta verbal', type: 'enum', values: ['1', '2', '3', '4', '5', 'NT'], group: 'glasgow' },
  gcs_m: { label: 'Glasgow — resposta motora', type: 'enum', values: ['1', '2', '3', '4', '5', '6', 'NT'], group: 'glasgow' },
  gcs_scale: { label: 'Glasgow — escala usada', type: 'enum', values: ['lactente', 'crianca', 'adulto'], group: 'glasgow' },
  // ---- Fase 2 (grupos de frescura próprios; valores por omissão em config/avaliacao.json, ajustáveis ao protocolo local)
  rass: { label: 'RASS', type: 'enum', values: ['-5','-4','-3','-2','-1','0','1','2','3','4'], group: 'sedacao' },
  ramsay: { label: 'Ramsay', type: 'enum', values: ['1','2','3','4','5','6'], group: 'sedacao' },
  cam_f1: { label: 'CAM-ICU — 1. Início agudo / curso flutuante', type: 'enum', values: ['pos','neg','UN'], lower: true, group: 'delirio' },
  cam_f2: { label: 'CAM-ICU — 2. Défice de atenção', type: 'enum', values: ['pos','neg','UN'], lower: true, group: 'delirio' },
  cam_f4: { label: 'CAM-ICU — 4. Pensamento desorganizado', type: 'enum', values: ['pos','neg','UN'], lower: true, group: 'delirio' },
  braden_sens: { label: 'Braden — percepção sensorial', type: 'enum', values: ['1','2','3','4'], group: 'braden' },
  braden_umid: { label: 'Braden — humidade', type: 'enum', values: ['1','2','3','4'], group: 'braden' },
  braden_ativ: { label: 'Braden — actividade', type: 'enum', values: ['1','2','3','4'], group: 'braden' },
  braden_mob: { label: 'Braden — mobilidade', type: 'enum', values: ['1','2','3','4'], group: 'braden' },
  braden_nutr: { label: 'Braden — nutrição', type: 'enum', values: ['1','2','3','4'], group: 'braden' },
  braden_fric: { label: 'Braden — fricção e forças de deslizamento', type: 'enum', values: ['1','2','3'], group: 'braden' },
  morse_queda: { label: 'Morse — história de quedas', type: 'enum', values: ['0','25'], group: 'morse' },
  morse_diag: { label: 'Morse — diagnóstico secundário', type: 'enum', values: ['0','15'], group: 'morse' },
  morse_apoio: { label: 'Morse — auxiliar de marcha', type: 'enum', values: ['0','15','30'], group: 'morse' },
  morse_iv: { label: 'Morse — acesso EV / heparinizado', type: 'enum', values: ['0','20'], group: 'morse' },
  morse_marcha: { label: 'Morse — marcha', type: 'enum', values: ['0','10','20'], group: 'morse' },
  morse_mental: { label: 'Morse — estado mental', type: 'enum', values: ['0','15'], group: 'morse' },
  pews_comp: { label: 'PEWS — comportamento', type: 'enum', values: ['0','1','2','3'], group: 'pews' },
  pews_cv: { label: 'PEWS — cardiovascular', type: 'enum', values: ['0','1','2','3'], group: 'pews' },
  pews_resp: { label: 'PEWS — respiratório', type: 'enum', values: ['0','1','2','3'], group: 'pews' },
  pews_extra: { label: 'PEWS — nebulizações de 15/15 min ou vómitos persistentes pós-operatórios', type: 'bool', group: 'pews' },
  nihss_1a: { label: 'NIHSS — 1a. Nível de consciência', type: 'enum', values: ['0', '1', '2', '3'], group: 'nihss' },
  nihss_1b: { label: 'NIHSS — 1b. Perguntas (nível de consciência)', type: 'enum', values: ['0', '1', '2'], group: 'nihss' },
  nihss_1c: { label: 'NIHSS — 1c. Ordens (nível de consciência)', type: 'enum', values: ['0', '1', '2'], group: 'nihss' },
  nihss_2: { label: 'NIHSS — 2. Olhar conjugado', type: 'enum', values: ['0', '1', '2'], group: 'nihss' },
  nihss_3: { label: 'NIHSS — 3. Campo visual', type: 'enum', values: ['0', '1', '2', '3'], group: 'nihss' },
  nihss_4: { label: 'NIHSS — 4. Paralisia facial', type: 'enum', values: ['0', '1', '2', '3'], group: 'nihss' },
  nihss_5a: { label: 'NIHSS — 5a. Braço esquerdo', type: 'enum', values: ['0', '1', '2', '3', '4', 'UN'], group: 'nihss' },
  nihss_5b: { label: 'NIHSS — 5b. Braço direito', type: 'enum', values: ['0', '1', '2', '3', '4', 'UN'], group: 'nihss' },
  nihss_6a: { label: 'NIHSS — 6a. Perna esquerda', type: 'enum', values: ['0', '1', '2', '3', '4', 'UN'], group: 'nihss' },
  nihss_6b: { label: 'NIHSS — 6b. Perna direita', type: 'enum', values: ['0', '1', '2', '3', '4', 'UN'], group: 'nihss' },
  nihss_7: { label: 'NIHSS — 7. Ataxia dos membros', type: 'enum', values: ['0', '1', '2', 'UN'], group: 'nihss' },
  nihss_8: { label: 'NIHSS — 8. Sensibilidade', type: 'enum', values: ['0', '1', '2'], group: 'nihss' },
  nihss_9: { label: 'NIHSS — 9. Linguagem', type: 'enum', values: ['0', '1', '2', '3'], group: 'nihss' },
  nihss_10: { label: 'NIHSS — 10. Disartria', type: 'enum', values: ['0', '1', '2', 'UN'], group: 'nihss' },
  nihss_11: { label: 'NIHSS — 11. Extinção / inatenção', type: 'enum', values: ['0', '1', '2'], group: 'nihss' },
};
// Valida e normaliza UM valor. Devolve {ok, value(string), num, rounded?} ou {ok:false, reason}.
function normalize(param, raw) {
  const d = PARAMS[param]; if (!d) return { ok: false, reason: 'Parâmetro desconhecido: ' + param };
  if (raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '')) return { ok: false, reason: d.label + ': valor em falta' };
  if (d.type === 'bool') { if (raw === true || raw === 'true' || raw === 'sim') return { ok: true, value: 'true', num: 1 }; if (raw === false || raw === 'false' || raw === 'nao' || raw === 'não') return { ok: true, value: 'false', num: 0 }; return { ok: false, reason: d.label + ': indique sim ou não' }; }
  if (d.type === 'enum') { const t = String(raw).trim(), up = t.toUpperCase(); const v = (up === 'NT' || up === 'UN') ? up : (param === 'gcs_scale' || d.lower) ? t.toLowerCase() : param === 'avpu' ? up : t; if (d.values.indexOf(v) < 0) return { ok: false, reason: d.label + ': valor "' + raw + '" inválido (aceita ' + d.values.join('/') + ')' }; return { ok: true, value: v, num: /^-?\d+$/.test(v) ? Number(v) : null }; }
  const n = typeof raw === 'number' ? raw : parseFloat(String(raw).replace(',', '.')); if (!isFinite(n) || (typeof raw === 'string' && !/^-?\d+([.,]\d+)?$/.test(raw.trim()))) return { ok: false, reason: d.label + ': "' + raw + '" não é um número' };
  if (n < d.min || n > d.max) return { ok: false, reason: d.label + ': ' + n + ' fora do intervalo plausível (' + d.min + '–' + d.max + ') — verifique a introdução' };
  return { ok: true, value: String(n), num: n };
}
// Arredondamento só no momento de pontuar (o valor original fica guardado): inteiro ou 1 casa decimal. Devolve {v, rounded}
function forScoring(param, n) { const d = PARAMS[param]; if (d.int) { const r = Math.round(n); return { v: r, rounded: r !== n }; } if (d.dec) { const r = Math.round(n * 10) / 10; return { v: r, rounded: Math.abs(r - n) > 1e-9 }; } return { v: n, rounded: false }; }
module.exports = { PARAMS, normalize, forScoring };
