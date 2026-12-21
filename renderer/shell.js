'use strict';
// Casca da aplicação: menu lateral, barra superior, navegação, atalhos, sessão.
const Shell = (() => {
  const U = UI, api = DemoApi;
  const MENU = [
    { sec: 'Principal' },
    { k: 'dashboard', ic: 'home', label: 'Dashboard' },
    { k: 'pacientes', ic: 'users', label: 'Pacientes', group: 'Pacientes', msg: 'Ficha clínica, scores, terapêutica e gasometria do CÉIDOSE v5.', note: 'Nesta demonstração a tela existente ainda não está incorporada: será ligada ao núcleo v5 por uma camada de adaptação, sem alterar o seu código.' },
    { k: 'atendimento', ic: 'activity', label: 'Atendimento', group: 'Atendimento', msg: 'Registo de atendimentos e procedimentos.', note: 'Será ligado aos Procedimentos do v5 (adaptador).' },
    { sec: 'Clínico' },
    { k: 'avaliacao', ic: 'activity', label: 'Avaliação clínica', roles: ['enfermagem', 'medico', 'direcao', 'chefe_servico'] },
    { k: 'laboratorio', ic: 'flask', label: 'Laboratório / EDAN i15', badge: true },
    { k: 'internamento', ic: 'bed', label: 'Internamento', group: 'Internamento', msg: 'Dispositivos, diálise e transferências.', note: 'Será ligado ao v5 (adaptador).' },
    { k: 'farmacia', ic: 'pill', label: 'Farmácia', group: 'Farmácia', msg: 'Medicamentos, stock e administrações.', note: 'Será ligado ao v5 (adaptador).' },
    { sec: 'Gestão' },
    { k: 'financeiro', ic: 'coin', label: 'Financeiro', group: 'Financeiro', msg: 'Tabela de preços, lançamentos e contas de doentes.', note: 'Por construir: Tarefa 2.', roles: ['direcao', 'farmaceutico', 'faturacao'] },
    { k: 'desempenho', ic: 'trend', label: 'Desempenho', group: 'Desempenho', msg: 'KPIs por profissional, sem nomes de doentes.', note: 'Por construir: Tarefa 1.', roles: ['direcao', 'chefe_servico', 'laboratorio', 'enfermagem', 'medico'] },
    { k: 'relatorios', ic: 'file', label: 'Relatórios', group: 'Relatórios', msg: 'Relatórios agregados e exportações.', note: 'Será ligado aos Relatórios do v5 (adaptador).' },
    { k: 'config', ic: 'sliders', label: 'Configurações', group: 'Configurações', msg: 'Utilizadores, perfis e sistema.', note: 'A configuração do gasómetro está em Laboratório > Configuração.' },
  ];
  let cur = 'dashboard';
  const $ = U.$;
  function menu() {
    const u = api.user(); let pend = '';
    const items = MENU.filter(m => m.sec || !m.roles || m.roles.includes(u.role));
    $('#menu').innerHTML = items.map((m, i) => {
      if (m.sec) { const nx = items[i + 1]; return nx && !nx.sec ? '<div class="mg" aria-hidden="true">' + m.sec + '</div>' : ''; }
      const n = m.badge ? api.gas.pending().length + api.dashboard().criticos : 0;
      return '<button class="mi" data-k="' + m.k + '"' + (m.k === cur ? ' aria-current="page"' : '') + ' title="' + U.esc(m.label) + '">' + U.icon(m.ic) + '<span class="tx">' + U.esc(m.label) + '</span>' + (n ? '<span class="badge b-er bd">' + n + '</span>' : '') + '</button>';
    }).join('');
    U.$$('.mi').forEach(b => b.onclick = () => { $('#app').classList.remove('open'); go(b.dataset.k); });
  }
  function go(k) {
    cur = k; menu(); const host = $('#main'); host.scrollTop = 0;
    if (k === 'dashboard') PageDashboard.render(host, api);
    else if (k === 'laboratorio') { if (!api.can('gas.view')) { PagePlaceholder.render(host, api, k, { group: 'Laboratório', label: 'Laboratório / EDAN i15', msg: 'O seu perfil não tem acesso a este módulo.' }); return; } PageGas.render(host, api); }
    else if (k === 'avaliacao') PageAval.render(host, api);
    else if (k === 'financeiro') PageFin.render(host, api);
    else if (k === 'desempenho') PagePerf.render(host, api);
    else PagePlaceholder.render(host, api, k, MENU.find(m => m.k === k));
    U.$$('[data-go]', host).forEach(b => b.onclick = () => go(b.dataset.go));
  }
  function top() {
    const u = api.user(), online = api.online();
    $('#user').innerHTML = '<b>' + U.esc(u.name) + '</b><small>' + U.esc(u.label) + '</small>'; $('#av').textContent = U.initials(u.name);
    const s = $('#netp'); s.className = 'pill ' + (online ? 'on' : 'off'); s.textContent = online ? 'Online' : 'Offline · a guardar localmente';
    s.title = 'Clique para simular ligação/perda de Internet (demonstração)';
  }
  const notes = [];
  function bell() { $('#nn').textContent = notes.length; $('#nn').style.display = notes.length ? 'grid' : 'none'; }
  function start(userId) {
    api.login(userId); $('#login').style.display = 'none'; $('#app').style.display = 'grid';
    notes.length = 0; top(); bell(); go('dashboard');
  }
  function init() {
    // login
    $('#login .list').innerHTML = api.USERS.map(u => '<button class="l btn" style="justify-content:flex-start;margin-bottom:8px;width:100%" data-u="' + u.id + '"><b>' + U.esc(u.label) + '</b> <span class="mut">' + U.esc(u.name) + '</span></button>').join('');
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    U.$$('#login [data-u]').forEach(b => b.onclick = () => { const p = $('#lgpar'); if (reduce) { start(b.dataset.u); return; } p.classList.add('zoom'); setTimeout(() => { start(b.dataset.u); p.classList.remove('zoom'); }, 460); });
    // parallax leve (só com rato)
    if (!reduce && window.matchMedia && matchMedia('(pointer: fine)').matches) {
      const p = $('#lgpar'); let tx = 0, ty = 0, x = 0, y = 0, run = false;
      const tick = () => { x += (tx - x) * .08; y += (ty - y) * .08; p.style.transform = 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0)'; if (Math.abs(tx - x) > .05 || Math.abs(ty - y) > .05) requestAnimationFrame(tick); else run = false; };
      $('#login').addEventListener('mousemove', e => { tx = (e.clientX / innerWidth - .5) * 20; ty = (e.clientY / innerHeight - .5) * 12; if (!run) { run = true; requestAnimationFrame(tick); } });
    }
    setTimeout(() => { const sp = $('#splash'); sp.classList.add('off'); setTimeout(() => sp.remove(), 600); }, 1600);
    $('#mb').innerHTML = U.icon('menu'); $('#mb').onclick = () => $('#app').classList.toggle('open'); $('#scrim').onclick = () => $('#app').classList.remove('open');
    $('#out2').innerHTML = U.icon('out') + '<span class="tx">Sair</span>';
    $('#tg').onclick = () => $('#app').classList.toggle('min');
    $('#tg').innerHTML = U.icon('menu') + '<span class="tx">Recolher menu</span>'; $('#gsearch .ic').outerHTML = U.icon('search'); $('#bell').insertAdjacentHTML('afterbegin', U.icon('bell')); $('#out').innerHTML = U.icon('out') + ' Sair';
    const sair = async () => { if (await U.confirm('Sair', 'Terminar a sessão?', 'Sair')) { api.logout(); $('#app').classList.remove('open'); $('#app').style.display = 'none'; $('#login').style.display = 'flex'; } };
    $('#out').onclick = sair; $('#out2').onclick = sair;
    $('#netp').onclick = () => { api.setOnline(!api.online()); top(); U.toast(api.online() ? 'Ligação restabelecida: a sincronizar…' : 'Sem Internet: tudo continua a ser guardado localmente', api.online() ? 'ok' : 'pe'); };
    $('#bell').onclick = () => { const n = $('#notif'); n.hidden = !n.hidden; n.innerHTML = notes.length ? notes.map(x => '<div>' + U.esc(x) + '</div>').join('') : '<div class="mut">Sem notificações</div>'; };
    const gs = $('#gs'), gr = $('#gres');
    gs.oninput = () => { const q = gs.value.trim(); if (q.length < 2) { gr.hidden = true; return; } const r = api.searchPatients(q); gr.hidden = false; gr.innerHTML = r.length ? r.map(p => '<button data-p="' + p.id + '">' + U.esc(p.name) + ' <span class="mut">· ' + U.esc(p.bed) + ' · ' + U.esc(p.dx) + '</span></button>').join('') : '<div class="empty">Sem resultados</div>'; U.$$('#gres [data-p]').forEach(b => b.onclick = () => { gr.hidden = true; gs.value = ''; go('pacientes'); U.toast('Abrir ficha: ' + b.textContent.trim().split(' ·')[0] + ' (ligação ao v5 por adaptador)', 'in'); }); };
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') { if (U.closeTop()) return; $('#notif').hidden = true; $('#gres').hidden = true; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); const b = $('#mod.on [data-save]') || $('#main [data-save]:not([disabled])'); if (b) b.click(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') { e.preventDefault(); const b = $('#main [data-new]:not([disabled])'); if (b) b.click(); }
    });
    api.on('critical', r => { notes.unshift('Resultado CRÍTICO de gasometria (amostra ' + r.sample_id + ')'); bell(); U.toast('ALERTA: resultado crítico de gasometria', 'er', 7000); beep(); menu(); });
    api.on('result', () => { menu(); if (cur === 'dashboard') go('dashboard'); });
    api.on('device', () => { if (cur === 'laboratorio' && !$('#mod.on')) PageGas.render($('#main'), api); });
    api.on('comm-fail', () => { notes.unshift('Falha de comunicação com o EDAN i15'); bell(); U.toast('Falha de comunicação com o gasómetro', 'er', 6000); });
  }
  function beep() { try { const c = new (window.AudioContext || window.webkitAudioContext)(), o = c.createOscillator(); o.frequency.value = 880; o.connect(c.destination); o.start(); setTimeout(() => { o.stop(); c.close(); }, 250); } catch (e) { } }
  return { init, go };
})();
document.addEventListener('DOMContentLoaded', Shell.init);
