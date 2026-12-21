'use strict';
// Simulador EDAN i15 (perfil genérico CEIDOSE). Permite testar a conversa sem o equipamento real.
// NÃO reproduz o protocolo proprietário do i15: serve para validar o fluxo CEIDOSE <-> equipamento.
const { EventEmitter } = require('events');
const hl7 = require('./hl7');
const astm = require('./astm');
const { Link } = require('./link');
const profile = require('./profile');
const P = () => profile.get().hl7;

const STATES = {
  pronto: 'Pronto para analisar', 'a-analisar': 'A analisar amostra', calibracao: 'Em calibração',
  erro: 'Erro no equipamento', 'sem-reagente': 'Sem reagente', 'sem-amostra': 'Sem amostra', 'sem-papel': 'Sem papel',
};

class Simulator extends EventEmitter {
  constructor(opts) {
    super();
    this.o = Object.assign({ protocol: 'hl7', mode: 'server', port: 0, host: '127.0.0.1', ackTimeoutMs: 1000, retries: 0 }, opts);
    this.state = 'pronto'; this.orders = new Map(); this.lastResult = null;
    this.dropAcks = 0; this.ackDelayMs = 0; this.nackNext = false;
    this.link = null; this.port = null; this.calibTimer = null;
  }
  async start() {
    this.link = new Link(this.o);
    this.link.on('message', (m, reply) => this._onMsg(m, reply));
    this.link.on('astm-message', recs => this._onAstm(recs));
    this.link.on('error-soft', () => {});
    this.port = await this.link.start();
    return this.port;
  }
  stop() { clearTimeout(this.calibTimer); if (this.link) this.link.stop(); }
  setState(s) { if (!STATES[s]) throw new Error('estado inválido'); this.state = s; this.emit('state', s); }

  _answer(reply, text) {
    if (this.dropAcks > 0) { this.dropAcks--; this.emit('dropped'); return; }
    if (this.ackDelayMs) setTimeout(() => reply(text), this.ackDelayMs); else reply(text);
  }
  _onMsg(m, reply) {
    this.emit('rx', m);
    const me = { app: P().deviceApp, fac: P().deviceFacility };
    if (this.nackNext) { this.nackNext = false; return this._answer(reply, hl7.buildAck(m, 'AE', 'Erro simulado', me)); }
    if (m.type === P().orderType) {
      const uuid = m.get('ORC', 2);
      if (m.get('ORC', 1) === 'CA') { this.orders.delete(uuid); this.emit('order-cancelled', uuid); }
      else {
        this.orders.set(uuid, { uuid, sampleId: m.get('OBR', 3), patient: { id: m.get('PID', 3), name: m.get('PID', 5) }, requestedAt: hl7.parseTs(m.get('OBR', 7)) });
        this.emit('order', this.orders.get(uuid));
      }
      return this._answer(reply, hl7.buildAck(m, 'AA', '', me));
    }
    if (m.type === P().commandType) {
      const cmd = m.get(P().commandSegment, 1);
      if (cmd === 'STATUS') return this._answer(reply, hl7.buildStatusAck(m, { state: this.state, message: STATES[this.state], flags: [] }, me));
      if (cmd === 'RESEND') { this._answer(reply, hl7.buildAck(m, this.lastResult ? 'AA' : 'AE', this.lastResult ? '' : 'Sem resultado para reenviar', me)); if (this.lastResult) setTimeout(() => this.sendResult(this.lastResult).catch(() => {}), 10); return; }
      if (cmd === 'CANCEL') { this.orders.delete(m.get(P().commandSegment, 2)); return this._answer(reply, hl7.buildAck(m, 'AA', '', me)); }
      if (cmd === 'CALIB' || cmd === 'QC') {
        this.setState('calibracao'); this.calibTimer = setTimeout(() => this.setState('pronto'), this.o.calibMs || 300);
        return this._answer(reply, hl7.buildAck(m, 'AA', cmd, me));
      }
      return this._answer(reply, hl7.buildAck(m, 'AA', '', me)); // PING e restantes
    }
    if (m.type === P().worklistQueryType) return this._answer(reply, hl7.buildWorklistResponse(m, [...this.orders.values()], me));
    this._answer(reply, hl7.buildAck(m, 'AR', 'Tipo não suportado: ' + m.type, me));
  }
  _onAstm(recs) {
    this.emit('astm-rx', recs);
    const p = recs.find(r => r.startsWith('P|')) || '', o = recs.find(r => r.startsWith('O|')) || '';
    const pf = p.split('|'), of = o.split('|');
    const uuid = of[2] || ('ord-' + this.orders.size);
    if (of[of.length - 1] === 'X') this.orders.delete(uuid);
    else this.orders.set(uuid, { uuid, sampleId: of[2], patient: { id: pf[3], name: (pf[5] || '') } });
  }

  // Gera valores de exemplo (acidose metabólica ligeira por defeito).
  sampleResult(order, kind) {
    const base = kind === 'normal'
      ? { pH: 7.40, pCO2: 40, pO2: 95, HCO3: 24, BE: 0, SO2: 97, Na: 140, K: 4.0, Ca: 1.2, Cl: 102, Lac: 1.0, Glu: 5.0, Hb: 14, Hct: 42 }
      : kind === 'critico'
        ? { pH: 7.12, pCO2: 62, pO2: 48, HCO3: 15, BE: -12, SO2: 78, Na: 132, K: 6.8, Ca: 1.0, Cl: 108, Lac: 6.2, Glu: 9.0, Hb: 9, Hct: 27 }
        : { pH: 7.31, pCO2: 33, pO2: 88, HCO3: 17, BE: -7, SO2: 96, Na: 138, K: 4.6, Ca: 1.15, Cl: 106, Lac: 3.1, Glu: 7.2, Hb: 11, Hct: 33 };
    const units = { pH: '', pCO2: 'mmHg', pO2: 'mmHg', HCO3: 'mmol/L', BE: 'mmol/L', SO2: '%', Na: 'mmol/L', K: 'mmol/L', Ca: 'mmol/L', Cl: 'mmol/L', Lac: 'mmol/L', Glu: 'mmol/L', Hb: 'g/dL', Hct: '%' };
    const now = new Date();
    return {
      patientId: order ? order.patient.id : '', patientName: order ? order.patient.name : '',
      placerOrder: order ? order.uuid : '', sampleId: order ? order.sampleId : 'SIM' + Date.now().toString(36),
      collectedAt: new Date(now.getTime() - 120000).toISOString(), resultAt: now.toISOString(), sampleType: 'ART',
      observations: Object.keys(base).map(k => ({ code: k, name: k, value: String(base[k]), unit: units[k] })),
    };
  }
  async sendResult(res) {
    this.lastResult = res;
    res._ctl = res._ctl || hl7.newControlId();
    this.setState('a-analisar');
    try {
      if (this.o.protocol === 'astm') await this.link.sendAstm(astm.buildResult(res));
      else await this.link.send(hl7.buildResult(res, { controlId: res._ctl }));
    } finally { if (this.state === 'a-analisar') this.setState('pronto'); }
  }
  async requestWorklist() {
    const q = hl7.buildWorklistQuery({ app: P().deviceApp, fac: P().deviceFacility, recvApp: P().appName, recvFac: P().facilityName });
    const rsp = await this.link.send(q);
    return hl7.parseWorklistResponse(rsp);
  }
}
module.exports = { Simulator, STATES };
