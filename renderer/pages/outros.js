'use strict';
// Telas ainda não construídas: mostram claramente o estado, sem simular funcionalidade.
const PagePlaceholder = {
  render(host, api, key, info) {
    host.innerHTML = UI.pageHeader(['Início', info.group, info.label], info.label) +
      '<div class="card"><h2>' + UI.esc(info.label) + '</h2><p>' + UI.esc(info.msg) + '</p><p class="mut">' + UI.esc(info.note || '') + '</p></div>';
  },
};
