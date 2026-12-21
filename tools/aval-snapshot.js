'use strict';
// Gera o instantâneo do painel de avaliação clínica: o MOTOR REAL (e a ponte para o v5) corre sobre uma base v5 criada pelo servidor v5 real.
// Os doentes são fictícios (teste); os números vêm todos do motor. uso: node tools/aval-snapshot.js <pasta v5> <saida.json>
const fs = require('fs'), os = require('os'), path = require('path'); const { DatabaseSync } = require('node:sqlite');
const { make } = require('./v5-make-db'); const { V5Reader } = require('../adapters/v5-readonly/v5-reader'); const { V5Clinical } = require('../adapters/v5-readonly/v5-clinical');
const { AvaliacaoService } = require('../modules/avaliacao/service'); const GI = require('../modules/avaliacao/gas-integration');
(async () => {
  const V5 = process.argv[2] || '/tmp/v5/ceidose-lan', OUT = process.argv[3] || '/home/claude/aval-snapshot.json'; const NOW0 = Date.parse('2026-11-26T12:00:00.000Z'); const at = m => new Date(NOW0 + m * 60000).toISOString();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'avs-')); const ef = (o, m) => { const x = Object.assign({}, o); Object.keys(o).forEach(k => { x['_ts_' + k] = at(m); }); return x; };
  const gas = (m, o) => Object.assign({ ts: at(m), sampleType: 'arterial', fio2Informed: true }, o);
  const { file } = await make(V5, tmp, async c => { await c.mk('enf1', 'Enf. Teste', 'enfermeiro', 'enfermeiro', [c.svc.id]); const j = await c.login('enf1');
    const base = { serviceId: c.svc.id, admissionDate: '2026-11-24', sex: 'M', type: 'adult' };
    const rr = await c.tx(j, [
      { s: 'patients', put: Object.assign({ id: 'pA', name: 'Doente Teste A', age: 61, process: 'T1', bed: 'UCI-01', exameFisico: ef({ fc: '118', fr: '26', ta_s: '90', ta_d: '50', temp: '38,6', spo2: '92' }, -15), gasometrias: [gas(-30, { ph: '7.30', pco2: '32', po2: '70', fio2: '40', hco3: '15', be: '-9', na: '138', k: '4.2', cl: '104', lactate: '3.1' })], cr: '1.1', scoreInputs: { entrada: { mode: 'live', inputs: { hct: '40', wbc: '12', gcs: '14', chronic: 'nao', arf: 'nao', plt: '150', bili: '1.2', vm: 'nao', vaso: 'nao' } } } }, base) },
      { s: 'patients', put: Object.assign({ id: 'pB', name: 'Doente Teste B', age: 72, process: 'T2', bed: 'UCI-02', sex: 'F', exameFisico: ef({ fc: '82', fr: '17', ta_s: '128', ta_d: '74', temp: '36,9', spo2: '97' }, -200), gasometrias: [gas(-700, { ph: '7.41', pco2: '39', po2: '88', fio2: '21', hco3: '24', be: '0', na: '140', k: '4.0' })] }, base) },
      { s: 'patients', put: Object.assign({ id: 'pC', name: 'Doente Teste C', age: 8, process: 'T3', bed: 'UCI-03', exameFisico: ef({ fc: '110', fr: '24', temp: '37,2', spo2: '98' }, -40) }, base, { type: 'peds' }) }]); if (rr.status !== 200 && rr.status !== 201) throw new Error('v5 recusou: ' + JSON.stringify(rr).slice(0, 400)); });
  const reader = new V5Reader(file), clin = new V5Clinical(V5); const docs = {}; reader.patientDocs().forEach(d => { docs[d._id] = d; }); const info = reader.patientInfo(); let CLOCK = NOW0;
  const svc = new AvaliacaoService({ db: new DatabaseSync(':memory:'), now: () => new Date(CLOCK).toISOString(), patientInfo: id => info[id], gasInterpreter: g => clin.interpretarGasometria(g), config: { modo: 'validacao', rotina: { adulto: ['news2', 'gcs-adulto', 'braden'], pediatrico: ['pews', 'gcs-pediatrico'] } } });
  const enf = { id: 'enf-teste', name: 'Enf. Teste', role: 'enfermagem' }, dir = { id: 'dir-teste', role: 'direcao' };
  const rec = (m, pid, values) => { CLOCK = NOW0 + m * 60000; svc.recordObservations(enf, { patientId: pid, at: at(m), values }); };
  const V = o => Object.assign({ rr: 16, spo2: 97, o2: false, sbp: 125, dbp: 80, hr: 72, avpu: 'A', temp: 36.8 }, o);
  // Doente A: agravamento ao longo de 6 h
  rec(-360, 'pA', V({ rr: 18, hr: 84 })); rec(-240, 'pA', V({ rr: 20, hr: 96, temp: 37.9, spo2: 95 })); rec(-120, 'pA', V({ rr: 24, hr: 112, temp: 38.4, spo2: 93, o2: true, sbp: 98 })); rec(-20, 'pA', V({ rr: 27, hr: 124, temp: 38.7, spo2: 91, o2: true, sbp: 92, dbp: 52, avpu: 'C' }));
  rec(-25, 'pA', { gcs_e: 3, gcs_v: 4, gcs_m: 6 }); rec(-22, 'pA', { rass: -1, cam_f1: 'pos', cam_f2: 'pos' }); rec(-300, 'pA', { gcs_e: 4, gcs_v: 5, gcs_m: 6 });
  rec(-1500, 'pA', { braden_sens: 3, braden_umid: 3, braden_ativ: 1, braden_mob: 2, braden_nutr: 3, braden_fric: 2 }); rec(-1450, 'pA', { morse_queda: 0, morse_diag: 15, morse_apoio: 0, morse_iv: 20, morse_marcha: 0, morse_mental: 0 });
  // Doente B: estável, dados antigos
  rec(-200, 'pB', V({ rr: 17, hr: 82, sbp: 128, dbp: 74, temp: 36.9 })); rec(-100, 'pB', V({ rr: 16, hr: 78, sbp: 126, dbp: 76 }));
  // Doente C: pediátrico
  rec(-90, 'pC', { pews_comp: 1, pews_cv: 0, pews_resp: 1, pews_extra: false }); rec(-35, 'pC', { pews_comp: 2, pews_cv: 1, pews_resp: 2, pews_extra: false }); rec(-34, 'pC', { gcs_e: 4, gcs_v: 5, gcs_m: 6 });
  CLOCK = NOW0; const items = ['pA', 'pB', 'pC'].map(id => ({ patientId: id, stage: 'entrada', bridge: clin.scores(docs[id], 'entrada'), at: at(-20) })); svc.importV5Scores(items);
  const out = { geradoEm: at(0), asOf: at(0), motor: 'avaliacao-1.0', motorV5: clin.engine, appHtmlSha256: clin.sha256, meta: svc.formMeta(enf), scores: svc.scores(), pacientes: [] };
  ['pA', 'pB', 'pC'].forEach(id => { const d = docs[id], gr = GI.fromV5Doc(d), sc = clin.scores(d, 'entrada'); const hist = {}; svc.scores().forEach(s => { const h = svc.history(dir, { patientId: id, scoreId: s.id }); if (h.pontos.length) hist[s.id] = h.pontos; });
    const tr = {}; Object.keys(hist).forEach(k => { if (k.indexOf(':') < 0) tr[k] = svc.trend(dir, { patientId: id, scoreId: k }); });
    const ap = sc.resultados.apache2 && sc.resultados.apache2.emFalta || []; out.pacientes.push({ id, nome: d.name, cama: d.bed || '—', idade: d.age, servico: info[id].service, panorama: svc.panorama(dir, id, { gasRecords: gr, v5EmFalta: ap }), alertas: svc.alerts(dir, id), reavaliacoes: svc.reassessments(dir, id), historico: hist, tendencias: tr, gasometria: svc.gasPanel(dir, id, gr), cuidados: svc.careSuggestions(dir, id), detalhe: Object.keys(hist).reduce((m, k) => { m[k] = svc.assessment(dir, hist[k][hist[k].length - 1].avaliacao); return m; }, {}), observacoes: svc.observations(dir, id).slice(0, 40), exportacao: { json: svc.exportPatient(dir, id, 'json').conteudo, csv: svc.exportPatient(dir, id, 'csv').conteudo, html: svc.exportPatient(dir, id, 'html').conteudo } }); });
  reader.close(); fs.writeFileSync(OUT, JSON.stringify(out)); console.log(OUT, fs.statSync(OUT).size, 'bytes');
  out.pacientes.forEach(p => console.log(p.id, p.alertas.alertas.map(a => a.gravidade + ':' + a.titulo.slice(0, 60)).join(' | ')));
})().catch(e => { console.error(e); process.exit(1); });
