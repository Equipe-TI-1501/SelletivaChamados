# 12 — Decisões de arquitetura (ADRs)

Cada decisão traz o contexto, o que foi escolhido e o custo da escolha. Para mudar uma decisão, acrescente uma nova ADR que a substitua; não apague a antiga.

---

## ADR-001 — Integração com a WTI por e-mail, com cópia via regra do Exchange

- **Contexto:** o fluxo de e-mail para `chamados@wticorp.com.br` é obrigatório e não pode mudar para o usuário. Não há integração por API com a WTI no escopo.
- **Decisão:**
  - **Entrada:** uma regra de transporte do Exchange Online envia **cópia oculta** de todo e-mail interno destinado à WTI para uma caixa compartilhada, que a Central lê pelo Graph.
  - **Saída:** chamados abertos no portal são enviados à WTI **por e-mail**, iguais aos do Outlook.
- **Alternativas descartadas:**
  - pedir que os usuários copiem outro endereço: muda o fluxo e depende de disciplina;
  - ler a caixa de cada usuário: exige acesso amplo demais;
  - trocar o endereço da WTI por um da Central que repasse: muda o fluxo e cria um ponto único de falha no caminho da WTI.
- **Consequências:**
  - a WTI continua recebendo exatamente o que recebe hoje;
  - a Central depende da regra do Exchange: se ela for desligada, os chamados por e-mail não aparecem na Central, mas continuam na WTI;
  - o número do chamado na WTI é informado manualmente.

## ADR-002 — Envio à WTI "como o solicitante", com alternativa pela caixa de serviço

- **Contexto:** a WTI registra o remetente como solicitante e responde a ele.
- **Decisão:** `WTI_SENDER_MODE=solicitante` envia com `Mail.Send` em nome do usuário. Se o Microsoft 365 recusar (403/404), o envio cai automaticamente para a caixa de serviço com *Responder para* o solicitante.
- **Consequências:** exige `Mail.Send` nas caixas dos usuários, que deve ser restrito via RBAC for Applications.

## ADR-003 — Tag do assunto sensível a maiúsculas

- **Contexto:** na WTI, só `[SMART]` em maiúsculas leva a *Chamados Smart*.
- **Decisão:** a Central usa a mesma regra (`[smart]` vai para a categoria padrão), e as regras são configuráveis por tag.
- **Consequências:** o mesmo e-mail cai na mesma categoria nos dois sistemas. A tela de configuração avisa quando a tag digitada tem minúsculas.

## ADR-004 — Padrão *outbox* para integrações

- **Contexto:** abrir um chamado não pode falhar porque o Graph está fora, e nenhum envio pode se perder.
- **Decisão:**
  - os efeitos externos (WTI, e-mail, Planner) são gravados em `dbo.FilaIntegracao` **na mesma transação** do chamado;
  - um processador tenta na hora e depois com espera exponencial;
  - itens que esgotam as tentativas ficam visíveis para reprocessar.
- **Alternativas descartadas:**
  - chamar o Graph direto na requisição: lento e frágil;
  - usar um broker (RabbitMQ, Service Bus): infraestrutura extra para o volume da Selletiva.
- **Consequências:** consistência garantida e visibilidade operacional. O envio é assíncrono, normalmente em segundos.

## ADR-005 — Tarefas em segundo plano dentro do processo da API

- **Decisão:** a fila, a leitura da caixa e a limpeza rodam num agendador interno (`jobs/agendador.js`).
- **Consequências:**
  - um único serviço para instalar e monitorar;
  - com várias instâncias, a fila usa `READPAST` e `EmailEntrada.InternetMessageId` é único, então não há processamento duplicado;
  - se um dia for preciso separar, os jobs já são funções isoladas.

## ADR-006 — SQL parametrizado e migrações em SQL puro (sem ORM)

- **Contexto:** a equipe e o DBA trabalham com SQL Server, e o Power BI lê views.
- **Decisão:** usar o driver `mssql` com SQL escrito à mão, sempre parametrizado, e migrações `.sql` numeradas e aplicadas em transação.
- **Consequências:**
  - o DBA consegue revisar exatamente o que roda;
  - as views do Power BI ficam versionadas junto;
  - não há geração automática de migrações.

## ADR-007 — Dois drivers de conexão

- **Decisão:**
  - `tedious` (login SQL por TCP) é o padrão em HML/PRD;
  - `msnodesqlv8` (ODBC, autenticação Windows) fica opcional, para quem não quer login SQL na máquina de desenvolvimento.
- **Consequências:** o script de desenvolvimento configura o caminho com login SQL (TCP + modo misto). A alternativa sem alterar a instância está documentada.

## ADR-008 — Sessão em cookie httpOnly com JWT e versão de sessão

- **Decisão:**
  - JWT assinado num cookie httpOnly/SameSite=Lax, nunca acessível ao JavaScript;
  - o usuário é recarregado a cada requisição e comparado com `VersaoSessao`;
  - CSRF tratado pelo cabeçalho `X-Requested-With`.
- **Consequências:** desativar o usuário ou trocar a senha encerra as sessões na hora, ao custo de uma consulta leve por requisição.

## ADR-009 — SLA em horas úteis calculado na aplicação e gravado no chamado

- **Decisão:**
  - prazos e minutos úteis (1ª resposta, solução, execução) são calculados em `lib/expediente.js` e **gravados** no chamado;
  - datas em UTC;
  - feriados e expediente configuráveis.
- **Consequências:**
  - relatórios e Power BI ficam simples e rápidos, sem lógica de calendário em DAX ou SQL;
  - mudar o expediente não altera chamados já calculados. A mudança de prioridade ou categoria recalcula o chamado.

## ADR-010 — Power BI lendo views com login somente leitura

- **Decisão:** duas views estáveis (`vw_PowerBI_Chamados` e `vw_PowerBI_HistoricoStatus`) com nomes de colunas em português sem acento. O login do Power BI só lê essas views.
- **Consequências:**
  - as tabelas podem evoluir sem quebrar os relatórios, desde que as views mantenham as colunas;
  - a coluna `ProgressoPlanner` reproduz os gráficos do Planner.

## ADR-011 — Central como fonte da verdade do Planner (sincronização de mão única)

- **Decisão:** a Central cria e atualiza tarefas e sobrescreve mudanças feitas direto no Planner.
- **Consequências:**
  - não há conflitos de edição;
  - quem usa o Planner deve atualizar pela Central. Isso está documentado em [06](06-microsoft-planner.md).

## ADR-012 — Portal em React + Vite, sem bibliotecas de componentes ou gráficos

- **Decisão:**
  - componentes próprios com a identidade da Selletiva;
  - gráficos em SVG próprio, com paleta de dados validada e **separada** do vermelho da marca.
- **Consequências:**
  - pacote pequeno (cerca de 111 kB gzip no carregamento inicial) e controle total de acessibilidade (teclado, tabela alternativa, contraste);
  - novos tipos de gráfico precisam ser escritos à mão, seguindo as regras de [08](08-identidade-visual.md).
