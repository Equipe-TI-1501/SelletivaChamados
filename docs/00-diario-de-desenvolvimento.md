# 00 — Diário de desenvolvimento

Registro do que foi feito, em que ordem e por quê. As entradas mais recentes ficam no fim.

---

## 02/12/2026 — Base do projeto, banco e regras do fluxo da WTI

**Pedido:**

- uma central de chamados no estilo do Desk Manager, com a identidade visual da Selletiva;
- **manter o fluxo de e-mail da WTI**: sem tag vai para *Dashboard*, `[SMART]` vai para *Chamados Smart*;
- acabar com a cópia manual para o Planner, com indicadores e exportação para o Power BI;
- JavaScript + SQL Server, em três ambientes;
- 22 itens no MVP.

Feito:

- **Estrutura:**
  - monorepo npm com `backend` (Node.js + Express 5) e `frontend` (React 19 + Vite);
  - configuração por ambiente em `backend/.env.<ambiente>`, com validação que impede subir HML/PRD mal configurado.
- **Banco:**
  - migração `0001` com usuários, departamentos, categorias, chamados, conversa, anexos, histórico, notificações, fila e e-mails recebidos;
  - migração `0002` com as views do Power BI;
  - seed idempotente com as categorias **Dashboard** (padrão dos e-mails) e **Chamados Smart** (`[SMART]`).
- **Scripts:**
  - `configurar-sqlserver-dev.ps1`: banco local com a senha do desenvolvedor;
  - SQL de HML/PRD para o DBA (logins separados para aplicação, migração e Power BI);
  - script do Exchange Online para a cópia dos e-mails da WTI.
- **Regras de negócio:**
  - SLA em horas úteis (expediente + feriados nacionais calculados, inclusive Carnaval, Sexta-feira Santa e Corpus Christi);
  - roteamento por tag sensível a maiúsculas, como na WTI;
  - padrão *outbox* para WTI, e-mail e Planner;
  - leitura da caixa monitorada, com tratamento de respostas `[Chamado #N]` e de ecos.
- **Segurança:** bcrypt, sessão em cookie httpOnly com revogação imediata, CSRF por cabeçalho, CSP, limite de tentativas, anexos por lista de extensões e download forçado.
- **Relatórios:** painel, Excel (com abas e tabelas), CSV no formato pt-BR e no do Power BI, PDF do relatório e de cada chamado.

Validação:

- **40 testes unitários** (expediente, feriados, roteamento de e-mail, CSV, senha, limpeza de respostas de e-mail);
- **teste de fumaça ponta a ponta** (`backend/tests/fumaca.mjs`) com **42 verificações**, incluindo o fluxo obrigatório:
  - sem tag → Dashboard;
  - `[SMART]` → Chamados Smart;
  - `[smart]` → Dashboard;
  - fora do escopo → ignorado;
  - resposta → comentário.

## 02–03/12/2026 — Portal (frontend)

- **Telas de acesso:** login (com Microsoft opcional), primeiro acesso, esqueci minha senha, troca obrigatória.
- **Chamados:**
  - lista com abas (fila da equipe, atribuídos a mim, abertos por mim), filtros e exportação;
  - abertura com campos obrigatórios, dicas, cartões de prioridade com o SLA e anexos;
  - detalhe com conversa, notas internas, painel de atendimento, SLA, WTI, histórico e PDF.
- **Gestão:**
  - **Painel de indicadores**: 8 indicadores e 9 gráficos em SVG próprio, com paleta validada para daltonismo e "Ver tabela" em todos;
  - **Relatórios e exportação**: formatos e guia do Power BI.
- **Administração:**
  - usuários: perfis, departamentos, senha temporária e convite;
  - departamentos: Planner;
  - categorias e regras do e-mail da WTI;
  - SLA, expediente e feriados;
  - integrações: status, fila, simulador de e-mail, últimos e-mails.
- Correção durante o desenvolvimento: a medição de largura dos gráficos não acompanhava elementos montados depois. Passou a usar *callback ref*.

## 03/12/2026 — Verificação visual e ajustes

As telas foram capturadas com Playwright + Microsoft Edge contra um banco de validação temporário com 164 chamados. Foram usadas as larguras de 1440 px e 390 px e os três perfis (Administrador, Técnico, Usuário). Um script mediu elementos que vazavam da janela e outro passou o mouse em todas as dicas (ⓘ).

| Problema encontrado | Causa | Correção |
|---|---|---|
| Rolagem horizontal em "Abrir chamado" e no detalhe (página com 1900 px em janela de 1440 px) | O campo de arquivo escondido (`.visualmente-oculto`) herdava `width: 100%` das regras de campo | Classe utilitária com `!important` e `clip-path` |
| Balões de dica saindo da tela (Painel no desktop; seis dicas no celular) | Balão centralizado no ícone, ocupando espaço mesmo escondido | Balão escondido com `display: none`, posição medida antes de abrir e limitada às bordas (8 px), abertura para baixo quando não há espaço acima, Esc fecha |
| Nome e setor do solicitante colados ("Marcos VieiraJurídico") | Seletor `:not(:first-child)` não considera texto solto | Setor em linha própria |
| Data do prazo colada à situação ("11:13No prazo") quando a coluna é larga | Elementos em linha | Data em linha própria |
| Textos de alertas quebrados em pedaços ("A coluna / **Progresso (Planner)** / usa...") | Corpo do alerta em `flex-direction: column` | Corpo em bloco, com espaçamento só entre parágrafos |
| Mesmo problema em "Como você é avisado" (Meu perfil) | Item de lista flex com texto solto | Texto envolvido num único elemento |
| Filtro "Origem" quebrando para uma 2ª linha no Painel | Nomes longos de categoria alargando o select | Largura máxima nos selects do painel (filtros em uma linha) |
| "·" sozinho numa linha no login | Links em coluna | Links em linha, centralizados |
| Situação da fila sem acento ("concluido") em Integrações | Status bruto do banco | Rótulos em português (na fila, concluídos, com erro...) |
| E-mail da WTI quebrado em duas linhas no cartão de Integrações | Coluna de rótulo larga | Coluna de rótulo menor nos cartões |
| Ícone de situação desalinhado em textos de várias linhas | Alinhamento ao centro | Ícone alinhado à primeira linha |
| **Celular:** topo com 439 px em tela de 390 px; selo "DESENVOLVIMENTO" por cima do logo | Regra que esconde o nome do usuário era sobrescrita por outra declarada depois; logo encolhendo | Especificidade corrigida, logo sem encolher, selo abreviado (DEV/HML) |
| **Celular:** no detalhe, os painéis apareciam antes da conversa | `order: -1` no painel lateral | Conversa primeiro (as ações de situação já ficam no topo) |
| **Celular:** tabela de SLA cortando a coluna "Quando usar" | Tabela larga com rolagem | Tabela vira cartões; campo de texto em largura total |
| **Celular:** indicadores um por linha | Grade com mínimo de 210 px | Dois por linha |

Resultado final:

- **nenhuma página rola na horizontal** em 1440 px nem em 390 px;
- **todas as 20 dicas** cabem na janela nas duas larguras;
- **nenhum erro de console**, exceto o 401 esperado da checagem de sessão antes do login;
- usuário comum não acessa telas de administração (é redirecionado para "Meus chamados");
- técnico vê só a fila do seu departamento.

**Regra de status reforçada no servidor.** A tela já exigia comentário para concluir, cancelar e reabrir, e só oferecia "Reabrir" para chamados encerrados. A API, porém, aceitava a mudança sem comentário e qualquer transição a partir de um chamado encerrado. Agora `alterarStatus` aplica as mesmas regras. Foi verificado com quatro chamadas recusadas (400) na API de validação, e os 40 testes unitários continuam passando.

**Documentação:** criados o `README.md` e os documentos `docs/00` a `docs/12`, conferidos contra o código (rotas, variáveis, permissões SQL, colunas das views).

## 03/12/2026 — Banco de desenvolvimento criado

- A primeira execução de `configurar-sqlserver-dev.ps1` parou na criação do banco com "Sintaxe incorreta próxima a 'QUOTENAME'". `EXEC ( ... )` do T-SQL só concatena variáveis e textos literais, não aceita chamadas de função.
- **Correção:** o comando passou a ser montado numa variável e executado com `sp_executesql`.
- **Teste:** os dois blocos SQL foram lidos do próprio script e executados com nomes descartáveis e uma senha com aspas simples. Passaram nos caminhos de criar e de atualizar, e o login SQL entrou pela porta 1433 como `db_owner`. Depois do teste, o banco e o login foram apagados.
- **Segunda execução:** concluída. Foram criados o `Banco_Selletiva_Chamados_DEV`, o login `selletiva_chamados_dev` (com a senha do desenvolvedor) e as migrações 0001 e 0002. O seed criou o administrador e as categorias Dashboard (Infraestrutura) e Chamados Smart (Smart).
- A instância local `SQLEXPRESS` agora tem TCP na porta 1433 e autenticação mista.
- `npm run dev` subiu a API (`/api/saude` com o banco ok) e o portal em `http://localhost:5173`.

## 03/12/2026 — Isolamento de rede para testes via Tailscale

Pedido: deixar colegas testarem pela rede privada do Tailscale sem expor o banco de desenvolvimento nem o da empresa.

Verificado:

- a aplicação aponta só para `localhost` (banco DEV), sem credenciais do SQL Server da empresa;
- a conta `sa` e o SQL Server Browser estão desativados;
- o firewall está ligado, sem regras de entrada para 1433, 3333, `node` ou `sqlservr`.

Problema encontrado: o SQL Server (porta 1433) e a API (3333) escutavam em **todas** as placas de rede, e só o firewall os protegia.

Correções:

- **SQL Server só em `127.0.0.1` e `::1`:** aplicado na instância e incorporado ao `configurar-sqlserver-dev.ps1`.
- **Nova configuração `HOST` da API:**
  - em desenvolvimento, o padrão é `127.0.0.1`;
  - nos modelos de HML/PRD foi incluído `HOST=127.0.0.1`;
  - o proxy do Vite e as instruções do IIS em [11](11-implantacao.md) passaram a usar `127.0.0.1`.

Resultado:

- pelo IP da rede, as portas 1433, 3333 e 5173 não respondem;
- no computador, a API e o portal funcionam e os 40 testes unitários passam;
- o "modo testadores" (portal compilado servido pela API, `SERVE_FRONTEND=true`) foi testado.

Guia criado: [13 — Testes com colegas via Tailscale](13-testes-com-tailscale.md).

## 04/12/2026 — API não subia no `npm run dev`

- **Sintoma:** o portal subiu, mas a API mostrou só "Failed running 'src/server.js'".
- **Diagnóstico:** com as configurações de rede do dia anterior, a API sobe e conecta normalmente. O log do SQL Server não registra nenhuma falha de login nem conexão nova até o teste do dia seguinte, o que indica que uma cópia anterior da API seguia aberta, ocupando a porta 3333 e mantendo o banco aberto.
- **Correção:** a API passou a tratar a porta ocupada com uma mensagem clara (o que é e como fechar a outra cópia) e a encerrar sem *stack trace*. Também foi corrigido um efeito do Express 5, que chama o callback de `listen` também em caso de erro e fazia aparecer "API ouvindo" indevidamente.
- **Testes:**
  - com a porta 3333 ocupada de propósito, aparece a mensagem nova e a API sai com código 1;
  - o `npm run dev` completo funcionou de ponta a ponta (portal → API → banco);
  - os 40 testes unitários passam.

## 06/12/2026 — Tema escuro

**Pedido:** tema escuro em toda a aplicação, com botão de sol/lua no topo, perto do perfil. A escolha fica salva no navegador, e o padrão é o tema claro.

**Abordagem:**

- **Cores só em variáveis.** As cores fixas espalhadas pelos estilos (cerca de 90 valores em `base.css`, `telas.css` e `graficos.css`) viraram variáveis CSS com o mesmo valor de antes. O tema claro continua igual.
- **Tema escuro sem regras duplicadas.** O tema escuro é um único bloco, `:root[data-tema='escuro']`, que troca os valores das variáveis. Nenhum componente React precisou saber o tema.
- **Gráficos:** as cores de dados em `cores.js` passaram a apontar para variáveis CSS. Por isso os gráficos mudam de tema sem recalcular nada. No gráfico de linhas, as cores saíram dos atributos `fill`/`stroke`, que não aceitam `var()`, e foram para `style`.
- **Botão e persistência:**
  - `src/tema.js` cuida do botão e grava a escolha no `localStorage`;
  - `public/tema-inicial.js` aplica o tema salvo antes da primeira pintura. É um arquivo externo por causa da CSP.
- **Impressão:** o tema escuro vale só na tela (`@media screen`), então a impressão sai sempre clara.

**Validação:**

- **Paleta dos gráficos no escuro:** validada com o validador de paletas. O verde claro (`#0AAC23`) se confundia com o vermelho de "Atrasado" para quem tem deuteranopia (ΔE 4,7). Por isso "Concluído" ficou `#008A17` nos dois temas (ΔE 8,2).
- **Comportamento**, testado com capturas automáticas (Edge/Playwright) num banco temporário com 160 chamados:
  - na 1ª visita, o tema é claro;
  - o botão alterna, salva a escolha e troca o rótulo;
  - o tema escuro já está aplicado ao recarregar;
  - a impressão sai clara.
- **Telas:** 12 telas no escuro, em 1440 px e 390 px, mais a tela de login, os menus, o painel do sino, o modal, a dica e o aviso:
  - nenhum texto abaixo de 4,5:1;
  - nenhum fundo branco esquecido;
  - nenhuma rolagem horizontal;
  - nenhum erro no console.
- **Correção de texto:** a legenda "Por prioridade" dizia "tom mais escuro = mais urgente", o que não vale no tema escuro. Passou a "tom mais intenso".

Detalhes em [08 — Identidade visual](08-identidade-visual.md#tema-claro-e-tema-escuro).

## Pendências e próximos passos

| Item | Responsável |
|---|---|
| Criar os bancos e logins de HML e PRD (`scripts/sql/01` e `02`) | DBA |
| Registrar os aplicativos do Entra ID (HML e PRD) e rodar o script do Exchange (caixa monitorada + regra + RBAC) | Administrador do Microsoft 365 |
| Definir a política de retenção de chamados e anexos (LGPD) | Selletiva |
| Homologar com o roteiro de [02](02-requisitos.md#roteiro-rápido-de-homologação) | TI + usuários-chave |
| Candidatos à Versão 2: retorno automático do nº da WTI (se a WTI oferecer integração), pesquisa de satisfação, base de conhecimento | Produto |
