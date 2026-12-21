'use strict';
// Gera a ficha de validação clínica (Fase 1) a partir do próprio código: o clínico confere cada banda e cada caso e assina.
const fs = require('fs'), N = require('../modules/avaliacao/scores/news'), G = require('../modules/avaliacao/scores/gcs'), { REGISTRY } = require('../modules/avaliacao/service');
const row = a => '| ' + a.join(' | ') + ' |'; const L = [];
L.push('# Ficha de validação clínica — Motor de Avaliação (Fase 1)', '', 'Gerada automaticamente do código. **Nenhum score pode ser usado em modo de produção sem esta ficha assinada e registada** (menu de validação, Direcção).', '');
REGISTRY.forEach(d => L.push('- **' + d.name + '** — versão do critério `' + d.version + '` — ' + d.reference));
L.push('', '## 1. NEWS / NEWS2 — tabela de pontuação (conferir com o gráfico oficial do RCP)', '', row(['Parâmetro', 'Banda', 'Pontos']), row(['---', '---', '---']));
const names = { rr: 'Frequência respiratória (rpm)', spo2s1: 'SpO₂ escala 1 (%)', sbp: 'TA sistólica (mmHg)', hr: 'Frequência cardíaca (bpm)', temp: 'Temperatura (°C)' };
Object.keys(names).forEach(k => N.T[k].forEach(b => L.push(row([names[k], b.l, b.p]))));
[[83, 0, 'ar'], [85, 0, 'ar'], [87, 0, 'ar'], [92, 0, 'ar'], [93, 0, 'ar'], [94, 1, 'O2'], [96, 1, 'O2'], [97, 1, 'O2']].forEach(() => { });
[[83, false], [85, false], [87, false], [92, false], [93, false], [94, true], [96, true], [100, true]].forEach(c => { const r = N.spo2Scale2(c[0], c[1]); L.push(row(['SpO₂ escala 2 (só com ordem médica)', r.l, r.p])); });
L.push(row(['Oxigénio suplementar', 'sim / não', '2 / 0']), row(['Consciência (NEWS2)', 'A / C, V, P, U', '0 / 3']), row(['Consciência (NEWS 2012)', 'A / V, P, U (confusão não pontua)', '0 / 3']));
L.push('', '| Total | Resposta (apoio à decisão) | Monitorização mínima |', '| --- | --- | --- |'); [[0, false], [3, false], [3, true], [5, false], [7, false]].forEach(c => { const r = N.risk(c[0], c[1]); L.push(row([c[0] + (c[1] ? ' (um parâmetro com 3)' : ''), r.resposta, r.monitorizacao])); });
L.push('', '## 2. Glasgow — descritores', '');
['adulto', 'crianca', 'lactente'].forEach(esc => { L.push('### Escala ' + esc, '', row(['Componente', 'Pontos', 'Descritor']), row(['---', '---', '---'])); ['e', 'v', 'm'].forEach(k => Object.keys(G.DESCR[esc][k]).sort((a, b) => b - a).forEach(p => L.push(row([{ e: 'Olhos', v: 'Verbal', m: 'Motora' }[k], p, G.DESCR[esc][k][p]])))); L.push(''); });
L.push('Não testável (NT): a soma não é calculada. Adulto ≥ 16 anos; pediátrico < 16 anos (lactente deduzido se < 2 anos, salvo indicação do avaliador).', '', '## 3. Casos de conferência (resultado do motor)', '', row(['Caso', 'Resultado esperado pelo motor', 'Clínico concorda?']), row(['---', '---', '---']));
[['RR 16, SpO₂ 97, ar, TAs 125, FC 72, A, T 36,8', 'NEWS2 = 0 (baixo)'], ['RR 22, SpO₂ 93, O₂, TAs 95, FC 105, A, T 38,5', 'NEWS2 = 10 (alto)'], ['RR 25, restantes normais', 'NEWS2 = 3 (um parâmetro com 3: baixo-médio)'], ['Confusão nova, restantes normais', 'NEWS2 = 3; NEWS (2012) = 0'], ['SpO₂ 90 com O₂, escala 2 activa, restantes normais', 'NEWS2 = 2'], ['E4 V5 M6', 'Glasgow 15 (leve)'], ['E3 V4 M5', 'Glasgow 12 (moderado)'], ['E4 V NT M6', 'sem total (componente não testável)']].forEach(c => L.push(row([c[0], c[1], '☐ sim  ☐ não'])));
L.push('', '## 4. Assinatura', '', 'Validador: ______________  Função: ______________  Data: ____/____/______  Referência do documento: ______________', '', 'Observações / alterações exigidas: ______________________________________________');
fs.writeFileSync(process.argv[2] || 'docs/07-ficha-validacao-fase1.md', L.join('\n') + '\n');
