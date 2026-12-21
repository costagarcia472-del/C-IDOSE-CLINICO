'use strict';
// ASTM E1381 (enquadramento) / E1394 (registos). Perfil genérico; confirmar com a documentação do equipamento.
const STX = 0x02, ETX = 0x03, EOT = 0x04, ENQ = 0x05, ACK = 0x06, NAK = 0x15, CR = 0x0d, LF = 0x0a;

function checksum(buf) { let s = 0; for (const b of buf) s = (s + b) & 0xff; return s.toString(16).toUpperCase().padStart(2, '0'); }
function frame(n, text) {
  const body = Buffer.concat([Buffer.from(String(n % 8)), Buffer.from(text, 'latin1'), Buffer.from([CR, ETX])]);
  return Buffer.concat([Buffer.from([STX]), body, Buffer.from(checksum(body)), Buffer.from([CR, LF])]);
}
function ts(d) {
  const p = n => String(n).padStart(2, '0');
  d = d || new Date();
  return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
}
function parseTs(s) {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?(\d{2})?/.exec(String(s || ''));
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
  return isNaN(d) ? null : d.toISOString();
}
const clean = s => String(s == null ? '' : s).replace(/[|\\^&\r\n]/g, ' ');

// Mensagem (registos) -> frames
function encodeRecords(records) { return records.map((r, i) => frame(i + 1, r)); }

function buildOrder(order, o) {
  o = o || {};
  const p = order.patient || {};
  return [
    'H|\\^&|||CEIDOSE|||||' + (o.recv || 'EDANi15') + '||P|1|' + ts(),
    'P|1||' + clean(p.id) + '||' + clean(p.name),
    'O|1|' + clean(order.sampleId) + '||^^^' + clean((order.tests || ['GASO']).join('\\')) + '|' + (order.priority || 'R') + '|' + ts(new Date(order.requestedAt)) + '||||||||||||||||||||' + (order.cancel ? 'X' : 'O'),
    'L|1|N',
  ];
}
function buildResult(res) {
  const rec = [
    'H|\\^&|||EDANi15|||||CEIDOSE||P|1|' + ts(),
    'P|1||' + clean(res.patientId) + '||' + clean(res.patientName),
    'O|1|' + clean(res.sampleId) + '||^^^GASO|R|' + ts(new Date(res.collectedAt || Date.now())) + '|||||||||' + clean(res.sampleType || ''),
  ];
  (res.observations || []).forEach((x, i) => {
    rec.push('R|' + (i + 1) + '|^^^' + clean(x.code) + '|' + clean(x.value) + '|' + clean(x.unit) + '|' + clean(x.refRange) + '|' + clean(x.flag) + '||F||||' + ts(new Date(res.resultAt || Date.now())));
  });
  rec.push('L|1|N');
  return rec;
}
function parseRecords(records) {
  const res = { patientId: '', patientName: '', sampleId: '', collectedAt: null, resultAt: null, sampleType: '', observations: [], placerOrder: '', controlId: '' };
  for (const r of records) {
    const f = r.split('|');
    if (f[0] === 'P') { res.patientId = f[3] || f[2] || ''; res.patientName = (f[5] || '').replace(/\^/g, ' ').trim(); }
    else if (f[0] === 'O') { res.sampleId = f[2] || ''; res.collectedAt = parseTs(f[6]); res.sampleType = f[15] || ''; }
    else if (f[0] === 'R') {
      const id = (f[2] || '').split('^').filter(Boolean).pop() || '';
      res.observations.push({ code: id, name: id, type: 'NM', value: f[3] || '', unit: f[4] || '', refRange: f[5] || '', flag: f[6] || '', status: f[8] || '' });
      if (f[12]) res.resultAt = parseTs(f[12]);
    }
  }
  res.controlId = res.sampleId + ':' + (res.resultAt || '');
  res.raw = records.join('\r');
  return res;
}

// Decodificador de linha: devolve eventos {ctl:'ENQ'|'EOT'|'ACK'|'NAK'} ou {frame:text}; pede resposta ACK/NAK via cb.
class AstmDecoder {
  constructor(onEvent) { this.buf = Buffer.alloc(0); this.on = onEvent; }
  push(chunk) {
    this.buf = Buffer.concat([this.buf, chunk]);
    for (;;) {
      if (!this.buf.length) return;
      const b = this.buf[0];
      if (b === ENQ || b === EOT || b === ACK || b === NAK) { this.on({ ctl: { 5: 'ENQ', 4: 'EOT', 6: 'ACK', 21: 'NAK' }[b] }); this.buf = this.buf.slice(1); continue; }
      if (b !== STX) { this.buf = this.buf.slice(1); continue; }
      const e = this.buf.indexOf(ETX);
      if (e < 0 || this.buf.length < e + 5) return;
      const body = this.buf.slice(1, e + 1);
      const cs = this.buf.slice(e + 1, e + 3).toString();
      const ok = cs.toUpperCase() === checksum(body);
      this.buf = this.buf.slice(e + 3);
      if (this.buf[0] === CR) this.buf = this.buf.slice(1);
      if (this.buf[0] === LF) this.buf = this.buf.slice(1);
      this.on({ frame: body.slice(1, body.length - 2).toString('latin1'), ok });
    }
  }
}
module.exports = { frame, encodeRecords, buildOrder, buildResult, parseRecords, AstmDecoder, checksum, CTL: { STX, ETX, EOT, ENQ, ACK, NAK } };
