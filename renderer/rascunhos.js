'use strict';
// CÉIDOSE v0.12.0 — Gravação automática de rascunhos: o que o profissional escreve é guardado a cada alteração
// (neste computador, por utilizador e por contexto: doente + secção, ou janela) e recuperado se a página ou a janela for fechada
// sem guardar. Só repõe em campos vazios (nunca sobrepõe valores calculados). Não guarda PIN/palavras-passe nem datas/horas
// (para nunca repor um carimbo antigo). Limpa quando o registo é guardado com sucesso. Expira ao fim de 7 dias.
const Draft = (() => {
  const P = 'ceidose.rascunho.', TTL = 7 * 864e5; let lastOk = 0, lastTouch = 0, tm = null, pend = null;
  const ls = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }, del(k) { try { localStorage.removeItem(k); } catch (e) { } }, keys() { try { return Object.keys(localStorage).filter(k => k.indexOf(P) === 0); } catch (e) { return []; } } };
  const uid = () => { try { const u = typeof RealApi !== 'undefined' && RealApi.user && RealApi.user(); return u ? u.id : null; } catch (e) { return null; } };
  const skip = el => { if ((el.tagName === 'SELECT' || el.type === 'checkbox' || el.type === 'radio') && !el.closest('#mod,.pp-sec')) return true; const t = (el.type || '').toLowerCase(), id = (el.id || el.name || '').toLowerCase(); return t === 'password' || t === 'file' || t === 'hidden' || t === 'button' || t === 'submit' || t === 'date' || t === 'datetime-local' || t === 'time' || t === 'month' || t === 'week' || /pin|senha|pass/.test(id) || el.closest('#login,#gsearch') || el.closest('.tbsearch,[data-nodraft]') || el.dataset.nodraft != null || (el.matches && el.matches('input[type=search]')); };
  const route = () => { const c = document.querySelector('#menu .mi[aria-current=page]'); return c ? c.dataset.k : 'main'; };
  const pid = () => { try { return document.querySelector('#main .pp-head') && typeof PPUI !== 'undefined' ? PPUI.Page.pid : ''; } catch (e) { return ''; } };
  function scope(el) {
    const u = uid(); if (!u) return null; const sec = el.closest('.pp-sec'), mod = el.closest('#mod .dlg');
    if (mod) { const h = mod.querySelector('header'); return u + '|m|' + route() + '|' + pid() + '|' + (h ? h.textContent.trim().slice(0, 60) : ''); }
    if (!el.closest('#main')) return null;
    return u + '|p|' + route() + '|' + pid() + '|' + (sec ? sec.dataset.sec : '');
  }
  const fkey = el => { const t = el.type; const g = el.closest('[data-k]'); let k = el.id || (el.name ? el.name : '') || (g && g.id ? g.id : ''); if (!k) return null; if (t === 'radio' || t === 'checkbox') k += '=' + el.value; return k; };
  const store = sc => { const raw = ls.get(P + sc); let o = null; try { o = raw ? JSON.parse(raw) : null; } catch (e) { } if (!o || !o.f || Date.now() - o.t > TTL) o = { t: Date.now(), f: {} }; return o; };
  function save(el) {
    if (!el.matches || !el.matches('input,textarea,select') || skip(el)) return; const sc = scope(el), k = fkey(el); if (!sc || !k) return;
    const o = store(sc), t = el.type; o.t = Date.now(); const v = (t === 'checkbox' || t === 'radio') ? !!el.checked : el.value;
    if (v === '' || v === false) delete o.f[k]; else o.f[k] = v; if (t === 'radio' && v) { /* só o seleccionado */ }
    if (Object.keys(o.f).length) ls.set(P + sc, JSON.stringify(o)); else ls.del(P + sc);
    lastTouch = Date.now(); const s = document.getElementById('svst'); if (s) { s.dataset.s = 'guardado'; s.textContent = 'Rascunho guardado'; clearTimeout(tm); tm = setTimeout(() => { if (s.textContent === 'Rascunho guardado') { s.dataset.s = 'idle'; s.textContent = 'Local'; } }, 2500); }
  }
  // depois de um clique (ex.: «Adicionar»), o código pode ter limpo campos sem eventos: ressincroniza o rascunho do contexto
  function snapshot(box) {
    if (!box || !document.contains(box)) return; const fs = box.querySelectorAll('input,textarea,select'); let sc = null; const f = {};
    fs.forEach(el => { if (skip(el)) return; const s1 = scope(el), k = fkey(el); if (!s1 || !k) return; sc = sc || s1; if (s1 !== sc) return; const t = el.type, v = (t === 'checkbox' || t === 'radio') ? !!el.checked : el.value; if (v !== '' && v !== false) f[k] = v; });
    if (!sc) return; if (Object.keys(f).length) ls.set(P + sc, JSON.stringify({ t: Date.now(), f })); else ls.del(P + sc);
  }
  const empty = el => { const t = el.type; if (t === 'checkbox' || t === 'radio') return !el.checked; if (el.tagName === 'SELECT') return el.selectedIndex <= 0 || el.value === ''; return el.value === ''; };
  const seen = new WeakSet(), rdone = {};
  function restore(root) {
    if (!root || !uid()) return; let n = 0; const scopes = {}, T0 = Date.now();
    root.querySelectorAll('input,textarea,select').forEach(el => {
      if (seen.has(el) || skip(el)) return; const sc = scope(el), k = fkey(el); if (!sc || !k) return; seen.add(el);
      if (rdone[sc] && rdone[sc] !== T0 && T0 - rdone[sc] < 4000) return; const o = (scopes[sc] = scopes[sc] || store(sc)); if (!(k in o.f) || !empty(el)) return; const v = o.f[k], t = el.type;
      if (t === 'checkbox' || t === 'radio') { if (!v) return; el.checked = true; }
      else if (el.tagName === 'SELECT') { if (![].some.call(el.options, op => op.value === v)) return; el.value = v; } else el.value = v;
      el.classList.add('draft-restored'); n++; rdone[sc] = T0; try { el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) { }
    });
    if (n && typeof UI !== 'undefined' && UI.toast) UI.toast('Rascunho recuperado (' + n + ' campo' + (n > 1 ? 's' : '') + '): reveja antes de guardar.', 'in', 5000);
  }
  function clearScope(sc) { if (sc) ls.del(P + sc); }
  function purge() { ls.keys().forEach(k => { try { const o = JSON.parse(ls.get(k)); if (!o || Date.now() - o.t > TTL) ls.del(k); } catch (e) { ls.del(k); } }); }
  // limpa o rascunho do contexto quando o registo é guardado com sucesso (toast verde após o clique)
  function init() {
    purge();
    document.addEventListener('input', e => save(e.target), true); document.addEventListener('change', e => save(e.target), true);
    const tc = document.getElementById('toasts'); if (tc) new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.classList && n.classList.contains('ok')) { lastOk = Date.now(); if (pend && lastOk - pend.t < 3000) { clearScope(pend.sc); pend = null; } } }))).observe(tc, { childList: true });
    document.addEventListener('click', e => {
      const b = e.target.closest && e.target.closest('button'); if (!b || b.closest('#top,#menu,#login')) return;
      const anyF = b.closest('#mod .dlg,.pp-sec,#main'); if (!anyF) return; const f = anyF.querySelector('input,textarea,select'); const sc = f ? scope(f) : null; pend = sc ? { sc, t: Date.now() } : null; const mine = pend; if (mine) setTimeout(() => { if (pend === mine) snapshot(anyF); }, 350);
    }, true);
    let mt = null; new MutationObserver(() => { clearTimeout(mt); mt = setTimeout(() => { restore(document.getElementById('main')); restore(document.getElementById('mod')); }, 150); }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  return { save, restore, clearScope, purge, all: () => ls.keys() };
})();
window.Draft = Draft;
