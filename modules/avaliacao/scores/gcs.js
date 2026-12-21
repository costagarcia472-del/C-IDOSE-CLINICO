'use strict';
// Escala de Coma de Glasgow. Adulto (Teasdale & Jennett, Lancet 1974) e pediátrico (versão modificada para lactentes e crianças,
// Morray 1984 / James 1985, tal como reproduzida no Manual MSD). Os descritores estão na UI; aqui só se somam as pontuações 1–4/5/6.
// Não testável (NT): a soma NÃO é calculada (nunca se assume 1); mostram-se os componentes registados.
const DESCR = {
  adulto: { e: { 4: 'Espontânea', 3: 'À voz', 2: 'À dor', 1: 'Nenhuma' }, v: { 5: 'Orientado', 4: 'Confuso', 3: 'Palavras inapropriadas', 2: 'Sons incompreensíveis', 1: 'Nenhuma' }, m: { 6: 'Obedece a ordens', 5: 'Localiza a dor', 4: 'Flexão normal (retirada)', 3: 'Flexão anormal', 2: 'Extensão', 1: 'Nenhuma' } },
  crianca: { e: { 4: 'Espontânea', 3: 'À voz', 2: 'À dor', 1: 'Nenhuma' }, v: { 5: 'Orientada e apropriada', 4: 'Confusa', 3: 'Palavras inapropriadas', 2: 'Palavras incompreensíveis ou sons inespecíficos', 1: 'Nenhuma' }, m: { 6: 'Obedece a ordens', 5: 'Localiza o estímulo doloroso', 4: 'Retirada à dor', 3: 'Flexão anormal (decorticação)', 2: 'Extensão anormal (descerebração)', 1: 'Nenhuma' } },
  lactente: { e: { 4: 'Espontânea', 3: 'À voz', 2: 'À dor', 1: 'Nenhuma' }, v: { 5: 'Balbucia / palra', 4: 'Choro irritável', 3: 'Chora à dor', 2: 'Geme à dor', 1: 'Nenhuma' }, m: { 6: 'Movimentos espontâneos e com intenção', 5: 'Retira ao toque', 4: 'Retira à dor', 3: 'Flexão anormal à dor (decorticação)', 2: 'Extensão anormal à dor (descerebração)', 1: 'Nenhuma' } },
};
const LABEL = { e: 'Olhos', v: 'Verbal', m: 'Motora' };
function build(kind) {
  const ped = kind === 'pediatrico';
  return {
    id: ped ? 'gcs-pediatrico' : 'gcs-adulto', version: ped ? 'MSD-Morray1984' : 'Teasdale1974', name: ped ? 'Glasgow pediátrico (modificado)' : 'Glasgow adulto', population: ped ? 'pediatrico' : 'adulto', group: 'glasgow',
    reference: ped ? 'Morray JP et al. Coma scale for use in brain-injured children. Crit Care Med 1984;12:1018-20; James H et al. Brain Insults in Infants and Children, 1985 (versão do Manual MSD).' : 'Teasdale G, Jennett B. Assessment of coma and impaired consciousness. Lancet 1974;2:81-4.',
    applies(ctx) { if (ctx.age == null) return { ok: false, reason: 'Idade em falta: não é possível escolher entre Glasgow adulto e pediátrico.' }; if (ped) return ctx.age < 16 ? { ok: true } : { ok: false, reason: 'Não aplicável: Glasgow pediátrico é para < 16 anos; use o Glasgow adulto.' }; return ctx.age >= 16 ? { ok: true } : { ok: false, reason: 'Não aplicável: use o Glasgow pediátrico para < 16 anos.' }; },
    trendNote: 'No Glasgow, uma descida da pontuação indica agravamento.',
    params(ctx) { return ['gcs_e', 'gcs_v', 'gcs_m']; },
    optionalParams: ['gcs_scale'],
    compute(vals, ctx) {
      let scale = 'adulto', derived = false, warns = [];
      if (ped) { const o = vals.gcs_scale && vals.gcs_scale.v; if (o === 'lactente' || o === 'crianca') scale = o; else { scale = ctx.age < 2 ? 'lactente' : 'crianca'; derived = true; warns.push('Escala ' + scale + ' deduzida da idade (< 2 anos = lactente); o avaliador pode indicar a escala usada.'); } if (o === 'adulto') warns.push('Escala "adulto" registada numa criança: confirme.'); }
      const comps = [], nt = []; let total = 0;
      ['e', 'v', 'm'].forEach(k => { const x = vals['gcs_' + k]; if (!x) return; if (x.v === 'NT') { nt.push(k); comps.push({ param: 'gcs_' + k, nome: LABEL[k], valor: 'NT', pontos: null, descricao: 'Não testável', ts: x.ts, fonte: x.source, obs: x.obs }); return; } comps.push({ param: 'gcs_' + k, nome: LABEL[k], valor: x.v, pontos: x.num, descricao: DESCR[scale][k][x.num], ts: x.ts, fonte: x.source, obs: x.obs }); });
      const text = comps.map(c => (c.param === 'gcs_e' ? 'E' : c.param === 'gcs_v' ? 'V' : 'M') + (c.pontos == null ? 'NT' : c.pontos)).join(' ');
      if (nt.length) return { comps, total: null, nt, scale, derived, warns, componentes: text, motivoSemTotal: 'Componente(s) não testável(is) (' + nt.map(k => LABEL[k]).join(', ') + '): a soma não é válida e não se assume valor.' };
      comps.forEach(c => { total += c.pontos; }); return { comps, total, nt, scale, derived, warns, componentes: text };
    },
    risk(total) {
      if (total == null) return null; const notas = [];
      if (!ped) { const cl = total >= 13 ? 'leve (13–15)' : total >= 9 ? 'moderado (9–12)' : 'grave (≤ 8)'; return { fonte: 'Convenção de classificação de Teasdale e Jennett', nivel: total >= 13 ? 'baixo' : total >= 9 ? 'medio' : 'alto', classificacao: cl, nota: total <= 8 ? 'GCS ≤ 8: avaliar via aérea e necessidade de suporte avançado (decisão clínica).' : null }; }
      return { fonte: 'Manual MSD (Morray 1984; Carney 2017)', nivel: total <= 8 ? 'alto' : 'indeterminado', classificacao: null, nota: total <= 8 ? 'Total ≤ 8: possível necessidade de intubação, ventilação e monitorização da PIC (decisão clínica).' : null };
    },
  };
}
module.exports = { adulto: build('adulto'), pediatrico: build('pediatrico'), DESCR };
