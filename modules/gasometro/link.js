'use strict';
// Ligação ao equipamento: TCP (cliente ou servidor) ou série (RS-232, opcional). HL7/MLLP ou ASTM.
// Cada mensagem enviada espera ACK; sem resposta repete (por defeito 3 repetições) e falha sem bloquear.
const net = require('net');
const { EventEmitter } = require('events');
const hl7 = require('./hl7');
const astm = require('./astm');

function err(code, msg) { const e = new Error(msg); e.code = code; return e; }
const sleep = ms => new Promise(r => setTimeout(r, ms));

class Link extends EventEmitter {
  constructor(opts) {
    super();
    this.o = Object.assign({ protocol: 'hl7', transport: 'tcp', mode: 'client', host: '127.0.0.1', port: 6000, ackTimeoutMs: 5000, retries: 3, reconnectMs: 5000 }, opts);
    this.state = 'desligado';
    this.sock = null; this.server = null; this.pending = new Map(); this.stopped = true; this.timer = null;
    this.astmWait = null; this.astmIn = []; this.astmBusy = false;
  }
  _setState(s) { if (s !== this.state) { this.state = s; this.emit('state', s); } }
  _attach(stream) {
    if (this.sock && this.sock !== stream) { try { this.sock.destroy(); } catch (e) {} }
    this.sock = stream;
    if (stream.setNoDelay) stream.setNoDelay(true);
    const dec = this.o.protocol === 'astm'
      ? new astm.AstmDecoder(ev => this._astmEvent(ev))
      : new hl7.MllpDecoder(text => this._hl7In(text));
    stream.on('data', d => { try { dec.push(d); } catch (e) { this.emit('error-soft', e); } });
    const gone = () => {
      if (this.sock !== stream) return;
      this.sock = null;
      this._failPending(err('NOT_CONNECTED', 'Ligação perdida'));
      this._setState(this.stopped ? 'desligado' : 'a-ligar');
      if (!this.stopped && this.o.mode === 'client' && this.o.transport === 'tcp') this._scheduleReconnect();
    };
    stream.on('close', gone); stream.on('error', e => { this.emit('error-soft', e); });
    this._setState('ligado');
  }
  _failPending(e) { for (const [, p] of this.pending) { clearTimeout(p.timer); p.reject(e); } this.pending.clear(); if (this.astmWait) { const w = this.astmWait; this.astmWait = null; w.reject(e); } }
  _scheduleReconnect() { clearTimeout(this.timer); this.timer = setTimeout(() => this._connect(), this.o.reconnectMs); }
  _connect() {
    if (this.stopped) return;
    this._setState('a-ligar');
    if (this.o.transport === 'serial') {
      let SerialPort;
      try { SerialPort = require('serialport'); } catch (e) { this.emit('error-soft', err('NO_SERIAL', 'Módulo serialport não instalado')); return; }
      const sp = new SerialPort(this.o.serialPath, { baudRate: this.o.baudRate || 9600, dataBits: 8, parity: 'none', stopBits: 1 });
      sp.on('open', () => this._attach(sp));
      sp.on('error', e => { this.emit('error-soft', e); this._scheduleReconnect(); });
      return;
    }
    const s = net.connect({ host: this.o.host, port: this.o.port });
    s.once('connect', () => this._attach(s));
    s.once('error', e => { this.emit('error-soft', e); if (!this.sock) this._scheduleReconnect(); });
  }
  start() {
    this.stopped = false;
    if (this.o.transport === 'tcp' && this.o.mode === 'server') {
      return new Promise((res, rej) => {
        this.server = net.createServer(s => this._attach(s));
        this.server.once('error', rej);
        this.server.listen(this.o.port, this.o.bindHost || '0.0.0.0', () => { this._setState('a-ligar'); res(this.server.address().port); });
      });
    }
    this._connect();
    return Promise.resolve();
  }
  stop() {
    this.stopped = true; clearTimeout(this.timer);
    this._failPending(err('NOT_CONNECTED', 'Ligação terminada'));
    if (this.sock) { try { this.sock.destroy(); } catch (e) {} this.sock = null; }
    if (this.server) { try { this.server.close(); } catch (e) {} this.server = null; }
    this._setState('desligado');
  }
  get connected() { return !!this.sock && this.state === 'ligado'; }

  // ---------- HL7 ----------
  _hl7In(text) {
    let msg;
    try { msg = hl7.parse(text); } catch (e) { this.emit('error-soft', e); return; }
    if (msg.type.startsWith('ACK') || msg.type.startsWith('RSP') || msg.get('MSA', 1)) {
      const id = msg.get('MSA', 2);
      const p = this.pending.get(id);
      if (p) { clearTimeout(p.timer); this.pending.delete(id); p.resolve(msg); return; }
    }
    const reply = t => { if (this.connected) this.sock.write(hl7.frame(t)); };
    this.emit('message', msg, reply);
  }
  // Envia e espera ACK/resposta correlacionada por MSA-2. Repete 'retries' vezes.
  async send(built) {
    const { text, controlId } = built;
    if (this.o.protocol === 'astm') throw err('USE_ASTM', 'Use sendAstm() com ASTM');
    let last = null;
    for (let attempt = 0; attempt <= this.o.retries; attempt++) {
      if (!this.connected) throw err('NOT_CONNECTED', 'Equipamento não ligado');
      const waited = new Promise((resolve, reject) => {
        const timer = setTimeout(() => { this.pending.delete(controlId); reject(err('TIMEOUT', 'Sem resposta em ' + this.o.ackTimeoutMs + ' ms')); }, this.o.ackTimeoutMs);
        this.pending.set(controlId, { resolve, reject, timer });
      });
      this.emit('tx', { text, attempt: attempt + 1, controlId });
      this.sock.write(hl7.frame(text));
      try {
        const reply = await waited;
        const code = reply.get('MSA', 1);
        if (code && code !== 'AA' && code !== 'CA') throw err('NACK', 'NACK (' + code + '): ' + reply.get('MSA', 3));
        return reply;
      } catch (e) {
        last = e;
        if (e.code !== 'TIMEOUT') throw e;
      }
    }
    const f = err('COMM_FAIL', 'Falha de comunicação após ' + (this.o.retries + 1) + ' tentativas');
    f.cause = last; throw f;
  }

  // ---------- ASTM ----------
  _waitCtl(ms) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.astmWait = null; reject(err('TIMEOUT', 'Sem resposta ASTM')); }, ms);
      this.astmWait = { resolve: v => { clearTimeout(timer); resolve(v); }, reject: e => { clearTimeout(timer); reject(e); } };
    });
  }
  _astmEvent(ev) {
    if (ev.ctl === 'ACK' || ev.ctl === 'NAK') { if (this.astmWait) { const w = this.astmWait; this.astmWait = null; w.resolve(ev.ctl); } return; }
    if (ev.ctl === 'ENQ') { if (this.astmBusy) this.sock.write(Buffer.from([astm.CTL.NAK])); else { this.astmIn = []; this.sock.write(Buffer.from([astm.CTL.ACK])); } return; }
    if (ev.ctl === 'EOT') {
      if (this.astmIn.length) { const recs = this.astmIn; this.astmIn = []; this.emit('astm-message', recs); }
      return;
    }
    if (ev.frame != null) {
      if (!ev.ok) { this.sock.write(Buffer.from([astm.CTL.NAK])); return; }
      this.astmIn.push.apply(this.astmIn, ev.frame.split('\r').filter(Boolean));
      this.sock.write(Buffer.from([astm.CTL.ACK]));
    }
  }
  async sendAstm(records) {
    if (!this.connected) throw err('NOT_CONNECTED', 'Equipamento não ligado');
    let lastErr = null;
    for (let attempt = 0; attempt <= this.o.retries; attempt++) {
      this.astmBusy = true;
      try {
        this.emit('tx', { text: records.join('\r'), attempt: attempt + 1, controlId: 'astm' });
        let w = this._waitCtl(this.o.ackTimeoutMs); this.sock.write(Buffer.from([astm.CTL.ENQ]));
        if ((await w) !== 'ACK') throw err('NACK', 'Equipamento ocupado (NAK)');
        const frames = astm.encodeRecords(records);
        for (const f of frames) {
          let ok = false;
          for (let k = 0; k < 3 && !ok; k++) { w = this._waitCtl(this.o.ackTimeoutMs); this.sock.write(f); ok = (await w) === 'ACK'; }
          if (!ok) throw err('NACK', 'Quadro ASTM rejeitado');
        }
        this.sock.write(Buffer.from([astm.CTL.EOT]));
        this.astmBusy = false;
        return 'ACK';
      } catch (e) {
        this.astmBusy = false; lastErr = e;
        if (this.connected) this.sock.write(Buffer.from([astm.CTL.EOT]));
        if (e.code === 'NOT_CONNECTED') throw e;
        await sleep(50);
      }
    }
    const f = err('COMM_FAIL', 'Falha de comunicação após ' + (this.o.retries + 1) + ' tentativas'); f.cause = lastErr; throw f;
  }
}

// "Testar Conexão": abre e fecha um socket TCP.
function testTcp(host, port, timeoutMs) {
  return new Promise(resolve => {
    const t0 = Date.now();
    const s = net.connect({ host, port });
    const done = (ok, msg) => { s.destroy(); resolve({ ok, ms: Date.now() - t0, message: msg }); };
    s.setTimeout(timeoutMs || 3000, () => done(false, 'Tempo esgotado: o equipamento não respondeu'));
    s.once('connect', () => done(true, 'Equipamento acessível'));
    s.once('error', e => done(false, e.code === 'ECONNREFUSED' ? 'Ligação recusada: equipamento acessível mas porta fechada' : 'Sem rota ou endereço inválido (' + (e.code || e.message) + ')'));
  });
}
module.exports = { Link, testTcp };
