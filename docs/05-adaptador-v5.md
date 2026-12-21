# Adaptador v5 (só leitura) — `adapters/v5-readonly/`

Lê a base SQLite do servidor v5 e alimenta Desempenho e Financeiro (que têm bases próprias). Não importa nem altera código do v5.

## As 5 regras e como estão garantidas
1. **Só leitura**: `readonly-db.js` abre o ficheiro em modo só-de-leitura (better-sqlite3 `readonly:true`), faz `PRAGMA query_only=1` e só aceita uma instrução SELECT/WITH. Testado: DELETE/UPDATE/INSERT/DROP/ATTACH/PRAGMA/multi-instrução recusados; o motor recusa escrita mesmo contornando a guarda; SHA-256 do ficheiro e contagens (docs, audit, users, services) iguais antes e depois.
2. **v5 intacto**: pasta própria; o teste calcula o SHA-256 de toda a árvore do v5 antes e depois. Não há código do v5 nem do módulo de utilizadores neste repositório. `tools/v5-make-db.js` apenas importa o servidor v5 para criar bases de teste.
3. **Chefe de Serviço só vê o seu serviço** (`u.service`); Direcção vê todos; recusas ficam no log.
4. **Prova** (`tools/prova-v5.js`, `tests/prova-v5.ui.py`): ver `prova-v5/`.
5. **Node 16**: sem `node:sqlite` fora do fallback de testes; análise estática de APIs recentes; testes corridos com `tests/node16-shim.js` (remove APIs pós-Node 16). Não substitui um teste real em Node 16 (GitHub Actions).

## Mapeamento
| v5 | CÉIDOSE Windows |
|---|---|
| users (categoria medico/enfermeiro + serviço) | perf_professionals (outras categorias ignoradas e listadas; configurável em `categoryMap`) |
| procedures com estado "realizado", não anulados | perf_attendances + perf_procedures + lançamento no Financeiro |
| dialysis | atendimento com duração (durationMin) + procedimento + lançamento (código HD) |
| patients | só para Financeiro (nome) e para o serviço; o Desempenho guarda apenas pseudónimo |
`sourceRef = v5:proc:<id>` / `v5:dial:<id>` → idempotente. Código de preço = `codeMap[typeId]` ou o typeId em maiúsculas; sem preço → fila "Sem preço".

## Limites (honestos)
- **O v5 não tem turnos/ponto**: não há o que ler. Faltas, atrasos, horas extra, produtividade/hora e eficiência ficam "—" até existir fonte de turnos.
- v5 não guarda hora de admissão nem fim do procedimento (excepto diálise) nem "ficha completa": espera, tempo médio (só diálise) e protocolos ficam "—".
- Procedimento anulado no v5 depois de importado: é listado em `anuladosNoV5`, **não** é revertido automaticamente (Desempenho é imutável; estorno no Financeiro é decisão da Facturação).
- Prova feita sobre uma base criada pelo servidor v5 real em ambiente de teste (não há base de hospital aqui). O preço de 120 Kz é de teste.
