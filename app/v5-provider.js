'use strict';
// Fornece ao motor os dados do v5, SÓ EM LEITURA (adaptador). Sem v5 configurado, o provider está "desligado" e a aplicação diz-o claramente.
const path = require('path'), fs = require('fs');
class V5Provider {
  constructor(cfg, deps) { this.cfg = cfg || {}; this.deps = deps || {}; this.ttl = (cfg && cfg.cacheSeconds || 30) * 1000; this.cache = null; this.err = null; }
  get enabled() { return !!(this.cfg && this.cfg.dbFile); }
  status() { return { ligado: this.enabled, dbFile: this.cfg.dbFile || null, appHtml: this.cfg.dir ? path.join(this.cfg.dir, 'public', 'app.html') : null, erro: this.err, motorV5: this.clin ? this.clin.engine : null, appHtmlSha256: this.clin ? this.clin.sha256 : null }; }
  _clinical() { if (this.clin || !this.cfg.dir) return this.clin || null; try { const { V5Clinical } = require('../adapters/v5-readonly/v5-clinical'); this.clin = new V5Clinical(this.cfg.dir); } catch (e) { this.err = 'Ponte clínica v5: ' + e.message; } return this.clin || null; }
  _load() {
    if (!this.enabled) return null; if (this.cache && Date.now() - this.cache.at < this.ttl) return this.cache;
    try { const { V5Reader } = require('../adapters/v5-readonly/v5-reader'); const r = new V5Reader(this.cfg.dbFile); try { const docs = {}; r.patientDocs().forEach(d => { docs[d._id] = d; }); this.cache = { at: Date.now(), docs, info: r.patientInfo(), pts: r.patients(), vitals: r.vitals() }; this.err = null; } finally { r.close(); } }
    catch (e) { this.err = 'Leitura do v5: ' + e.message; this.cache = null; }
    return this.cache;
  }
  patientInfoFn() { return id => { const c = this._load(); return c ? (c.info[id] || null) : null; }; }
  gasInterpreter() { return g => { const c = this._clinical(); if (!c) throw new Error('Ponte clínica do v5 indisponível: ' + (this.err || 'v5 não configurado')); return c.interpretarGasometria(g); }; }
  list() { const c = this._load(); if (!c) return []; return Object.keys(c.docs).map(id => this.infoOf(id)).filter(p => !p.alta); }
  infoOf(id) { const c = this._load(); const d = c && c.docs[id]; if (!d) return null; const i = c.info[id] || {}; return { id, nome: d.name || id, cama: d.bed || d.leito || '—', idade: d.age == null ? null : d.age, servico: i.service || null, alta: !!d.dischargeDate }; }
  gasRecords(id) { const c = this._load(); if (!c || !c.docs[id]) return []; const GI = require('../modules/avaliacao/gas-integration'); return GI.fromV5Doc(c.docs[id]); }
  v5EmFalta(id) { const c = this._load(), cl = this._clinical(); if (!c || !cl || !c.docs[id]) return []; try { const b = cl.scores(c.docs[id], 'entrada'); return (b.resultados.apache2 && b.resultados.apache2.emFalta) || []; } catch (e) { return []; } }
  // Importa para o histórico do motor: sinais vitais (com origem rastreável) e scores APACHE II/SOFA calculados pelo próprio v5
  importAll(avaliacao) {
    const c = this._load(); if (!c) throw new Error(this.err || 'v5 não configurado'); const rep = { vitais: null, scores: null };
    rep.vitais = avaliacao.importFromV5(c.vitals); const cl = this._clinical();
    if (cl) rep.scores = avaliacao.importV5Scores(Object.keys(c.docs).map(id => ({ patientId: id, stage: 'entrada', bridge: cl.scores(c.docs[id], 'entrada') })));
    return rep;
  }
}
module.exports = { V5Provider };
