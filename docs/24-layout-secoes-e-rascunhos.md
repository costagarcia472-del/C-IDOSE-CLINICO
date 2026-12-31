# v0.12.0 — Layout claro, secções minimizáveis e rascunhos automáticos

## Tom escuro
As janelas (modais) ficavam escuras e semitransparentes por uma regra residual do modo noturno (`#mod .dlg{background-color:inherit}`). Agora têm fundo branco opaco. Verificado por varrimento de todas as áreas do sistema.

## Secções do processo do doente
Cada separador é agora uma secção que se **abre e minimiza** (cabeçalho com seta ou botão no topo). Podem estar **várias abertas ao mesmo tempo** (ex.: História clínica + Terapêutica + Balanço hídrico). «Minimizar todas» fecha tudo. Minimizar não perde o que está a ser escrito nem a lista de itens em elaboração.

## Rascunhos automáticos (`renderer/rascunhos.js`)
- Tudo o que se escreve é guardado a cada alteração, neste computador, por utilizador e por contexto (doente + secção, ou janela). O indicador do topo mostra «Rascunho guardado».
- Se a janela ou a aplicação for fechada sem guardar, o texto volta quando se reabre o mesmo contexto («Rascunho recuperado — reveja antes de guardar»).
- Só repõe em campos **vazios** (nunca sobrepõe valores calculados ou preenchidos), e não guarda PIN, palavras-passe, datas nem horas (nunca repõe um carimbo antigo).
- É limpo quando o registo é guardado com sucesso. Expira ao fim de 7 dias.
- O rascunho NÃO é um registo clínico: só os registos guardados contam e são auditados.
