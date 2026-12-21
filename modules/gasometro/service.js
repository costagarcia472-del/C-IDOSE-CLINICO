'use strict';
// Serviço do gasómetro: ordens, resultados, vinculação, alertas, comandos, log, permissões.
const crypto = require('crypto');
const { EventEmitter } = require('events');
const hl7 = require('./hl7');
const astm = require('./astm');
const ranges = require('./ranges');
const store = require('./store');
const { Link } = require('./link');
const profile = require('./profile');
const P = () => profile.get().hl7;

const uuid = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();

const PERMS = {
  'gas.view': ['laboratorio', 'enfermagem', 'direcao', 'medico'],
  'gas.order': ['laboratorio', 'enfermagem', 'direcao', 'medico'],
  'gas.cmd': ['laboratorio', 'enfermagem', 'direcao'],
  'gas.manual': ['laboratorio', 'enfermagem', 'direcao', 'medico'],
  'gas.validate': ['laboratorio', 'direcao', 'medico'],
  'gas.link': ['laboratorio', 'enfermagem', 'direcao', 'medico'],
  'gas.config': ['direcao', 'laboratorio'],
};
const STATE_LEVEL = { pronto: 'verde', 'a-analisar': 'amarelo', calibracao: 'amarelo', erro: 'vermelho', 'sem-reagente': 'vermelho', 'sem-amostra': 'amarelo', 'sem-papel': 'amarelo' };
const STATE_MSG = {
  pronto: 'Equipamento pronto', 'a-analisar': 'A analisar uma amostra', calibracao: 'Em calibração ou controlo de qualidade',
  erro: 'Equipamento com erro', 'sem-reagente': 'Sem reagente: substituir o cartucho', 'sem-amostra': 'Sem amostra', 'sem-papel': 'Sem papel na impressora',
};

class GasService extends EventEmitter {
  // opts: { db, patientResolver(patientId)->{id,name}|null (SÓ LEITURA), link config, ranges, analyteMap }
  constructor(opts) {
    super();
    this.db = store.init(opts.db);
    this.resolver = opts.patientResolver || (() => null);
    this.ranges = opts.ranges || ranges.DEFAULTS;
    this.analyteMap = opts.analyteMap || {};
    this.cfg = Object.assign({ protocol: 'hl7', transport: 'tcp', mode: 'client', host: '127.0.0.1', port: 6000, ackTimeoutMs: 5000, retries: 3, pollStatusMs: 15000 }, this._loadCfg(), opts.config || {});
    this.link = null; this.device = { level: 'vermelho', state: 'desligado', message: 'Sem ligação ao equipamento', at: null };
    this.poll = null; this._attempts = 0;
  }
  // ---- permissões
  can(user, perm) { return !!user && (PERMS[perm] || []).includes(user.role); }
  _need(user, perm) { if (!this.can(user, perm)) { const e = new Error('Sem permissão: ' + perm); e.code = 'FORBIDDEN'; throw e; } }
  _audit(user, action, target, detail) {
    this.db.prepare('INSERT INTO gas_audit(uuid,ts,user_id,action,target,detail) VALUES(?,?,?,?,?,?)').run(uuid(), nowIso(), (user && user.id) || 'sistema', action, target || null, detail ? JSON.stringify(detail) : null);
  }
  _log(direction, command, request, response, ok, attempts, error, user) {
    this.db.prepare('INSERT INTO gas_comm_log(uuid,ts,direction,command,request,response,ok,attempts,error,user_id) VALUES(?,?,?,?,?,?,?,?,?,?)')
      .run(uuid(), nowIso(), direction, command, request || null, response || null, ok ? 1 : 0, attempts || 1, error || null, (user && user.id) || null);
  }
  commLog(limit) { return this.db.prepare('SELECT * FROM gas_comm_log ORDER BY ts DESC, rowid DESC LIMIT ?').all(limit || 100); }

  // ---- configuração
  _loadCfg() { try { const o = {}; this.db.prepare('SELECT key,value FROM gas_config').all().forEach(r => { o[r.key] = JSON.parse(r.value); }); return o; } catch (e) { return {}; } }
  getConfig() { return Object.assign({}, this.cfg); }
  setConfig(user, patch) {
    this._need(user, 'gas.config');
    const p = {};
    if (patch.host != null) { if (!/^[\w.\-:]+$/.test(patch.host)) throw new Error('Endereço IP/nome inválido'); p.host = patch.host; }
    if (patch.port != null) { const n = +patch.port; if (!(n >= 1 && n <= 65535)) throw new Error('Porta inválida (1-65535)'); p.port = n; }
    if (patch.transport != null) { if (!['tcp', 'serial'].includes(patch.transport)) throw new Error('Tipo de ligação inválido'); p.transport = patch.transport; }
    if (patch.protocol != null) { if (!['hl7', 'astm'].includes(patch.protocol)) throw new Error('Protocolo inválido'); p.protocol = patch.protocol; }
    if (patch.mode != null) { if (!['client', 'server'].includes(patch.mode)) throw new Error('Modo inválido'); p.mode = patch.mode; }
    if (patch.pollStatusMs != null) { const n = +patch.pollStatusMs; if (!(n >= 2000)) throw new Error('Intervalo mínimo: 2000 ms'); p.pollStatusMs = n; }
    if (patch.ackTimeoutMs != null) { const n = +patch.ackTimeoutMs; if (!(n >= 200)) throw new Error('Tempo de espera inválido'); p.ackTimeoutMs = n; }
    if (patch.serialPath != null) p.serialPath = String(patch.serialPath);
    if (patch.baudRate != null) p.baudRate = +patch.baudRate;
    Object.assign(this.cfg, p);
    const up = this.db.prepare('INSERT INTO gas_config(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value');
    Object.keys(p).forEach(k => up.run(k, JSON.stringify(p[k])));
    this._audit(user, 'config', null, p);
    return this.getConfig();
  }

  // ---- ligação
  async start() {
    if (this.link) this.stop();
    this.link = new Link(this.cfg);
    this.link.on('state', s => {
      if (s === 'ligado') { this._setDevice({ state: 'pronto', message: 'Ligado; a consultar estado' }); this.refreshStatus().catch(() => {}); this.flushPendingOrders().catch(() => {}); }
      else this._setDevice({ state: 'desligado', message: s === 'a-ligar' ? 'A ligar ao equipamento…' : 'Sem ligação ao equipamento', level: 'vermelho' });
    });
    this.link.on('tx', () => { this._attempts++; });
    this.link.on('message', (m, reply) => this._onMessage(m, reply));
    this.link.on('astm-message', recs => this._onAstm(recs));
    this.link.on('error-soft', e => this.emit('link-error', e));
    const r = await this.link.start();
    clearInterval(this.poll);
    this.poll = setInterval(() => { if (this.link && this.link.connected) this.refreshStatus().catch(() => {}); }, this.cfg.pollStatusMs);
    if (this.poll.unref) this.poll.unref();
    return r;
  }
  stop() { clearInterval(this.poll); if (this.link) { this.link.stop(); this.link = null; } }
  _setDevice(d) {
    const level = d.level || STATE_LEVEL[d.state] || 'amarelo';
    this.device = { level, state: d.state, message: d.message || STATE_MSG[d.state] || d.state, at: nowIso() };
    this.emit('device', this.device);
  }
  async testConnection(user) {
    this._need(user, 'gas.cmd');
    const { testTcp } = require('./link');
    const r = this.cfg.transport === 'serial' ? { ok: false, message: 'Teste TCP não se aplica à porta série' } : await testTcp(this.cfg.host, this.cfg.port, 3000);
    this._log('out', 'TESTAR_CONEXAO', this.cfg.host + ':' + this.cfg.port, r.message, r.ok, 1, r.ok ? null : r.message, user);
    this._audit(user, 'testar-conexao', null, r);
    return r;
  }

  // ---- ordens
  _nextSample() {
    const d = new Date(); const p = n => String(n).padStart(2, '0');
    const prefix = 'G' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate());
    const n = this.db.prepare("SELECT COUNT(*) c FROM gas_orders WHERE sample_id LIKE ?").get(prefix + '%').c + 1;
    return prefix + String(n).padStart(4, '0');
  }
  async createOrder(user, o) {
    this._need(user, 'gas.order');
    if (!o || !o.patientId) throw new Error('Doente em falta');
    const pat = this.resolver(o.patientId) || { id: o.patientId, name: o.patientName || '' };
    const row = { uuid: uuid(), sample_id: this._nextSample(), patient_id: String(pat.id), patient_name: pat.name || '', tests: (o.tests && o.tests.length ? o.tests : ['GASO']).join(','), priority: o.priority === 'S' ? 'S' : 'R', requested_at: nowIso(), requested_by: user.id };
    this.db.prepare('INSERT INTO gas_orders(uuid,sample_id,patient_id,patient_name,tests,priority,requested_at,requested_by,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
      .run(row.uuid, row.sample_id, row.patient_id, row.patient_name, row.tests, row.priority, row.requested_at, row.requested_by, 'pendente', row.requested_at, row.requested_at);
    this._audit(user, 'ordem-criada', row.uuid, { sample: row.sample_id, patient: row.patient_id });
    await this._sendOrder(row.uuid, user);
    return this.getOrder(row.uuid);
  }
  getOrder(id) { return this.db.prepare('SELECT * FROM gas_orders WHERE uuid=?').get(id); }
  listOrders(status) { return status ? this.db.prepare('SELECT * FROM gas_orders WHERE status=? ORDER BY requested_at').all(status) : this.db.prepare('SELECT * FROM gas_orders ORDER BY requested_at DESC').all(); }
  _orderObj(o, cancel) { return { uuid: o.uuid, sampleId: o.sample_id, patient: { id: o.patient_id, name: o.patient_name }, tests: o.tests.split(','), priority: o.priority, requestedAt: o.requested_at, requestedBy: o.requested_by, cancel: !!cancel }; }
  async _sendOrder(id, user, cancel) {
    const o = this.getOrder(id);
    const upd = (st, err) => this.db.prepare('UPDATE gas_orders SET status=?, comm_error=?, sent_at=?, updated_at=?, sync_state=? WHERE uuid=?').run(st, err || null, st === 'enviado' ? nowIso() : o.sent_at, nowIso(), 'pendente', id);
    if (!this.link || !this.link.connected) { this._log('out', cancel ? 'CANCELAR_ORDEM' : 'ORDEM', o.sample_id, null, false, 0, 'Sem ligação: ordem em fila', user); if (!cancel) upd('pendente', 'Sem ligação: será enviada ao reconectar'); return false; }
    this._attempts = 0;
    try {
      let req, resp = 'ACK';
      if (this.cfg.protocol === 'astm') { const rec = astm.buildOrder(this._orderObj(o, cancel)); req = rec.join('\r'); await this.link.sendAstm(rec); }
      else { const b = hl7.buildOrder(this._orderObj(o, cancel)); req = b.text; resp = (await this.link.send(b)).raw; }
      this._log('out', cancel ? 'CANCELAR_ORDEM' : 'ORDEM', req, resp, true, this._attempts, null, user);
      upd(cancel ? 'cancelado' : 'enviado');
      return true;
    } catch (e) {
      this._log('out', cancel ? 'CANCELAR_ORDEM' : 'ORDEM', o.sample_id, null, false, this._attempts, e.message, user);
      upd(e.code === 'COMM_FAIL' ? 'falha-comunicacao' : 'pendente', e.message);
      this.emit('comm-fail', { order: id, error: e.message });
      return false;
    }
  }
  async cancelOrder(user, id) {
    this._need(user, 'gas.order');
    const o = this.getOrder(id); if (!o) throw new Error('Ordem inexistente');
    if (o.status === 'concluido') throw new Error('Ordem já concluída');
    this._audit(user, 'ordem-cancelada', id, null);
    if (!(await this._sendOrder(id, user, true))) { this.db.prepare("UPDATE gas_orders SET status='cancelado', updated_at=?, sync_state='pendente' WHERE uuid=?").run(nowIso(), id); }
    return this.getOrder(id);
  }
  async flushPendingOrders() {
    for (const o of this.db.prepare("SELECT uuid FROM gas_orders WHERE status IN ('pendente','falha-comunicacao') ORDER BY requested_at").all()) { if (!(await this._sendOrder(o.uuid, null))) break; }
  }

  // ---- recepção
  async _onMessage(m, reply) {
    try {
      if (m.type === P().resultType) {
        const r = hl7.parseResult(m);
        // gravar ANTES de confirmar: se a gravação falhar, o equipamento recebe NACK e reenvia
        const saved = this._ingest(r, 'Automático EDAN i15', { id: 'edan-i15' });
        this._log('in', 'RESULTADO', m.raw, 'AA', true, 1, null, null);
        reply(hl7.buildAck(m, 'AA', saved.duplicate ? 'duplicado ignorado' : '', { app: P().appName, fac: P().facilityName }));
      } else if (m.type === P().worklistQueryType) {
        const pend = this.db.prepare("SELECT * FROM gas_orders WHERE status IN ('pendente','enviado','falha-comunicacao') ORDER BY requested_at").all().map(o => this._orderObj(o));
        this._log('in', 'WORKLIST', m.raw, pend.length + ' pedidos', true, 1, null, null);
        reply(hl7.buildWorklistResponse(m, pend, { app: P().appName, fac: P().facilityName }));
      } else if (m.type === P().commandType) {
        const st = m.get(P().statusSegment, 1); if (st) this._setDevice({ state: st, message: m.get(P().statusSegment, 2) });
        reply(hl7.buildAck(m, 'AA', '', { app: P().appName, fac: P().facilityName }));
      } else {
        this._log('in', m.type, m.raw, 'AR', false, 1, 'Tipo não suportado', null);
        reply(hl7.buildAck(m, 'AR', 'Tipo não suportado', { app: P().appName, fac: P().facilityName }));
      }
    } catch (e) {
      this._log('in', m.type || '?', m.raw, 'AE', false, 1, e.message, null);
      reply(hl7.buildAck(m, 'AE', e.message, { app: P().appName, fac: P().facilityName }));
    }
  }
  _onAstm(recs) {
    try { const r = astm.parseRecords(recs); this._ingest(r, 'Automático EDAN i15', { id: 'edan-i15' }); this._log('in', 'RESULTADO', r.raw, 'ACK', true, 1, null, null); }
    catch (e) { this._log('in', 'RESULTADO', recs.join('\r'), null, false, 1, e.message, null); }
  }

  _normalize(observations) {
    const params = {}, extras = []; let crit = 0;
    (observations || []).forEach(x => {
      const key = ranges.canon(x.code, x.name, this.analyteMap);
      if (!key) { extras.push(x); return; }
      const cls = ranges.classify(key, x.value, this.ranges);
      if (cls === 'critico') crit = 1;
      params[key] = { value: x.value, unit: x.unit || (this.ranges[key] && this.ranges[key].unit) || '', ref: x.refRange || '', deviceFlag: x.flag || '', class: cls };
    });
    return { params, extras, crit };
  }
  _ingest(r, source, user, extra) {
    extra = extra || {};
    const ctl = r.controlId || null;
    if (ctl) { const d = this.db.prepare('SELECT uuid FROM gas_results WHERE message_control_id=?').get(ctl); if (d) return { duplicate: true, uuid: d.uuid }; }
    const n = this._normalize(r.observations);
    // vinculação: 1) ordem pelo ID da amostra 2) ID do doente via resolvedor (leitura)
    let patientId = null, orderUuid = null, name = r.patientName || '';
    const ord = r.sampleId ? this.db.prepare('SELECT * FROM gas_orders WHERE sample_id=?').get(r.sampleId) : null;
    if (ord) { patientId = ord.patient_id; orderUuid = ord.uuid; name = name || ord.patient_name; }
    else if (r.patientId) { const p = this.resolver(r.patientId); if (p) patientId = String(p.id); }
    const id = uuid();
    this.db.prepare(`INSERT INTO gas_results(uuid,order_uuid,sample_id,patient_id,patient_name_raw,link_status,source,status,collected_at,resulted_at,received_at,sample_type,params_json,extras_json,has_critical,raw_message,message_control_id,supersedes_uuid,correction_reason,created_by)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, orderUuid, r.sampleId || null, patientId, name, patientId ? 'vinculado' : 'pendente-vinculacao', source, 'recebido',
      r.collectedAt || null, r.resultAt || null, nowIso(), r.sampleType || null, JSON.stringify(n.params), JSON.stringify(n.extras), n.crit, r.raw || null, ctl, extra.supersedes || null, extra.reason || null, (user && user.id) || 'sistema');
    if (ord) this.db.prepare("UPDATE gas_orders SET status='concluido', updated_at=?, sync_state='pendente' WHERE uuid=?").run(nowIso(), ord.uuid);
    this._audit(user, extra.supersedes ? 'resultado-corrigido' : 'resultado-recebido', id, { source, linked: !!patientId, critical: !!n.crit });
    const out = { uuid: id, duplicate: false, linked: !!patientId, critical: !!n.crit };
    this.emit('result', out);
    if (n.crit) this.emit('critical', out);
    return out;
  }

  // ---- resultados
  _hydrate(r) { if (!r) return r; return Object.assign({}, r, { params: JSON.parse(r.params_json), extras: JSON.parse(r.extras_json) }); }
  getResult(id) { return this._hydrate(this.db.prepare('SELECT * FROM gas_results WHERE uuid=?').get(id)); }
  listResults(f) {
    f = f || {}; const w = [], a = [];
    if (f.patientId) { w.push('patient_id=?'); a.push(String(f.patientId)); }
    if (f.status) { w.push('status=?'); a.push(f.status); }
    if (f.link) { w.push('link_status=?'); a.push(f.link); }
    if (f.from) { w.push('received_at>=?'); a.push(f.from); }
    if (f.to) { w.push('received_at<=?'); a.push(f.to); }
    if (!f.includeSuperseded) w.push('superseded_by IS NULL');
    return this.db.prepare('SELECT * FROM gas_results' + (w.length ? ' WHERE ' + w.join(' AND ') : '') + ' ORDER BY received_at DESC, rowid DESC LIMIT ?').all(...a, f.limit || 200).map(r => this._hydrate(r));
  }
  pendingLink() { return this.listResults({ link: 'pendente-vinculacao' }); }
  linkResult(user, id, patientId) {
    this._need(user, 'gas.link');
    const r = this.getResult(id); if (!r) throw new Error('Resultado inexistente');
    if (r.link_status !== 'pendente-vinculacao') throw new Error('Resultado já vinculado');
    const p = this.resolver(patientId); if (!p) throw new Error('Doente não encontrado');
    this.db.prepare("UPDATE gas_results SET patient_id=?, link_status='vinculado', linked_by=?, linked_at=?, sync_state='pendente' WHERE uuid=?").run(String(p.id), user.id, nowIso(), id);
    this._audit(user, 'vinculacao-manual', id, { patient: p.id });
    return this.getResult(id);
  }
  validate(user, id) {
    this._need(user, 'gas.validate');
    const r = this.getResult(id); if (!r) throw new Error('Resultado inexistente');
    if (r.link_status !== 'vinculado') throw new Error('Vincule o resultado a um doente antes de validar');
    if (r.status === 'validado') throw new Error('Resultado já validado');
    if (r.superseded_by) throw new Error('Resultado substituído por uma correcção');
    this.db.prepare("UPDATE gas_results SET status='validado', validated_by=?, validated_at=?, sync_state='pendente' WHERE uuid=?").run(user.id, nowIso(), id);
    this._audit(user, 'validado', id, null);
    return this.getResult(id);
  }
  addManual(user, o) {
    this._need(user, 'gas.manual');
    if (!o || !o.patientId) throw new Error('Doente em falta');
    const p = this.resolver(o.patientId); if (!p) throw new Error('Doente não encontrado');
    const obs = Object.keys(o.params || {}).filter(k => o.params[k] !== '' && o.params[k] != null).map(k => ({ code: k, name: k, value: String(o.params[k]), unit: (this.ranges[k] || {}).unit || '' }));
    if (!obs.length) throw new Error('Indique pelo menos um parâmetro');
    for (const x of obs) { if (isNaN(parseFloat(String(x.value).replace(',', '.')))) throw new Error('Valor inválido em ' + x.code); }
    return this._ingest({ controlId: 'manual:' + uuid(), patientId: p.id, patientName: p.name, sampleId: o.sampleId || null, collectedAt: o.collectedAt || nowIso(), resultAt: nowIso(), sampleType: o.sampleType || '', observations: obs, raw: null }, 'Manual', user);
  }
  correct(user, id, params, reason) {
    this._need(user, 'gas.manual');
    if (!reason || !String(reason).trim()) throw new Error('Indique o motivo da correcção');
    const r = this.getResult(id); if (!r) throw new Error('Resultado inexistente');
    if (r.superseded_by) throw new Error('Resultado já corrigido');
    const merged = {}; Object.keys(r.params).forEach(k => { merged[k] = r.params[k].value; });
    Object.assign(merged, params || {});
    const obs = Object.keys(merged).filter(k => merged[k] !== '' && merged[k] != null).map(k => ({ code: k, name: k, value: String(merged[k]), unit: (r.params[k] && r.params[k].unit) || (this.ranges[k] || {}).unit || '' }));
    const n = this._ingest({ controlId: 'corr:' + uuid(), patientId: r.patient_id, patientName: r.patient_name_raw, sampleId: null, collectedAt: r.collected_at, resultAt: nowIso(), sampleType: r.sample_type, observations: obs, raw: null }, 'Manual', user, { supersedes: id, reason: String(reason) });
    // a nova linha herda o doente do original, mesmo que o resolvedor não o conheça
    if (r.patient_id) this.db.prepare("UPDATE gas_results SET patient_id=?, link_status='vinculado' WHERE uuid=? AND patient_id IS NULL").run(r.patient_id, n.uuid);
    this.db.prepare('UPDATE gas_results SET superseded_by=? WHERE uuid=?').run(n.uuid, id);
    return this.getResult(n.uuid);
  }

  // ---- estado e comandos
  async refreshStatus() {
    if (!this.link || !this.link.connected) return this.device;
    if (this.cfg.protocol === 'astm') { this._setDevice({ state: 'pronto', message: 'Ligado (ASTM não tem consulta de estado)' }); return this.device; }
    try {
      const b = hl7.buildCommand('STATUS'); this._attempts = 0;
      const rsp = await this.link.send(b);
      const st = rsp.get(P().statusSegment, 1);
      if (st) this._setDevice({ state: st, message: rsp.get(P().statusSegment, 2) || STATE_MSG[st] });
      else this._setDevice({ state: 'pronto', message: 'Ligado (sem detalhe de estado)', level: 'amarelo' });
    } catch (e) { this._setDevice({ state: 'erro', message: 'Equipamento ligado mas não responde', level: 'vermelho' }); }
    return this.device;
  }
  async command(user, cmd, arg) {
    this._need(user, 'gas.cmd');
    const allowed = P().commands;
    if (!allowed.includes(cmd)) throw new Error('Comando desconhecido');
    if (this.cfg.protocol === 'astm') { this._log('out', cmd, null, null, false, 0, 'Comando não suportado em ASTM', user); throw new Error('Este comando não existe em ASTM; use HL7'); }
    if (cmd === 'RESEND' && !arg) throw new Error('Indique o ID da amostra');
    this._audit(user, 'comando', cmd, { arg });
    this._attempts = 0;
    const b = hl7.buildCommand(cmd, arg ? [arg] : []);
    try {
      if (!this.link || !this.link.connected) { const e = new Error('Equipamento não ligado'); e.code = 'NOT_CONNECTED'; throw e; }
      const rsp = await this.link.send(b);
      this._log('out', cmd, b.text, rsp.raw, true, this._attempts, null, user);
      if (cmd === 'STATUS') { const st = rsp.get(P().statusSegment, 1); if (st) this._setDevice({ state: st, message: rsp.get(P().statusSegment, 2) }); }
      return { ok: true, response: rsp.raw };
    } catch (e) {
      this._log('out', cmd, b.text, null, false, this._attempts, e.message, user);
      if (e.code === 'COMM_FAIL') this.emit('comm-fail', { command: cmd, error: e.message });
      return { ok: false, error: e.message, code: e.code };
    }
  }
}
module.exports = { GasService, PERMS };
