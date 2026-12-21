'use strict';
// Fase 2: RASS, Ramsay, CAM-ICU, Braden, Morse, NIHSS, PEWS (Brighton).
// Regra de ouro (igual à Fase 1): item em falta, "não testável" (NT/UN) ou desconhecido NUNCA é pontuado como 0 nem como normal; sem soma válida não há total.
// Os descritores são texto de apoio à introdução; a categoria é sempre atribuída pelo avaliador (o motor não a deduz).
const ADULT_MIN = 18;
function ageGate(minAge, maxAge, nomeAdulto) {
  return ctx => {
    if (ctx.age == null) return { ok: false, reason: 'Idade em falta: não é possível confirmar a população de aplicação.' };
    if (minAge != null && ctx.age < minAge) return { ok: false, reason: 'Não aplicável: ' + nomeAdulto + ' é para ≥ ' + minAge + ' anos.' };
    if (maxAge != null && ctx.age >= maxAge) return { ok: false, reason: 'Não aplicável: esta escala pediátrica é para < ' + maxAge + ' anos.' };
    return { ok: true };
  };
}
// Construtor de escalas de itens somados
function build(spec) {
  return {
    id: spec.id, version: spec.version, name: spec.name, population: spec.population, reference: spec.reference, criteria: spec.criteria || null, group: spec.group, trendNote: spec.trendNote,
    applies: ageGate(spec.minAge, spec.maxAge, spec.name), params() { return spec.items.map(i => i.param); }, optionalParams: [],
    compute(vals, ctx) {
      const comps = [], un = []; let total = 0;
      spec.items.forEach(it => { const x = vals[it.param]; if (!x) return;
        if (x.v === 'UN' || x.v === 'NT') { un.push(it.nome); comps.push({ param: it.param, nome: it.nome, valor: x.v, pontos: null, descricao: 'Não testável', ts: x.ts, fonte: x.source, obs: x.obs }); return; }
        const pts = it.points ? it.points(x) : x.num; comps.push({ param: it.param, nome: it.nome, valor: x.v, pontos: pts, descricao: it.descr[x.v], ts: x.ts, fonte: x.source, obs: x.obs }); total += pts; });
      if (un.length) return { comps, total: null, warns: [], motivoSemTotal: 'Item(ns) não testável(is) (' + un.join(', ') + '): a soma não é válida e não se assume valor.' };
      return { comps, total, warns: [] };
    },
    risk: spec.risk,
  };
}
const rng = (a, b) => ({ test: v => v >= a && v <= b });

// ---- RASS (Sessler 2002)
const RASS = build({
  id: 'rass', version: 'Sessler2002', name: 'RASS (Richmond Agitation-Sedation Scale)', population: 'adulto (UCI)', group: 'sedacao', minAge: ADULT_MIN,
  reference: 'Sessler CN et al. The Richmond Agitation-Sedation Scale. Am J Respir Crit Care Med 2002;166:1338-44.',
  trendNote: 'RASS: 0 = alerta e calmo; valores positivos = agitação, negativos = sedação. Interpretar face ao alvo prescrito pelo médico (o motor não define alvos).',
  items: [{ param: 'rass', nome: 'RASS', descr: { '4': 'Combativo', '3': 'Muito agitado', '2': 'Agitado', '1': 'Inquieto', '0': 'Alerta e calmo', '-1': 'Sonolento', '-2': 'Sedação ligeira', '-3': 'Sedação moderada', '-4': 'Sedação profunda', '-5': 'Não despertável' } }],
  risk(t) { const d = { 4: 'Combativo', 3: 'Muito agitado', 2: 'Agitado', 1: 'Inquieto', 0: 'Alerta e calmo', '-1': 'Sonolento', '-2': 'Sedação ligeira', '-3': 'Sedação moderada', '-4': 'Sedação profunda', '-5': 'Não despertável' }[t]; return { fonte: 'Descritores do RASS (Sessler 2002)', nivel: t >= 2 || t <= -4 ? 'medio' : 'informativo', classificacao: d, nota: t <= -4 ? 'RASS ≤ −4: CAM-ICU não avaliável (doente demasiado sedado).' : t >= 2 ? 'Agitação: rever causas (dor, hipoxia, abstinência, delirium) — decisão clínica.' : null }; },
});
// ---- Ramsay (1974)
const RAMSAY = build({
  id: 'ramsay', version: 'Ramsay1974', name: 'Ramsay (nível de sedação)', population: 'adulto (UCI)', group: 'sedacao', minAge: ADULT_MIN,
  reference: 'Ramsay MAE et al. Controlled sedation with alphaxalone-alphadolone. BMJ 1974;2:656-9.',
  trendNote: 'Ramsay: 1 = agitado; 2–3 = acordado; 4–6 = dormindo, resposta cada vez menor. Interpretar face ao alvo prescrito.',
  items: [{ param: 'ramsay', nome: 'Ramsay', descr: { '1': 'Ansioso, agitado ou inquieto', '2': 'Cooperante, orientado e tranquilo', '3': 'Responde apenas a ordens', '4': 'Adormecido; resposta rápida a toque na glabela ou som forte', '5': 'Adormecido; resposta lenta a toque na glabela ou som forte', '6': 'Sem resposta' } }],
  risk(t) { return { fonte: 'Descritores do Ramsay (1974)', nivel: 'informativo', classificacao: { 1: 'Agitado', 2: 'Acordado, tranquilo', 3: 'Acordado, só responde a ordens', 4: 'Adormecido, resposta rápida', 5: 'Adormecido, resposta lenta', 6: 'Sem resposta' }[t], nota: null }; },
});
// ---- Braden (Bergstrom 1987)
const BRADEN = build({
  id: 'braden', version: 'Bergstrom1987', name: 'Braden (risco de úlcera por pressão)', population: 'adulto', group: 'braden', minAge: ADULT_MIN,
  reference: 'Bergstrom N, Braden BJ, Laguzza A, Holman V. The Braden Scale for predicting pressure sore risk. Nurs Res 1987;36:205-10.',
  trendNote: 'No Braden, uma DESCIDA da pontuação indica aumento do risco.',
  items: [
    { param: 'braden_sens', nome: 'Percepção sensorial', descr: { 1: 'Completamente limitada', 2: 'Muito limitada', 3: 'Ligeiramente limitada', 4: 'Sem limitação' } },
    { param: 'braden_umid', nome: 'Humidade', descr: { 1: 'Constantemente húmida', 2: 'Muito húmida', 3: 'Ocasionalmente húmida', 4: 'Raramente húmida' } },
    { param: 'braden_ativ', nome: 'Actividade', descr: { 1: 'Acamado', 2: 'Sentado (cadeira)', 3: 'Anda ocasionalmente', 4: 'Anda frequentemente' } },
    { param: 'braden_mob', nome: 'Mobilidade', descr: { 1: 'Completamente imóvel', 2: 'Muito limitada', 3: 'Ligeiramente limitada', 4: 'Sem limitações' } },
    { param: 'braden_nutr', nome: 'Nutrição', descr: { 1: 'Muito pobre', 2: 'Provavelmente inadequada', 3: 'Adequada', 4: 'Excelente' } },
    { param: 'braden_fric', nome: 'Fricção e forças de deslizamento', descr: { 1: 'Problema', 2: 'Problema potencial', 3: 'Sem problema aparente' } }],
  risk(t) { const c = t <= 9 ? ['alto', 'Risco muito elevado (≤ 9)'] : t <= 12 ? ['alto', 'Risco elevado (10–12)'] : t <= 14 ? ['medio', 'Risco moderado (13–14)'] : t <= 18 ? ['baixo-medio', 'Risco ligeiro (15–18)'] : ['baixo', 'Sem risco (19–23)']; return { fonte: 'Cortes clássicos do Braden (Bergstrom 1987)', nivel: c[0], classificacao: c[1], nota: t <= 18 ? 'Risco presente: rever medidas de prevenção do plano de cuidados (decisão da equipa).' : null }; },
});
// ---- Morse (1989). Cortes configuráveis (variam entre instituições).
const MORSE = build({
  id: 'morse', version: 'Morse1989', name: 'Morse (risco de queda)', population: 'adulto internado', group: 'morse', minAge: ADULT_MIN,
  reference: 'Morse JM, Morse RM, Tylko SJ. Development of a scale to identify the fall-prone patient. Can J Aging 1989;8:366-77.',
  trendNote: 'No Morse, uma SUBIDA da pontuação indica aumento do risco.',
  items: [
    { param: 'morse_queda', nome: 'História de quedas', descr: { 0: 'Não', 25: 'Sim (queda recente ou durante o internamento)' } },
    { param: 'morse_diag', nome: 'Diagnóstico secundário', descr: { 0: 'Não', 15: 'Sim (mais de um diagnóstico)' } },
    { param: 'morse_apoio', nome: 'Auxiliar de marcha', descr: { 0: 'Nenhum / acamado / ajuda de enfermeiro', 15: 'Muletas / bengala / andarilho', 30: 'Apoia-se no mobiliário' } },
    { param: 'morse_iv', nome: 'Acesso EV / heparinizado', descr: { 0: 'Não', 20: 'Sim' } },
    { param: 'morse_marcha', nome: 'Marcha', descr: { 0: 'Normal / acamado / cadeira de rodas', 10: 'Fraca', 20: 'Alterada' } },
    { param: 'morse_mental', nome: 'Estado mental', descr: { 0: 'Conhece as suas limitações', 15: 'Sobrestima capacidades / esquece limitações' } }],
  risk(t, th, ctx) { const c = (ctx && ctx.cfg && ctx.cfg.morse) || { moderado: 25, alto: 45 }; const lv = t >= c.alto ? ['alto', 'Risco elevado (≥ ' + c.alto + ')'] : t >= c.moderado ? ['medio', 'Risco moderado (' + c.moderado + '–' + (c.alto - 1) + ')'] : ['baixo', 'Risco baixo (< ' + c.moderado + ')']; return { fonte: 'Cortes configurados no CÉIDOSE (' + c.moderado + ' / ' + c.alto + ') — os cortes do Morse variam entre instituições e devem ser os do protocolo local', nivel: lv[0], classificacao: lv[1], nota: lv[0] === 'baixo' ? null : 'Rever medidas de prevenção de quedas do plano de cuidados (decisão da equipa).' }; },
});
// ---- NIHSS (Brott 1989)
const NI = (k, nome, descr, un) => ({ param: 'nihss_' + k, nome: k + '. ' + nome, descr });
const arm = { 0: 'Sem queda (mantém 10 s)', 1: 'Queda antes dos 10 s, sem bater na cama', 2: 'Algum esforço contra a gravidade', 3: 'Sem esforço contra a gravidade', 4: 'Sem movimento' };
const leg = { 0: 'Sem queda (mantém 5 s)', 1: 'Queda antes dos 5 s, sem bater na cama', 2: 'Algum esforço contra a gravidade', 3: 'Sem esforço contra a gravidade', 4: 'Sem movimento' };
const NIHSS = build({
  id: 'nihss', version: 'Brott1989', name: 'NIHSS (National Institutes of Health Stroke Scale)', population: 'adulto com suspeita/diagnóstico de AVC', group: 'nihss', minAge: ADULT_MIN,
  reference: 'Brott T et al. Measurements of acute cerebral infarction: a clinical examination scale. Stroke 1989;20:864-70.',
  trendNote: 'No NIHSS, uma SUBIDA da pontuação indica agravamento do défice neurológico.',
  items: [
    NI('1a', 'Nível de consciência', { 0: 'Alerta', 1: 'Sonolento (desperta com estímulo menor)', 2: 'Obnubilado (estímulo repetido/forte)', 3: 'Só reflexos / sem resposta' }),
    NI('1b', 'Perguntas (mês e idade)', { 0: 'Ambas correctas', 1: 'Uma correcta', 2: 'Nenhuma correcta' }),
    NI('1c', 'Ordens (abrir/fechar olhos e mão)', { 0: 'Cumpre ambas', 1: 'Cumpre uma', 2: 'Não cumpre' }),
    NI('2', 'Olhar conjugado', { 0: 'Normal', 1: 'Paralisia parcial do olhar', 2: 'Desvio forçado / paralisia total' }),
    NI('3', 'Campo visual', { 0: 'Sem perda', 1: 'Hemianopsia parcial', 2: 'Hemianopsia completa', 3: 'Hemianopsia bilateral / cegueira' }),
    NI('4', 'Paralisia facial', { 0: 'Normal', 1: 'Paralisia menor', 2: 'Paralisia parcial', 3: 'Paralisia completa' }),
    NI('5a', 'Braço esquerdo', arm), NI('5b', 'Braço direito', arm), NI('6a', 'Perna esquerda', leg), NI('6b', 'Perna direita', leg),
    NI('7', 'Ataxia dos membros', { 0: 'Ausente', 1: 'Num membro', 2: 'Em dois membros' }),
    NI('8', 'Sensibilidade', { 0: 'Normal', 1: 'Perda ligeira a moderada', 2: 'Perda grave ou total' }),
    NI('9', 'Linguagem', { 0: 'Sem afasia', 1: 'Afasia ligeira a moderada', 2: 'Afasia grave', 3: 'Mutismo / afasia global' }),
    NI('10', 'Disartria', { 0: 'Normal', 1: 'Ligeira a moderada', 2: 'Grave / ininteligível' }),
    NI('11', 'Extinção / inatenção', { 0: 'Normal', 1: 'Inatenção ou extinção numa modalidade', 2: 'Grave, em mais de uma modalidade' })],
  risk(t) { const c = t === 0 ? 'Sem sintomas de AVC (0)' : t <= 4 ? 'AVC menor (1–4)' : t <= 15 ? 'AVC moderado (5–15)' : t <= 20 ? 'AVC moderado a grave (16–20)' : 'AVC grave (21–42)'; return { fonte: 'Categorias de gravidade habitualmente usadas com o NIHSS', nivel: t === 0 ? 'baixo' : t <= 4 ? 'baixo-medio' : t <= 15 ? 'medio' : 'alto', classificacao: c, nota: 'O NIHSS descreve o défice; a decisão terapêutica é do médico.' }; },
});
// ---- PEWS Brighton (Monaghan 2005). Categoria 0–3 por domínio atribuída pelo avaliador; o motor NÃO deduz de sinais vitais nem de "valores normais para a idade".
const PEWS_CRIT = 'Brighton PEWS (Monaghan, 2005), conforme a tabela publicada pelo NHS England ("5 PEWS Scottish"). Domínios: comportamento, cardiovascular, respiratório (0–3 cada) + 2 pontos por nebulizações de 15/15 min ou vómitos persistentes pós-operatórios; total 0–11. Os limiares de fluxo de O₂ para a categoria respiratória diferem entre versões publicadas (p. ex. 3 ou 4 L/min para 1 ponto): usar os do protocolo local. Os "valores normais para a idade" são os da tabela local.';
const PEWS = build({
  id: 'pews', version: 'Brighton-Monaghan2005', name: 'PEWS Brighton (Paediatric Early Warning Score)', population: 'pediátrico (< 16 anos)', group: 'pews', maxAge: 16, criteria: PEWS_CRIT,
  reference: 'Monaghan A. Detecting and managing deterioration in children. Paediatr Nurs 2005;17(1):32-5. Tabela conforme NHS England (5-pews-scottish.pdf).',
  trendNote: 'No PEWS, uma SUBIDA da pontuação indica agravamento.',
  items: [
    { param: 'pews_comp', nome: 'Comportamento', descr: { 0: 'A brincar / apropriado', 1: 'A dormir', 2: 'Irritável', 3: 'Letárgico / confuso, ou resposta reduzida à dor' } },
    { param: 'pews_cv', nome: 'Cardiovascular', descr: { 0: 'Rosado, ou tempo de reperfusão capilar 1–2 s', 1: 'Pálido, ou reperfusão 3 s', 2: 'Cinzento, ou reperfusão 4 s, ou taquicardia 20 acima do normal', 3: 'Cinzento e marmóreo, ou reperfusão ≥ 5 s, ou taquicardia 30 acima do normal, ou bradicardia' } },
    { param: 'pews_resp', nome: 'Respiratório', descr: { 0: 'Dentro dos parâmetros normais, sem tiragem', 1: '> 10 acima do normal, uso de músculos acessórios, FiO₂ ≥ 30 % ou fluxo O₂ do protocolo local', 2: '> 20 acima do normal, tiragem, tracção traqueal, FiO₂ ≥ 40 % ou fluxo O₂ do protocolo local', 3: '5 abaixo do normal com tiragem esternal, tracção traqueal ou gemido, FiO₂ ≥ 50 % ou fluxo O₂ do protocolo local' } },
    { param: 'pews_extra', nome: 'Nebulizações 15/15 min ou vómitos persistentes pós-operatórios', descr: { true: 'Sim (+2)', false: 'Não (0)' }, points: x => (x.v === 'true' ? 2 : 0) }],
  risk(t) { return { fonte: 'Brighton PEWS — ' + 'total 0–11', nivel: 'indeterminado', classificacao: 'Total ' + t + ' / 11', nota: t > 1 ? 'A tabela NHS England indica consultar a folha de acção local para total > 1. O CÉIDOSE não adopta limiares próprios: usar o protocolo local aprovado de escalamento.' : 'Sem limiares de escalamento adoptados pelo CÉIDOSE: seguir o protocolo local aprovado.' }; },
});
// ---- CAM-ICU (Ely 2001): lógica de três valores. F3 (alteração do nível de consciência) deriva do RASS (≠ 0 = positivo).
const U = v => v == null || v === 'UN';
function decide(f1, f2, f3, f4) { // 'pos' | 'neg' | null (indeterminado) — com valores desconhecidos testa todas as hipóteses
  const unk = [f1, f2, f3, f4].map(U); const opts = x => (U(x) ? ['pos', 'neg'] : [x]); const out = new Set();
  opts(f1).forEach(a => opts(f2).forEach(b => opts(f3).forEach(c => opts(f4).forEach(d => { const pos = a === 'pos' && b === 'pos' && (c === 'pos' || d === 'pos'); out.add(pos ? 'pos' : 'neg'); }))));
  return out.size === 1 ? Array.from(out)[0] : null;
}
const f3Of = r => (r == null ? null : (r.num !== 0 ? 'pos' : 'neg'));
const CAM = {
  id: 'cam-icu', version: 'Ely2001', name: 'CAM-ICU (Confusion Assessment Method for the ICU)', population: 'adulto (UCI), RASS ≥ −3', group: 'delirio',
  reference: 'Ely EW et al. Delirium in mechanically ventilated patients: validity and reliability of the CAM-ICU. JAMA 2001;286:2703-10.',
  criteria: 'Positivo = característica 1 (início agudo/curso flutuante) E 2 (défice de atenção) E (3 alteração do nível de consciência OU 4 pensamento desorganizado). A característica 3 é derivada do RASS registado (≠ 0 = positiva). Só se avalia com RASS ≥ −3. Característica "UN" (não avaliável) nunca é tratada como negativa: sem resultado determinável não há CAM-ICU. Se uma característica já decide o resultado (p. ex. 1 negativa), as restantes dispensam-se.',
  trendNote: 'CAM-ICU: 1 = positivo (compatível com delirium), 0 = negativo. A confirmação diagnóstica é clínica.',
  applies: ageGate(ADULT_MIN, null, 'CAM-ICU'), params() { return ['rass', 'cam_f1', 'cam_f2', 'cam_f4']; }, optionalParams: [],
  notNeeded(v) { const r = v.rass; if (r && r.num <= -4) return ['cam_f1', 'cam_f2', 'cam_f4']; if (!r) return []; return decide(v.cam_f1 && v.cam_f1.v, v.cam_f2 && v.cam_f2.v, f3Of(r), v.cam_f4 && v.cam_f4.v) ? ['cam_f1', 'cam_f2', 'cam_f4'].filter(p => !v[p]) : []; },
  compute(v) {
    const comps = [], r = v.rass; const c = (p, nome, x, d) => { if (x) comps.push({ param: p, nome, valor: x.v, pontos: null, descricao: d, ts: x.ts, fonte: x.source, obs: x.obs }); };
    c('rass', 'RASS (pré-requisito)', r, r ? 'RASS ' + r.v : null);
    if (r && r.num <= -4) return { comps, total: null, warns: [], motivoSemTotal: 'RASS ' + r.v + ' (≤ −4): doente demasiado sedado, o CAM-ICU não é avaliável. Reavaliar quando RASS ≥ −3.' };
    const L = { pos: 'Positiva', neg: 'Negativa', UN: 'Não avaliável' };
    c('cam_f1', '1. Início agudo / curso flutuante', v.cam_f1, v.cam_f1 && L[v.cam_f1.v]); c('cam_f2', '2. Défice de atenção', v.cam_f2, v.cam_f2 && L[v.cam_f2.v]);
    const f3 = f3Of(r); if (f3) comps.push({ param: 'cam_f3', nome: '3. Alteração do nível de consciência (derivada do RASS)', valor: f3, pontos: null, descricao: f3 === 'pos' ? 'Positiva (RASS ≠ 0)' : 'Negativa (RASS = 0)', derivado: true, ts: r.ts, fonte: r.source, obs: r.obs });
    c('cam_f4', '4. Pensamento desorganizado', v.cam_f4, v.cam_f4 && L[v.cam_f4.v]);
    const d = decide(v.cam_f1 && v.cam_f1.v, v.cam_f2 && v.cam_f2.v, f3, v.cam_f4 && v.cam_f4.v);
    if (!d) return { comps, total: null, warns: [], motivoSemTotal: 'Resultado não determinável: há característica(s) "não avaliável" que impedem concluir. Não se assume negativo.' };
    return { comps, total: d === 'pos' ? 1 : 0, warns: [] };
  },
  risk(t) { return t === 1 ? { fonte: 'Algoritmo CAM-ICU (Ely 2001)', nivel: 'alto', classificacao: 'CAM-ICU POSITIVO (compatível com delirium)', nota: 'Confirmação e conduta são decisão clínica.' } : { fonte: 'Algoritmo CAM-ICU (Ely 2001)', nivel: 'baixo', classificacao: 'CAM-ICU NEGATIVO', nota: null }; },
};
module.exports = { rass: RASS, ramsay: RAMSAY, camicu: CAM, braden: BRADEN, morse: MORSE, nihss: NIHSS, pews: PEWS, all: [RASS, RAMSAY, CAM, BRADEN, MORSE, NIHSS, PEWS], decide };
