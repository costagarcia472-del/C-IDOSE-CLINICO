'use strict';
// Ficha de validação clínica (Fase 2), gerada do código: o clínico confere cada item e assina.
const fs = require('fs'), P = require('../modules/avaliacao/scores/fase2');
const row = a => '| ' + a.join(' | ') + ' |'; const L = [];
L.push('# Ficha de validação clínica — Motor de Avaliação (Fase 2)', '', 'Gerada automaticamente do código. **Nenhum score pode ser usado em modo de produção sem esta ficha assinada e registada** (menu de validação, Direcção). Cada score tem a sua assinatura.', '');
P.all.forEach(d => { L.push('## ' + d.name, '', '- Versão do critério: `' + d.version + '`', '- Referência: ' + d.reference, '- População: ' + d.population, d.criteria ? '- Critérios identificados: ' + d.criteria : null, '');
  if (d.id === 'cam-icu') { L.push(row(['F1', 'F2', 'F3 (RASS ≠ 0)', 'F4', 'Resultado']), row(['---', '---', '---', '---', '---'])); const V = ['pos', 'neg']; V.forEach(a => V.forEach(b => V.forEach(c => V.forEach(e => L.push(row([a, b, c, e, P.decide(a, b, c, e) === 'pos' ? 'POSITIVO' : 'NEGATIVO'])))))); L.push('', 'RASS ≤ −4: não avaliável. Característica "UN": nunca assumida negativa; se não decide, sem resultado.', ''); return; }
  const items = d.params({}); L.push(row(['Item', 'Valor', 'Descritor']), row(['---', '---', '---']));
  // reconstrói descritores via compute de cada valor
  items.forEach(p => { const { PARAMS } = require('../modules/avaliacao/params'); (PARAMS[p].values || ['true', 'false']).forEach(v => { if (v === 'UN') { L.push(row([PARAMS[p].label, 'UN', 'Não testável — sem total'])); return; } const x = { v: String(v), num: /^-?\d+$/.test(v) ? Number(v) : (v === 'true' ? 1 : 0) }; const vals = {}; vals[p] = x; const c = d.compute(vals, {}); const k = c.comps[0]; L.push(row([PARAMS[p].label, v, (k.descricao || '') + (k.pontos != null && String(k.pontos) !== String(v) ? ' (' + k.pontos + ' pts)' : '')])); }); });
  L.push(''); });
L.push('## Cortes / classificações (conferir com o protocolo local)', '', row(['Score', 'Total', 'Classificação do motor']), row(['---', '---', '---']));
[['braden', [6, 9, 10, 12, 13, 14, 15, 18, 19, 23]], ['morse', [0, 24, 25, 44, 45, 125]], ['nihss', [0, 1, 4, 5, 15, 16, 20, 21, 42]], ['rass', [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4]]].forEach(([id, ts]) => { const d = P.all.find(x => x.id === id); ts.forEach(t => L.push(row([d.name, t, d.risk(t, false, { cfg: { morse: { moderado: 25, alto: 45 } } }).classificacao]))); });
L.push('', 'Morse: cortes 25/45 são configuráveis e devem ser os do protocolo local. PEWS: o CÉIDOSE não define limiares de escalamento; usar a folha de acção local. Frescura (minutos) por grupo: valores por omissão do software em `config/avaliacao.json`, a ajustar ao protocolo.', '', '## Assinatura (uma por score)', '', row(['Score', 'Validador', 'Função', 'Data', 'Referência do documento']), row(['---', '---', '---', '---', '---']));
P.all.forEach(d => L.push(row([d.name + ' `' + d.version + '`', '______', '______', '__/__/____', '______'])));
fs.writeFileSync(process.argv[2] || 'docs/09-ficha-validacao-fase2.md', L.filter(x => x !== null).join('\n') + '\n');
