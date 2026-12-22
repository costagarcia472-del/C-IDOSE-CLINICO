'use strict';
const PageGas = {
  tab: 'resultados',
  render(host, api) {
    const U = UI, g = api.gas, can = api.can;
    const dev = g.device();
    const pend = g.pending().length;
    const dis = p => can(p) ? '' : ' disabled title="O seu perfil não tem permissão"';
    host.innerHTML = U.pageHeader(['Início', 'Laboratório / EDAN i15', 'Gasometria'], 'Laboratório / Gasometria',
      '<button class="btn" data-manual' + dis('gas.manual') + '>' + U.icon('edit') + ' Resultado manual</button><button class="btn pri" data-new' + dis('gas.order') + '>' + U.icon('plus') + ' Pedir gasometria</button>') +
      '<div class="card sem" style="margin-bottom:14px" role="status" aria-live="polite"><div class="semaf ' + dev.level + '" aria-hidden="true"></div><div style="flex:1;min-width:180px"><b>Equipamento EDAN i15: ' + ({ verde: 'verde', amarelo: 'amarelo', vermelho: 'vermelho' }[dev.level]) + '</b><div>' + U.esc(dev.message) + '</div></div>' +
      '<div class="bar" style="margin:0"><button class="btn" data-cmd="TEST"' + dis('gas.cmd') + '>Testar Conexão</button><button class="btn" data-cmd="STATUS"' + dis('gas.cmd') + '>Pedir Status</button><button class="btn" data-cmd="PING"' + dis('gas.cmd') + '>Ping</button><button class="btn" data-cmd="QC"' + dis('gas.cmd') + '>Controlo de Qualidade</button><button class="btn" data-cmd="CALIB"' + dis('gas.cmd') + '>Calibração</button></div></div>' +
      '<div class="tabs" role="tablist">' + [['resultados', 'Resultados'], ['vinculacao', 'Pendentes de Vinculação'], ['pedidos', 'Pedidos'], ['log', 'Log de Comunicação'], ['config', 'Configuração']].concat(api.real ? [] : [['simulador', 'Simulador EDAN i15']]).map(t =>
        '<button class="tab" role="tab" data-tab="' + t[0] + '" aria-selected="' + (this.tab === t[0]) + '">' + t[1] + (t[0] === 'vinculacao' && pend ? ' <span class="badge b-pe">' + pend + '</span>' : '') + '</button>').join('') + '</div><div id="gbody"></div>';
    const re = () => this.render(host, api);
    U.$$('.tab', host).forEach(b => b.onclick = () => { this.tab = b.dataset.tab; re(); });
    U.$$('[data-cmd]', host).forEach(b => b.onclick = async () => {
      const c = b.dataset.cmd; b.disabled = true;
      try {
        if (c === 'TEST') { const r = await g.testConnection(); U.toast(r.message, r.ok ? 'ok' : 'er'); }
        else { const r = await g.command(c); U.toast(r.ok ? 'Comando ' + c + ' confirmado pelo equipamento' + (r.attempts > 1 ? ' (tentativa ' + r.attempts + ')' : '') : r.error, r.ok ? 'ok' : 'er', 5000); }
      } catch (e) { U.toast(e.message, 'er'); }
      re();
    });
    U.$('[data-new]', host).onclick = () => this.orderDialog(api, re);
    U.$('[data-manual]', host).onclick = () => this.manualDialog(api, re);
    const body = U.$('#gbody', host); this['t_' + this.tab](body, api, re);
  },
  badge(c) { return c === 'critico' ? 'crit' : c === 'fora' ? 'fora' : ''; },
  statusB(r) { return r.status === 'validado' ? '<span class="badge b-ok">Validado</span>' : r.link_status !== 'vinculado' ? '<span class="badge b-pe">Por vincular</span>' : '<span class="badge b-in">Recebido</span>'; },
  t_resultados(host, api, re) {
    const U = UI; const pn = id => (api.PAT.find(p => p.id === id) || {}).name || '— (não vinculado)';
    host.innerHTML = '<div class="bar"><div class="f"><label for="fp">Doente</label><select id="fp"><option value="">Todos</option>' + api.PAT.map(p => '<option value="' + p.id + '">' + U.esc(p.name) + '</option>').join('') + '</select></div>' +
      '<div class="f"><label for="fs">Estado</label><select id="fs"><option value="">Todos</option><option value="recebido">Recebido</option><option value="validado">Validado</option></select></div>' +
      '<div class="f"><label for="fd">Data</label><input id="fd" type="date"></div></div><div id="tb"></div>';
    const rows = () => {
      const p = U.$('#fp', host).value, s = U.$('#fs', host).value, d = U.$('#fd', host).value;
      return api.gas.results({ patientId: p || undefined, status: s || undefined }).filter(r => !d || r.received_at.slice(0, 10) === d);
    };
    const t = U.table(U.$('#tb', host), { id: 'r', rows, empty: 'Sem resultados para estes filtros', cols: [
      { k: 'received_at', label: 'Recebido', fmt: r => U.fmtDT(r.received_at) },
      { k: 'patient_id', label: 'Doente', fmt: r => U.esc(pn(r.patient_id)), text: r => pn(r.patient_id), sort: r => pn(r.patient_id) },
      { k: 'sample_id', label: 'Amostra' },
      { k: 'pH', label: 'pH', fmt: r => r.params.pH ? '<span class="' + this.badge(r.params.pH.class) + '">' + U.esc(r.params.pH.value) + '</span>' : '—', sort: r => r.params.pH ? +r.params.pH.value : 0, text: r => r.params.pH ? r.params.pH.value : '' },
      { k: 'has_critical', label: 'Alerta', fmt: r => r.has_critical ? '<span class="badge b-er">CRÍTICO</span>' : '' },
      { k: 'source', label: 'Origem' },
      { k: 'status', label: 'Estado', fmt: r => this.statusB(r), text: r => r.status },
    ], onRow: r => this.detail(r, api, re) });
    ['#fp', '#fs', '#fd'].forEach(s => U.$(s, host).onchange = () => t.redraw());
  },
  detail(r, api, re) {
    const U = UI; const pn = (api.PAT.find(p => p.id === r.patient_id) || {}).name || 'Não vinculado';
    const keys = api.SAMPLE_KEYS.filter(k => r.params[k]);
    const rows = keys.map(k => { const p = r.params[k], rg = api.RANGES[k]; return '<tr><td>' + k + '</td><td class="' + this.badge(p.class) + '">' + U.esc(p.value) + (p.class === 'critico' ? ' ' + U.icon('alert') : '') + '</td><td>' + U.esc(p.unit) + '</td><td class="mut">' + rg[0] + ' – ' + rg[1] + '</td><td>' + (p.class === 'critico' ? 'Crítico' : p.class === 'fora' ? 'Fora do intervalo' : 'Normal') + '</td></tr>'; }).join('');
    const can = api.can;
    U.modal({
      title: 'Gasometria · ' + r.sample_id, body: '<p><b>Doente:</b> ' + U.esc(pn) + ' · <b>Origem:</b> ' + U.esc(r.source) + ' · ' + this.statusB(r) + (r.supersedes_uuid ? ' <span class="badge b-pe">Correcção</span>' : '') + '</p>' + (r.correction_reason ? '<p class="mut">Motivo da correcção: ' + U.esc(r.correction_reason) + '</p>' : '') +
        '<div class="tw"><table><thead><tr><th>Parâmetro</th><th>Valor</th><th>Unidade</th><th>Referência (a rever pelo laboratório)</th><th>Avaliação</th></tr></thead><tbody>' + rows + '</tbody></table></div>',
      actions: [{ label: 'Fechar' },
        { label: 'Corrigir (novo registo)', onClick: () => { setTimeout(() => this.correctDialog(r, api, re), 0); } },
        { label: 'Validar resultado', cls: 'pri', onClick: () => { if (!can('gas.validate')) { U.toast('O seu perfil não pode validar', 'er'); return false; } if (r.status === 'validado') { U.toast('Já está validado', 'in'); return false; } try { api.gas.validate(r.uuid); U.toast('Resultado validado', 'ok'); re(); } catch (e) { U.toast(e.message, 'er'); return false; } } }],
    });
  },
  correctDialog(r, api, re) {
    const U = UI; const k = ['pH', 'pCO2', 'pO2', 'HCO3', 'BE', 'K'];
    const m = U.modal({ title: 'Corrigir resultado (cria novo registo; o original é mantido)', body: '<form id="cf"><fieldset><legend>Valores a corrigir</legend><div class="frm">' + k.map(x => U.field(x, x, 'text', 'inputmode="decimal" value="' + U.esc(r.params[x] ? r.params[x].value : '') + '"')).join('') + '</div></fieldset>' + '<fieldset><legend>Justificação</legend>' + U.field('reason', 'Motivo da correcção (obrigatório)', 'text') + '</fieldset></form>',
      actions: [{ label: 'Cancelar' }, { label: 'Guardar correcção', cls: 'pri', save: true, onClick: () => {
        const f = U.$('#cf'); if (!U.validate(f, { reason: v => v ? '' : 'Indique o motivo da correcção' })) return false;
        const p = {}; k.forEach(x => { const v = f[x].value.trim(); if (v !== '' && (!r.params[x] || r.params[x].value !== v)) p[x] = v; });
        try { api.gas.correct(r.uuid, p, f.reason.value.trim()); U.toast('Correcção guardada', 'ok'); re(); } catch (e) { U.toast(e.message, 'er'); return false; } } }] });
  },
  t_vinculacao(host, api, re) {
    const U = UI;
    U.table(host, { id: 'v', rows: () => api.gas.pending(), empty: 'Nenhum resultado à espera de vinculação', cols: [
      { k: 'received_at', label: 'Recebido', fmt: r => U.fmtDT(r.received_at) }, { k: 'sample_id', label: 'Amostra' },
      { k: 'patient_name_raw', label: 'Nome enviado pelo equipamento', fmt: r => U.esc(r.patient_name_raw || '—') },
      { k: 'x', label: 'Acção', fmt: r => '<button class="btn" data-l="' + r.uuid + '">Vincular a doente</button>' }] });
    U.$$('[data-l]', host).forEach(b => b.onclick = e => { e.stopPropagation(); const id = b.dataset.l;
      U.modal({ title: 'Vincular resultado a um doente', body: '<form id="lf">' + U.selectF('pid', 'Doente', [['', 'Escolha…']].concat(api.PAT.map(p => [p.id, p.name + ' (' + p.bed + ')']))) + '</form>', actions: [{ label: 'Cancelar' }, { label: 'Vincular', cls: 'pri', save: true, onClick: () => { const f = U.$('#lf'); if (!U.validate(f, { pid: v => v ? '' : 'Escolha um doente' })) return false; try { api.gas.link(id, f.pid.value); U.toast('Resultado vinculado', 'ok'); re(); } catch (er) { U.toast(er.message, 'er'); return false; } } }] }); });
  },
  t_pedidos(host, api, re) {
    const U = UI; const bm = { pendente: 'b-pe', enviado: 'b-in', concluido: 'b-ok', cancelado: '', 'falha-comunicacao': 'b-er' };
    const nm = { pendente: 'Pendente (em fila)', enviado: 'Enviado ao equipamento', concluido: 'Concluído', cancelado: 'Cancelado', 'falha-comunicacao': 'Falha de comunicação' };
    U.table(host, { id: 'o', rows: () => api.gas.orders(), empty: 'Sem pedidos', cols: [
      { k: 'requested_at', label: 'Pedido', fmt: r => U.fmtDT(r.requested_at) }, { k: 'sample_id', label: 'Amostra' }, { k: 'patient_name', label: 'Doente' }, { k: 'requested_by', label: 'Requisitante' },
      { k: 'status', label: 'Estado', fmt: r => '<span class="badge ' + bm[r.status] + '">' + nm[r.status] + '</span>', text: r => nm[r.status] },
      { k: 'x', label: '', fmt: r => (r.status === 'pendente' || r.status === 'enviado' || r.status === 'falha-comunicacao') && api.can('gas.order') ? '<button class="btn peri" data-c="' + r.uuid + '">Cancelar</button>' : '' }] });
    U.$$('[data-c]', host).forEach(b => b.onclick = async () => { if (await U.confirm('Cancelar pedido', 'Cancelar este pedido de gasometria? O equipamento será informado.', 'Cancelar pedido', true)) { await api.gas.cancelOrder(b.dataset.c); U.toast('Pedido cancelado', 'ok'); re(); } });
  },
  t_log(host, api) {
    const U = UI;
    U.table(host, { id: 'l', rows: () => api.gas.log(), empty: 'Sem comunicação registada', cols: [
      { k: 'ts', label: 'Data / hora', fmt: r => U.fmtDT(r.ts) }, { k: 'direction', label: 'Sentido', fmt: r => r.direction === 'out' ? 'CEIDOSE para i15' : 'i15 para CEIDOSE' }, { k: 'command', label: 'Comando' },
      { k: 'attempts', label: 'Tentativas' }, { k: 'ok', label: 'Resultado', fmt: r => r.ok ? '<span class="badge b-ok">Sucesso</span>' : '<span class="badge b-er">Falha</span>', text: r => r.ok ? 'Sucesso' : 'Falha' },
      { k: 'error', label: 'Erro', fmt: r => UI.esc(r.error || '') }, { k: 'user_id', label: 'Utilizador' }] });
  },
  t_config(host, api) {
    const U = UI, c = api.gas.config(), ok = api.can('gas.config'), d = ok ? '' : ' disabled';
    host.innerHTML = '<div class="card"><h2>Ligação ao EDAN i15</h2>' + (ok ? '' : '<p class="mut">Só Direcção e Laboratório podem alterar a configuração.</p>') + '<form id="cfg"><fieldset><legend>Ligação</legend><div class="frm">' +
      U.selectF('transport', 'Tipo de ligação', api.real ? [['tcp', 'TCP/IP (rede)']] : [['tcp', 'TCP/IP (rede)'], ['serial', 'Porta série (RS-232)']], c.transport) + U.field('host', 'Endereço IP do equipamento', 'text', 'value="' + U.esc(c.host) + '"' + d) + U.field('port', 'Porta', 'text', 'inputmode="numeric" value="' + c.port + '"' + d) +
      U.selectF('protocol', 'Protocolo', [['hl7', 'HL7 v2 (ORU/ORM)'], ['astm', 'ASTM / LIS']], c.protocol) + U.field('poll', 'Intervalo de leitura do estado (ms)', 'text', 'inputmode="numeric" value="' + c.pollStatusMs + '"' + d) + '</div></fieldset>' +
      '<p class="mut">Atenção: o protocolo e os comandos têm de ser confirmados com o manual de interface do i15 antes de uso real.</p><button class="btn pri" type="button" id="sv" data-save' + d + '>Guardar configuração</button></form></div>';
    U.$('#sv', host).onclick = () => { const f = U.$('#cfg'); if (!U.validate(f, { host: v => /^[\w.\-:]+$/.test(v) ? '' : 'Endereço inválido', port: v => (+v >= 1 && +v <= 65535) ? '' : 'Porta entre 1 e 65535', poll: v => (+v >= 2000) ? '' : 'Mínimo 2000 ms' })) { U.toast('Corrija os campos assinalados', 'er'); return; } if (api.real) { try { api.gas.setConfig({ transport: 'tcp', host: f.host.value.trim(), port: +f.port.value, protocol: f.protocol.value, pollStatusMs: +f.poll.value }); } catch (e) { U.toast(e.message, 'er', 6000); return; } U.toast('Configuração guardada. A ligar ao equipamento…', 'ok'); api.gas.connect().then(r => { U.toast(r.ok ? 'Ligação iniciada' : 'Não foi possível ligar: ' + r.error, r.ok ? 'ok' : 'er', 6000); }).catch(e => U.toast(e.message, 'er', 6000)); return; } U.toast('Configuração guardada (demonstração)', 'ok'); };
  },
  t_simulador(host, api, re) {
    const U = UI;
    host.innerHTML = '<div class="card"><h2>Simulador EDAN i15</h2><p class="mut">Responde como se fosse o equipamento. Serve para testar a conversa no PC antes de ligar o i15 real.</p>' +
      '<fieldset><legend>Devolver resultado ao CEIDOSE</legend><div class="bar" style="margin:0"><button class="btn" data-s="normal">Resultado normal</button><button class="btn" data-s="alterado">Resultado alterado</button><button class="btn peri" data-s="critico">Resultado crítico</button><button class="btn" data-s="desc">Resultado de doente desconhecido</button></div></fieldset>' +
      '<fieldset><legend>Estado do equipamento</legend><div class="bar" style="margin:0">' + [['pronto', 'Pronto'], ['sem-reagente', 'Sem reagente'], ['erro', 'Erro'], ['sem-papel', 'Sem papel'], ['sem-amostra', 'Sem amostra']].map(s => '<button class="btn" data-st="' + s[0] + '">' + s[1] + '</button>').join('') + '</div></fieldset>' +
      '<fieldset><legend>Falhas de comunicação</legend><div class="bar" style="margin:0"><button class="btn" data-f="2">Perder 2 confirmações</button><button class="btn peri" data-f="9">Deixar de responder</button><button class="btn" data-conn="0">Desligar equipamento</button><button class="btn" data-conn="1">Ligar equipamento</button></div></fieldset></div>';
    U.$$('[data-s]', host).forEach(b => b.onclick = () => { const k = b.dataset.s; const r = api.sim.result(k === 'desc' ? 'alterado' : k, k === 'desc'); if (r.has_critical) U.toast('ALERTA: resultado crítico recebido', 'er', 6000); else U.toast('Resultado recebido do simulador', 'ok'); re(); });
    U.$$('[data-st]', host).forEach(b => b.onclick = () => { api.sim.state(b.dataset.st); re(); });
    U.$$('[data-f]', host).forEach(b => b.onclick = () => { api.sim.dropAcks(+b.dataset.f); U.toast('Próximas ' + b.dataset.f + ' confirmações serão perdidas', 'pe'); });
    U.$$('[data-conn]', host).forEach(b => b.onclick = () => { api.sim.connected(b.dataset.conn === '1'); re(); });
  },
  orderDialog(api, re) {
    const U = UI;
    U.modal({ title: 'Pedir gasometria', body: '<form id="of"><fieldset><legend>Doente</legend>' + U.selectF('pid', 'Doente internado', [['', 'Escolha…']].concat(api.PAT.filter(p => p.status === 'internado').map(p => [p.id, p.name + ' (' + p.bed + ')']))) + '</fieldset><p class="mut">O pedido é enviado ao EDAN i15 e aparece na lista de trabalho do equipamento; não é preciso digitar o nome do doente no aparelho.</p></form>',
      actions: [{ label: 'Cancelar' }, { label: 'Enviar pedido', cls: 'pri', save: true, onClick: async () => { const f = U.$('#of'); if (!U.validate(f, { pid: v => v ? '' : 'Escolha um doente' })) return false;
        try { U.toast('A enviar pedido…', 'in', 1200); const o = await api.gas.createOrder(f.pid.value); U.toast(o.status === 'enviado' ? 'Pedido enviado ao equipamento' : o.status === 'pendente' ? 'Equipamento desligado: o pedido ficou em fila e seguirá ao reconectar' : 'Falha de comunicação: ' + o.comm_error, o.status === 'enviado' ? 'ok' : 'er', 5000); re(); } catch (e) { U.toast(e.message, 'er'); return false; } } }] });
  },
  manualDialog(api, re) {
    const U = UI; const ks = api.SAMPLE_KEYS;
    U.modal({ title: 'Resultado manual (origem: Manual)', body: '<form id="mf"><fieldset><legend>Doente</legend>' + U.selectF('pid', 'Doente', [['', 'Escolha…']].concat(api.PAT.filter(p => p.status === 'internado').map(p => [p.id, p.name]))) + '</fieldset><fieldset><legend>Gasometria e electrólitos</legend><div class="frm">' + ks.map(k => U.field(k, k + (api.RANGES[k][4] ? ' (' + api.RANGES[k][4] + ')' : ''), 'text', 'inputmode="decimal"')).join('') + '</div></fieldset></form>',
      actions: [{ label: 'Cancelar' }, { label: 'Guardar', cls: 'pri', save: true, onClick: () => { const f = U.$('#mf'); const rules = { pid: v => v ? '' : 'Escolha um doente' }; ks.forEach(k => { rules[k] = v => v === '' || !isNaN(parseFloat(v.replace(',', '.'))) ? '' : 'Número inválido'; });
        if (!U.validate(f, rules)) { U.toast('Corrija os campos assinalados', 'er'); return false; } const p = {}; ks.forEach(k => { const v = f[k].value.trim().replace(',', '.'); if (v) p[k] = v; });
        try { const r = api.gas.addManual(f.pid.value, p); U.toast(r.has_critical ? 'Guardado: ATENÇÃO valor crítico' : 'Resultado guardado', r.has_critical ? 'er' : 'ok'); re(); } catch (e) { U.toast(e.message, 'er'); return false; } } }] });
  },
};
