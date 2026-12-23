# UCI › CRRT (v0.5.0)

Módulo novo: tabelas novas (`crrt_sessions`, `crrt_evols`, `crrt_balance`, `crrt_audit`), tela nova (**UCI › CRRT**, menu «Clínico») e canais novos (`crrt:*`). SOAP/DARP, Farmácia, Financeiro e Auditoria existentes não foram alterados.

**Quem acede:** Médico e Enfermagem registam; Chefe de Serviço consulta e anula só no seu serviço; Direcção consulta, anula e lê a auditoria CRRT. Laboratório, Facturação e Farmácia não vêem a tela.

## Sessão
Doente internado · Máquina (Fresenius 5008, Aquarius+, PrismaFlex) · Kit (catálogo da máquina ou «Outro kit…») · Terapia (CVVH, CVVHD, CVVHDF, SCUF) · Início, Fim (opcional; também «Terminar sessão»), Tempo programado · Fluxo de sangue · Dializado, Reposição pré e pós, Perda de fluido (ml/h) · Anticoagulação (Sem, Heparina com ml/h e bolo, Citrato) · Temperatura.
- **Perda total objectivo (ml)** = perda de fluido (ml/h) × tempo programado (h). Automático.
- **Dose total (ml/kg/h)** = (dializado + pré + pós + perda de fluido) ÷ peso. Automático, **só informativo** (não é prescrição); sem peso registado não se calcula.
- Um doente só pode ter uma sessão em curso. O módulo não altera o internamento.
- **Kits:** `config/crrt.json`. Só o PrismaFlex vem preenchido (M60, M100, M150, ST60, ST100, ST150, oXiris). Para Fresenius 5008 e Aquarius+ a equipa deve acrescentar os kits confirmados com o manual/fornecedor; até lá usa-se «Outro kit…» (texto livre). Nada foi assumido.

## Evolução hora a hora
Hora, pressão de entrada, retorno, PTM, queda de pressão, perda/dializado/reposição **acumulados**, observação. **PTM > 150 mmHg** (limite em `config/crrt.json`) mostra «Verificar filtro» no formulário, na evolução, no detalhe, na lista e numa faixa no topo. Os acumulados nunca diminuem e a hora não recua nem é futura.

## Balanço hídrico
Entradas: soro, medicação, dieta, sangue, reposição CRRT. Saídas: urina, perda CRRT, drenos, fezes. **Reposição e perda CRRT são lançadas automaticamente** pela diferença entre evoluções (não se escrevem à mão, para não duplicar). Totais por turno de 8 h (Manhã 07–15, Tarde 15–23, Noite 23–07) e 24 h (07:00–07:00, hora local). Só contam lançamentos não anulados.

## Regras
- **Imutável:** a base de dados recusa apagar e alterar. Erro = **anular com motivo** (mín. 5 caracteres). Só se anula a última evolução (os acumulados seguintes dependem dela); anular a sessão anula as evoluções e os lançamentos automáticos.
- **PIN em cada gravação** (assinatura). PIN errado: nada é gravado e a tentativa fica auditada; 5 falhas em 10 min bloqueiam novas tentativas.
- **Auditoria CRRT** própria e imutável (só a Direcção lê).
- Offline, tema claro, sem scroll horizontal a 360 px.
