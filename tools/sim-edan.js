#!/usr/bin/env node
'use strict';
// Simulador EDAN i15 autónomo: node tools/sim-edan.js [porta] [hl7|astm]
// O CEIDOSE liga-se a 127.0.0.1:<porta> (modo "cliente"). Comandos no terminal: r (resultado normal), a (alterado), c (crítico), w (pedir worklist), s <estado>, q (sair)
const { Simulator, STATES } = require('../modules/gasometro/simulator');
const port = +process.argv[2] || 6000, protocol = process.argv[3] || 'hl7';
const sim = new Simulator({ protocol, mode: 'server', port, host: '0.0.0.0', ackTimeoutMs: 3000, retries: 3 });
sim.on('order', o => console.log('[pedido] amostra', o.sampleId, 'doente', o.patient.id, o.patient.name));
sim.on('order-cancelled', u => console.log('[pedido cancelado]', u));
sim.on('state', s => console.log('[estado]', s));
sim.start().then(p => {
  console.log('Simulador EDAN i15 (' + protocol + ') a escutar na porta ' + p + '\nComandos: r | a | c | w | s <' + Object.keys(STATES).join('|') + '> | q');
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', async d => {
    const [c, arg] = d.trim().split(/\s+/);
    const first = [...sim.orders.values()][0];
    try {
      if (c === 'r' || c === 'a' || c === 'c') { await sim.sendResult(sim.sampleResult(first, { r: 'normal', a: 'alterado', c: 'critico' }[c])); console.log('[resultado enviado]'); if (first) sim.orders.delete(first.uuid); }
      else if (c === 'w') console.log('[worklist]', await sim.requestWorklist());
      else if (c === 's') sim.setState(arg);
      else if (c === 'q') { sim.stop(); process.exit(0); }
    } catch (e) { console.log('[erro]', e.message); }
  });
});
