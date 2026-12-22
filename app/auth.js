'use strict';
// Autenticação LOCAL: utilizadores do CÉIDOSE Windows com PIN (scrypt + sal por utilizador), bloqueio por tentativas falhadas e sessão com inactividade.
// Não toca no módulo de utilizadores do v5. Só crypto do Node 16.
const crypto = require('crypto');
const ROLES = ['enfermagem', 'medico', 'laboratorio', 'farmaceutico', 'faturacao', 'chefe_servico', 'direcao'];
const SQL = `CREATE TABLE IF NOT EXISTS app_users (id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, label TEXT, service TEXT, professional_id TEXT, pin_salt TEXT NOT NULL, pin_hash TEXT NOT NULL, failed INTEGER NOT NULL DEFAULT 0, locked_until TEXT, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS app_audit (uuid TEXT PRIMARY KEY, ts TEXT NOT NULL, user_id TEXT, action TEXT NOT NULL, detail TEXT);`;
const hash = (pin, salt) => crypto.scryptSync(String(pin), salt, 32, { N: 16384, r: 8, p: 1 }).toString('hex');
class Auth {
  constructor(opts) { this.db = opts.db; this.now = opts.now || (() => new Date().toISOString()); this.maxFail = opts.maxFail || 5; this.lockMin = opts.lockMin || 5; this.idleMin = opts.idleMin || 30; this.sessions = new Map(); this.db.exec(SQL); }
  _audit(uid, action, detail) { this.db.prepare('INSERT INTO app_audit(uuid,ts,user_id,action,detail) VALUES(?,?,?,?,?)').run(crypto.randomUUID(), this.now(), uid || null, action, detail ? JSON.stringify(detail) : null); }
  count() { return this.db.prepare('SELECT count(*) c FROM app_users WHERE active=1').get().c; }
  createUser(u, pin) {
    if (!u || !u.id || !u.name || ROLES.indexOf(u.role) < 0) throw new Error('Utilizador inválido (id, nome e função válidos são obrigatórios)');
    if (!/^\d{6,12}$/.test(String(pin || ''))) throw new Error('O PIN deve ter 6 a 12 algarismos');
    const d = pin.split('').map(Number), df = d.slice(1).map((x, i) => (x - d[i] + 10) % 10);
    const periodico = [1, 2, 3].some(k => k < d.length && d.every((x, i) => x === d[i % k]));
    if (periodico || df.every(x => x === 1) || df.every(x => x === 9)) throw new Error('PIN demasiado simples (algarismos repetidos ou em sequência, como 123456 ou 1234567890). Escolha outro.');
    const salt = crypto.randomBytes(16).toString('hex'); this.db.prepare('INSERT INTO app_users(id,name,role,label,service,professional_id,pin_salt,pin_hash,created_at) VALUES(?,?,?,?,?,?,?,?,?)').run(u.id, u.name, u.role, u.label || null, u.service || null, u.professionalId || null, salt, hash(pin, salt), this.now()); this._audit(u.id, 'utilizador-criado', { role: u.role });
  }
  listPublic() { return this.db.prepare('SELECT id,name,role,label FROM app_users WHERE active=1 ORDER BY name').all(); } // nunca devolve hash/sal
  login(sessionKey, id, pin) {
    const r = this.db.prepare('SELECT * FROM app_users WHERE id=? AND active=1').get(String(id)); const fail = () => { const e = new Error('Utilizador ou PIN inválido'); e.code = 'AUTH'; throw e; };
    if (!r) { this._audit(String(id), 'login-falhado', { motivo: 'desconhecido' }); return fail(); }
    if (r.locked_until && r.locked_until > this.now()) { this._audit(r.id, 'login-bloqueado', null); const e = new Error('Conta bloqueada por tentativas falhadas. Tente mais tarde ou peça à Direcção.'); e.code = 'LOCKED'; throw e; }
    const a = Buffer.from(hash(pin, r.pin_salt), 'hex'), b = Buffer.from(r.pin_hash, 'hex');
    if (!crypto.timingSafeEqual(a, b)) { const f = r.failed + 1, lock = f >= this.maxFail ? new Date(Date.parse(this.now()) + this.lockMin * 60000).toISOString() : null; this.db.prepare('UPDATE app_users SET failed=?, locked_until=? WHERE id=?').run(lock ? 0 : f, lock, r.id); this._audit(r.id, lock ? 'conta-bloqueada' : 'login-falhado', { tentativas: f }); return fail(); }
    this.db.prepare('UPDATE app_users SET failed=0, locked_until=NULL WHERE id=?').run(r.id); const user = { id: r.id, name: r.name, role: r.role, label: r.label, service: r.service, professionalId: r.professional_id };
    this.sessions.set(sessionKey, { user, last: Date.parse(this.now()) }); this._audit(r.id, 'login', null); return user;
  }
  me(sessionKey) { const s = this.sessions.get(sessionKey); if (!s) return null; if (Date.parse(this.now()) - s.last > this.idleMin * 60000) { this._audit(s.user.id, 'sessao-expirada', null); this.sessions.delete(sessionKey); return null; } s.last = Date.parse(this.now()); return s.user; }
  logout(sessionKey) { const s = this.sessions.get(sessionKey); if (s) { this._audit(s.user.id, 'logout', null); this.sessions.delete(sessionKey); } }
  setPin(actor, id, pin) { if (!actor || actor.role !== 'direcao') { const e = new Error('Só a Direcção pode redefinir PINs'); e.code = 'FORBIDDEN'; throw e; } if (!/^\d{6,12}$/.test(String(pin))) throw new Error('O PIN deve ter 6 a 12 algarismos'); const salt = crypto.randomBytes(16).toString('hex'); this.db.prepare('UPDATE app_users SET pin_salt=?, pin_hash=?, failed=0, locked_until=NULL WHERE id=?').run(salt, hash(pin, salt), id); this._audit(actor.id, 'pin-redefinido', { alvo: id }); }
}
module.exports = { Auth, ROLES };
