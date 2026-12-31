'use strict';
// CÉIDOSE v0.6.0 — camada de interface: modo noturno por utilizador, barra superior (pesquisa global, hospital, notificações, Online/Offline, estado de gravação),
// menu agrupado com Favoritos/Recentes, atalhos e acesso à Microbiota. Só acrescenta; as telas anteriores não foram alteradas.
const V6 = (() => {
  const U = UI, $ = U.$, E = U.esc; let api = null, user = null, notifT = null, selIdx = -1;
  const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } } };
  // ---------- ícones extra (mesmo estilo linha fina 24 px)
  const IC = { bars: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11zM9 15a3 3 0 0 0 3 3"/>', rx: '<path d="M6 3h7a4 4 0 0 1 0 8H6zM6 3v18M10 11l8 10M18 11l-8 10"/>', calc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h2M12 11h2M16 11h0M8 15h2M12 15h2M16 15h0M8 18h8"/>', microscope: '<path d="M6 21h12M9 21v-3M8 3l4 1.5-2 6.5-4-1.5zM12 11a6 6 0 0 1 0 8M7 14.5V17"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>', moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>', star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', shield: '<path d="M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6z"/>' };
  const ic = (n, c) => '<svg class="ic' + (c ? ' ' + c : '') + '" viewBox="0 0 24 24" aria-hidden="true">' + (IC[n] || '') + '</svg>';
  // ---------- tema
  const uid = () => user ? user.id : '', keyU = id => 'ceidose.tema.' + id, KL = 'ceidose.tema.ultimo';
  const night = () => { const h = new Date().getHours(); return h >= 19 || h < 7; };
  function apply(t) {
    t = 'claro'; /* v0.11.0: modo noturno retirado a pedido */
    document.body.classList.toggle('noturno', t === 'noturno'); const m = document.querySelector('meta[name=color-scheme]'); if (m) m.content = t === 'noturno' ? 'dark' : 'light'; const tc = document.querySelector('meta[name=theme-color]'); if (tc) tc.content = t === 'noturno' ? '#121826' : '#ffffff';
    const b = $('#tema'); if (b) { b.setAttribute('aria-pressed', t === 'noturno' ? 'true' : 'false'); b.innerHTML = ic(t === 'noturno' ? 'sun' : 'moon') + '<span class="tx">' + (t === 'noturno' ? 'Claro' : 'Noturno') + '</span>'; b.title = t === 'noturno' ? 'Mudar para o modo claro (dia)' : 'Mudar para o modo noturno (proteção ocular)'; }
  }
  const theme = () => document.body.classList.contains('noturno') ? 'noturno' : 'claro';
  function setTheme(t, remember) { apply(t); store.set(KL, t); if (remember && user) store.set(keyU(user.id), t); }
  // aplicado já no arranque (antes do primeiro desenho) com o último tema usado: sem flash branco
  (function early() { const t = store.get(KL); if (false) { document.body.classList.add('noturno'); const s = document.getElementById('splash'); if (s) s.style.display = 'none'; } })();
  // ---------- estado de gravação: A guardar / Guardado / Erro / Sincronizado
  let svT = null; function saveState(s, txt) {
    const el = $('#svst'); if (!el) return; const L = { guardando: 'A guardar…', guardado: 'Guardado', erro: 'Erro ao guardar', sincronizado: 'Sincronizado' }; el.dataset.s = s; el.textContent = txt || L[s]; clearTimeout(svT); if (s === 'guardado') svT = setTimeout(() => { el.dataset.s = 'idle'; el.textContent = 'Local'; }, 4000);
  }
  const WR = /^(pac:(create|update|admit|transfer|discharge)|at:|dev:|farm:|crrt:(create|close|evol|void|balAdd|balVoid)|micro:(register|seed|extend|ident|identVoid|abg|submit|reopen|validate|void|ack)|nota:(add|void)|gas:|fin:|perf:|aval:|v5:(cfgSet|import)|auth:createUser)/;
  function wrapBridge() {
    if (!window.ceidose || window.ceidose.__v6) return; const cs = window.ceidose.callSync; if (!cs) return;
    window.ceidose.callSync = function (ch, a) { const w = WR.test(String(ch)); if (w) saveState('guardando'); let r; try { r = cs.apply(this, arguments); } catch (e) { if (w) saveState('erro'); throw e; } if (w) { if (r && r.ok === false) saveState('erro', r.code === 'VALIDATION' ? 'Verifique os dados' : 'Erro ao guardar'); else saveState('guardado'); } return r; }; window.ceidose.__v6 = true;
  }
  // ---------- menu
  const FAV = () => { try { return JSON.parse(store.get('ceidose.fav.' + uid()) || '[]'); } catch (e) { return []; } }, REC = () => { try { return JSON.parse(store.get('ceidose.rec.' + uid()) || '[]'); } catch (e) { return []; } };
  function extendMenu(M) {
    if (!M.some(m => m.k === 'microbiota')) M.push({ k: 'microbiota', ic: 'microscope', label: 'Microbiota', perm: 'micro.ver' }); if (!M.some(m => m.k === 'terapeutica')) M.push({ k: 'terapeutica', ic: 'rx', label: 'Terapêutica', perm: 'rx.ver' }); if (!M.some(m => m.k === 'dialise')) M.push({ k: 'dialise', ic: 'calc', label: 'Calc. dialítica', perm: 'dial.ver' }); if (!M.some(m => m.k === 'prescdial')) M.push({ k: 'prescdial', ic: 'drop', label: 'Prescr. diálise', perm: 'dg.menu' }); if (!M.some(m => m.k === 'estatisticas')) M.push({ k: 'estatisticas', ic: 'bars', label: 'Estatísticas', perm: 'pp.stats' }); const by = k => M.find(m => m.k === k), pick = ks => ks.map(by).filter(Boolean);
    const order = [{ sec: 'Principal' }].concat(pick(['dashboard', 'pacientes', 'atendimento']), [{ sec: 'Clínico' }], pick(['laboratorio', 'microbiota', 'internamento', 'avaliacao', 'farmacia'])  /* v0.10.0: Terapêutica, Diálise e CRRT vivem no Processo do paciente */, [{ sec: 'Gestão' }], pick(['financeiro', 'desempenho', 'estatisticas', 'relatorios']), [{ sec: 'Sistema' }], pick(['sistema']));
    M.length = 0; order.forEach(x => M.push(x));
    const sis = M.find(m => m.k === 'sistema'); if (sis) sis.label = 'Configurações';
  }
  function decorate() {
    const nav = $('#menu'); if (!nav || !user) return; const cur = (nav.querySelector('.mi[aria-current=page]') || {}).dataset; const k = cur && cur.k; const favs = FAV();
    nav.querySelectorAll('.mi').forEach(b => { const svg = b.querySelector('svg.ic'); if (svg && !svg.innerHTML.trim()) { const nm = ({ microbiota: 'microscope', terapeutica: 'rx', dialise: 'calc', prescdial: 'drop', estatisticas: 'bars' })[b.dataset.k] || null; if (nm) svg.innerHTML = IC[nm]; } if (b.querySelector('.fav')) return; const f = document.createElement('span'); f.className = 'fav' + (favs.indexOf(b.dataset.k) >= 0 ? ' on' : ''); f.setAttribute('role', 'button'); f.tabIndex = 0; f.title = 'Favorito'; f.setAttribute('aria-label', 'Favorito: ' + b.dataset.k); f.setAttribute('aria-pressed', favs.indexOf(b.dataset.k) >= 0 ? 'true' : 'false'); f.innerHTML = ic('star');
      const tg = e => { e.stopPropagation(); e.preventDefault(); const L = FAV(), i = L.indexOf(b.dataset.k); if (i >= 0) L.splice(i, 1); else L.push(b.dataset.k); store.set('ceidose.fav.' + uid(), JSON.stringify(L)); decorate(); }; f.onclick = tg; f.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') tg(e); }; b.appendChild(f); });
    nav.querySelectorAll('.v6g').forEach(x => x.remove()); const items = {}; nav.querySelectorAll('.mi[data-k]').forEach(b => { if (!b.classList.contains('v6c')) items[b.dataset.k] = b; });
    const mk = (title, keys) => { const ks = keys.filter(x => items[x]); if (!ks.length) return null; const d = document.createElement('div'); d.className = 'v6g'; d.innerHTML = '<div class="mg" aria-hidden="true">' + title + '</div>' + ks.map(x => '<button class="mi v6c" data-k="' + x + '" title="' + E((items[x].querySelector('.tx') || {}).textContent || x) + '"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + ((items[x].querySelector('svg.ic') || {}).innerHTML || '') + '</svg><span class="tx">' + E((items[x].querySelector('.tx') || {}).textContent || x) + '</span></button>').join(''); d.querySelectorAll('.mi').forEach(b => b.onclick = () => { $('#app').classList.remove('open'); window.dispatchEvent(new CustomEvent('ceidose:go', { detail: b.dataset.k })); }); return d; };
    const rec = REC().filter(x => favs.indexOf(x) < 0 && x !== k).slice(0, 3), g1 = mk('Favoritos', favs), g2 = mk('Recentes', rec); [g2, g1].forEach(g => { if (g) nav.insertBefore(g, nav.firstChild); });
  }
  function visit(k) { if (!user || k === 'dashboard') return; const L = REC().filter(x => x !== k); L.unshift(k); store.set('ceidose.rec.' + uid(), JSON.stringify(L.slice(0, 6))); }
  // ---------- pesquisa global (Enter abre o primeiro resultado)
  let pcache = null, pt = 0; const patients = () => { if (pcache && Date.now() - pt < 15000) return pcache; let r = []; try { r = api.cl.pacientes(); } catch (e) { try { r = api.micro.doentes(); } catch (x) { r = []; } } pcache = r; pt = Date.now(); return r; };
  function results(q) {
    q = q.trim().toLowerCase(); if (q.length < 2) return []; const out = []; const mi = Array.prototype.map.call(document.querySelectorAll('#menu .mi:not(.v6c)'), b => ({ k: b.dataset.k, t: (b.querySelector('.tx') || {}).textContent || '' })).filter(x => x.t.toLowerCase().indexOf(q) >= 0).slice(0, 4);
    mi.forEach(x => out.push({ g: 'Páginas', t: x.t, s: 'Abrir', run: () => window.dispatchEvent(new CustomEvent('ceidose:go', { detail: x.k })) }));
    patients().filter(p => (p.name + ' ' + (p.process || '') + ' ' + (p.bed || '')).toLowerCase().indexOf(q) >= 0).slice(0, 6).forEach(p => out.push({ g: 'Doentes', t: p.name, s: (p.process || '') + (p.bed && p.bed !== '—' ? ' · ' + p.bed : ''), run: () => { if (api.can('micro.ver') && !api.can('pac.view')) { window.dispatchEvent(new CustomEvent('ceidose:go', { detail: 'microbiota' })); setTimeout(() => MicroUI.Page.historico(p.id), 120); } else { window.dispatchEvent(new CustomEvent('ceidose:go', { detail: 'pacientes' })); setTimeout(() => { try { ClinUI.Pacientes.ficha(api, p.id, () => { }); } catch (e) { } }, 150); } } }));
    if (api.can('micro.ver')) { let cs = []; try { cs = api.micro.lista({ limit: 300 }); } catch (e) { } cs.filter(c => ((c.patient || '') + ' ' + (c.organisms || []).join(' ') + ' ' + c.sampleType).toLowerCase().indexOf(q) >= 0).slice(0, 5).forEach(c => out.push({ g: 'Microbiota', t: (c.patient || '—') + ' · ' + c.sampleType, s: (c.organisms || []).join(', ') || c.status.replace('_', ' '), run: () => { window.dispatchEvent(new CustomEvent('ceidose:go', { detail: 'microbiota' })); setTimeout(() => MicroUI.Page.abrir(c.id), 120); } })); }
    return out;
  }
  function wireSearch() {
    const gs = $('#gs'), box = $('#gres'); if (!gs || gs.dataset.v6) return; gs.dataset.v6 = '1'; gs.placeholder = 'Pesquisar (Enter)'; const gi = $('#gsearch svg.ic'); if (gi && !gi.innerHTML.trim()) gi.innerHTML = '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>'; let res = [];
    const close = () => { box.hidden = true; selIdx = -1; }, run = i => { const r = res[i]; if (!r) return; close(); gs.value = ''; r.run(); };
    const show = () => { res = results(gs.value); selIdx = res.length ? 0 : -1; if (!gs.value.trim() || gs.value.trim().length < 2) { close(); return; } let g = ''; box.innerHTML = res.length ? res.map((r, i) => (r.g !== g ? '<div class="gh">' + (g = r.g) + '</div>' : '') + '<button data-i="' + i + '" aria-selected="' + (i === selIdx) + '"><span>' + E(r.t) + '</span><small>' + E(r.s) + '</small></button>').join('') : '<div class="gh">Sem resultados</div>'; box.hidden = false; box.querySelectorAll('button').forEach(b => b.onmousedown = e => { e.preventDefault(); run(+b.dataset.i); }); };
    gs.oninput = show; gs.onfocus = show; gs.onblur = () => setTimeout(close, 120);
    gs.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); if (box.hidden) show(); if (res.length) run(Math.max(0, selIdx)); else U.toast('Sem resultados para «' + gs.value + '»', 'in', 3000); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!res.length) return; selIdx = (selIdx + (e.key === 'ArrowDown' ? 1 : -1) + res.length) % res.length; box.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-selected', i === selIdx)); } else if (e.key === 'Escape') { close(); gs.blur(); } };
  }
  // ---------- notificações
  function notifs() {
    const L = []; try { if (api.can('micro.ver')) api.micro.alertas({ state: 'activo', limit: 20 }).forEach(a => L.push({ t: a.type + ' · ' + (a.patient || '—'), s: a.organism || '', go: 'microbiota', ico: 'alert' })); } catch (e) { } try { if (api.can('gas.view')) { const d = api.call('dash:resumo'); if (d && d.criticos) L.push({ t: d.criticos + ' resultado(s) crítico(s) de gasometria por validar', s: '', go: 'laboratorio', ico: 'alert' }); } } catch (e) { } return L;
  }
  function refreshNotif() {
    const b = $('#bell'), n = $('#nn'), p = $('#notif'); if (!b || !user) return; const L = notifs(); n.textContent = L.length; n.style.display = L.length ? '' : 'none'; b.setAttribute('aria-label', 'Notificações: ' + L.length);
    p.innerHTML = '<div class="nh">Notificações</div>' + (L.length ? L.map((x, i) => '<div><button data-i="' + i + '">' + U.icon('alert') + '<span><b>' + E(x.t) + '</b>' + (x.s ? '<br><span class="mut">' + E(x.s) + '</span>' : '') + '</span></button></div>').join('') : '<div class="mut">Sem notificações.</div>'); p.querySelectorAll('button').forEach(bt => bt.onclick = () => { p.hidden = true; window.dispatchEvent(new CustomEvent('ceidose:go', { detail: L[+bt.dataset.i].go })); });
  }
  function net() { const p = $('#netp'); if (!p) return; const on = navigator.onLine; p.className = 'pill ' + (on ? 'on' : 'off'); p.textContent = on ? 'Online' : 'Offline'; p.title = on ? 'Rede disponível. O CÉIDOSE funciona sempre offline; grava primeiro no computador.' : 'Sem rede: tudo continua a funcionar e a ser guardado localmente.'; }
  // ---------- atalhos: Ctrl+S guardar · Ctrl+N novo · Ctrl+K ou / pesquisar · Esc fecha · Enter confirma
  function keys(e) {
    const mod = e.ctrlKey || e.metaKey, tag = (e.target.tagName || '').toLowerCase();
    if (mod && e.key.toLowerCase() === 's') { const b = document.querySelector('#mod button[data-save]') || document.querySelector('[data-v6-save]:not([disabled])'); e.preventDefault(); if (b) b.click(); return; }
    if (mod && e.key.toLowerCase() === 'n') { e.preventDefault(); if (document.querySelector('#mod .dlg')) return; const b = document.querySelector('#main .ph .btn.pri:not([disabled])') || document.querySelector('#main [data-v6-new]'); if (b) b.click(); return; }
    if ((mod && e.key.toLowerCase() === 'k') || (e.key === '/' && ['input', 'textarea', 'select'].indexOf(tag) < 0)) { e.preventDefault(); const g = $('#gs'); if (g) g.focus(); return; }
    if (e.key === 'Escape') { const p = $('#notif'); if (p && !p.hidden) p.hidden = true; }
    if (e.key === 'Enter' && tag === 'input' && e.target.closest('#mod .dlg') && e.target.type !== 'textarea') { const b = document.querySelector('#mod button[data-save]'); if (b) { e.preventDefault(); b.click(); } }
  }
  // ---------- página
  const page = (k, h, a) => { visit(k); if (k === 'estatisticas') { if (!a.can('pp.stats')) throw new Error('O seu perfil não tem acesso a este módulo.'); PPX.Stats.render(h, a); return true; } if (k === 'microbiota') { if (!a.can('micro.ver')) throw new Error('O seu perfil não tem acesso a este módulo.'); MicroUI.Page.render(h, a); return true; } if (k === 'terapeutica') { if (!a.can('rx.ver')) throw new Error('O seu perfil não tem acesso a este módulo.'); RxUI.Page.render(h, a); return true; } if (k === 'dialise') { if (!a.can('dial.ver')) throw new Error('O seu perfil não tem acesso a este módulo.'); DialUI.Page.render(h, a); return true; } if (k === 'prescdial') { if (!a.can('dg.menu')) throw new Error('O seu perfil não tem acesso a este módulo.'); DGUI.Page.render(h, a); return true; } return false; };
  function onLogin() {
    user = api.user(); const sv = store.get(keyU(user.id)); apply('claro'); store.set(KL, 'claro');
    ['#gsearch', '#netp', '#bell'].forEach(s => { const e = $(s); if (e) e.style.display = ''; }); const n = $('#notif'); if (n) { n.style.display = ''; n.hidden = true; } wrapBridge();
    if (!$('#svst')) { const anchor = $('#netp'); const s = document.createElement('span'); s.id = 'svst'; s.dataset.s = 'idle'; s.textContent = 'Local'; s.setAttribute('role', 'status'); s.title = 'Estado de gravação (guarda sempre primeiro neste computador)'; anchor.parentNode.insertBefore(s, anchor); }
    apply(theme()); try { const hn = api.call('sys:hospital'); $('.hosp').textContent = hn.nome; } catch (e) { } $('#bell').onclick = e => { e.stopPropagation(); const p = $('#notif'); refreshNotif(); p.hidden = !p.hidden; }; document.addEventListener('click', e => { const p = $('#notif'); if (p && !p.hidden && !e.target.closest('#notif') && !e.target.closest('#bell')) p.hidden = true; });
    wireSearch(); net(); refreshNotif(); clearInterval(notifT); notifT = setInterval(refreshNotif, 30000); decorate();
  }
  function onLogout() { user = null; clearInterval(notifT); pcache = null; const t = store.get(KL); apply(t === 'noturno' ? 'noturno' : 'claro'); }
  function init(a) {
    api = a; window.addEventListener('online', net); window.addEventListener('offline', net); document.addEventListener('keydown', keys, true);
    window.addEventListener('ceidose:login', onLogin); window.addEventListener('ceidose:logout', onLogout); window.addEventListener('ceidose:menu', () => { decorate(); refreshNotif(); });
  }
  return { init, extendMenu, page, saveState, setTheme, theme, ic, IC };
})();

window.V6 = V6;
