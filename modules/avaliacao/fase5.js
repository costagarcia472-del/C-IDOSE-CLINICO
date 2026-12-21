'use strict';
// Fase 5: âmbito por serviço (Chefe de Serviço só vê o seu), exportação auditada e vista de metadados para o ecrã de registo.
const X = require('./export'); const { PARAMS } = require('./params');
const VIEWERS = ['enfermagem', 'medico', 'direcao', 'chefe_servico'];
const install = proto => {
  // O Chefe de Serviço só acede a doentes do SEU serviço; serviço do doente desconhecido => recusa (nada é assumido). Os restantes perfis não são limitados por serviço.
  proto._scope = function (u, pid) { if (u && u.role === 'chefe_servico') { const pi = this.patientInfo(String(pid)) || {}; if (!u.service || !pi.service || pi.service !== u.service) { this._audit(u, 'acesso-recusado', String(pid), { acao: 'doente fora do serviço do utilizador' }); const e = new Error('Sem permissão: doente fora do seu serviço'); e.code = 'FORBIDDEN'; throw e; } } };
  [['observations', a => a[1]], ['evaluate', a => a[1]], ['history', a => a[1].patientId], ['panorama', a => a[1]], ['gasPanel', a => a[1]], ['alerts', a => a[1]], ['reassessments', a => a[1]], ['trend', a => a[1].patientId], ['careSuggestions', a => a[1]]].forEach(([name, pidOf]) => {
    const orig = proto[name]; proto[name] = function () { const a = Array.prototype.slice.call(arguments); this._scope(a[0], pidOf(a)); return orig.apply(this, a); };
  });
  const assessment = proto.assessment; proto.assessment = function (u, id) { const r = this.db.prepare('SELECT patient_id FROM av_assessments WHERE uuid=?').get(id); if (r) this._scope(u, r.patient_id); return assessment.call(this, u, id); };
  proto.exportPatient = function (u, patientId, format) {
    this._need(u, VIEWERS, 'exportar avaliações'); this._scope(u, patientId); format = format || 'json'; if (['json', 'csv', 'html'].indexOf(format) < 0) throw new Error('Formato inválido (json, csv ou html)');
    const d = X.collect(this, u, patientId); this._audit(u, 'exportacao', String(patientId), { formato: format, avaliacoes: d.avaliacoes.length, observacoes: d.observacoes.length });
    const body = format === 'json' ? JSON.stringify(d, null, 2) : format === 'csv' ? X.toCsv(d) : X.toHtml(d); return { formato: format, nomeSugerido: 'avaliacoes-' + String(patientId).replace(/[^\w-]/g, '_') + '.' + format, tipo: { json: 'application/json', csv: 'text/csv;charset=utf-8', html: 'text/html;charset=utf-8' }[format], conteudo: body };
  };
  // Metadados dos campos para o ecrã de registo (rótulos, tipos, valores aceites, intervalos de plausibilidade). Não contém dados de doentes.
  proto.formMeta = function (u) { this._need(u, ['enfermagem', 'medico', 'direcao'], 'registar observações'); const g = {}; Object.keys(PARAMS).forEach(k => { const d = PARAMS[k]; (g[d.group] = g[d.group] || []).push({ param: k, label: d.label, tipo: d.type, unidade: d.unit || null, valores: d.values || null, min: d.min == null ? null : d.min, max: d.max == null ? null : d.max }); }); return g; };
};
module.exports = { install };
