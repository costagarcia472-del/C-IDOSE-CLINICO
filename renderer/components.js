'use strict';
// Componentes reutilizáveis (um só sítio para todas as telas).
const UI = (() => {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  function toast(msg, kind, ms) {
    const el = document.createElement('div'); el.className = 'toast ' + (kind || 'in'); el.setAttribute('role', kind === 'er' ? 'alert' : 'status'); el.textContent = msg;
    $('#toasts').appendChild(el); setTimeout(() => el.remove(), ms || 3500);
  }
  // Modal genérico. opts: {title, body(html), actions:[{label, cls, onClick(close)->false para manter aberto, save:true}], onClose}
  let modalStack = [];
  function modal(o) {
    const root = $('#mod'); const prevFocus = document.activeElement;
    root.innerHTML = '<div class="dlg" role="dialog" aria-modal="true" aria-label="' + esc(o.title) + '"><header>' + esc(o.title) + '</header><div class="bd2">' + o.body + '</div><footer></footer></div>';
    root.classList.add('on');
    const ft = $('footer', root);
    const close = () => { root.classList.remove('on'); root.innerHTML = ''; modalStack.pop(); if (o.onClose) o.onClose(); if (prevFocus && prevFocus.focus) prevFocus.focus(); };
    (o.actions || [{ label: 'Fechar' }]).forEach(a => {
      const b = document.createElement('button'); b.className = 'btn ' + (a.cls || ''); b.textContent = a.label; if (a.save) b.setAttribute('data-save', '');
      b.onclick = async () => { const r = a.onClick ? await a.onClick(close) : undefined; if (r !== false) close(); }; ft.appendChild(b);
    });
    modalStack.push(close);
    const first = $('input,select,textarea,button', $('.bd2', root)) || $('footer button', root); if (first) first.focus();
    return close;
  }
  const closeTop = () => { const c = modalStack[modalStack.length - 1]; if (c) { c(); return true; } return false; };
  function confirm(title, text, okLabel, danger) {
    return new Promise(res => modal({ title, body: '<p>' + esc(text) + '</p>', actions: [{ label: 'Cancelar', onClick: () => { res(false); } }, { label: okLabel || 'Confirmar', cls: danger ? 'peri' : 'pri', save: true, onClick: () => { res(true); } }], onClose: () => res(false) }));
  }
  // validação visual de formulário: rules {campo: fn(valor)->mensagem|''}
  function validate(form, rules) {
    let ok = true;
    $$('.f', form).forEach(f => f.classList.remove('err')); $$('.msg', form).forEach(m => m.textContent = '');
    Object.keys(rules).forEach(name => {
      const inp = form.querySelector('[name="' + name + '"]'); if (!inp) return;
      const m = rules[name](inp.value.trim());
      if (m) { ok = false; const f = inp.closest('.f'); f.classList.add('err'); f.querySelector('.msg').textContent = m; inp.setAttribute('aria-invalid', 'true'); }
      else inp.removeAttribute('aria-invalid');
    });
    return ok;
  }
  const field = (name, label, type, extra) => '<div class="f"><label for="f_' + name + '">' + esc(label) + '</label><input id="f_' + name + '" name="' + name + '" type="' + (type || 'text') + '" ' + (extra || '') + '><div class="msg" aria-live="polite"></div></div>';
  const selectF = (name, label, opts, sel) => '<div class="f"><label for="f_' + name + '">' + esc(label) + '</label><select id="f_' + name + '" name="' + name + '">' + opts.map(o => '<option value="' + esc(o[0]) + '"' + (o[0] === sel ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('') + '</select><div class="msg"></div></div>';

  function pageHeader(crumbs, title, actionHtml) {
    return '<div class="crumbs" aria-label="Caminho">' + crumbs.map((c, i) => i === crumbs.length - 1 ? '<b>' + esc(c) + '</b>' : esc(c)).join(' ' + icon('right', 'sm') + ' ') + '</div><div class="ph"><h1>' + esc(title) + '</h1>' + (actionHtml || '') + '</div>';
  }
  // Tabela com pesquisa, ordenação e paginação. cols:[{k,label,fmt(row)->html,sort(row)->valor}]
  function table(host, cfg) {
    const st = { q: '', sort: null, dir: 1, page: 0, size: cfg.size || 10 };
    const draw = () => {
      let rows = cfg.rows().slice();
      if (st.q) { const q = st.q.toLowerCase(); rows = rows.filter(r => cfg.cols.some(c => String(c.text ? c.text(r) : (r[c.k] == null ? '' : r[c.k])).toLowerCase().includes(q))); }
      if (st.sort) { const c = cfg.cols.find(x => x.k === st.sort); const g = r => c.sort ? c.sort(r) : r[c.k]; rows.sort((a, b) => (g(a) > g(b) ? 1 : g(a) < g(b) ? -1 : 0) * st.dir); }
      const pages = Math.max(1, Math.ceil(rows.length / st.size)); if (st.page >= pages) st.page = pages - 1;
      const part = rows.slice(st.page * st.size, st.page * st.size + st.size);
      host.innerHTML = '<div class="bar"><div class="f"><label for="tq' + cfg.id + '">Pesquisar na tabela</label><input id="tq' + cfg.id + '" type="search" value="' + esc(st.q) + '" placeholder="Escreva para filtrar"></div></div>' +
        '<div class="tw"><table><thead><tr>' + cfg.cols.map(c => '<th scope="col"' + (c.k ? ' data-k="' + c.k + '"' : '') + (st.sort === c.k ? ' aria-sort="' + (st.dir > 0 ? 'ascending' : 'descending') + '"' : '') + '>' + esc(c.label) + '</th>').join('') + '</tr></thead><tbody>' +
        (part.length ? part.map((r, i) => '<tr' + (cfg.onRow ? ' class="clk" tabindex="0" data-i="' + i + '"' : '') + '>' + cfg.cols.map(c => '<td>' + (c.fmt ? c.fmt(r) : esc(r[c.k])) + '</td>').join('') + '</tr>').join('') : '<tr><td colspan="' + cfg.cols.length + '" class="empty">' + esc(cfg.empty || 'Sem registos') + '</td></tr>') +
        '</tbody></table></div><div class="pg"><span>' + rows.length + ' registos</span><button class="btn" data-p="-1"' + (st.page === 0 ? ' disabled' : '') + '>' + icon('left') + ' Anterior</button><span>Página ' + (st.page + 1) + ' de ' + pages + '</span><button class="btn" data-p="1"' + (st.page >= pages - 1 ? ' disabled' : '') + '>Seguinte ' + icon('right') + '</button></div>';
      const q = $('input[type=search]', host); q.oninput = () => { st.q = q.value; st.page = 0; const pos = q.selectionStart; draw(); const n = $('input[type=search]', host); n.focus(); n.setSelectionRange(pos, pos); };
      $$('th[data-k]', host).forEach(th => th.onclick = () => { if (st.sort === th.dataset.k) st.dir = -st.dir; else { st.sort = th.dataset.k; st.dir = 1; } draw(); });
      $$('button[data-p]', host).forEach(b => b.onclick = () => { st.page += +b.dataset.p; draw(); });
      if (cfg.onRow) $$('tr.clk', host).forEach(tr => { const go = () => cfg.onRow(part[+tr.dataset.i]); tr.onclick = go; tr.onkeydown = e => { if (e.key === 'Enter') go(); }; });
    };
    draw(); return { redraw: draw };
  }
  const PATHS = {
    home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><circle cx="17" cy="9" r="2.5"/><path d="M17.5 14c2.5.3 4 2.2 4 5"/>',
    activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
    flask: '<path d="M9 3h6M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2.2h12.4a1.5 1.5 0 0 0 1.3-2.2L14 9V3"/><path d="M7.5 15h9"/>',
    bed: '<path d="M3 19V5M3 15h18v4M21 15v-3a3 3 0 0 0-3-3h-7v6"/><circle cx="7" cy="11.5" r="1.6"/>',
    pill: '<rect x="2.5" y="8.5" width="19" height="7" rx="3.5" transform="rotate(-40 12 12)"/><path d="M9.2 7.7l5.6 8.6" transform="rotate(0 12 12)"/>',
    coin: '<circle cx="12" cy="12" r="9"/><path d="M14.5 9.2c-.6-.8-1.5-1.2-2.5-1.2-1.4 0-2.5.8-2.5 2s1 1.6 2.5 2 2.5.8 2.5 2-1.1 2-2.5 2c-1 0-1.9-.4-2.5-1.2M12 6v2M12 16v2"/>',
    trend: '<path d="M3 17l6-6 4 4 8-9"/><path d="M15 6h6v6"/>',
    file: '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5M8 13h8M8 17h8"/>',
    sliders: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.2"/><circle cx="8" cy="17" r="2.2"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
    bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 21h4"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>',
    left: '<path d="M15 5l-7 7 7 7"/>', right: '<path d="M9 5l7 7-7 7"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    out: '<path d="M9 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4M16 8l4 4-4 4M20 12H9"/>',
    userplus: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M19 8v6M16 11h6"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  };
  const icon = (n, cls) => '<svg class="ic' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true">' + (PATHS[n] || '') + '</svg>';
  const initials = name => String(name || '?').replace(/\b(Dr|Dra|Enf|Téc|Dir|Farm)\.?\s/gi, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
  const fmtDT = iso => { if (!iso) return '—'; const d = new Date(iso); const p = n => String(n).padStart(2, '0'); return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); };
  return { icon, initials, esc, $, $$, toast, modal, closeTop, confirm, validate, field, selectF, pageHeader, table, fmtDT };
})();
