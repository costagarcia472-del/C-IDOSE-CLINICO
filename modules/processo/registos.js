'use strict';
// v0.11.0: História Clínica, Exame Físico, Exames, Terapêutica marcada + Balanço hídrico, CURB-65, Estatísticas.
// Regras: nada é assumido nem pré-preenchido; registos imutáveis (nova versão / anulação com motivo); permissões por perfil; auditoria em pp_logs.
const crypto = require('crypto'); const fs = require('fs'); const path = require('path'); const store = require('./registos-store');
const uuid = () => crypto.randomUUID(); const err = (m, c) => { const e = new Error(m); e.code = c || 'ERRO'; return e; };
const READ = ['medico', 'enfermagem', 'chefe_servico', 'direcao', 'farmaceutico', 'laboratorio'];
const HCW = ['medico', 'enfermagem'], EXREQ = ['medico'], EXCOL = ['enfermagem', 'medico'], EXRES = ['laboratorio', 'medico', 'enfermagem'], BHW = ['enfermagem', 'medico'], CURBW = ['medico', 'enfermagem'];
const txt = (v, n) => v == null ? null : (String(v).trim().slice(0, n) || null);
const localDay = iso => { const d = new Date(iso); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const LIMIAR_ML = 50; // soluções com volume MAIOR que 50 ml entram automaticamente no balanço
const cfgDir = path.join(__dirname, '..', '..', 'config');
const load = f => JSON.parse(fs.readFileSync(path.join(cfgDir, f), 'utf8'));
const CURB_RISCO = s => s >= 4 ? { nivel: 'muito-alto', texto: 'Risco muito alto — considerar internamento em UCI', mort: '> 40 %' } : s === 3 ? { nivel: 'alto', texto: 'Risco alto — internamento hospitalar', mort: '~ 22 %' } : s === 2 ? { nivel: 'moderado', texto: 'Risco moderado — considerar internamento', mort: '~ 9 %' } : s === 1 ? { nivel: 'baixo-moderado', texto: 'Risco baixo a moderado', mort: '~ 2,7 %' } : { nivel: 'baixo', texto: 'Risco baixo — tratamento ambulatório possível', mort: '~ 1,5 %' };
class RegistosService {
  constructor(o) { this.db = store.init(o.db); this.now = o.now || (() => new Date().toISOString()); this.patientInfo = o.patientInfo; this.proc = o.proc; this.raw = o.raw || o.db; this.F = load('processo-formularios.json'); this.EX = load('exames.json'); }
  _log(u, action, entity, id, detail) { this.db.prepare('INSERT INTO pp_logs(id,ts,user_id,user_role,action,entity,entity_id,detail) VALUES(?,?,?,?,?,?,?,?)').run(uuid(), this.now(), u && u.id || null, u && u.role || null, action, entity || null, id || null, detail ? JSON.stringify(detail) : null); }
  _need(u, list, what) { if (!u) throw err('Sessão não iniciada', 'AUTH'); if (list.indexOf(u.role) < 0) { this._log(u, 'acesso-recusado', null, null, { accao: what }); throw err('Sem permissão: ' + what, 'FORBIDDEN'); } }
  _pat(u, id) { return this.proc._pat(u, id); }
  _by(u) { return [u.id, u.name || u.username || null, u.role]; }
  forms() { return { formularios: this.F, exames: this.EX, limiarMl: LIMIAR_ML }; }
  // tipo adulto/pediátrico: pela idade registada (< 16 anos = pediátrico); sem idade, só com escolha explícita
  tipoDe(p) { return p.age != null && isFinite(Number(p.age)) ? (Number(p.age) < 16 ? 'peds' : 'adult') : null; }
  // ---------- História Clínica e Exame Físico (versionados)
  _vSave(u, tab, form, a) {
    this._need(u, HCW, 'gravar ' + (tab === 'pp_historia' ? 'História Clínica' : 'Exame Físico')); const p = this._pat(u, a.patientId); const auto = this.tipoDe(p);
    let tipo = a.tipo === 'peds' || a.tipo === 'adult' ? a.tipo : null; if (!tipo) tipo = auto; if (!tipo) throw err('Idade do doente não registada: escolha Adulto ou Pediátrico', 'VALIDATION');
    if (auto && tipo !== auto) throw err('O tipo não corresponde à idade registada (' + (auto === 'peds' ? 'pediátrico' : 'adulto') + ')', 'VALIDATION');
    const spec = {}; this.F[form][tipo].forEach(s => s.f.forEach(f => { spec[f.k] = f; })); const d = a.dados || {}, out = {};
    Object.keys(d).forEach(k => {
      const f = spec[k]; if (!f) throw err('Campo desconhecido: ' + k, 'VALIDATION'); let v = d[k]; if (v == null || v === '' || (Array.isArray(v) && !v.length)) return;
      if (f.t === 'number') { const n = typeof v === 'string' ? Number(v.replace(',', '.')) : v; if (typeof n !== 'number' || !isFinite(n) || n < f.min || n > f.max) throw err(f.l + ': valor inválido (' + f.min + ' a ' + f.max + ')', 'VALIDATION'); out[k] = n; }
      else if (f.t === 'select') { if (!f.opts.some(o => String(o[0]) === String(v))) throw err(f.l + ': opção inválida', 'VALIDATION'); out[k] = String(v); }
      else if (f.t === 'checks') { if (!Array.isArray(v) || v.some(x => f.opts.indexOf(x) < 0)) throw err(f.l + ': opção inválida', 'VALIDATION'); out[k] = v.slice(); }
      else out[k] = txt(v, 4000);
    });
    if (!Object.keys(out).length) throw err('Preencha pelo menos um campo', 'VALIDATION'); const id = uuid(), [bi, bn, br] = this._by(u);
    this.db.prepare('INSERT INTO ' + tab + '(id,patient_id,tipo,dados,by_id,by_name,by_role,at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)').run(id, p.id, tipo, JSON.stringify(out), bi, bn, br, this.now(), this.now());
    this._log(u, tab === 'pp_historia' ? 'historia-gravada' : 'exame-fisico-gravado', tab, id, { campos: Object.keys(out).length, tipo }); return this._v(this.db.prepare('SELECT * FROM ' + tab + ' WHERE id=?').get(id));
  }
  _v(x) { return { id: x.id, patientId: x.patient_id, tipo: x.tipo, dados: JSON.parse(x.dados), by: x.by_name, role: x.by_role, at: x.at, status: x.status, voidReason: x.void_reason, voidedBy: x.voided_by_name, voidedAt: x.voided_at }; }
  _vList(u, tab, patientId) { this._need(u, READ, 'ver registo'); const p = this._pat(u, patientId); this._log(u, 'consulta-' + tab, tab, p.id, null); return { tipoAuto: this.tipoDe(p), rows: this.db.prepare('SELECT * FROM ' + tab + ' WHERE patient_id=? ORDER BY at DESC, rowid DESC LIMIT 200').all(p.id).map(x => this._v(x)) }; }
  _vVoid(u, tab, a) {
    this._need(u, ['medico'], 'anular registo (só Médico)'); const x = this.db.prepare('SELECT * FROM ' + tab + ' WHERE id=?').get(String(a.id)); if (!x) throw err('Registo não encontrado', 'NOT_FOUND'); this._pat(u, x.patient_id);
    const r = txt(a.reason, 300); if (!r || r.length < 5) throw err('Indique o motivo (mínimo 5 caracteres)', 'VALIDATION'); if (x.status !== 'activa') throw err('Registo já anulado', 'CONFLICT');
    this.db.prepare("UPDATE " + tab + " SET status='anulada', void_reason=?, voided_by=?, voided_by_name=?, voided_at=?, updated_at=?, sync_state='pendente' WHERE id=?").run(r, u.id, u.name || u.username || null, this.now(), this.now(), x.id); this._log(u, 'anulacao', tab, x.id, { reason: r }); return this._v(this.db.prepare('SELECT * FROM ' + tab + ' WHERE id=?').get(x.id));
  }
  hcSave(u, a) { return this._vSave(u, 'pp_historia', 'historia', a); } hcList(u, a) { return this._vList(u, 'pp_historia', a.patientId); } hcVoid(u, a) { return this._vVoid(u, 'pp_historia', a); }
  efSave(u, a) { return this._vSave(u, 'pp_exame_fisico', 'exame', a); } efList(u, a) { return this._vList(u, 'pp_exame_fisico', a.patientId); } efVoid(u, a) { return this._vVoid(u, 'pp_exame_fisico', a); }
  // ---------- Exames
  _ex(x) { return { id: x.id, patientId: x.patient_id, categoria: x.categoria, exame: x.exame, prioridade: x.prioridade, indicacao: x.indicacao, estado: x.estado, pedidoPor: x.pedido_by_name, pedidoEm: x.pedido_at, colheitaPor: x.colheita_by_name, colheitaEm: x.colheita_at, resultado: x.resultado, resultadoPor: x.resultado_by_name, resultadoEm: x.resultado_at, motivoAnulacao: x.void_reason, anuladoPor: x.voided_by_name, anuladoEm: x.voided_at }; }
  exPedir(u, a) {
    this._need(u, EXREQ, 'pedir exames (só Médico)'); const p = this._pat(u, a.patientId); const cat = this.EX.categorias.find(c => c.nome === a.categoria); if (!cat) throw err('Categoria inválida', 'VALIDATION');
    const lista = (Array.isArray(a.exames) ? a.exames : []).map(x => txt(x, 120)).filter(Boolean); const outro = txt(a.outro, 120); if (outro) lista.push(outro); if (!lista.length) throw err('Escolha pelo menos um exame', 'VALIDATION');
    lista.forEach(x => { if (x !== outro && cat.exames.indexOf(x) < 0) throw err('Exame fora da categoria: ' + x, 'VALIDATION'); }); const pri = a.prioridade === 'urgente' ? 'urgente' : 'rotina', ind = txt(a.indicacao, 300), [bi, bn] = this._by(u), ids = [];
    lista.filter((x, i) => lista.indexOf(x) === i).forEach(x => { const id = uuid(); ids.push(id); this.db.prepare('INSERT INTO pp_exames(id,patient_id,categoria,exame,prioridade,indicacao,pedido_by,pedido_by_name,pedido_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(id, p.id, cat.nome, x, pri, ind, bi, bn, this.now(), this.now()); });
    this._log(u, 'exames-pedidos', 'exame', ids[0], { categoria: cat.nome, n: ids.length, prioridade: pri }); return ids.map(i => this._ex(this.db.prepare('SELECT * FROM pp_exames WHERE id=?').get(i)));
  }
  exList(u, a) { this._need(u, READ, 'ver exames'); const p = this._pat(u, a.patientId); return this.db.prepare('SELECT * FROM pp_exames WHERE patient_id=? ORDER BY pedido_at DESC, rowid DESC LIMIT 500').all(p.id).map(x => this._ex(x)); }
  _exRow(u, id) { const x = this.db.prepare('SELECT * FROM pp_exames WHERE id=?').get(String(id)); if (!x) throw err('Exame não encontrado', 'NOT_FOUND'); this._pat(u, x.patient_id); return x; }
  exColheita(u, a) { this._need(u, EXCOL, 'registar colheita'); const x = this._exRow(u, a.id); if (x.estado !== 'pedido') throw err('Só um pedido pendente pode ter colheita registada', 'CONFLICT'); this.db.prepare("UPDATE pp_exames SET estado='colhido', colheita_by=?, colheita_by_name=?, colheita_at=?, updated_at=?, sync_state='pendente' WHERE id=?").run(u.id, u.name || u.username || null, this.now(), this.now(), x.id); this._log(u, 'exame-colhido', 'exame', x.id, null); return this._ex(this.db.prepare('SELECT * FROM pp_exames WHERE id=?').get(x.id)); }
  exResultado(u, a) { this._need(u, EXRES, 'registar resultado'); const x = this._exRow(u, a.id); if (x.estado === 'anulado') throw err('Exame anulado', 'CONFLICT'); if (x.estado === 'resultado') throw err('Resultado já registado: anule e peça de novo', 'CONFLICT'); const r = txt(a.resultado, 4000); if (!r) throw err('Escreva o resultado (não se assume valor)', 'VALIDATION');
    this.db.prepare("UPDATE pp_exames SET estado='resultado', resultado=?, resultado_by=?, resultado_by_name=?, resultado_at=?, updated_at=?, sync_state='pendente' WHERE id=?").run(r, u.id, u.name || u.username || null, this.now(), this.now(), x.id); this._log(u, 'exame-resultado', 'exame', x.id, null); return this._ex(this.db.prepare('SELECT * FROM pp_exames WHERE id=?').get(x.id)); }
  exAnular(u, a) { this._need(u, EXREQ, 'anular exame (só Médico)'); const x = this._exRow(u, a.id); const r = txt(a.reason, 300); if (!r || r.length < 5) throw err('Indique o motivo (mínimo 5 caracteres)', 'VALIDATION'); if (x.estado === 'anulado') throw err('Exame já anulado', 'CONFLICT');
    this.db.prepare("UPDATE pp_exames SET estado='anulado', void_reason=?, voided_by=?, voided_by_name=?, voided_at=?, updated_at=?, sync_state='pendente' WHERE id=?").run(r, u.id, u.name || u.username || null, this.now(), this.now(), x.id); this._log(u, 'exame-anulado', 'exame', x.id, { reason: r }); return this._ex(this.db.prepare('SELECT * FROM pp_exames WHERE id=?').get(x.id)); }
  // ---------- Balanço hídrico ligado à terapêutica do dia
  _vol(v) { const n = typeof v === 'string' ? Number(v.replace(',', '.')) : v; if (typeof n !== 'number' || !isFinite(n) || n <= 0 || n > 20000) throw err('Volume em ml inválido (maior que 0)', 'VALIDATION'); return Math.round(n * 10) / 10; }
  _dia(d) { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d || ''))) throw err('Dia inválido (AAAA-MM-DD)', 'VALIDATION'); return String(d); }
  bhDia(u, a) {
    this._need(u, READ, 'ver balanço hídrico'); const p = this._pat(u, a.patientId), dia = this._dia(a.dia);
    const L = this.db.prepare("SELECT * FROM pp_bh WHERE patient_id=? AND dia=? ORDER BY at ASC, rowid ASC").all(p.id, dia).map(x => ({ id: x.id, at: x.at, sentido: x.sentido, categoria: x.categoria, descricao: x.descricao, volumeMl: x.volume_ml, origem: x.origem, marcaId: x.marca_id, por: x.by_name, status: x.status, motivoAnulacao: x.void_reason }));
    const act = L.filter(x => x.status === 'activa'), sum = s => Math.round(act.filter(x => x.sentido === s).reduce((t, x) => t + x.volumeMl, 0) * 10) / 10, ent = sum('entrada'), sai = sum('saida');
    const marcas = this.db.prepare('SELECT * FROM pp_terap_marcas WHERE patient_id=? AND dia=? ORDER BY at ASC').all(p.id, dia).map(m => ({ id: m.id, rxId: m.rx_id, idx: m.item_idx, texto: m.item_texto, volumeMl: m.volume_ml, at: m.at, por: m.by_name, status: m.status, noBalanco: !!m.bh_id && m.status === 'activa' }));
    let rx = []; try { rx = this.proc.rxList(u, p.id).filter(r => r.status === 'activa' && localDay(r.at) === dia); } catch (e) { rx = []; }
    const terap = rx.map(r => ({ rxId: r.id, origem: r.origem, number: r.number, at: r.at, itens: r.items.map((t, i) => ({ idx: i, texto: t, marcas: marcas.filter(m => m.rxId === r.id && m.idx === i) })) }));
    return { dia, limiarMl: LIMIAR_ML, lancamentos: L, marcas, terapeutica: terap, totais: { entradaMl: ent, saidaMl: sai, balancoMl: Math.round((ent - sai) * 10) / 10 } };
  }
  bhAdd(u, a) {
    this._need(u, BHW, 'lançar no balanço hídrico'); const p = this._pat(u, a.patientId), sent = a.sentido === 'saida' ? 'saida' : a.sentido === 'entrada' ? 'entrada' : null; if (!sent) throw err('Indique entrada ou saída', 'VALIDATION'); const cat = txt(a.categoria, 60); if (!cat) throw err('Indique a categoria', 'VALIDATION');
    const vol = this._vol(a.volumeMl), at = a.at ? new Date(a.at).toISOString() : this.now(); if (isNaN(new Date(at))) throw err('Data inválida', 'VALIDATION'); const id = uuid(), [bi, bn, br] = this._by(u);
    this.db.prepare("INSERT INTO pp_bh(id,patient_id,dia,at,sentido,categoria,descricao,volume_ml,origem,by_id,by_name,by_role,updated_at) VALUES(?,?,?,?,?,?,?,?, 'manual',?,?,?,?)").run(id, p.id, localDay(at), at, sent, cat, txt(a.descricao, 200), vol, bi, bn, br, this.now()); this._log(u, 'bh-lancamento', 'bh', id, { sent, cat, vol }); return id;
  }
  bhVoid(u, a) {
    this._need(u, BHW, 'anular lançamento'); const x = this.db.prepare('SELECT * FROM pp_bh WHERE id=?').get(String(a.id)); if (!x) throw err('Lançamento não encontrado', 'NOT_FOUND'); this._pat(u, x.patient_id);
    if (x.origem === 'terapeutica') throw err('Este lançamento vem da terapêutica marcada: anule a marca', 'CONFLICT'); const r = txt(a.reason, 300); if (!r || r.length < 5) throw err('Indique o motivo (mínimo 5 caracteres)', 'VALIDATION'); if (x.status !== 'activa') throw err('Lançamento já anulado', 'CONFLICT');
    this._voidBh(u, x.id, r); this._log(u, 'bh-anulado', 'bh', x.id, { reason: r }); return true;
  }
  _voidBh(u, id, r) { this.db.prepare("UPDATE pp_bh SET status='anulada', void_reason=?, voided_by=?, voided_by_name=?, voided_at=?, updated_at=?, sync_state='pendente' WHERE id=?").run(r, u.id, u.name || u.username || null, this.now(), this.now(), id); }
  // enfermeiro marca a solução administrada: > 50 ml entra automaticamente no balanço (entrada); <= 50 ml fica só registada
  terapMarcar(u, a) {
    this._need(u, BHW, 'marcar terapêutica administrada'); const p = this._pat(u, a.patientId), vol = this._vol(a.volumeMl), at = a.at ? new Date(a.at).toISOString() : this.now(); if (isNaN(new Date(at))) throw err('Data inválida', 'VALIDATION');
    const rx = this.proc.rxList(u, p.id).find(r => r.id === String(a.rxId)); if (!rx) throw err('Prescrição não encontrada', 'NOT_FOUND'); if (rx.status !== 'activa') throw err('Prescrição anulada', 'CONFLICT'); const idx = Number(a.idx); if (!Number.isInteger(idx) || idx < 0 || idx >= rx.items.length) throw err('Item inválido', 'VALIDATION');
    const dia = localDay(at), mid = uuid(), [bi, bn, br] = this._by(u); let bid = null;
    if (vol > LIMIAR_ML) { bid = uuid(); this.db.prepare("INSERT INTO pp_bh(id,patient_id,dia,at,sentido,categoria,descricao,volume_ml,origem,marca_id,by_id,by_name,by_role,updated_at) VALUES(?,?,?,?, 'entrada', 'Soro / terapêutica', ?,?, 'terapeutica',?,?,?,?,?)").run(bid, p.id, dia, at, rx.items[idx].slice(0, 200), vol, mid, bi, bn, br, this.now()); }
    this.db.prepare('INSERT INTO pp_terap_marcas(id,patient_id,rx_id,rx_origem,item_idx,item_texto,volume_ml,at,dia,by_id,by_name,by_role,bh_id,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(mid, p.id, rx.id, rx.origem, idx, rx.items[idx].slice(0, 300), vol, at, dia, bi, bn, br, bid, this.now());
    this._log(u, 'terapeutica-marcada', 'marca', mid, { vol, noBalanco: !!bid }); return { id: mid, noBalanco: !!bid, limiarMl: LIMIAR_ML };
  }
  terapMarcaVoid(u, a) {
    this._need(u, BHW, 'anular marca'); const m = this.db.prepare('SELECT * FROM pp_terap_marcas WHERE id=?').get(String(a.id)); if (!m) throw err('Marca não encontrada', 'NOT_FOUND'); this._pat(u, m.patient_id); const r = txt(a.reason, 300); if (!r || r.length < 5) throw err('Indique o motivo (mínimo 5 caracteres)', 'VALIDATION'); if (m.status !== 'activa') throw err('Marca já anulada', 'CONFLICT');
    this.db.prepare("UPDATE pp_terap_marcas SET status='anulada', void_reason=?, voided_by=?, voided_by_name=?, voided_at=?, updated_at=?, sync_state='pendente' WHERE id=?").run(r, u.id, u.name || u.username || null, this.now(), this.now(), m.id); if (m.bh_id) this._voidBh(u, m.bh_id, 'Marca anulada: ' + r); this._log(u, 'marca-anulada', 'marca', m.id, { reason: r }); return true;
  }
  // ---------- CURB-65 (escala de gravidade da pneumonia adquirida na comunidade; critérios do V3.3; por validar clinicamente)
  curbSave(u, a) {
    this._need(u, CURBW, 'registar CURB-65'); const p = this._pat(u, a.patientId); if (p.age == null || !isFinite(Number(p.age))) throw err('Idade do doente não registada: o CURB-65 precisa dela', 'VALIDATION'); if (Number(p.age) < 16) throw err('CURB-65 não aplicável a menores de 16 anos', 'VALIDATION');
    const num = (v, n, mn, mx) => { const x = typeof v === 'string' ? Number(v.replace(',', '.')) : v; if (v == null || v === '' || typeof x !== 'number' || !isFinite(x) || x < mn || x > mx) throw err(n + ' em falta ou inválido (não se assume valor)', 'VALIDATION'); return x; };
    if (typeof a.confusao !== 'boolean') throw err('Indique se há confusão (sim/não): não se assume', 'VALIDATION'); const ureia = num(a.ureia, 'Ureia (mmol/L)', 0, 100), fr = num(a.fr, 'FR (rpm)', 0, 120), tas = num(a.tas, 'TA sistólica', 0, 350), tad = num(a.tad, 'TA diastólica', 0, 250);
    const crit = { confusao: a.confusao, ureia: ureia > 7, fr: fr >= 30, ta: tas < 90 || tad <= 60, idade65: Number(p.age) >= 65 }, total = Object.keys(crit).filter(k => crit[k]).length, risco = CURB_RISCO(total), id = uuid(), [bi, bn, br] = this._by(u);
    const dados = { entrada: { confusao: a.confusao, ureia, fr, tas, tad, idade: Number(p.age) }, criterios: crit, risco, versao: 'CURB-65 (Lim 2003) · por_validar' };
    this.db.prepare('INSERT INTO pp_curb65(id,patient_id,dados,total,risco,by_id,by_name,by_role,at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(id, p.id, JSON.stringify(dados), total, risco.nivel, bi, bn, br, this.now(), this.now()); this._log(u, 'curb65-registado', 'curb65', id, { total }); return this._curb(this.db.prepare('SELECT * FROM pp_curb65 WHERE id=?').get(id));
  }
  _curb(x) { const d = JSON.parse(x.dados); return { id: x.id, patientId: x.patient_id, total: x.total, risco: d.risco, criterios: d.criterios, entrada: d.entrada, versao: d.versao, by: x.by_name, at: x.at, status: x.status, motivoAnulacao: x.void_reason }; }
  curbList(u, a) { this._need(u, READ, 'ver CURB-65'); const p = this._pat(u, a.patientId); return this.db.prepare('SELECT * FROM pp_curb65 WHERE patient_id=? ORDER BY at DESC, rowid DESC LIMIT 100').all(p.id).map(x => this._curb(x)); }
  curbVoid(u, a) { this._need(u, ['medico'], 'anular CURB-65 (só Médico)'); const x = this.db.prepare('SELECT * FROM pp_curb65 WHERE id=?').get(String(a.id)); if (!x) throw err('Registo não encontrado', 'NOT_FOUND'); this._pat(u, x.patient_id); const r = txt(a.reason, 300); if (!r || r.length < 5) throw err('Indique o motivo (mínimo 5 caracteres)', 'VALIDATION'); if (x.status !== 'activa') throw err('Já anulado', 'CONFLICT');
    this.db.prepare("UPDATE pp_curb65 SET status='anulada', void_reason=?, voided_by=?, voided_by_name=?, voided_at=?, updated_at=?, sync_state='pendente' WHERE id=?").run(r, u.id, u.name || u.username || null, this.now(), this.now(), x.id); this._log(u, 'curb65-anulado', 'curb65', x.id, { reason: r }); return true; }
  // ---------- Estatísticas clínicas (dados reais; nada inventado)
  stats(u, a) {
    this._need(u, ['medico', 'chefe_servico', 'direcao'], 'ver estatísticas'); if (u.role === 'chefe_servico' && !u.service) throw err('Chefe sem serviço atribuído', 'FORBIDDEN'); a = a || {}; const from = a.from || '0000', to = a.to ? a.to + 'T23:59:59.999Z' : '9999';
    const rows = this.raw.prepare('SELECT a.id aid, a.patient_id, a.service, a.diagnosis adx, a.admitted_at, a.discharged_at, a.outcome, p.name, p.age, p.diagnosis pdx FROM cl_admissions a JOIN cl_patients p ON p.id=a.patient_id WHERE a.admitted_at>=? AND a.admitted_at<=? ORDER BY a.admitted_at DESC').all(from, to).filter(r => u.role !== 'chefe_servico' || r.service === u.service);
    const isObito = o => /[oó]bito|faleceu|morte/i.test(o || ''), age = r => r.age != null && isFinite(Number(r.age)) ? Number(r.age) : null;
    const total = rows.length, peds = rows.filter(r => age(r) != null && age(r) < 16).length, adult = rows.filter(r => age(r) != null && age(r) >= 16).length, ndI = total - peds - adult;
    const altas = rows.filter(r => r.discharged_at), obitos = altas.filter(r => isObito(r.outcome)).length, activos = total - altas.length;
    const los = altas.map(r => (new Date(r.discharged_at) - new Date(r.admitted_at)) / 86400000).filter(x => x >= 0); const losMed = los.length ? Math.round(los.reduce((s, x) => s + x, 0) / los.length * 10) / 10 : null;
    const dx = {}; rows.forEach(r => { const d = (r.adx || r.pdx || '').trim() || 'Sem diagnóstico registado'; dx[d.slice(0, 60)] = (dx[d.slice(0, 60)] || 0) + 1; }); const top = Object.keys(dx).map(k => [k, dx[k]]).sort((x, y) => y[1] - x[1]).slice(0, 8);
    const ids = Array.from(new Set(rows.map(r => r.patient_id))); const last = (sql, pid, ...x) => this.raw.prepare(sql).get(pid, ...x);
    const sc = id => { const v = []; ids.forEach(pid => { const r = last("SELECT total FROM av_assessments WHERE patient_id=? AND score_id=? AND total IS NOT NULL ORDER BY as_of DESC, rowid DESC LIMIT 1", pid, id); if (r) v.push(r.total); }); return v; };
    const curb = []; ids.forEach(pid => { const r = last("SELECT total FROM pp_curb65 WHERE patient_id=? AND status='activa' ORDER BY at DESC, rowid DESC LIMIT 1", pid); if (r) curb.push(r.total); });
    const resumo = v => ({ n: v.length, media: v.length ? Math.round(v.reduce((s, x) => s + x, 0) / v.length * 10) / 10 : null });
    const dist = (v, bands) => bands.map(b => ({ rotulo: b[0], n: v.filter(x => x >= b[1] && x <= b[2]).length }));
    const apache = sc('apache2'), sofa = sc('sofa'); this._log(u, 'consulta-estatisticas', 'estatisticas', null, { total });
    return { periodo: { from: a.from || null, to: a.to || null }, total, adultos: adult, pediatricos: peds, idadeNaoRegistada: ndI, activos, altas: altas.length - obitos, obitos, mortalidadePct: altas.length ? Math.round(obitos / altas.length * 1000) / 10 : null, diasInternamentoMedio: losMed, topDiagnosticos: top,
      scores: { apache2: Object.assign(resumo(apache), { dist: dist(apache, [['< 10', 0, 9], ['10–19', 10, 19], ['20–29', 20, 29], ['≥ 30', 30, 99]]) }), sofa: Object.assign(resumo(sofa), { dist: dist(sofa, [['0–2', 0, 2], ['3–6', 3, 6], ['7–9', 7, 9], ['≥ 10', 10, 24]]) }), curb65: Object.assign(resumo(curb), { dist: dist(curb, [['0', 0, 0], ['1', 1, 1], ['2', 2, 2], ['3', 3, 3], ['4–5', 4, 5]]) }) },
      nota: 'Scores: último valor registado de cada doente do período; doentes sem score não entram na média. Mortalidade = óbitos / internamentos com alta ou óbito.',
      doentes: rows.map(r => ({ nome: r.name, tipo: age(r) == null ? 'n/d' : age(r) < 16 ? 'pediátrico' : 'adulto', admissao: r.admitted_at, saida: r.discharged_at, desfecho: r.outcome, servico: r.service, diagnostico: r.adx || r.pdx || '' })) };
  }
}
module.exports = { RegistosService, LIMIAR_ML };
