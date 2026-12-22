'use strict';
const PageDashboard = {
  render(host, api) {
    const d = api.dashboard(), U = UI;
    const max = Math.max.apply(null, d.serie.concat([1]));
    const dias = d.labels || ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
    const U2 = UI; const ic = n => U2.icon(n);
    const card = (v, l, i, c) => '<div class="card kpi"><div><div class="v">' + v + '</div><div class="l">' + l + '</div></div><div class="ico ' + c + '">' + ic(i) + '</div></div>';
    host.innerHTML = U.pageHeader(['Início', 'Dashboard'], 'Dashboard', (api.real ? '' : '<button class="btn pri" data-go="pacientes" data-new>' + ic('plus') + ' Novo doente</button>')) +
      (d.criticos ? '<div class="alertbar" role="alert">' + ic('alert') + '<span>' + d.criticos + ' resultado(s) crítico(s) de gasometria por validar</span><button class="btn" style="margin-left:auto" data-go="laboratorio">Ver resultados</button></div>' : '') +
      '<div class="grid g4" style="margin-bottom:16px">' + card(d.hoje, 'Pacientes hoje', 'users', 'az') + card(d.internados, 'Internados', 'bed', 'vd') + card(d.pendentes, 'Exames pendentes', 'flask', 'am') + card(d.aguardar, 'A aguardar validação ou vínculo', 'clock', 'am') + '</div>' +
      '<div class="grid g3"><div class="card"><h2>Atendimentos nos últimos 7 dias</h2><div class="chart" role="img" aria-label="Gráfico de barras: atendimentos por dia">' +
      d.serie.map((v, i) => '<div class="c"><div style="height:' + Math.round(v / max * 110) + 'px"></div><div>' + dias[i] + ' <b style="color:var(--txt)">' + v + '</b></div></div>').join('') +
      '</div><div class="mut" style="margin-top:8px">' + U.esc(d.nota || 'Dados fictícios de demonstração') + '</div></div>' +
      '<div class="card"><h2>Últimas actividades</h2>' + (d.atividades.length ? d.atividades.map(a => '<div class="act"><time>' + U.fmtDT(a.ts) + '</time><span>' + U.esc(a.t) + '</span></div>').join('') : '<div class="empty">Sem actividade</div>') + '</div>' +
      '<div class="card"><h2>Atalhos rápidos</h2><div class="short"><button class="btn" data-go="pacientes">' + ic('users') + ' Pacientes</button><button class="btn" data-go="laboratorio">' + ic('flask') + ' Pedir gasometria</button><button class="btn" data-go="farmacia">' + ic('pill') + ' Farmácia</button><button class="btn" data-go="relatorios">' + ic('file') + ' Relatórios</button></div></div></div>';
  },
};
