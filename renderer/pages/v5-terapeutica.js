'use strict';
// Terapêutica no formato do CEIDOSE V5 DEMO, dentro do Processo do paciente (v0.10.0).
// Esquerda: «Calculadora Farmacológica» (mesmo catálogo, cálculo validado no servidor). Direita: «Elaboração de Terapêutica»
// (lista de itens livres, Adicionar / Guardar Rx / Imprimir / Limpar, alertas, histórico, folha de impressão).
// Acrescenta: histórico completo (também as prescrições estruturadas anteriores) e anulação com motivo. Só o Médico guarda.
const V5Rx = (() => {
  const U = UI, $ = U.$, $$ = U.$$, E = U.esc, dt = s => s ? U.fmtDT(s) : '—';
  const NOME_CONDICAO = { asma_dpoc: 'asma/DPOC', bloqueio_av: 'bloqueio AV' };
  const BB = /labetalol|propranolol|atenolol|bisoprolol|metoprolol|metroprolol|carvedilol/i, NDHP = /labetalol|propranolol|verapamilo|diltiazem/i;
  // alertas (regras do V5; condições vêm do registo de condições do doente, nunca assumidas)
  function alertas(p, conds, items) {
    const a = [], any = re => items.some(it => re.test(it)); const age = p && p.age != null && isFinite(Number(p.age)) ? Number(p.age) : null;
    if (age != null && age < 16) {
      if (any(/propofol/i)) a.push({ t: 'err', m: 'PROPOFOL CONTRAINDICADO < 16 anos', d: 'FDA Black Box Warning 2001/2024 — Risco PRIS fatal' });
      if (any(/aspirina|\baas\b|ácido acetilsalicílico|acido acetilsalicilico/i)) a.push({ t: 'err', m: 'ASPIRINA — Síndrome de Reye (< 16 anos)', d: 'Usar Paracetamol ou Ibuprofeno' });
    } else if (age == null && any(/propofol|aspirina|\baas\b|ácido acetilsalicílico/i)) a.push({ t: 'warn', m: 'Idade do doente não registada', d: 'Propofol e aspirina são contraindicados abaixo de 16 anos: registe a idade/data de nascimento no processo' });
    if (conds.indexOf('asma_dpoc') >= 0 && any(BB)) a.push({ t: 'warn', m: 'Beta-bloqueante em doente com asma/DPOC', d: 'Considerar alternativa — pode provocar broncospasmo' });
    if (conds.indexOf('bloqueio_av') >= 0 && any(NDHP)) a.push({ t: 'warn', m: 'Beta-bloqueante/BCC não-DHP em doente com BAV', d: 'Monitorizar FC e condução AV' });
    return a;
  }
  const alertasHtml = L => L.length ? '<div class="rx-validate"><h3>Alertas de prescrição</h3>' + L.map(a => '<div class="rx-al"><div class="rx-al-ic ' + a.t + '" aria-hidden="true">' + (a.t === 'err' ? 'x' : '!') + '</div><div class="rx-al-body"><b>' + E(a.t === 'err' ? 'Erro: ' : 'Aviso: ') + '</b>' + E(a.m) + '<div class="rx-al-detail">' + E(a.d) + '</div></div></div>').join('') + '</div>' : '';
  function folha(meta, items, hosp) {
    const d = meta.data || new Date().toLocaleDateString('pt-PT'), M = (l, v) => '<div class="rx-meta-row"><span class="rx-meta-lbl">' + l + ':</span>' + E(v || '—') + '</div>';
    return '<div class="rx-sheet"><div class="rx-sheet-title">PRESCRIÇÃO MÉDICA — UCI</div><div class="rx-sheet-meta">' + M('Doente', meta.nome) + M('Data', d) + M('Processo', meta.processo) + M('Idade', meta.idade) + M('Unidade', meta.unidade) + M('Cama', meta.cama) + '</div>' +
      (meta.diagnostico ? '<div class="rx-diag-box"><div class="rx-diag-lbl">Diagnóstico</div>' + E(meta.diagnostico) + '</div>' : '') + '<table class="rx-table"><thead><tr><th style="width:28px">Nº</th><th>Terapêutica</th></tr></thead><tbody>' +
      items.map((it, i) => '<tr><td class="rx-tn">' + (i + 1) + '</td><td>' + E(it) + '</td></tr>').join('') + (!items.length ? '<tr><td colspan="2" style="text-align:center;font-style:italic">Sem itens de terapêutica</td></tr>' : '') + '</tbody></table>' +
      '<div class="rx-sig-row"><div class="rx-sig-box"><div class="rx-sig-line"></div>Médico Prescritor<br>' + E(meta.medico || '_________________________') + '</div><div class="rx-sig-box"><div class="rx-sig-line"></div>Enfermeiro(a) Verificador</div></div><div class="rx-footer">CÉIDOSE · ' + E(d) + ' · Sistema de Apoio Clínico UCI · Instrumento de apoio — validar sempre com a clínica</div></div>';
  }
  function imprimir(meta, items) {
    let pa = document.getElementById('pp-print'); if (!pa) { pa = document.createElement('div'); pa.id = 'pp-print'; document.body.appendChild(pa); }
    pa.innerHTML = folha(meta, items); document.body.classList.add('pp-printing'); try { window.print(); } catch (e) { } setTimeout(() => { document.body.classList.remove('pp-printing'); pa.innerHTML = ''; }, 1500);
  }
  const Page = {
    // renderiza dentro de host, com o doente fixo
    render(host, api, pid) {
      const P = this.inst = Object.create(RxUI.Page); this.api = api; this.host = host; this.pid = pid; this.items = []; this.meta = null; this.hist = []; this.filtro = 'todas';
      try { P.h = host; P.api = api; P.cfg = api.rx.config(); P.pts = api.rx.doentes(); P.pid = pid; P.cls = P.cfg.classes[0].id; P.items = []; P.fw = ''; P.fa = ''; this.ctx = api.pp.ctx(pid); } catch (e) { host.innerHTML = '<p class="alertbar" role="alert">' + E(e.message) + '</p>'; return; }
      const self = this; P.drawPres = function () { // o botão «Adicionar à prescrição» da calculadora vem aqui: converte o cálculo em linha de texto
        const r = this._r, d = this.drugId ? this.cfg.farmacos.find(x => x.id === this.drugId) : null;
        while (this.items.length) { const i = this.items.shift(); const un = d ? d.unidadeDose : ''; const fn = (v, n) => Number(v).toFixed(n).replace('.', ',');
          let lin = i.nome + ' ' + fn(i.dose, 3).replace(/,?0+$/, '') + ' ' + un; if (r) lin += ' — ' + (r.calculo === 'bolus' ? fn(r.volumeMl, 1) + ' ml (bólus)' : fn(r.debitoMlH, 2) + ' ml/h') + (r.conc ? ' (conc. ' + fn(r.conc, 3).replace(/,?0+$/, '') + ' ' + (d ? d.unidadeConcentracao : '') + ')' : '');
          self.items.push(lin); } self.drawRx();
      };
      const p = this.pat(); this.meta = { nome: p.name, processo: p.process, idade: p.ageLabel || '', unidade: p.service || '', cama: p.bed || '', data: new Date().toLocaleDateString('pt-PT'), diagnostico: p.dx || '', medico: (api.user() || {}).name || '' };
      host.innerHTML = '<p class="alertbar" role="note" style="background:var(--amar-cl);color:var(--amar)">Catálogo por validar clinicamente. O sistema calcula e avisa; não prescreve nem decide.</p><div class="rxs"><section class="rxp" aria-label="Calculadora farmacológica"><h2>Calculadora Farmacológica</h2><div id="rxcalc"></div></section><section class="rxp" aria-label="Elaboração de terapêutica"><h2>Elaboração de Terapêutica</h2><div id="rxpres"></div></section></div>';
      P.drawCalc(); this.carregarHist(); this.drawRx();
    },
    pat() { return this.inst.pts.find(p => p.id === this.pid) || this.ctx.patient; },
    carregarHist() { try { this.hist = this.api.pp.rxList(this.pid); } catch (e) { this.hist = []; this.erroHist = e.message; } },
    lerMeta() { ['nome', 'processo', 'idade', 'unidade', 'cama', 'data', 'diagnostico', 'medico'].forEach(k => { const el = $('#rxm_' + k, this.host); if (el) this.meta[k] = el.value; }); },
    drawRx() {
      const host = $('#rxpres', this.host); if (!host) return; if (this.lerMetaOk) this.lerMeta(); this.lerMetaOk = true; const w = this.api.can('pp.rx.w'), m = this.meta, al = alertas(this.pat(), this.ctx.conditions, this.items);
      const F = (k, l, wide, ro) => '<div class="rx-fg' + (wide ? ' wide' : '') + '"><label for="rxm_' + k + '">' + l + '</label><input id="rxm_' + k + '" value="' + E(m[k] || '') + '"' + (w ? '' : ' disabled') + '></div>';
      host.innerHTML = '<div class="rx-wrap"><div class="rx-meta-grid">' + F('nome', 'Nome') + F('processo', 'Processo') + F('idade', 'Idade') + F('unidade', 'Unidade') + F('cama', 'Cama') + F('data', 'Data') + F('diagnostico', 'Diagnóstico', true) + F('medico', 'Médico prescritor', true) + '</div>' +
        (this.ctx.conditions.length ? '<p class="mut">Condições registadas: ' + this.ctx.conditions.map(c => E(NOME_CONDICAO[c] || c)).join(', ') + '</p>' : '') +
        '<div class="rx-items" id="rxitems">' + (this.items.length ? this.items.map((it, i) => '<div class="rx-item-row"><div class="rx-item-num">' + (i + 1) + '</div><div class="rx-item-text">' + E(it) + '</div>' + (w ? '<button type="button" class="rx-item-del" data-i="' + i + '" aria-label="Remover item ' + (i + 1) + '">' + '&times;' + '</button>' : '') + '</div>').join('') : '<div class="rxpend">Sem itens de terapêutica' + (w ? ' — adicione abaixo ou pela calculadora' : '') + '</div>') + '</div>' +
        (w ? '<div class="rx-add"><label for="rxnew" class="mut">Novo item (texto livre)</label><textarea id="rxnew" rows="2" maxlength="300" placeholder="Ex.: Paracetamol 1 g EV 8/8 h"></textarea></div>' : '<p class="rxpend">Só o Médico elabora e guarda terapêutica. Pode ver o histórico e usar a calculadora.</p>') +
        '<div class="rx-btns">' + (w ? '<button type="button" class="btn" id="rxaddi">' + U.icon('plus') + ' Adicionar</button><button type="button" class="btn pri" id="rxsv">' + U.icon('check') + ' Guardar Rx</button>' : '') + '<button type="button" class="btn" id="rxpr">Imprimir</button>' + (w ? '<button type="button" class="btn" id="rxcl">Limpar</button>' : '') + '</div>' + alertasHtml(al) +
        '<div class="rx-prev"><div class="rx-prev-hdr">Pré-visualização da folha</div><div id="rxsheet">' + folha(this.meta, this.items) + '</div></div><div id="rxhist"></div></div>';
      $$('.rx-item-del', host).forEach(b => b.onclick = () => { this.lerMeta(); this.items.splice(Number(b.dataset.i), 1); this.drawRx(); });
      if ($('#rxaddi', host)) $('#rxaddi', host).onclick = () => { this.lerMeta(); const v = $('#rxnew', host).value.trim(); if (!v) return; this.items.push(v); this.drawRx(); };
      if ($('#rxcl', host)) $('#rxcl', host).onclick = () => { if (!this.items.length) return; U.modal({ title: 'Limpar terapêutica', body: '<p>Limpar todos os itens em elaboração? (O histórico guardado não é alterado.)</p>', actions: [{ label: 'Cancelar' }, { label: 'Limpar', cls: 'pri', save: true, onClick: () => { this.items = []; this.drawRx(); } }] }); };
      $('#rxpr', host).onclick = () => { this.lerMeta(); imprimir(this.meta, this.items); };
      if ($('#rxsv', host)) $('#rxsv', host).onclick = () => this.guardar(al);
      $$('input', $('.rx-meta-grid', host)).forEach(i => i.oninput = () => { this.lerMeta(); const s = $('#rxsheet', host); if (s) s.innerHTML = folha(this.meta, this.items); });
      this.drawHist();
    },
    guardar(al) {
      this.lerMeta(); if (!this.items.length) { U.toast('Adicione pelo menos um item terapêutico.', 'er', 5000); return; }
      try { this.api.pp.rxSave({ patientId: this.pid, meta: this.meta, items: this.items, alerts: al.map(a => (a.t === 'err' ? 'Erro: ' : 'Aviso: ') + a.m) }); } catch (e) { U.toast(e.message, 'er', 6000); return; }
      U.toast('Terapêutica guardada no histórico do doente.', 'ok'); this.items = []; this.carregarHist(); this.drawRx();
    },
    drawHist() {
      const host = $('#rxhist', this.host); if (!host) return; const w = this.api.can('pp.rx.w'), L = this.hist.filter(x => this.filtro === 'todas' || (this.filtro === 'activas' ? x.status === 'activa' : x.status !== 'activa'));
      host.innerHTML = '<div class="gaso-hist"><h4>Histórico de prescrições (' + this.hist.length + ')</h4><div class="rxchips" role="group" aria-label="Filtro">' + [['todas', 'Todas'], ['activas', 'Activas'], ['anuladas', 'Anuladas']].map(f => '<button type="button" class="rxchip" data-f="' + f[0] + '" aria-pressed="' + (this.filtro === f[0]) + '">' + f[1] + '</button>').join('') + '</div>' +
        (L.length ? L.map((e, i) => '<div class="rx-hist-entry' + (e.status !== 'activa' ? ' anul' : '') + '" data-id="' + E(e.id) + '"><div class="rx-hist-hdr"><span class="rx-hist-date">' + E(dt(e.at)) + ' · ' + E(e.number || '') + ' · ' + E(e.by || '—') + (e.origem === 'estruturada' ? ' <span class="badge b-in">estruturada</span>' : '') + (e.status !== 'activa' ? ' <span class="badge b-er">anulada</span>' : '') + '</div>' +
          '<span><button type="button" class="btn rx-hist-btn" data-c="' + i + '">Carregar</button>' + (w && e.origem === 'v5' && e.status === 'activa' ? ' <button type="button" class="btn rx-hist-btn" data-a="' + i + '">Anular</button>' : '') + '</span></div><ol class="rx-hist-items">' + e.items.map(it => '<li>' + E(it) + '</li>').join('') + '</ol>' + (e.alerts && e.alerts.length ? '<div class="mut">Avisos na altura: ' + e.alerts.map(E).join(' | ') + '</div>' : '') + (e.status !== 'activa' ? '<div class="mut">Anulada: ' + E(e.voidReason || '') + ' (' + E(e.voidedBy || '') + ', ' + E(dt(e.voidedAt)) + ')</div>' : '') + '</div>').join('') : '<p class="rxpend">' + (this.erroHist ? E(this.erroHist) : 'Sem prescrições neste filtro.') + '</p>') + '</div>';
      $$('.rxchip', host).forEach(b => b.onclick = () => { this.filtro = b.dataset.f; this.drawHist(); });
      $$('[data-c]', host).forEach(b => b.onclick = () => { const e = L[Number(b.dataset.c)]; this.items = e.items.slice(); Object.keys(this.meta).forEach(k => { if (e.meta && e.meta[k] != null && k !== 'data' && k !== 'medico') this.meta[k] = e.meta[k]; }); this.lerMetaOk = false; this.drawRx(); U.toast('Prescrição carregada para edição (a original não é alterada).', 'ok'); });
      $$('[data-a]', host).forEach(b => b.onclick = () => { const e = L[Number(b.dataset.a)]; U.modal({ title: 'Anular terapêutica ' + (e.number || ''), body: U.field('vr', 'Motivo da anulação (mínimo 5 caracteres)', 'text', 'maxlength="300" required'), actions: [{ label: 'Cancelar' }, { label: 'Anular', cls: 'pri', save: true, onClick: () => { try { this.api.pp.rxVoid(e.id, ($('#f_vr') || {}).value || ''); } catch (x) { U.toast(x.message, 'er', 6000); return false; } this.carregarHist(); this.drawHist(); U.toast('Terapêutica anulada (o registo mantém-se).', 'ok'); } }] }); });
    }
  };
  return { Page, alertas, folha };
})();
