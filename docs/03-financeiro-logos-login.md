# Fase 3 — Financeiro (Tarefa 2), logos e login animado

## Financeiro: ficheiros novos
modules/financeiro/store.js (tabelas fin_payers, fin_prices, fin_charges, fin_unpriced, fin_audit), service.js, export.js (Excel .xlsx e PDF sem dependências), tests/financeiro.test.js (16 testes), renderer/pages/financeiro.js.

## Regras implementadas (garantidas pela base de dados quando possível)
- Preços versionados: alterar um preço cria uma nova versão com data de início; o histórico não se altera nem apaga; os lançamentos guardam o preço que tinham.
- Lançamento automático: registerCharge(evento) é chamado quando um procedimento é registado. Cada evento tem um sourceRef único, por isso repetir o evento (sincronização, offline) não duplica. Gasometrias geram um lançamento (attachGas); correcções não geram outro.
- Sem preço, o CÉIDOSE NÃO inventa valor: o evento fica na fila "Sem preço" e vira lançamento quando o preço é definido (com o preço vigente nesse momento).
- Lançamento pago ou isento não pode ser alterado nem apagado (triggers). Correcção = estorno (registo negativo, uma só vez, com motivo) ou ajuste (registo novo, com motivo). Isenção exige motivo.
- Conta do doente: custo por procedimento, por dia de internamento (inclui dias sem custo), total gasto, pago, convénio/isento e em dívida (pendente).
- Relatórios por doente, serviço, profissional, convénio e período; exportação para Excel (.xlsx) e PDF; consulta e exportação ficam na auditoria.
- Só Facturação, Farmácia e Direcção vêem valores; só Facturação e Direcção liquidam, estornam e alteram preços.

## Limites
1. Os lançamentos das diárias de internamento NÃO são gerados sozinhos: o CÉIDOSE tem de chamar registerCharge uma vez por dia (tarefa agendada) e por cada procedimento. Falta ligar aos procedimentos do v5 (adaptador).
2. Valores de preços e convénios na demonstração são fictícios. A moeda é Kz por defeito.
3. A demonstração no navegador usa um espelho em JavaScript da lógica; o módulo Node é que está testado (16 testes). No navegador o Excel sai em CSV e o PDF usa a impressão.
4. Um preço definido para um convénio não é aplicado a outro; falta de preço do convénio vai para "Sem preço".
5. Nada foi testado em Node 16 (não consegui instalá-lo aqui).

## Logos e login
- Imagem 1 (tribal): só em Splash e Login, 180 px de altura, centrada, proporção intacta. Imagem 2 (simplificada): menu lateral e topo (telemóvel), 32 px de altura; com o menu fechado só o círculo.
- Os desenhos não foram alterados. Foram apenas cortadas as margens vazias e o tom de papel off-white foi levado a branco, para o logo encaixar nos fundos claros. Para o menu abriu-se a imagem 2 em duas partes (círculo e nome), lado a lado, para o nome ficar legível a 32 px.
- Login: logo flutua 8 px em 4 s (7 s no telemóvel), onda azul #2563EB muito suave, parallax leve com o rato, zoom ao entrar e depois o Dashboard. Só CSS e JavaScript leve; respeita "reduzir movimento".
- Tema claro forçado (color-scheme: light only), sem slogan dentro do Dashboard, sem scroll horizontal a 360 px (menu em gaveta).

## Testes de interface: 90 verificações (50 + 40) no Chromium
