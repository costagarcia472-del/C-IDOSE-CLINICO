# v0.6.0: Microbiota, navegação, ícones e modo noturno

## Ficheiros novos
`modules/microbiota/{store,service,laudo-pdf}.js` · `config/microbiota.json` · `renderer/pages/microbiota.js` · `renderer/v6/v6.js` · `renderer/v6/v6.css` · `tests/microbiota.test.js` · `tests/microbiota.ui.test.py` · este documento.
**Ligações mínimas (só acrescentadas, nada removido)** em `app/ipc.js`, `app/services.js`, `renderer/real-api.js`, `renderer/shell-real.js` e `renderer/build_real.py`. O código, as tabelas e as telas anteriores não foram reescritos.

## Tabelas novas (todas com UUID)
`micro_culturas` · `micro_identificacoes` · `micro_antibiogramas` · `micro_alertas` · `micro_logs`. Têm `sync_state` e `updated_at` (preparam a sincronização sem duplicar: o UUID identifica o registo). **A sincronização com servidor central continua por implementar.**

## Fluxo da Microbiota
Amostra (urina, sangue, fezes, secreção, pus, escarro, líquor) → Sementeira (meios Sangue, MacConkey, CLED, Chocolate; data/hora; quem semeou) → Incubação 24/48/72 h com contador (pode prolongar) → Identificação (microrganismo, método, UFC/mL, marcadores ESBL/KPC/MRSA confirmados, «sem crescimento», «contaminação») → Antibiograma em grelha clicável **S verde, I amarelo, R vermelho + CIM** → Enviar para validação → **Validação por outra pessoa** (dupla verificação) → **Laudo PDF** (offline).
- **Quadro Kanban:** A Semear · Em Incubação · A Validar (cartão com doente, cama, amostra, contador, alertas, botão de acção).
- **Perfis:** Laboratório e Direcção sementeira/leitura/validação; Enfermagem, Laboratório e Direcção registam amostras; Médico, Chefe de Serviço (só o seu serviço) consultam; Facturação e Farmácia sem acesso.
- **Imutável:** a base recusa apagar/alterar; erro = anular com motivo (mín. 5 caracteres); substituir um resultado anula o anterior. Auditoria em `micro_logs` (só a Direcção lê).

## Alertas (triagem; suspeita a confirmar pelo laboratório)
| Alerta | Critério (editável em `config/microbiota.json`) |
|---|---|
| MRSA | *Staphylococcus aureus* com Oxacilina ou Cefoxitina = R; ou marcador MRSA confirmado |
| ESBL | Enterobacterales com Ceftriaxona, Cefotaxima ou Ceftazidima = R; ou marcador ESBL |
| KPC | Enterobacterales com Meropenem, Imipenem ou Ertapenem = R; ou marcador KPC |
| Multirresistente | Não sensível (I ou R) em 3 ou mais classes de antibióticos |
| Mesma bactéria | 2 ou mais doentes com o mesmo microrganismo no mesmo **serviço** (o sistema não tem campo «enfermaria») em 7 dias (data de colheita) |
O sistema **não calcula S/I/R** (é registado pelo laboratório) e **nunca diagnostica**. Os critérios têm de ser revistos e assinados pelo responsável do laboratório antes de uso clínico. Se um resultado é corrigido e o critério deixa de se verificar, o alerta fica anulado.

## Navegação e identidade
- Menu lateral fixo e recolhível, ícones SVG + texto, agrupado: Principal, Clínico, Gestão, Sistema. Estado activo com cor e barra lateral. **Favoritos** (estrela no item) e **Recentes** no topo.
- Barra superior: pesquisa global (Enter abre o 1.º resultado; `/` ou Ctrl+K foca), hospital (`hospitalNome` em `ceidose.config.json`), utilizador + função, notificações (alertas de microbiologia activos e gasometrias críticas), Online/Offline, estado de gravação (A guardar / Guardado / Erro; «Sincronizado» só existirá quando houver servidor), Sair.
- Atalhos: Tab, Enter (confirma modal), Esc (fecha), **Ctrl+S** guarda, **Ctrl+N** novo, Ctrl+K pesquisa.
- Botão de acção principal **verde** no canto superior direito de cada tela. Faixa samacaca 6 px a 15 % só no topo e na aba activa.
- Não há emojis na interface (teste automático).

## Modo noturno
Botão sol/lua («Noturno»/«Claro») na barra superior; **memória por utilizador** (`localStorage`, neste computador). Sem preferência guardada: claro de dia; entre as 19:00 e as 07:00 arranca noturno. Troca por 1 classe (`body.noturno`) com `--bg`, `--card`, `--text`, `--border`. Fundos `#121826` e `#1A2233`, texto `#E5E7EB`, sem preto nem branco puros; alertas em tons suaves; o ecrã de arranque não pisca branco quando o último tema foi noturno. Os logótipos (fornecidos com fundo branco) ficam sobre uma placa cinzenta suave, sem alterar o ficheiro.
Redução de luz azul: paleta sem azuis saturados e sem brancos; um filtro verdadeiro de luz azul é função do Windows (Luz nocturna).

## Como testar
1. **Offline:** desligue a rede (ou use o modo avião) e abra o CÉIDOSE: tudo funciona; o indicador mostra «Offline». Registe uma amostra: fica «Guardado» localmente.
2. **Fluxo:** Enfermagem: Microbiota > Nova amostra > Registar amostra (3 cliques). Laboratório 1: cartão «Registar sementeira» > escolher meios > Guardar; «Ler / identificar» > Guardar identificação > clicar S/I/R > Ctrl+S > Enviar para validação. Laboratório 2: «Validar» > Validar > Emitir laudo PDF.
3. **Dois modos:** botão sol/lua em qualquer tela; saia e entre com outro utilizador (cada um mantém o seu modo).
4. **3 cliques:** qualquer função = menu (1) > botão/cartão (2) > guardar/confirmar (3); alertas: sino (1) > item (2) > Reconhecer (3).
5. **Testes automáticos:** `node tests/microbiota.test.js` e `python3 tests/microbiota.ui.test.py` (1366×768 e 1920×1080, claro e noturno, sem scroll horizontal).
