'use strict';
// Compõe a vista completa de um doente para o painel (usa só métodos do motor; nada é calculado aqui).
function patientView(svc, u, id, ctx) {
  const gr = ctx.gasRecords(id), miss = ctx.v5EmFalta(id), hist = {}, tr = {}, det = {};
  svc.scores().forEach(s => { const h = svc.history(u, { patientId: id, scoreId: s.id }); if (h.pontos.length) { hist[s.id] = h.pontos; det[s.id] = svc.assessment(u, h.pontos[h.pontos.length - 1].avaliacao); if (s.id.indexOf(':') < 0) tr[s.id] = svc.trend(u, { patientId: id, scoreId: s.id }); } });
  const info = ctx.info(id) || {};
  return { id, nome: info.nome || id, cama: info.cama || '—', idade: info.idade, idadeTxt: info.idadeTxt || (info.idade == null ? '—' : info.idade + ' anos'), servico: info.servico || null, panorama: svc.panorama(u, id, { gasRecords: gr, v5EmFalta: miss }), alertas: svc.alerts(u, id), reavaliacoes: svc.reassessments(u, id), historico: hist, tendencias: tr, gasometria: svc.gasPanel(u, id, gr), cuidados: svc.careSuggestions(u, id), detalhe: det, observacoes: svc.observations(u, id).slice(0, 40) };
}
module.exports = { patientView };
