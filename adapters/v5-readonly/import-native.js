'use strict';
// Lê o v5 (SÓ LEITURA) e devolve os registos no formato que o CÉIDOSE grava na sua própria base. Nunca escreve no v5.
const { V5Reader } = require('./v5-reader'); const { DEFAULTS } = require('./sync');
function open(file) { if (!file) { const e = new Error('v5 não configurado'); e.code = 'V5_OFF'; throw e; } return new V5Reader(file); }
// Teste de ligação: abre em modo só de leitura e conta os registos de cada colecção. Não altera nada.
function test(file) {
  const fs = require('fs'); if (!file) return { ok: false, motivo: 'v5 não configurado' }; if (!fs.existsSync(file)) return { ok: false, motivo: 'Ficheiro não encontrado: ' + file };
  let r; try { r = open(file); } catch (e) { return { ok: false, motivo: 'Não foi possível abrir (só leitura): ' + e.message }; }
  try { const n = {}; ['patients', 'procedures', 'dialysis', 'devices', 'meds', 'stockmoves', 'admins'].forEach(c => { n[c] = r._col(c).length; }); if (!n.patients && !n.procedures && !n.meds) return { ok: false, motivo: 'O ficheiro abre mas não tem dados do v5 (colecção docs vazia ou outro formato)', contagens: n }; return { ok: true, contagens: n, utilizadores: r.users().length }; }
  catch (e) { return { ok: false, motivo: 'Ficheiro não parece uma base do v5: ' + e.message }; } finally { r.close(); }
}
function collect(file, config) {
  const r = open(file), cm = Object.assign({}, DEFAULTS.codeMap, (config || {}).codeMap);
  try {
    const svc = r.services(), docs = r.patientDocs(), out = { patients: [], admissions: [], acts: [], devices: [], meds: [], stock: [], admins: [] };
    docs.forEach(d => { const sid = d._service_id || d.serviceId || null, service = sid ? (svc[sid] || null) : (d.unit || null);
      out.patients.push({ id: d._id, ref: 'v5:patients:' + d._id, name: d.name, sex: d.sex, age: d.age, weight: d.weight, process: d.process, diagnosis: d.diagnosis, service, payer: d.payer || d.convenio || null, type: d.type, doc: d });
      if (d.admissionDate) out.admissions.push({ ref: 'v5:adm:' + d._id, patientId: d._id, bed: d.bed || d.leito, service, diagnosis: d.diagnosis, adm: d.admissionDate, dis: d.dischargeDate || null }); });
    r.events().forEach(e => { if (e.status && e.status !== 'realizado') return; out.acts.push({ ref: e.ref, patientId: e.patientId, code: cm[e.typeId] || String(e.typeId).toUpperCase().replace(/[^A-Z0-9_]/g, ''), label: e.typeLabel || e.typeId, kind: e.kind === 'dial' ? 'dialise' : 'procedimento', at: e.at, endAt: e.endAt, durationMin: e.endAt ? Math.round((new Date(e.endAt) - new Date(e.at)) / 60000) : null, performerId: e.performerId, performerName: e.performerName, performerCategory: e.performerCategory === 'enfermeiro' ? 'enfermeiro' : e.performerCategory, service: e.service, voided: e.voided }); });
    r._col('devices').forEach(x => { const act = !x.status || x.status === 'activo'; out.devices.push({ ref: 'v5:dev:' + x._id, patientId: x.patientId, type: x.typeLabel || x.typeId, site: x.site, insertedAt: x.insertedAt, removedAt: act ? null : (x.removedAt || x.insertedAt) }); });
    r._col('meds').forEach(m => out.meds.push({ id: m._id, ref: 'v5:meds:' + m._id, name: m.name, strength: m.strength, form: m.form, unit: m.unitLabel, qty: m.qty, minStock: m.minStock, expiry: m.expiry, active: m.active }));
    r._col('stockmoves').forEach(m => out.stock.push({ ref: 'v5:stock:' + m._id, medId: m.medId, type: m.type, qty: m.qty, balance: m.balanceAfter, at: m.at, byId: m.by && m.by.id, byName: m.by && m.by.name, note: m.note }));
    r._col('admins').forEach(a => out.admins.push({ ref: 'v5:admin:' + a._id, patientId: a.patientId, medName: a.medName, dose: a.dose, route: a.route, at: a.at, byId: a.administeredBy && a.administeredBy.id, byName: a.administeredBy && a.administeredBy.name, voided: a.voided === true }));
    return out;
  } finally { r.close(); }
}
module.exports = { collect, test };
