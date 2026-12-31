# CÉIDOSE para Windows

Plataforma de apoio à gestão clínica para a UTI e os serviços de internamento. Aplicação Electron 22 (Windows 7 a 11), base local SQLite, funciona sem internet. Lê o v5 apenas em leitura e nunca o altera.

## Novidades da versão 0.12.0
Janelas sem tom escuro; secções do processo minimizáveis (várias abertas em simultâneo); rascunhos automáticos. Ver docs/24-layout-secoes-e-rascunhos.md.

## Novidades da versão 0.11.0
Processo estilo V3.3: História clínica, Exame físico, Exames por categorias, Balanço hídrico ligado à terapêutica (> 50 ml automático), CURB-65, Diálise/CRRT numa só aba, Estatísticas, impressão do processo; modo noturno removido. Ver docs/23-processo-v3-3.md.

## Como obter o instalador (.exe)
1. Envie o conteúdo desta pasta para um repositório GitHub (veja "Enviar para o GitHub").
2. Abra o separador **Actions**. O fluxo `build-windows` corre sozinho a cada envio (ou use **Run workflow**).
3. Quando terminar, abra a execução e, em **Artifacts**, descarregue `CEIDOSE-instalador`. Dentro estão `CEIDOSE-Setup-<versão>-x64.exe` (64 bits) e, se a compilação o permitir, `...-ia32.exe` (32 bits).

O fluxo tem cinco blocos: `verificar` (diz que ficheiro falta), `smoke-node16` (prova em Node 16), `testes` (Node 22), e `build` (gera o instalador). Os testes não bloqueiam o instalador.

## Enviar para o GitHub
**Opção mais simples (Windows): `ENVIAR-PARA-GITHUB.bat`.** Precisa do programa *Git para Windows* (https://git-scm.com). Duplo clique, cole o endereço do repositório quando pedido e entre na conta GitHub quando a janela abrir.

**Opção sem programas:** no repositório, *Add file → Upload files* e arraste o **conteúdo** da pasta (inclua a pasta oculta `.github`; no Explorador, *Ver → Itens ocultos*). Não envie o zip.

Se faltar algum ficheiro, o bloco `verificar` falha e lista exactamente quais.

## Primeiro arranque
Sem utilizadores, o ecrã de entrada pede nome e PIN (6 a 12 algarismos) da Direcção. Só funciona uma vez. Os restantes utilizadores criam-se em Configurações → Criar utilizador.

## O CÉIDOSE é o sistema principal
Doentes, internamento, actos, dispositivos e farmácia gravam-se no CÉIDOSE. O v5 só importa histórico (leitura; nunca é alterado). Em Configurações (Direcção): escolher a base do v5, **Testar ligação** e **Importar do v5 agora**. Sem configuração aparece «v5 não configurado». Detalhe em `docs/15-paginas-da-aplicacao.md`.

## Configuração
Ficheiro `ceidose.config.json` na pasta de dados da aplicação (`%APPDATA%\CEIDOSE`). Exemplo em `docs/ceidose.config.exemplo.json`. Principais campos: `v5.dbFile` (caminho do ficheiro `ceidose.sqlite` do servidor v5, para importar), `avaliacao.modo` (`producao` por defeito: só calculam scores com validação clínica registada), `sessaoInactividadeMin`, `moeda`.

## Comandos (programadores)
- `node tests/run-all.js` — testes (Node 22). Interface: `python tests/real-pages.test.py` (Playwright).
- `node tools/verificar-projecto.js` — confirma que o projecto está completo.
- `python renderer/build_real.py` — gera `dist/index.html`.
- `node tools/criar-utilizador.js <db> <id> "<Nome>" <papel> <PIN> [serviço]`.

## Limitações conhecidas
- A interface real liga Avaliação clínica e Sistema. Financeiro, Desempenho, Laboratório e Pacientes têm canais IPC mas ainda não têm página.
- Ligação ao analisador por cabo série (serialport) não está incluída; a ligação por rede está.
- Sincronização com servidor central: não implementada.
- Nenhum score calcula em produção até a Direcção registar a validação clínica assinada (ver `docs/`).
- O CÉIDOSE apoia a decisão clínica; não diagnostica nem prescreve.

## Novidades da versão 0.4.0 (fase 14)
- Notas clínicas **SOAP** e **DARP** na ficha do doente (imutáveis, anulação com motivo, auditoria). Ver `docs/15-paginas-da-aplicacao.md`.
- Idade do doente corrigida e robusta (anos/meses/dias, «—» se desconhecida, editável).

## Novidades da versão 0.5.0 (fase 14 UCI)
- **UCI › CRRT**: sessões (Fresenius 5008, Aquarius+, PrismaFlex), evolução hora a hora com alerta PTM > 150, balanço hídrico por turno e 24 h, tudo imutável, com PIN e auditoria. Ver `docs/16-uci-crrt.md`.

## Novidades da versão 0.6.0
- **Controlo da Microbiota** (Kanban, antibiograma S/I/R + CIM, alertas MRSA/ESBL/KPC/multirresistente/mesma bactéria, validação, laudo PDF), menu agrupado com Favoritos/Recentes, pesquisa global, atalhos, ícones SVG e **modo noturno por utilizador**. Ver `docs/17-microbiota-e-interface.md`.

## Novidades da versão 0.7.0
- **Terapêutica**: calculadora farmacológica (ml/h, bólus, preparação, zonas de segurança, limites pediátricos), elaboração de prescrição estruturada com avisos pela condição do doente, assinatura com PIN, folha PDF e anulação com motivo. Ver `docs/18-terapeutica.md`.
- Catálogo em `config/farmacos.json`: todos os fármacos, doses e regras estão **por validar** até a chefia clínica/Farmácia os assinar. O sistema calcula e avisa; não prescreve nem decide.

## Novidades da versão 0.10.0
**Processo do paciente** (estrutura do CEIDOSE V5): ao clicar num doente abre-se o processo, com os separadores Processo, Terapêutica, Gasometria, Scores, Procedimentos, Administrações, Diálise (prescrição guiada + calculadora), CRRT e Microbiota. Tudo o que é intervenção clínica passou para dentro do processo: **Terapêutica, Calc. dialítica, Prescr. diálise e CRRT já não estão no menu lateral.** A Terapêutica e a Gasometria seguem o V5 DEMO (mesmo desenho e funcionamento; motor de interpretação ácido-base do V5) e acrescentam o histórico completo das anteriores (incluindo prescrições estruturadas antigas e resultados do analisador i15), com anulação e motivo. Detalhes em `docs/22-processo-do-paciente.md`.

## Novidades da versão 0.9.0
Prescrição dialítica guiada (módulo «Prescr. diálise»): peso do processo, exames da gasometria validada e do novo registo de análises, bloqueio com lista do que falta, avisos (fracção de filtração, coagulação, citrato, UF vs hemodinâmica), dose prescrita e dose realmente entregue com as paragens da sessão, proposta com aprovação do médico por PIN e instantâneo versionado para auditoria. Ver docs/20-prescricao-dialitica-guiada.md. Só ficheiros e tabelas novos.

## Novidades da versão 0.8.0
- **Calculadora dialítica** (HD/HDF no Fresenius 5008; CRRT no PrismaFlex e Aquarius+): UF, HDF, Kt/V, dose em ml/kg/h, filtração, dose corrigida, consumo de sacos, com fórmula e fonte em cada etapa. Ver `docs/19-calculadora-dialitica.md`. Limites de máquina só onde confirmados; o resto por preencher em `config/dialise.json`.
