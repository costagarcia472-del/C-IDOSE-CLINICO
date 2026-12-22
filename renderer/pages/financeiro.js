'use strict';
const PageFin = {
  tab: 'contas', pid: '100', repBy: 'servico',
  money(m) { return (m / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + ' Kz'; },
  render(host, api) {
    const U = UI, f = api.fin, re = () => this.render(host, api);
    if (!api.PAT.some(p => p.id === this.pid) && api.PAT[0]) this.pid = api.PAT[0].id;
    const n = f.unpriced().length;
    host.innerHTML = U.pageHeader(['Início', 'Financeiro', 'Contas e lançamentos'], 'Financeiro', '<button class="btn pri" data-new' + (f.can('fin.prices') ? '' : ' disabled title="O seu perfil não pode alterar preços"') + '>' + U.icon('plus') + ' Novo preço</button>') +
      '<div class="alertbar" style="background:var(--amar-cl);color:var(--amar)">' + U.icon('alert') + '<span>' + (api.real ? 'Os lançamentos vêm dos actos registados no v5 (botão «Importar do v5» em Configurações). Actos sem preço ficam em «Sem preço» até a Facturação definir o preço.' : window.__REAL ? 'Lançamento vindo do v5 pelo adaptador. O preço (120,00 Kz) é um preço de TESTE definido na Facturação, não uma tarifa real.' : 'Valores de demonstração fictícios. Preços reais têm de ser definidos pela Facturação.') + '</span></div>' +
      '<div class="tabs" role="tablist">' + [['contas', 'Conta do doente'], ['lanc', 'Lançamentos'], ['precos', 'Tabela de preços'], ['sempreco', 'Sem preço'], ['rel', 'Relatórios'], ['conv', 'Convénios']].map(t => '<button class="tab" role="tab" data-tab="' + t[0] + '" aria-selected="' + (this.tab === t[0]) + '">' + t[1] + (t[0] === 'sempreco' && n ? ' <span class="badge b-pe">' + n + '</span>' : '') + '</button>').join('') + '</div><div id="fbody"></div>';
    U.$$('.tab', host).forEach(b => b.onclick = () => { this.tab = b.dataset.tab; re(); });
    U.$('[data-new]', host).onclick = () => this.priceDialog(api, re);
    this['t_' + this.tab](U.$('#fbody', host), api, re);
  },
  stB(s) { return { pendente: '<span class="badge b-pe">Pendente</span>', pago: '<span class="badge b-ok">Pago</span>', convenio: '<span class="badge b-in">Convénio</span>', isento: '<span class="badge">Isento</span>' }[s]; },
  kpi(l, v, c) { return '<div class="card kpi"><div><div class="v" style="font-size:22px">' + v + '</div><div class="l">' + l + '</div></div><div class="ico ' + c + '">' + UI.icon('coin') + '</div></div>'; },
  t_contas(host, api, re) {
    const U = UI, f = api.fin, a = f.account(this.pid), T = a.totals, m = x => this.money(x);
    host.innerHTML = '<div class="bar"><div class="f"><label for="fpat">Doente</label><select id="fpat">' + api.PAT.map(p => '<option value="' + p.id + '"' + (p.id === this.pid ? ' selected' : '') + '>' + U.esc(p.name) + (p.payer ? ' (' + U.esc(p.payer) + ')' : '') + '</option>').join('') + '</select></div></div>' +
      '<div class="grid g4" style="margin-bottom:16px">' + this.kpi('Total gasto', m(T.total), 'az') + this.kpi('Total pago', m(T.pago), 'vd') + this.kpi('Em dívida', m(T.divida), 'vm') + this.kpi('Convénio / isento', m(T.convenio + T.isento), 'am') + '</div>' +
      '<div class="grid g2" style="margin-bottom:16px"><div class="card"><h2>Custo por procedimento</h2><div class="tw"><table><thead><tr><th>Procedimento</th><th>Qtd</th><th>Total</th></tr></thead><tbody>' + a.byProcedure.map(p => '<tr><td>' + U.esc(p.name) + '</td><td>' + p.qty + '</td><td>' + m(p.total) + '</td></tr>').join('') + '</tbody></table></div></div>' +
      '<div class="card"><h2>Custo por dia de internamento <span class="mut" style="font-weight:400">(' + a.period.from + ' a ' + a.period.to + ', ' + a.period.days + ' dias)</span></h2><div class="tw"><table><thead><tr><th>Dia</th><th>Total</th></tr></thead><tbody>' + a.byDay.map(d => '<tr><td>' + d.day + '</td><td>' + m(d.total) + '</td></tr>').join('') + '</tbody></table></div></div></div><h2 style="margin:0 0 8px">Lançamentos do doente</h2><div id="lt"></div>';
    U.$('#fpat', host).onchange = e => { this.pid = e.target.value; re(); };
    this.chargesTable(U.$('#lt', host), api, () => f.charges({ pid: this.pid }), re, 'c');
  },
  chargesTable(host, api, rows, re, id) {
    const U = UI, f = api.fin, m = x => this.money(x); const pn = i => (api.PAT.find(p => p.id === i) || {}).name || i;
    const kind = { cobranca: '', estorno: ' <span class="badge b-er">Estorno</span>', ajuste: ' <span class="badge b-pe">Ajuste</span>' };
    U.table(host, { id: id, rows, empty: 'Sem lançamentos', cols: [
      { k: 'charged_at', label: 'Data', fmt: r => U.fmtDT(r.charged_at) }, { k: 'patient_id', label: 'Doente', fmt: r => U.esc(pn(r.patient_id)), text: r => pn(r.patient_id), sort: r => pn(r.patient_id) },
      { k: 'name', label: 'Procedimento', fmt: r => U.esc(r.name) + (kind[r.kind] || '') + (api.fin.reversedBy(r.uuid) ? ' <span class="badge">Estornado</span>' : '') },
      { k: 'qty', label: 'Qtd' }, { k: 'unit_minor', label: 'Preço unit.', fmt: r => m(r.unit_minor) }, { k: 'total_minor', label: 'Total', fmt: r => '<b' + (r.total_minor < 0 ? ' class="crit"' : '') + '>' + m(r.total_minor) + '</b>', text: r => m(r.total_minor) },
      { k: 'performed_by', label: 'Profissional', fmt: r => U.esc(r.performed_by || '—') }, { k: 'service', label: 'Serviço', fmt: r => U.esc(r.service || '—') },
      { k: 'status', label: 'Estado', fmt: r => this.stB(r.status), text: r => r.status },
      { k: 'x', label: '', fmt: r => '<button class="btn" data-a="' + r.uuid + '">Acções</button>' }] });
    U.$$('[data-a]', host).forEach(b => b.onclick = () => this.actions(api, f.charges().find(c => c.uuid === b.dataset.a), re));
  },
  actions(api, c, re) {
    const U = UI, f = api.fin; const done = c.status === 'pago' || c.status === 'isento' || c.kind === 'estorno' || f.reversedBy(c.uuid); const can = f.can('fin.settle'), canR = f.can('fin.reverse');
    const close = U.modal({ title: c.name + ' · ' + this.money(c.total_minor), body: '<p>' + this.stB(c.status) + ' <span class="mut">' + U.fmtDT(c.charged_at) + '</span></p>' + (c.status === 'pago' ? '<p class="mut">Lançamento pago: não pode ser alterado. Para corrigir, crie um estorno ou um ajuste.</p>' : '') + '<form id="af">' + U.field('reason', 'Motivo (obrigatório para isenção, estorno e ajuste)', 'text') + U.field('delta', 'Valor do ajuste em Kz (negativo = desconto)', 'text', 'inputmode="decimal"') + '</form>',
      actions: [{ label: 'Fechar' },
        { label: 'Marcar como pago', cls: 'pri', save: true, onClick: () => this.run(() => f.settle([c.uuid], 'pago'), re, 'Marcado como pago', !can || done) },
        { label: 'Isentar', onClick: () => { const v = U.$('#af').reason.value; return this.run(() => f.settle([c.uuid], 'isento', { reason: v }), re, 'Isento', !can || done); } },
        { label: 'Ajustar', onClick: () => { const F = U.$('#af'); return this.run(() => f.adjust(c.uuid, F.delta.value, F.reason.value), re, 'Ajuste registado', !canR); } },
        { label: 'Estornar', cls: 'peri', onClick: () => { const v = U.$('#af').reason.value; return this.run(() => f.reverse(c.uuid, v), re, 'Estorno registado', !canR); } }] });
  },
  run(fn, re, okMsg, blocked) {
    const U = UI; if (blocked) { U.toast('Não permitido para este lançamento ou perfil', 'er'); return false; }
    try { fn(); U.toast(okMsg, 'ok'); re(); } catch (e) { U.toast(e.message, 'er'); return false; }
  },
  t_lanc(host, api, re) {
    const U = UI;
    host.innerHTML = '<div class="bar"><div class="f"><label for="fs">Estado</label><select id="fs"><option value="">Todos</option><option value="pendente">Pendente</option><option value="pago">Pago</option><option value="convenio">Convénio</option><option value="isento">Isento</option></select></div><div class="f"><label for="ff">De</label><input id="ff" type="date"></div><div class="f"><label for="ft">Até</label><input id="ft" type="date"></div></div><div id="lt"></div>';
    const rows = () => api.fin.charges({ status: U.$('#fs', host).value || undefined, from: U.$('#ff', host).value || undefined, to: U.$('#ft', host).value || undefined });
    const t = { redraw: () => { this.chargesTable(U.$('#lt', host), api, rows, re, 'l'); } }; t.redraw();
    ['#fs', '#ff', '#ft'].forEach(s => U.$(s, host).onchange = t.redraw);
  },
  t_precos(host, api, re) {
    const U = UI, f = api.fin; const m = x => this.money(x);
    host.innerHTML = '<p class="mut">Alterar um preço cria uma nova versão com data de início. Os lançamentos já feitos mantêm o preço que tinham.</p><div id="pt"></div><h2 style="margin:16px 0 8px">Histórico de versões</h2><div id="ph"></div>';
    const cols = [{ k: 'code', label: 'Código' }, { k: 'name', label: 'Nome' }, { k: 'type', label: 'Tipo' }, { k: 'payer', label: 'Convénio / Particular' }, { k: 'unit_minor', label: 'Preço unit.', fmt: r => '<b>' + m(r.unit_minor) + '</b>', text: r => m(r.unit_minor) }, { k: 'valid_from', label: 'Em vigor desde', fmt: r => U.fmtDT(r.valid_from) }];
    U.table(U.$('#pt', host), { id: 'p', rows: () => f.prices(), cols: cols.concat([{ k: 'x', label: '', fmt: r => f.can('fin.prices') ? '<button class="btn" data-e="' + r.uuid + '">Alterar preço</button>' : '' }]), empty: 'Sem preços' });
    U.table(U.$('#ph', host), { id: 'ph', rows: () => f.prices(true), cols, size: 6 });
    U.$$('[data-e]', host).forEach(b => b.onclick = () => this.priceDialog(api, re, f.prices().find(p => p.uuid === b.dataset.e)));
  },
  priceDialog(api, re, p) {
    const U = UI, f = api.fin; const types = ['consulta', 'exame', 'gasometria', 'medicacao', 'internamento', 'procedimento', 'dialise', 'outro'];
    U.modal({ title: p ? 'Alterar preço (nova versão)' : 'Novo preço', body: '<form id="pf"><fieldset><legend>Procedimento</legend><div class="frm">' + U.field('code', 'Código', 'text', 'value="' + U.esc(p ? p.code : '') + '"' + (p ? ' readonly' : '')) + U.field('name', 'Nome', 'text', 'value="' + U.esc(p ? p.name : '') + '"') + U.selectF('type', 'Tipo', types.map(t => [t, t]), p ? p.type : 'procedimento') + U.selectF('payer', 'Convénio / Particular', f.payers().map(x => [x, x]), p ? p.payer : 'Particular') + '</div></fieldset><fieldset><legend>Preço</legend>' + U.field('price', 'Preço unitário (Kz)', 'text', 'inputmode="decimal" value="' + (p && p.unit_minor !== '' ? (p.unit_minor / 100) : '') + '"') + '</fieldset></form>',
      actions: [{ label: 'Cancelar' }, { label: 'Guardar', cls: 'pri', save: true, onClick: () => { const F = U.$('#pf'); if (!U.validate(F, { code: v => v ? '' : 'Indique o código', name: v => v ? '' : 'Indique o nome', price: v => (v !== '' && !isNaN(Number(v.replace(',', '.'))) && Number(v.replace(',', '.')) >= 0) ? '' : 'Preço inválido' })) { U.toast('Corrija os campos assinalados', 'er'); return false; }
        try { f.setPrice({ code: F.code.value, name: F.name.value, type: F.type.value, payer: F.payer.value, unitPrice: F.price.value }); U.toast('Preço guardado (nova versão)', 'ok'); re(); } catch (e) { U.toast(e.message, 'er'); return false; } } }] });
  },
  t_sempreco(host, api, re) {
    const U = UI, f = api.fin; const pn = i => (api.PAT.find(p => p.id === i) || {}).name || i;
    host.innerHTML = '<p class="mut">Procedimentos registados para os quais não existe preço. O CÉIDOSE não inventa valores: o lançamento é criado quando o preço for definido.</p><div id="ut"></div>';
    U.table(U.$('#ut', host), { id: 'u', rows: () => f.unpriced(), empty: 'Nenhum procedimento sem preço', cols: [{ k: 'at', label: 'Data', fmt: r => U.fmtDT(r.at) }, { k: 'pid', label: 'Doente', fmt: r => U.esc(pn(r.pid)), text: r => pn(r.pid) }, { k: 'code', label: 'Código' }, { k: 'by', label: 'Profissional', fmt: r => U.esc(r.by || '—') },
      { k: 'x', label: '', fmt: r => f.can('fin.prices') ? '<button class="btn pri" data-d="' + r.code + '|' + r.pid + '">Definir preço</button>' : '' }] });
    U.$$('[data-d]', host).forEach(b => b.onclick = () => { const [code, pid] = b.dataset.d.split('|'); const pat = api.PAT.find(p => p.id === pid) || {}; this.priceDialog(api, re, { code, name: code, type: 'procedimento', payer: pat.payer || 'Particular', unit_minor: '' }); });
  },
  t_rel(host, api) {
    const U = UI, f = api.fin; const m = x => this.money(x);
    host.innerHTML = '<div class="bar"><div class="f"><label for="rb">Relatório por</label><select id="rb">' + [['servico', 'Serviço'], ['paciente', 'Doente'], ['profissional', 'Profissional'], ['convenio', 'Convénio / seguradora'], ['periodo', 'Período (mês)']].map(o => '<option value="' + o[0] + '"' + (o[0] === this.repBy ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></div><div class="f"><label for="rf">De</label><input id="rf" type="date"></div><div class="f"><label for="rt">Até</label><input id="rt" type="date"></div>' +
      '<button class="btn" id="xl">Exportar Excel (CSV)</button><button class="btn" id="pd">Exportar PDF (imprimir)</button></div><div id="rbody"></div><p class="mut">Na aplicação Windows, o Excel é gerado como .xlsx e o PDF como ficheiro; nesta versão o Excel sai em CSV e o PDF usa a impressão do navegador.</p>';
    const get = () => f.report(U.$('#rb', host).value, U.$('#rf', host).value || undefined, U.$('#rt', host).value || undefined);
    const draw = () => { this.repBy = U.$('#rb', host).value; const r = get(); U.$('#rbody', host).innerHTML = '<div class="tw"><table><thead><tr><th>' + U.esc(U.$('#rb', host).selectedOptions[0].text) + '</th><th>Lanç.</th><th>Total</th><th>Pago</th><th>Convénio</th><th>Isento</th><th>Em dívida</th></tr></thead><tbody>' + (r.rows.length ? r.rows.map(x => '<tr><td>' + U.esc(x.key) + '</td><td>' + x.count + '</td><td>' + m(x.total) + '</td><td>' + m(x.pago) + '</td><td>' + m(x.convenio) + '</td><td>' + m(x.isento) + '</td><td>' + m(x.divida) + '</td></tr>').join('') : '<tr><td colspan="7" class="empty">Sem dados</td></tr>') + '<tr><th>TOTAL</th><th>' + r.totals.count + '</th><th>' + m(r.totals.total) + '</th><th>' + m(r.totals.pago) + '</th><th>' + m(r.totals.convenio) + '</th><th>' + m(r.totals.isento) + '</th><th>' + m(r.totals.divida) + '</th></tr></tbody></table></div>'; };
    ['#rb', '#rf', '#rt'].forEach(s => U.$(s, host).onchange = draw); draw();
    U.$('#xl', host).onclick = () => { const r = get(); const csv = '﻿Chave;Lancamentos;Total;Pago;Convenio;Isento;Em divida\n' + r.rows.map(x => [x.key, x.count, x.total / 100, x.pago / 100, x.convenio / 100, x.isento / 100, x.divida / 100].join(';')).join('\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'relatorio-financeiro.csv'; a.click(); U.toast('Relatório exportado', 'ok'); };
    U.$('#pd', host).onclick = () => window.print();
  },
  t_conv(host, api, re) {
    const U = UI, f = api.fin;
    host.innerHTML = '<div class="card"><h2>Convénios e seguradoras</h2><div class="list">' + f.payers().map(p => '<div class="act">' + U.esc(p) + '</div>').join('') + '</div></div><form id="cv" class="bar" style="margin-top:16px">' + U.field('nm', 'Novo convénio / seguradora', 'text') + '<button class="btn pri" type="button" id="ad"' + (f.can('fin.prices') ? '' : ' disabled') + '>Adicionar</button></form>';
    U.$('#ad', host).onclick = () => { const F = U.$('#cv'); if (!U.validate(F, { nm: v => v ? '' : 'Indique o nome' })) return; try { f.addPayer(F.nm.value); U.toast('Convénio criado', 'ok'); re(); } catch (e) { U.toast(e.message, 'er'); } };
  },
};
