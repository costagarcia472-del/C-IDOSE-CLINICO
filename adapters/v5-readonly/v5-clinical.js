'use strict';
// Ponte SÓ DE LEITURA para a lógica clínica do v5: o motor de scores (APACHE II, SOFA, CURB-65) e a interpretação de gasometria.
// Não duplica nem reescreve nada: extrai o código EXACTO de <v5>/public/app.html (texto, sem o alterar) e executa-o num sandbox (vm)
// sobre uma CÓPIA do documento do doente. Nada é escrito no v5. O hash SHA-256 do app.html fica em cada resultado (rastreio da versão).
// Compatível com Node 16 (fs, vm, crypto apenas).
const fs = require('fs'), vm = require('vm'), crypto = require('crypto'), path = require('path');

function between(src, startRe, endRe, what) {
  const a = src.search(startRe); if (a < 0) throw new Error('v5 mudou: não encontrei o início de ' + what);
  const rest = src.slice(a); const b = rest.search(endRe); if (b < 0) throw new Error('v5 mudou: não encontrei o fim de ' + what); return rest.slice(0, b);
}
function fnSource(src, name) { // função de topo, por contagem de chavetas
  const i = src.indexOf('function ' + name + '('); if (i < 0) throw new Error('v5 mudou: função ' + name + ' não encontrada');
  let d = 0, j = src.indexOf('{', i), k = j; for (; k < src.length; k++) { const c = src[k]; if (c === '{') d++; else if (c === '}') { d--; if (d === 0) break; } }
  return src.slice(i, k + 1);
}
class V5Clinical {
  constructor(v5Dir) {
    this.file = path.join(v5Dir, 'public', 'app.html'); const raw = fs.readFileSync(this.file, 'utf8'); this.sha256 = crypto.createHash('sha256').update(raw).digest('hex');
    const code = [
      fnSource(raw, 'fmtNum'),
      between(raw, /const SC_ENGINE\s*=/, /function scCompact\(/, 'motor de scores'),
      fnSource(raw, 'apacheMort'), fnSource(raw, 'sofaMort'), fnSource(raw, 'curb65Mort'), fnSource(raw, 'interpretGasometry'),
      'this.__api={SC_ENGINE,scMode,scoreAll,apacheMort,sofaMort,curb65Mort,interpretGasometry};',
    ].join('\n');
    this.ctx = vm.createContext({ console: { log() { }, warn() { }, error() { } }, Math, Number, String, Object, Array, JSON, isFinite, parseFloat, parseInt, isNaN, Date, Set, Map });
    vm.runInContext(code, this.ctx, { filename: 'v5-app.html(extraído)' }); this.api = this.ctx.__api; this.engine = this.api.SC_ENGINE;
  }
  _clone(o) { return JSON.parse(JSON.stringify(o)); }
  // Resultados dos scores do v5 para um doente (documento do doente, tal como está na base). Etapa 'entrada' ou 'saida'.
  scores(patientDoc, stage) {
    const p = this._clone(patientDoc); stage = stage || 'entrada'; const mode = this.api.scMode(p, stage);
    if (mode === 'off') return { mode, stage, resultados: {}, motivo: 'Etapa sem avaliação no v5' };
    if (mode === 'legacy') return { mode, stage, resultados: {}, motivo: 'Valores clássicos (v3.3) sem dados dinâmicos: o v5 mostra-os, o motor não os recalcula' };
    const st = (p.scoreInputs && p.scoreInputs[stage]) || null;
    const res = mode === 'frozen' ? (st && st.result) : this.api.scoreAll(p, stage); if (!res) return { mode, stage, resultados: {}, motivo: 'Sem resultado' };
    const out = {}; ['apache2', 'sofa', 'curb65'].forEach(k => { const r = res[k]; if (!r) return; out[k] = { nome: r.name, estado: r.status, total: r.status === 'complete' ? r.total : null, parcial: r.partial, maximo: r.max, emFalta: r.missing || [], componentes: r.comps || [], notas: r.notes || [], mortalidadeV5: r.status === 'complete' ? (k === 'apache2' ? this.api.apacheMort(r.total) : k === 'sofa' ? this.api.sofaMort(r.total) : this.api.curb65Mort(r.total)) : null }; });
    return { mode, stage, congelado: mode === 'frozen', congeladoEm: mode === 'frozen' && st ? st.frozenAt || null : null, resultados: out, avisos: res.eff && res.eff._warn ? res.eff._warn.slice() : [], motor: this.engine, appHtmlSha256: this.sha256 };
  }
  // Interpretação de gasometria do v5, sem reconstruir. g = {ph,pco2,po2,hco3,be,na,cl,k,lactate,fio2,albumin,sao2,sampleType}; ausentes => null
  interpretarGasometria(g) {
    const k = ['ph', 'pco2', 'po2', 'hco3', 'be', 'na', 'cl', 'k', 'lactate', 'fio2', 'albumin', 'sao2']; const x = { sampleType: g.sampleType === 'venous' ? 'venous' : 'arterial' };
    k.forEach(n => { const v = g[n]; x[n] = v === undefined || v === null || v === '' || !isFinite(Number(v)) ? null : Number(v); });
    const r = this.api.interpretGasometry(x); return r ? JSON.parse(JSON.stringify(r)) : null;
  }
}
module.exports = { V5Clinical };
