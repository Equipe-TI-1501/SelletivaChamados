# 02 — Requisitos da Versão 1 (MVP)

Este documento liga cada item do escopo do MVP (22 itens) aos requisitos funcionais (RF), mostra onde estão implementados e como conferir na homologação. Os requisitos não funcionais (RNF) estão no fim.

Legenda da coluna **Onde**: tela do portal → arquivo principal.

## Requisito obrigatório: fluxo de e-mail da WTI

| Nº | Requisito | Como foi atendido |
|---|---|---|
| RF-00a | E-mail enviado pelo Outlook para `chamados@wticorp.com.br` continua abrindo o chamado na WTI, na categoria *Dashboard* | Nada muda no envio. A WTI recebe o e-mail original e uma regra do Exchange manda uma **cópia oculta** para a caixa monitorada, que a Central lê ([05](05-fluxo-email-wti.md)) |
| RF-00b | Assunto com `[SMART]` (maiúsculas) vai para *Chamados Smart* | Na WTI, igual a hoje. Na Central, regra de tag **sensível a maiúsculas**: `[smart]` e `[Smart]` vão para a categoria padrão, como na WTI |
| RF-00c | Chamado aberto no portal também é criado na WTI "da mesma forma" | Fila `WTI_ENVIAR` envia o e-mail para a WTI com o mesmo assunto, a tag da categoria e o solicitante como remetente (`WTI_SENDER_MODE=solicitante`) |
| RF-00d | Categoria de destino configurável para "só o e-mail da WTI" e para `[SMART]` | Administração → Categorias e e-mail WTI: regra padrão e regras por tag (`PadraoEmailWti` e `TagAssuntoWti` em `dbo.Categoria`) |

## Os 22 itens do MVP

| # | Item | Requisitos funcionais | Onde |
|---|---|---|---|
| 1 | Identidade visual | Cores, fontes (Montserrat e Open Sans) e logo da Selletiva em todas as telas, nos e-mails e nos PDFs | [08](08-identidade-visual.md) → `frontend/src/estilos/` |
| 2 | Login e controle de acesso | Login com e-mail e senha. Login Microsoft opcional (`SSO_ENABLED`). Três perfis (Usuário, Técnico, Administrador). Troca de senha obrigatória no 1º acesso. "Esqueci minha senha" e convite por link válido por 1 hora. Bloqueio após muitas tentativas | Login → `modulos/auth`, `middlewares/autenticacao.js` |
| 3 | Painel administrativo de departamentos | Criar, editar e desativar departamentos. E-mail da equipe para avisos de novos chamados. Plano e bucket do Planner | Administração → Departamentos |
| 4 | Departamentos | Todo chamado pertence a um departamento. Técnicos só veem e atendem os departamentos em que estão na equipe | `dbo.UsuarioDepartamento`, `podeVerChamado` em `chamados.servico.js` |
| 5 | Abertura de chamados | Pelo portal (Abrir chamado) e pelo e-mail da WTI (item RF-00) | Abrir chamado → `NovoChamado.jsx`, `POST /api/chamados` |
| 6 | Painel administrativo de categorias | Criar, editar e desativar categorias. Regras de roteamento do e-mail da WTI | Administração → Categorias e e-mail WTI |
| 7 | Categorias | Categoria por departamento com prioridade sugerida, SLA próprio opcional, envio à WTI (sim/não) e tag do assunto | `dbo.Categoria` |
| 8 | Campos obrigatórios | Departamento, categoria, prioridade, título (5 a 200 caracteres), descrição (10 caracteres ou mais), data e hora da ocorrência, setor. Ramal opcional. Validação na tela **e** no servidor (zod), com a mensagem ao lado do campo | `esquemaAbertura` em `chamados.rotas.js` |
| 9 | Tooltips | Ícone ⓘ com explicação nos campos e indicadores. Abre com mouse ou teclado, fecha com Esc e se ajusta para caber na tela | componente `Dica` em `componentes/ui.jsx` |
| 10 | Anexos | Até 5 arquivos de até 10 MB por envio, na abertura e na conversa. Extensões permitidas: imagens, PDF, Office, TXT/LOG, ZIP e e-mails (.msg/.eml). Anexos dos e-mails da WTI também entram | `middlewares/anexos.js` |
| 11 | Data e hora da ocorrência | Campo obrigatório, nos últimos 12 meses e não no futuro. Aparece no detalhe e nas exportações | `DataOcorrencia` |
| 12 | Painel de administração | Área de Administração (usuários, departamentos, categorias e e-mail WTI, SLA e expediente, integrações) e **Painel de indicadores** | menu lateral, seção Administração; `Painel.jsx` |
| 13 | Mudança de status | Novo → Em andamento → Aguardando → Concluído ou Cancelado, com reabertura. Comentário obrigatório para concluir, cancelar e reabrir. Resposta do solicitante tira o chamado de "Aguardando" | `alterarStatus` em `chamados.servico.js` ([01](01-visao-geral.md#ciclo-de-vida-do-chamado)) |
| 14 | Atribuição | Escolher responsável dentro da equipe do departamento, "Assumir este chamado" e atribuição automática de quem coloca em andamento | painel Atendimento do chamado |
| 15 | Histórico para técnicos | Linha do tempo completa: abertura, status, responsável, prioridade, categoria, Nº WTI, notas internas e SLA recalculado | detalhe do chamado → Histórico |
| 16 | Histórico para usuários | A mesma linha do tempo **sem** os itens internos, e a conversa sem notas internas | filtro `Interno = 0` no servidor |
| 17 | Notificações de abertura e atualização | Abertura: solicitante, equipe do departamento e e-mail do departamento. Mudança de status: solicitante. Atribuição: novo responsável. Resposta: o outro lado da conversa | `notificacoes.servico.js` |
| 18 | Exportação Excel, CSV e PDF | Excel completo (abas Resumo, Chamados, Histórico de status, Por departamento, Por categoria, Por responsável). CSV para Excel (`;`) e para Power BI (`,`). CSV do histórico de status. PDF de relatório e PDF de cada chamado | Relatórios e exportação ([07](07-relatorios-e-power-bi.md)) |
| 19 | Integração com o Microsoft Planner | Cada chamado vira uma tarefa no plano do departamento. Título, prioridade, progresso, prazo e responsável ficam sincronizados | [06](06-microsoft-planner.md) |
| 20 | Notificações na plataforma | Sino no topo com contador, lista de notificações, "marcar todas como lidas" e link para o chamado | sino e tela Notificações |
| 21 | Notificações no Outlook | E-mails com a identidade da Selletiva (abertura, status, respostas). Responder ao e-mail mantendo `[Chamado #N]` no assunto adiciona a resposta à conversa | `modelos-email.js`, `caixa-entrada.js` |
| 22 | Comunicação com a TI pelo chamado | Conversa no chamado com anexos, notas internas da equipe e respostas por e-mail | detalhe do chamado → Conversa |

### Indicadores que substituem o Planner

O painel e as exportações trazem o que o Planner oferecia (status agrupado em Não iniciado, Em andamento, Atrasado e Concluído, além de tarefas por bucket, por membro e por prioridade) e o que ele não tem:

- SLA de 1ª resposta e de solução (cumprido / violado);
- tempo médio e mediana em **horas úteis**, incluindo o tempo de execução (do início do atendimento até a conclusão);
- taxa de reabertura;
- idade da fila em aberto;
- volume por setor do solicitante e por origem (portal ou e-mail);
- os mais atrasados.

## Requisitos não funcionais

| Nº | Requisito | Como foi atendido |
|---|---|---|
| RNF-01 | Stack JavaScript | Node.js 20.12+ (Express 5) e React 19 (Vite) |
| RNF-02 | Banco Microsoft SQL Server | Migrações SQL versionadas, conexão por login SQL (`tedious`) ou autenticação Windows (`msnodesqlv8`) |
| RNF-03 | Três ambientes, cada um com seu banco | `Banco_Selletiva_Chamados_DEV` (localhost), `_HML` e `_PRD` (servidor da Selletiva), configurados por `backend/.env.<ambiente>` ([04](04-ambientes-e-banco-de-dados.md)) |
| RNF-04 | Segurança | Senhas com bcrypt (custo 12), sessão em cookie httpOnly/SameSite, proteção CSRF, CSP, limite de tentativas de login, menor privilégio no banco ([09](09-seguranca.md)) |
| RNF-05 | Confiabilidade das integrações | Fila *outbox* gravada na mesma transação do chamado, com novas tentativas e espera exponencial. Itens que falharam podem ser reprocessados pela tela |
| RNF-06 | Sem duplicidade | O mesmo e-mail nunca gera dois chamados (`InternetMessageId` único). Os e-mails que a própria Central envia à WTI são ignorados na leitura |
| RNF-07 | Fuso e expediente | Datas gravadas em UTC e mostradas no horário de Brasília. SLA em horas úteis com expediente e feriados configuráveis |
| RNF-08 | Acessibilidade | Navegação por teclado, foco visível, rótulos e mensagens de erro ligados aos campos, gráficos com alternativa em tabela, contraste AA, respeito a "reduzir movimento" |
| RNF-09 | Responsividade | Layout de 390 px (celular) a telas grandes. Tabelas viram cartões no celular. Verificado com capturas automáticas sem rolagem horizontal |
| RNF-10 | Dados para BI | Views `vw_PowerBI_Chamados` e `vw_PowerBI_HistoricoStatus`, com login somente leitura |
| RNF-11 | Rastreabilidade | Histórico de todas as alterações do chamado e registro de cada e-mail recebido (`dbo.EmailEntrada`) |
| RNF-12 | Documentação | Esta pasta `docs/`, atualizada junto com o código |

## Roteiro rápido de homologação

1. Abra um chamado pelo portal numa categoria do Smart e confira:
   - o `.eml` para a WTI com `[SMART]` no assunto (Integrações → Fila; em HML, arquivo em `backend/tmp/emails`);
   - o aviso no sino da equipe.
2. Em **Integrações → Simular e-mail**, envie:
   - um e-mail sem tag, que deve cair em *Dashboard*;
   - um com `[SMART]`, que deve cair em *Chamados Smart*;
   - um com `[smart]`, que deve cair em *Dashboard*.
3. Como técnico:
   - assuma o chamado, responda, coloque em "Aguardando" e responda como solicitante: o chamado volta para "Em andamento";
   - conclua com comentário.
4. Exporte o Excel e o CSV para Power BI e confira as colunas `ProgressoPlanner` e `SlaResolucaoCumprido`.
5. Rode o teste de fumaça: `node backend/tests/fumaca.mjs --url=<api> --email=<admin> --senha=<senha>`.
