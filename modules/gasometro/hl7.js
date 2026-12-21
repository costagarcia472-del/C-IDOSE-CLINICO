'use strict';
// HL7 v2.x: análise, construção e enquadramento MLLP. Sem dependências. Compatível com Node 16.
const VT = 0x0b, FS = 0x1c, CR = 0x0d;
const SEG = '\r';
const profile = require('./profile');
const P = () => profile.get().hl7;

function esc(s) {
  return String(s == null ? '' : s).replace(/\\/g, '\\E\\').replace(/\|/g, '\\F\\').replace(/\^/g, '\\S\\').replace(/&/g, '\\T\\').replace(/~/g, '\\R\\').replace(/[\r\n]+/g, ' ');
}
function unesc(s) {
  return String(s == null ? '' : s).replace(/\\([FSTRE])\\/g, (_, c) => ({ F: '|', S: '^', T: '&', R: '~', E: '\\' }[c]));
}

// Mensagem -> { segments:[{name, fields:[...]}] } ; campo 0 do array é o nome do segmento.
// MSH: o separador de campos conta como MSH-1, por isso fields[1]='|' e fields[2]='^~\&'.
function parse(raw) {
  const text = String(raw).replace(/^\x0b/, '').replace(/\x1c\r?$/, '').replace(/\r?\n/g, '\r');
  const lines = text.split('\r').filter(l => l.length);
  if (!lines.length || lines[0].slice(0, 3) !== 'MSH') throw new Error('HL7: mensagem sem segmento MSH');
  const segments = lines.map(line => {
    const name = line.slice(0, 3);
    if (name === 'MSH') {
      const f = line.split('|');
      f.splice(1, 0, '|');
      return { name, fields: f };
    }
    return { name, fields: line.split('|') };
  });
  const msh = segments[0].fields;
  const msg = {
    segments,
    raw: text,
    sendingApp: msh[3] || '', sendingFac: msh[4] || '',
    type: (msh[9] || '').split('^').slice(0, 2).join('^'),
    controlId: msh[10] || '', version: msh[12] || '',
  };
  msg.get = (name, field, comp) => {
    const s = segments.find(x => x.name === name);
    if (!s) return '';
    let v = s.fields[field] || '';
    if (comp) v = (v.split('^')[comp - 1] || '');
    return unesc(v);
  };
  msg.all = name => segments.filter(s => s.name === name);
  return msg;
}

function ts(d) {
  d = d || new Date();
  const p = n => String(n).padStart(2, '0');
  return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
}
function parseTs(s) {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?(\d{2})?/.exec(String(s || ''));
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
  return isNaN(d) ? null : d.toISOString();
}

let seq = 0;
function newControlId() { return 'C' + Date.now().toString(36) + (++seq).toString(36); }

function seg(name, fields) { return name + '|' + fields.map(x => (x == null ? '' : x)).join('|'); }
function msh(type, o) {
  o = o || {};
  const id = o.controlId || newControlId();
  return {
    id,
    line: 'MSH|^~\\&|' + [o.app || P().appName, o.fac || P().facilityName, o.recvApp || P().deviceApp, o.recvFac || P().deviceFacility, ts(), '', type, id, 'P', o.version || P().version].join('|'),
  };
}
function join(parts) { return parts.join(SEG) + SEG; }

// Ordem de exame: ORM^O01
function buildOrder(order, o) {
  const h = msh(P().orderType, o);
  const pat = order.patient || {};
  const tests = (order.tests && order.tests.length ? order.tests : ['GASO']).join('~');
  return {
    controlId: h.id,
    text: join([
      h.line,
      seg('PID', [1, '', esc(pat.id || ''), '', esc(pat.name || '')]),
      seg('ORC', [order.cancel ? 'CA' : 'NW', esc(order.uuid)]),
      seg('OBR', [1, esc(order.uuid), esc(order.sampleId), esc(tests) + '^Gasometria', '', '', ts(new Date(order.requestedAt)), '', '', '', '', '', '', '', '', '', esc(order.requestedBy || ''), '', '', '', '', '', '', '', '', order.priority || 'R']),
    ]),
  };
}

function buildAck(inMsg, code, text, o) {
  const h = msh('ACK', Object.assign({}, o, { recvApp: inMsg.sendingApp, recvFac: inMsg.sendingFac }));
  return join([h.line, seg('MSA', [code || 'AA', inMsg.controlId, esc(text || '')])]);
}

// Comando genérico (perfil CEIDOSE; a confirmar com a documentação do equipamento). Segmento Z.
function buildCommand(cmd, args, o) {
  const h = msh(P().commandType, o);
  return { controlId: h.id, text: join([h.line, seg(P().commandSegment, [cmd].concat(args || []))]) };
}

// Resposta de estado dentro de um ACK
function buildStatusAck(inMsg, st, o) {
  const h = msh('ACK', Object.assign({}, o, { recvApp: inMsg.sendingApp, recvFac: inMsg.sendingFac }));
  return join([h.line, seg('MSA', ['AA', inMsg.controlId]), seg(P().statusSegment, [st.state, esc(st.message || ''), (st.flags || []).join('~')])]);
}

// Pedido de worklist e resposta
function buildWorklistQuery(o) {
  const h = msh(P().worklistQueryType, o);
  return { controlId: h.id, text: join([h.line, seg('QRD', [ts(), 'R', 'I', h.id, '', '', '', 'WORKLIST'])]) };
}
function buildWorklistResponse(inMsg, orders, o) {
  const h = msh(P().worklistResponseType, Object.assign({}, o, { recvApp: inMsg.sendingApp, recvFac: inMsg.sendingFac }));
  const parts = [h.line, seg('MSA', ['AA', inMsg.controlId]), seg('QAK', ['', orders.length ? 'OK' : 'NF', 'WORKLIST'])];
  orders.forEach((od, i) => {
    const p = od.patient || {};
    parts.push(seg('PID', [i + 1, '', esc(p.id || ''), '', esc(p.name || '')]));
    parts.push(seg('ORC', ['NW', esc(od.uuid)]));
    parts.push(seg('OBR', [i + 1, esc(od.uuid), esc(od.sampleId), esc((od.tests || ['GASO']).join('~')) + '^Gasometria', '', '', ts(new Date(od.requestedAt))]));
  });
  return join(parts);
}
function parseWorklistResponse(msg) {
  const out = [];
  let cur = null;
  msg.segments.forEach(s => {
    if (s.name === 'PID') cur = { patient: { id: unesc(s.fields[3] || ''), name: unesc(s.fields[5] || '') } };
    if (s.name === 'OBR' && cur) { cur.uuid = unesc(s.fields[2] || ''); cur.sampleId = unesc(s.fields[3] || ''); out.push(cur); cur = null; }
  });
  return out;
}

// Resultado: ORU^R01 -> objecto normalizado
function parseResult(msg) {
  if (msg.type !== P().resultType) throw new Error('HL7: esperado ' + P().resultType + ', recebido ' + msg.type);
  const obr = msg.all('OBR')[0];
  const obs = msg.all('OBX').map(x => {
    const f = x.fields;
    const idc = (f[3] || '').split('^');
    return {
      code: unesc(idc[0] || ''), name: unesc(idc[1] || idc[0] || ''), type: f[2] || '',
      value: unesc(f[5] || ''), unit: unesc((f[6] || '').split('^')[0]),
      refRange: unesc(f[7] || ''), flag: f[8] || '', status: f[11] || '',
    };
  });
  return {
    controlId: msg.controlId,
    patientId: msg.get('PID', 3, 1) || msg.get('PID', 2, 1),
    patientName: msg.get('PID', 5),
    placerOrder: obr ? unesc(obr.fields[2] || '') : '',
    sampleId: obr ? unesc(obr.fields[3] || '') : '',
    collectedAt: obr ? parseTs(obr.fields[7]) : null,
    resultAt: obr ? (parseTs(obr.fields[22]) || null) : null,
    sampleType: msg.get('SPM', 4) || msg.get('OBR', 15) || '',
    observations: obs,
    raw: msg.raw,
  };
}

function buildResult(res, o) {
  const h = msh(P().resultType, Object.assign({ app: P().deviceApp, fac: P().deviceFacility, recvApp: P().appName, recvFac: P().facilityName }, o));
  const parts = [
    h.line,
    seg('PID', [1, '', esc(res.patientId || ''), '', esc(res.patientName || '')]),
    seg('OBR', [1, esc(res.placerOrder || ''), esc(res.sampleId || ''), 'GASO^Gasometria', '', '', ts(new Date(res.collectedAt || Date.now())), '', '', '', '', '', '', '', esc(res.sampleType || ''), '', '', '', '', '', '', ts(new Date(res.resultAt || Date.now()))]),
  ];
  (res.observations || []).forEach((x, i) => {
    parts.push(seg('OBX', [i + 1, 'NM', esc(x.code) + '^' + esc(x.name || x.code), '', esc(x.value), esc(x.unit || ''), esc(x.refRange || ''), x.flag || '', '', '', 'F']));
  });
  return { controlId: h.id, text: join(parts) };
}

// MLLP
function frame(text) { return Buffer.concat([Buffer.from([VT]), Buffer.from(text, 'utf8'), Buffer.from([FS, CR])]); }
class MllpDecoder {
  constructor(onMessage) { this.buf = Buffer.alloc(0); this.on = onMessage; }
  push(chunk) {
    this.buf = Buffer.concat([this.buf, chunk]);
    for (;;) {
      const s = this.buf.indexOf(VT);
      if (s < 0) { if (this.buf.length > 1 << 20) this.buf = Buffer.alloc(0); return; }
      const e = this.buf.indexOf(FS, s + 1);
      if (e < 0) { if (this.buf.length - s > 4 << 20) this.buf = Buffer.alloc(0); return; }
      const body = this.buf.slice(s + 1, e).toString('utf8');
      let cut = e + 1;
      if (this.buf[cut] === CR) cut++;
      this.buf = this.buf.slice(cut);
      this.on(body);
    }
  }
}

module.exports = { parse, parseTs, ts, buildOrder, buildAck, buildCommand, buildStatusAck, buildWorklistQuery, buildWorklistResponse, parseWorklistResponse, parseResult, buildResult, frame, MllpDecoder, newControlId, esc, unesc };
