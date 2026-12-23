# CÉIDOSE para Windows — páginas, dados e importação do v5 (fase 13)

## Princípio
O **CÉIDOSE é o sistema principal**: doentes, internamentos, actos, dispositivos e farmácia são gravados na base local do CÉIDOSE (`ceidose.db`, em `%APPDATA%\CEIDOSE`). O **v5 só serve para importar histórico**: é aberto em modo só de leitura e nunca é alterado (testado: o ficheiro do v5 fica com o mesmo SHA-256 depois de testar e importar).

## Configurar o v5
1. Abra `%APPDATA%\CEIDOSE\ceidose.config.json` (ver `docs/ceidose.config.exemplo.json`) e preencha:
   ```json
   { "v5": { "dbFile": "C:\\CEIDOSE-V5\\data\\ceidose.sqlite", "dir": "C:\\CEIDOSE-V5" } }
   ```
   `dbFile` = base de dados do v5; `dir` = pasta do v5 (usada só para calcular os scores com o mesmo motor do v5).
   **Alternativa sem editar ficheiros:** entre como Direcção → *Configurações* → «Importar histórico do v5» → *Escolher…* → *Guardar*. O programa escreve o ficheiro por si.
2. **Testar ligação**: abre o v5 só para leitura e mostra quantos doentes, actos, dispositivos e medicamentos tem. Se o ficheiro não existir ou não for do v5, diz porquê.
3. **Importar do v5 agora**: copia para o CÉIDOSE doentes, internamentos, actos, dispositivos, medicamentos, movimentos e administrações; calcula sinais vitais/scores do histórico; regista profissionais no Desempenho e cobranças no Financeiro.
   - Importar de novo **não duplica** (cada registo tem uma referência de origem única) e **não sobrepõe** o que já foi editado no CÉIDOSE.
   - Sem configuração, o ecrã diz **«v5 não configurado»** e o botão de importar fica desligado. O resto da aplicação funciona normalmente sem v5.

## O que cada área faz (todas gravam, com permissões e auditoria)
| Área | Quem grava | Notas |
|---|---|---|
| Pacientes | Enfermagem, Médico, Direcção, Chefe de Serviço | Novo doente (processo automático e único; recusa duplicados), editar, admitir, transferir de cama, alta com desfecho. Chefe de Serviço só no seu serviço. |
| Atendimento | Enfermagem, Médico, Direcção | Regista actos (catálogo em `config/actos.json`; a Direcção acrescenta tipos). O executante é o utilizador com sessão. Cada acto alimenta o **Desempenho** e gera a **cobrança** (sem preço fica pendente). Os actos não se apagam: **anulam-se com motivo**, o que estorna a cobrança. |
| Internamento | Enfermagem, Médico, Direcção | Doentes internados, dispositivos (inserir/remover), sessões de diálise. Cama única por serviço. |
| Farmácia | Farmacêutico e Direcção (stock); Enfermagem/Médico/Direcção (administrar) | Medicamentos, entradas/saídas (saída exige motivo; stock nunca fica negativo), administração baixa o stock; anular devolve-o. Alertas de stock mínimo e validade. |
| Relatórios | Leitura: Direcção e Chefe de Serviço | Totais agregados, sem nomes de doentes; CSV. |
| Avaliação clínica | Enfermagem, Médico, Direcção | Usa os doentes internados do CÉIDOSE. |
| Laboratório / EDAN i15 | Laboratório, Enfermagem, Médico, Direcção | **Só TCP/IP** (IP e porta). Liga ao arrancar se houver configuração. |
| Financeiro, Desempenho | conforme perfil | Alimentados pelos actos registados e importados. |

## Garantias
- **IDs únicos:** chave primária + UUID v4 em tudo o que se cria; `source_ref` único para o que vem do v5; processo de doente único.
- **Sem apagar:** doentes, internamentos, actos, movimentos de stock e administrações não se apagam (triggers na base). Anula-se com motivo.
- **Auditoria imutável** (`cl_audit`): quem fez o quê e quando, incluindo recusas por permissão. Só a Direcção a lê.
- **Permissões** aplicadas no processo principal (a interface só esconde botões).
- **Primeiro arranque:** «Criar e entrar» cria a Direcção; qualquer erro aparece escrito no ecrã e fica em `ceidose.log` (também erros internos da interface).

## Limites conhecidos
- Anular um acto estorna a cobrança e lança -1 nos procedimentos do Desempenho, mas a contagem de «atendimentos» já registada não é apagada (histórico imutável).
- Doentes novos (não importados) não têm gasometrias do v5; as do i15 entram pelo módulo Laboratório.
- Sincronização com servidor central, turnos/ponto e cobranças diárias automáticas (diária de internamento) ainda não existem.
- O catálogo de actos e os preços são pontos de partida: a chefia clínica e a Facturação devem rever.
- Protocolo e comandos do i15 têm de ser confirmados com o manual do equipamento.
- Electron, Windows 7 e o i15 real só se confirmam na sua máquina.


## Notas clínicas SOAP e DARP (fase 14)
Na **ficha do doente** (Pacientes → doente → «Notas clínicas») registam-se notas em dois formatos:

| Formato | Campos | Uso habitual |
|---|---|---|
| **SOAP** | **S** Subjectivo (o que o doente diz) · **O** Objectivo (o que se vê/mede: sinais vitais, exame) · **A** Avaliação (diagnóstico/impressão clínica) · **P** Plano (tratamento, exames, retorno) | Notas médicas e gerais |
| **DARP** | **D** Dados · **A** Acção · **R** Resposta · **P** Plano | Enfermagem (mais curto) |

- Quem escreve: Enfermagem, Médico e Direcção (as mesmas permissões dos actos). O Chefe de Serviço lê e pode anular as do seu serviço. Laboratório, Facturação e Farmácia não têm acesso.
- Pelo menos dois campos preenchidos; hora não pode ser futura nem anterior à admissão.
- O botão «Inserir últimos sinais vitais registados» copia apenas valores que existem no registo; nunca inventa valores.
- As notas são **imutáveis** (a base de dados recusa alterar ou apagar). Para corrigir: **Anular nota** (motivo obrigatório, mín. 5 caracteres) e registar nova. Registo e anulação ficam na auditoria clínica.
- O CÉIDOSE não faz diagnósticos nem prescrições: o texto é sempre do profissional.

## Idade do doente
Mostra-se como «N anos»; abaixo de 2 anos em meses; abaixo de 1 mês em dias; sem dado = «—» (nunca 0). A idade e a data de nascimento são editáveis em «Editar» (Direcção, Médico, Enfermagem, Chefe de Serviço do serviço). Com data de nascimento, a idade é calculada na hora.
