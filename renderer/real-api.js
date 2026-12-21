'use strict';
// API REAL da interface: fala com o processo principal (Electron) por IPC. Sem dados fictícios.
const RealApi = (() => {
  const C = window.ceidose; let me = null; const cache = {};
  const call = (ch, a) => { const r = C.callSync(ch, a); if (!r.ok) { if (r.code === 'AUTH' && me) { me = null; window.dispatchEvent(new CustomEvent('ceidose:auth-lost')); } const e = new Error(r.error); e.code = r.code; throw e; } return r.data; };
  const dl = (name, type, body) => { const b = new Blob([body], { type }), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); };
  const REC = ['enfermagem', 'medico', 'direcao'];
  const aval = { demo: false, meta: () => call('aval:meta'), asOf: () => call('aval:estado').asOf, canRecord: () => !!me && REC.indexOf(me.role) >= 0,
    patients: () => call('aval:patients'), patient(id) { const p = call('aval:patient', { id }); cache[id] = p; return p; },
    assessment(id, scoreId) { const p = cache[id] || this.patient(id); return (p.detalhe || {})[scoreId] || null; },
    acknowledge: (id, key) => call('aval:acknowledge', { id, key }), careAction: (id, avaliacao, medida, decisao, motivo) => call('aval:careAction', { id, avaliacao, medida, decisao, motivo }),
    record(id, values) { call('aval:record', { id, values }); return 'Observação registada; as avaliações aplicáveis foram recalculadas.'; },
    exportPatient(id, fmt) { const x = call('aval:export', { id, format: fmt }); dl(x.nomeSugerido, x.tipo, x.conteudo); } };
  return { real: true, aval, users: () => call('auth:users'), login(id, pin) { me = call('auth:login', { id, pin }); return me; }, bootstrap(name, pin) { me = call('auth:bootstrap', { name, pin }); return me; }, logout() { try { call('auth:logout'); } catch (e) { } me = null; },
    user: () => me, call, estado: () => call('aval:estado'), scores: () => call('aval:scores'), importarV5: () => call('aval:importarV5'), validar: v => call('aval:validar', v), criarUtilizador: (user, pin) => call('auth:createUser', { user, pin }) };
})();
