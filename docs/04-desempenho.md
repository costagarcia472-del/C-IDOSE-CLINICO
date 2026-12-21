# Tarefa 1 — Controlo de desempenho

Módulo novo e isolado: `modules/desempenho/` (kpi.js, store.js, service.js). Não altera o módulo de utilizadores nem o código v5.
Tabelas novas: `perf_professionals`, `perf_attendances`, `perf_procedures`, `perf_shifts`, `perf_audit` (todas com UUID e `sync_state`).

## Como o CEIDOSE alimenta o módulo (idempotente por `sourceRef`)
- `addProfessional` (só Direcção): id, nome, função (médico, enfermeiro, técnico de laboratório, recepcionista), serviço.
- `recordAttendance({sourceRef, professionalId, patientId, service, admittedAt, startedAt, endedAt, complete})` e `closeAttendance`.
- `recordProcedure({sourceRef, professionalId, type, qty, at})`.
- `recordShift({professionalId, day, scheduledStart/End, actualStart/End})` (escala e ponto; o ponto só se regista uma vez).
Ligação aos ecrãs v5 (quem chama estes métodos) depende do adaptador, ainda por aprovar.

## Definições dos indicadores
| Indicador | Cálculo |
|---|---|
| Pacientes / atendimentos | pacientes distintos (pseudónimo) / nº de atendimentos no período |
| Tempo médio por atendimento | média de (fim − início) |
| Espera admissão → 1.º atendimento | média de (início − admissão) |
| Produtividade | atendimentos ÷ horas trabalhadas (ponto real) |
| Eficiência | minutos em atendimento ÷ minutos de turno trabalhados |
| Retorno 24 h / 48 h | % de atendimentos seguidos de novo atendimento do mesmo doente no mesmo serviço dentro da janela; só contam atendimentos cuja janela já fechou |
| Protocolos | % de fichas marcadas completas, entre as fichas avaliadas |
| Assiduidade | faltas (turno sem ponto em dia passado), atrasos (> tolerância, por omissão 10 min), horas extra (saída após o fim da escala) |
Sem dados → `null` (mostra "—"). Não há metas nem valores de referência inventados.

## Segurança e privacidade
- Profissional vê só o seu; a Direcção vê todos; o Chefe de Serviço só o SEU serviço (u.service; sem serviço = não vê ninguém). Recusas ficam registadas.
- Sem nomes de doentes: guarda-se só um pseudónimo (HMAC com segredo local) e saídas só têm contagens e tempos.
- `perf_audit`: cada consulta, comparativo, exportação e recusa. Só a Direcção lê; não se edita nem apaga (triggers).
- Registos imutáveis e sem apagar (triggers SQLite).

## Ecrã
Individual (8 cartões, série por dia/semana/mês, procedimentos, assiduidade), Comparativo (serviço/função/profissional), Registo de acessos (Direcção). Filtros: função, serviço, profissional, período. Exportação: `PerfService.export(u, opts, 'xlsx'|'pdf')` (reutiliza o exportador do Financeiro). A demonstração exporta CSV e imprime.

## Testes
`node tests/desempenho.test.js` (23, valores calculados à mão) e `python3 tests/desempenho.ui.test.py` (26, 1366 px e 360 px).
## Limites
Node 16/Windows 7 por confirmar no GitHub Actions (testes aqui correram em Node 22). Demonstração usa dados fictícios gerados no navegador com o mesmo `kpi.js`. A pergunta "falta" depende de haver escala registada.
