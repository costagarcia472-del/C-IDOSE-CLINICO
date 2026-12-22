'use strict';
// Cria uma base v5 FICTÍCIA (pelo servidor v5 real) para testar a interface: doentes, actos, diálise, dispositivos, medicamentos.
// uso: node tools/make-fixture-v5.js <pasta-v5> <pasta-saida>   → imprime o caminho da base
const { make } = require('./v5-make-db');
(async () => {
  const day = n => new Date(Date.now() - n * 86400000).toISOString();
  const { file, out } = await make(process.argv[2], process.argv[3], async c => {
    await c.mk('med1', 'Dr. Teste Um', 'medico', 'medico', [c.svc.id]); const idE = await c.mk('enf1', 'Enf. Teste Um', 'enfermeiro', 'enfermeiro', [c.svc.id]);
    const jm = await c.login('med1'), who = { id: 'usr_med1', name: 'Dr. Teste Um', category: 'medico' }, enf = { id: 'usr_enf1', name: 'Enf. Teste Um', category: 'enfermeiro' };
    const pat = (id, name, bed, dx, extra) => ({ s: 'patients', put: Object.assign({ id, name, bed, diagnosis: dx, age: 55, sex: 'M', type: 'adult', serviceId: c.svc.id, process: 'P-' + id, admissionDate: day(5).slice(0, 10), exameFisico: { fc: '92', _ts_fc: day(0), spo2: '95', _ts_spo2: day(0) } }, extra || {}) });
    let r = await c.tx(jm, [pat('p1', 'Doente Teste A', 'UCI-01', 'Pneumonia grave'), pat('p2', 'Doente Teste B', 'UCI-02', 'Sépsis'), pat('p3', 'Doente Teste C', '—', 'Alta', { dischargeDate: day(1).slice(0, 10) })]); if (r.status !== 200) throw new Error(JSON.stringify(r.json));
    const pr = (id, pid, typeId, label, at, w) => ({ s: 'procedures', put: { id, patientId: pid, patientName: 'x', typeId, typeLabel: label, kind: 'device', actionId: 'x', actionLabel: 'x', actionKind: 'insert', at, performer: w, unit: c.svc.name, status: 'realizado' } });
    r = await c.tx(jm, [pr('a1', 'p1', 'cvc', 'Cateter venoso central', day(2), who), pr('a2', 'p2', 'intubacao', 'Intubação', day(0), who), pr('a3', 'p1', 'aspiracao', 'Aspiração', day(0), enf), { s: 'dialysis', put: { id: 'd1', patientId: 'p2', patientName: 'x', startAt: day(1), durationMin: 240, modality: 'HDI', performer: enf, unit: c.svc.name } },
      { s: 'devices', put: { id: 'dv1', patientId: 'p1', typeLabel: 'Cateter venoso central', site: 'Jugular D', insertedAt: day(2), status: 'activo', maintenance: [], complications: [] } }]);
    // medicamentos e movimentos de stock: inseridos directamente (só neste fixture fictício; a farmácia real escreve pelo v5)
    const dd = (col, id, data, pid) => c.app.db.prepare('INSERT INTO docs(collection,id,rev,data,patient_id,service_id,created_at,created_by,created_by_name,updated_at,updated_by,updated_by_name) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(col, id, 1, JSON.stringify(data), pid || null, null, day(3), 'usr_med1', 'Dr. Teste Um', day(3), 'usr_med1', 'Dr. Teste Um');
    dd('meds', 'm1', { name: 'Noradrenalina', strength: '4 mg', form: 'amp', unitLabel: 'amp', qty: 3, minStock: 5, expiry: '2026-01-01', active: true }); dd('meds', 'm2', { name: 'Soro fisiológico', strength: '500 ml', form: 'bolsa', unitLabel: 'bolsa', qty: 80, minStock: 20, expiry: '2028-01-01', active: true });
    dd('stockmoves', 'sm1', { medId: 'm1', medName: 'Noradrenalina 4 mg', type: 'entrada', qty: 10, balanceAfter: 10, at: day(3), by: { id: 'usr_med1', name: 'Dr. Teste Um' } });
    dd('admins', 'ad1', { patientId: 'p1', patientName: 'Doente Teste A', medId: 'm1', medName: 'Noradrenalina', dose: '0,1 mcg/kg/min', qtyUsed: 1, route: 'EV', at: day(0), administeredBy: { id: 'usr_enf1', name: 'Enf. Teste Um' }, voided: false }, 'p1');
    if (r.status !== 200) throw new Error(JSON.stringify(r.json));
  });
  console.log(file);
})().catch(e => { console.error(e); process.exit(1); });
