'use strict';
// Processo do paciente (v0.10.0): estrutura do CEIDOSE V5 — tudo o que é intervenção clínica vive DENTRO do processo do doente.
// Abre ao clicar num doente (Pacientes, Internamento). Separadores: Ficha, Terapêutica, Gasometria, Scores, Procedimentos,
// Administrações, Diálise, CRRT, Microbiota. Cada separador usa o doente do processo (já não se escolhe o doente em cada ecrã).
const PPUI = (() => {
  const U = UI, $ = U.$, $$ = U.$$, E = U.esc, dt = s => s ? U.fmtDT(s) : '—', badge = (t, c) => '<span class="badge ' + (c || '') + '">' + E(t) + '</span>';
  const nowLocal = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); }, iso = v => v ? new Date(v).toISOString() : undefined;
  const val = id => ($('#f_' + id) ? $('#f_' + id).value : '').trim();
  const sel = (id, label, html, x) => '<div class="f"><label for="f_' + id + '">' + E(label) + '</label><select id="f_' + id + '" name="' + id + '" ' + (x || '') + '>' + html + '</select><div class="msg" aria-live="polite"></div></div>';
  const form = (title, body, label, onSave, after) => U.modal({ title, body, actions: [{ label: 'Cancelar' }, { label: label || 'Guardar', cls: 'pri', save: true, onClick: () => { try { const m = onSave(); U.toast(m || 'Guardado', 'ok'); if (after) setTimeout(after, 50); } catch (e) { U.toast(e.message, 'er', 7000); return false; } } }] });
  const SEL = '#avp,#bp,#dlpt,#dgpt,#dgrp,#dgsp,#dglp,#dp,#dlrp';
  // fixa o doente nas páginas reutilizadas: esconde cabeçalho e seletores de doente e põe o doente do processo
  function lock(host, pid) {
    const fix = () => { $$(SEL, host).forEach(s => { if (s.tagName === 'SELECT' && !s.dataset.pp) { s.dataset.pp = '1'; if ([].some.call(s.options, o => o.value === pid)) s.value = pid; } const f = s.closest('.f'); if (f) f.style.display = 'none'; }); };
    fix(); const mo = new MutationObserver(fix); mo.observe(host, { childList: true, subtree: true }); host._ppmo = mo;
  }
  const embed = (host, Page, state, api, method) => { const P = Object.create(Page); Object.assign(P, state); host.classList.add('pp-embed'); if (method) { P.h = host; P.api = api; P[method](host); } else P.render(host, api); lock(host, state.pid); return P; };
  const Page = {
    pid: null, tab: 'ficha', api: null, host: null, after: null,
    open(api, id, after) { this.api = api; this.pid = id; this.after = after; this.host = $('#main'); this.opened = null; this.draw(); },
    tabs(api) {
      const role = (api.user() || {}).role, L = this.limitado ? [] : [{ k: 'ficha', l: 'Processo' }];
      if (this.limitado) { if (api.can('pp.ver')) { L.push({ k: 'gaso', l: 'Gasometria' }); L.push({ k: 'exames', l: 'Exames' }); } if (api.can('dg.menu')) L.push({ k: 'dial', l: 'Diálise' }); return L; }
      if (api.can('pp.ver')) { L.push({ k: 'hc', l: 'História clínica' }); L.push({ k: 'ef', l: 'Exame físico' }); }
      if (api.can('rx.ver')) L.push({ k: 'terap', l: 'Terapêutica' }); if (api.can('pp.ver')) { L.push({ k: 'gaso', l: 'Gasometria' }); L.push({ k: 'exames', l: 'Exames' }); L.push({ k: 'bh', l: 'Balanço hídrico' }); }
      if (['enfermagem', 'medico', 'direcao', 'chefe_servico'].indexOf(role) >= 0) L.push({ k: 'scores', l: 'Scores' });
      if (api.can('clin.ver')) { L.push({ k: 'proc', l: 'Procedimentos' }); L.push({ k: 'adm', l: 'Administrações' }); }
      if (api.can('dg.menu') || api.can('dial.ver') || api.can('crrt.ver')) L.push({ k: 'dial', l: 'Diálise / CRRT' }); if (api.can('micro.ver')) L.push({ k: 'micro', l: 'Microbiota' });
      return L;
    },
    draw() {
      if (!this.opened) { this.opened = {}; this.opened[this.limitado ? 'gaso' : (this.tab || 'ficha')] = true; }
      const api = this.api, h = this.host; if (h._ppmo) { try { h._ppmo.disconnect(); } catch (e) { } h._ppmo = null; } $$('.pp-sb', h).forEach(x => { if (x._ppmo) { try { x._ppmo.disconnect(); } catch (e) { } x._ppmo = null; } }); h.classList.remove('pp-embed'); let f = null, p; try { f = api.cl.ficha(this.pid); p = f.paciente; } catch (e) { f = null; try { p = api.pp.ctx(this.pid).patient; } catch (e2) { h.innerHTML = '<p class="alertbar" role="alert">' + E(e.message) + '</p>'; return; } } this.f = f; this.limitado = !f; { const T = this.tabs(api); if (!T.length) { h.innerHTML = '<p class="alertbar" role="alert">Sem permissão para ver este processo.</p>'; return; } if (!T.some(t => t.k === this.tab)) this.tab = T[0].k; }
      h.innerHTML = '<div class="crumbs"><button type="button" class="btn" id="ppback">' + U.icon('left') + ' Voltar à lista</button>' + (this.limitado ? '' : '<button type="button" class="btn" id="ppprint">Imprimir processo completo</button>') + '</div><div class="pp-head"><div><h1>' + E(p.name) + '</h1><div class="mut">Processo <b>' + E(p.process) + '</b> · ' + (p.status === 'internado' ? 'cama ' + E(p.bed || '—') + ' · ' + E(p.service || '') : 'sem internamento activo') + ' · ' + E(p.ageLabel || '') + (p.weight ? ' · ' + E(String(p.weight).replace('.', ',')) + ' kg' : ' · peso não registado') + '</div></div><div>' + (p.status === 'internado' ? badge('internado', 'b-ok') : badge(p.status || '—', 'b-in')) + '</div></div>' +
        '<div class="ptabs" role="group" aria-label="Processo do paciente: abrir ou minimizar secções">' + this.tabs(api).map(t => '<button type="button" class="ctb" data-t="' + t.k + '" aria-expanded="' + !!this.opened[t.k] + '" aria-selected="' + !!this.opened[t.k] + '">' + E(t.l) + '</button>').join('') + '<button type="button" class="ctb ctb-all" id="ppcol" title="Minimizar todas as secções">Minimizar todas</button></div><div id="ppb" class="pp-body"></div>';
      PPX.api = api; if ($('#ppprint', h)) $('#ppprint', h).onclick = () => { try { PPX.printProcesso(api, this.pid, p); } catch (e) { U.toast(e.message, 'er', 6000); } };
      $('#ppback', h).onclick = () => { if (this.after) this.after(); else go('pacientes'); };
      const wrap = $('#ppb', h), titles = {}; this.tabs(api).forEach(t => titles[t.k] = t.l);
      const sync = k => { const sec = $('[data-sec="' + k + '"]', wrap), on = !!this.opened[k], btn = $('.ctb[data-t="' + k + '"]', h); if (btn) { btn.setAttribute('aria-expanded', on); btn.setAttribute('aria-selected', on); } if (!sec) return; sec.classList.toggle('min', !on); $('.pp-sh', sec).setAttribute('aria-expanded', on); $('.pp-sb', sec).hidden = !on; };
      const fill = k => { const sb = $('[data-sec="' + k + '"] .pp-sb', wrap); if (sb.dataset.ok) return; sb.dataset.ok = '1'; try { this['t_' + k](sb, api, p); } catch (e) { sb.innerHTML = '<p class="alertbar" role="alert">' + E(e.message) + '</p>'; } };
      const toggle = k => { this.opened[k] = !this.opened[k]; if (this.opened[k]) { this.tab = k; fill(k); } sync(k); };
      this.tabs(api).forEach(t => { const sec = document.createElement('section'); sec.className = 'pp-sec'; sec.dataset.sec = t.k; sec.innerHTML = '<button type="button" class="pp-sh" aria-expanded="true"><span>' + E(t.l) + '</span><span class="pp-chev" aria-hidden="true"></span></button><div class="pp-sb"></div>'; wrap.appendChild(sec); $('.pp-sh', sec).onclick = () => toggle(t.k); });
      $$('.ctb[data-t]', h).forEach(bt => bt.onclick = () => toggle(bt.dataset.t));
      $('#ppcol', h).onclick = () => { Object.keys(this.opened).forEach(k => { this.opened[k] = false; }); this.tabs(api).forEach(t => sync(t.k)); };
      this.tabs(api).forEach(t => { if (this.opened[t.k]) fill(t.k); sync(t.k); });
    },
    refresh() { this.draw(); },
    // ---------- Processo (ficha)
    t_ficha(b, api, p) {
      const f = this.f, w = api.can('pac.w'), tab = (h, rows, empty) => '<section class="card"><h2>' + h + '</h2>' + (rows.length ? '<div class="tw"><table><tbody>' + rows.join('') + '</tbody></table></div>' : '<p class="mut">' + empty + '</p>') + '</section>';
      let nts = []; try { nts = api.cl.notas({ patientId: this.pid }).filter(n => n.status !== 'anulada'); } catch (e) { }
      const C = ClinUI.Pacientes, again = () => this.refresh();
      b.innerHTML = '<div class="bar">' + (w ? '<button type="button" class="btn" id="pe">Editar</button>' + (p.status === 'internado' ? '<button type="button" class="btn" id="pt">Transferir cama</button><button type="button" class="btn" id="pa">Dar alta</button>' : '<button type="button" class="btn" id="pm">Admitir</button>') : '') + '<button type="button" class="btn" id="pn">Notas clínicas (' + nts.length + ')</button></div>' +
        '<div class="grid g2">' + tab('Identificação', f.campos.map(c => '<tr><th scope="row">' + E(c[0]) + '</th><td>' + E(c[1]) + '</td></tr>'), 'Sem dados') + tab('Internamentos', f.internamentos.map(i => '<tr><td>' + dt(i.adm) + '</td><td>' + E(i.bed || '—') + ' · ' + E(i.service || '') + '</td><td>' + (i.dis ? 'alta ' + dt(i.dis) + ' (' + E(i.desfecho || '') + ')' : badge('em curso', 'b-ok')) + '</td></tr>'), 'Sem internamentos') + '</div>' +
        tab('Últimos sinais vitais (histórico importado do v5)', f.vitais.map(v => '<tr><th scope="row">' + E(v.nome) + '</th><td>' + E(v.valor) + ' ' + E(v.unidade) + '</td><td class="mut">' + dt(v.em) + '</td></tr>'), 'Sem sinais vitais importados; registe-os no separador Scores') + tab('Dispositivos', f.dispositivos.map(e => '<tr><td>' + E(e.tipo) + ' ' + E(e.local) + '</td><td>' + dt(e.inserido) + '</td><td>' + E(e.estado) + '</td></tr>'), 'Sem dispositivos');
      const on = (id, fn) => { if ($('#' + id, b)) $('#' + id, b).onclick = fn; };
      on('pe', () => C.editar(api, p, again)); on('pt', () => C.transferir(api, p, again)); on('pa', () => C.alta(api, p, again)); on('pm', () => C.admitir(api, p, again)); on('pn', () => C.notas(api, p, again));
    },
    t_hc(b, api, p) { PPX.tabVersionada(b, api, this.pid, p, 'hc'); },
    t_ef(b, api, p) { PPX.tabVersionada(b, api, this.pid, p, 'ef'); },
    t_exames(b, api, p) { PPX.tabExames(b, api, this.pid, p); },
    t_bh(b, api, p) { PPX.tabBH(b, api, this.pid, p); },
    t_terap(b, api) { V5Rx.Page.render(b, api, this.pid); },
    t_gaso(b, api) { V5Gaso.Page.render(b, api, this.pid); },
    t_scores(b, api, p) {
      if (p.status !== 'internado') { b.innerHTML = '<p class="rxpend">Os scores e observações são registados para doentes internados.</p>'; return; }
      b.innerHTML = '<div id="curb"></div><div id="avh"></div>'; PPX.curbCard($('#curb', b), api, this.pid, p); embed($('#avh', b), PageAval, { pid: this.pid, tab: 'painel' }, api);
    },
    // ---------- Procedimentos
    t_proc(b, api, p) {
      const f = this.f, w = api.can('act.w') && p.status === 'internado', dw = api.can('dev.w') && p.status === 'internado', again = () => this.refresh();
      const dis = f.dispositivos, ev = f.eventos;
      b.innerHTML = '<div class="bar">' + (w ? '<button type="button" class="btn pri" id="pr">' + U.icon('plus') + ' Registar procedimento</button><button type="button" class="btn" id="pd">Sessão de diálise</button>' : '') + (dw ? '<button type="button" class="btn" id="pv">Registar dispositivo</button>' : '') + '</div>' +
        '<section class="card"><h2>Dispositivos invasivos activos</h2><div id="pdv"></div></section><section class="card"><h2>Histórico de procedimentos e diálise</h2><div id="phs"></div></section>';
      U.table($('#pdv', b), { id: 'ppd', rows: () => dis, empty: 'Sem dispositivos registados', onRow: x => { if (x.estado !== 'activo' || !dw) return; U.confirm('Remover dispositivo', 'Registar a remoção de ' + x.tipo + ' ' + x.local + '?', 'Remover').then(ok => { if (ok) try { api.cl.remDisp(x.id); U.toast('Remoção registada', 'ok'); again(); } catch (e) { U.toast(e.message, 'er', 6000); } }); }, cols: [{ k: 'tipo', label: 'Tipo' }, { k: 'local', label: 'Local' }, { k: 'inserido', label: 'Inserido', fmt: x => dt(x.inserido) }, { k: 'estado', label: 'Estado', fmt: x => x.estado === 'activo' ? badge('activo', 'b-ok') : badge(x.estado, 'b-in'), text: x => x.estado }] });
      U.table($('#phs', b), { id: 'pph', rows: () => ev, empty: 'Sem procedimentos registados', onRow: x => { const a = { id: x.id, label: x.nome, patient: p.name, at: x.at, by: x.por, status: x.estado, service: p.service }; ClinUI.Atendimento.detalhe(api, a, again); }, cols: [{ k: 'at', label: 'Data / hora', fmt: x => dt(x.at) }, { k: 'nome', label: 'Procedimento' }, { k: 'tipo', label: 'Tipo' }, { k: 'por', label: 'Executante', fmt: x => E(x.por || '—') }, { k: 'estado', label: 'Estado', fmt: x => x.estado === 'anulado' ? badge('anulado', 'b-er') : badge(x.estado || 'válido', 'b-ok'), text: x => x.estado }] });
      const reg = dialise => { let tp = []; try { tp = api.cl.tipos().filter(x => dialise ? x.kind === 'dialise' : x.kind !== 'dialise'); } catch (e) { U.toast(e.message, 'er', 6000); return; } if (!tp.length) { U.toast('Não há tipos de acto deste género configurados', 'am', 5000); return; }
        form(dialise ? 'Sessão de diálise · ' + p.name : 'Registar procedimento · ' + p.name, sel('rt', dialise ? 'Sessão' : 'Procedimento', tp.map(x => '<option value="' + E(x.code) + '">' + E(x.label) + '</option>').join('')) + U.field('rd', 'Duração (min)' + (dialise ? ' — obrigatória' : ''), 'number', 'min="1" max="1440"' + (dialise ? ' required' : '')) + U.field('rh', 'Data e hora', 'datetime-local', 'value="' + nowLocal() + '"') + U.field('rn', 'Notas (opcional)', 'text', 'maxlength="300"'), 'Registar', () => { api.cl.registar({ patientId: this.pid, code: val('rt'), durationMin: val('rd') || undefined, at: iso(val('rh')), notes: val('rn') || undefined }); return 'Registado'; }, again); };
      if ($('#pr', b)) $('#pr', b).onclick = () => reg(false); if ($('#pd', b)) $('#pd', b).onclick = () => reg(true);
      if ($('#pv', b)) $('#pv', b).onclick = () => form('Registar dispositivo · ' + p.name, U.field('dt', 'Tipo (ex.: CVC, SNG, sonda vesical, TOT)', 'text', 'required maxlength="80"') + U.field('dl', 'Local', 'text', 'maxlength="80"') + U.field('dh', 'Data e hora', 'datetime-local', 'value="' + nowLocal() + '"'), 'Registar', () => { api.cl.addDisp({ patientId: this.pid, type: val('dt'), site: val('dl') || undefined, at: iso(val('dh')) }); return 'Dispositivo registado'; }, again);
    },
    // ---------- Administrações
    t_adm(b, api, p) {
      const f = this.f, aw = api.can('adm.w') && p.status === 'internado', again = () => this.refresh();
      b.innerHTML = '<div class="bar">' + (aw ? '<button type="button" class="btn pri" id="aa">' + U.icon('plus') + ' Administrar</button>' : '') + '</div><section class="card"><h2>Medicação administrada</h2><div id="aht"></div></section>';
      U.table($('#aht', b), { id: 'pad', rows: () => f.administracoes, empty: 'Sem administrações', onRow: a => { if (!aw || a.anulada) return; form('Anular administração', '<p>' + E(a.med) + '</p><p class="mut">O stock é devolvido e o registo fica na auditoria.</p>' + U.field('vm', 'Motivo (obrigatório)', 'text', 'required maxlength="300"'), 'Anular', () => { api.cl.anularAdm(a.id, val('vm')); return 'Administração anulada'; }, again); }, cols: [{ k: 'at', label: 'Data / hora', fmt: x => dt(x.at) }, { k: 'med', label: 'Medicamento' }, { k: 'dose', label: 'Dose' }, { k: 'via', label: 'Via' }, { k: 'por', label: 'Por', fmt: x => E(x.por || '—') }, { k: 'anulada', label: 'Estado', fmt: x => x.anulada ? badge('anulada', 'b-er') : badge('válida', 'b-ok'), text: x => x.anulada ? 'anulada' : 'válida' }] });
      if ($('#aa', b)) $('#aa', b).onclick = () => { let ms = []; try { ms = api.cl.farmacia().meds.filter(m => m.activo && m.qty > 0 && !m.expirado); } catch (e) { U.toast(e.message, 'er', 6000); return; } if (!ms.length) { U.toast('Não há medicamentos com stock válido', 'am', 5000); return; }
        form('Administrar · ' + p.name, sel('am', 'Medicamento', ms.map(m => '<option value="' + E(m.id) + '">' + E(m.nome + ' (' + m.qty + ')') + '</option>').join('')) + U.field('ad', 'Dose', 'text', 'required maxlength="60"') + U.field('av', 'Via (EV, IM, VO…)', 'text', 'maxlength="20"') + U.field('aq', 'Unidades gastas do stock', 'number', 'min="0.01" step="0.01" value="1"') + U.field('ah', 'Data e hora', 'datetime-local', 'value="' + nowLocal() + '"'), 'Registar administração', () => { api.cl.administrar({ patientId: this.pid, medId: val('am'), dose: val('ad'), route: val('av') || undefined, qtyUsed: val('aq') || 1, at: iso(val('ah')) }); return 'Administração registada e stock actualizado'; }, again); };
    },
    // ---------- Diálise / CRRT: uma só aba (prescrição guiada, calculadora, sessões CRRT)
    dsub: 'guiada',
    t_dial(b, api, p) {
      const O = []; if (api.can('dg.menu')) O.push(['guiada', 'Prescrição guiada']); if (api.can('dial.ver')) O.push(['calc', 'Calculadora dialítica']); if (api.can('crrt.ver')) O.push(['crrt', 'Sessões CRRT']);
      if (!O.some(x => x[0] === this.dsub)) this.dsub = O[0][0];
      b.innerHTML = (O.length > 1 ? '<div class="rxchips" role="group" aria-label="Diálise e CRRT">' + O.map(x => '<button type="button" class="rxchip" data-s="' + x[0] + '" aria-pressed="' + (this.dsub === x[0]) + '">' + x[1] + '</button>').join('') + '</div>' : '') + '<div id="dsb"></div>';
      $$('.rxchip', b).forEach(x => x.onclick = () => { this.dsub = x.dataset.s; this.t_dial(b, api, p); });
      const h = $('#dsb', b); if (this.dsub === 'guiada') embed(h, DGUI.Page, { pid: this.pid, lpid: this.pid, spid: this.pid }, api); else if (this.dsub === 'calc') embed(h, DialUI.Page, { pid: this.pid }, api); else this.t_crrt(h, api, p || (this.f && this.f.paciente));
    },
    // sessões CRRT do doente
    t_crrt(b, api, p) {
      const w = api.can('crrt.w') && p.status === 'internado', again = () => this.refresh(); let rows = []; try { rows = api.crrt.sessoes({ patientId: this.pid }); } catch (e) { b.innerHTML = '<p class="alertbar" role="alert">' + E(e.message) + '</p>'; return; }
      b.innerHTML = (w ? '<div class="bar"><button type="button" class="btn pri" id="cn">' + U.icon('plus') + ' Nova sessão CRRT</button></div>' : '') + '<section class="card"><h2>Sessões CRRT do doente</h2><div id="cst"></div></section>';
      U.table($('#cst', b), { id: 'pcr', rows: () => rows, empty: 'Este doente não tem sessões CRRT.', onRow: s => CrrtUI.Page.detalhe(api, s.id, again), cols: [{ k: 'machine', label: 'Máquina' }, { k: 'therapy', label: 'Terapia' }, { k: 'start', label: 'Início', fmt: s => dt(s.start) }, { k: 'status', label: 'Estado', fmt: s => (s.status === 'anulada' ? badge('anulada', 'b-er') : s.em_curso ? badge('em curso', 'b-ok') : badge('terminada', 'b-in')) + (s.em_curso && s.alertaPTM ? ' ' + badge('Verificar filtro', 'b-er') : ''), text: s => s.status === 'anulada' ? 'anulada' : s.em_curso ? 'em curso' : 'terminada' }] });
      if ($('#cn', b)) $('#cn', b).onclick = () => { CrrtUI.Page.nova(api, again); const s = $('#f_cp'); if (s) { s.value = this.pid; s.disabled = true; } };
    },
    // ---------- Microbiota (histórico do doente)
    t_micro(b, api) { const P = Object.create(MicroUI.Page); P.h = b; P.api = api; P.pid = this.pid; P.cid = null; P.draw = function () { if (this.cid) return this.cultura(); this.doentes(b); }; b.classList.add('pp-embed'); P.draw(); lock(b, this.pid); }
  };
  // substitui a ficha em janela pelo processo do paciente (a ficha antiga mantém-se no código)
  const go = k => { try { document.querySelector('.mi[data-k="' + k + '"]').click(); } catch (e) { } };
  try { ClinUI.Pacientes.fichaModal = ClinUI.Pacientes.ficha; ClinUI.Pacientes.ficha = function (api, id, after) { Page.open(api, id, after); }; } catch (e) { }
  const reset = () => { Page.pid = null; Page.tab = 'ficha'; Page.dsub = 'guiada'; Page.f = null; };
  try { window.addEventListener('ceidose:logout', reset); window.addEventListener('ceidose:auth-lost', reset); } catch (e) { }
  return { Page };
})();
