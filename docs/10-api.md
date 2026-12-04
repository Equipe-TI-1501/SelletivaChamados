# 10 — API

Base: `/api` (mesma origem do portal). Todas as respostas são JSON, exceto downloads.

## Convenções

- **Autenticação:** cookie `sel_sessao`, criado por `POST /api/auth/login` ou pelo login Microsoft. Sem sessão válida, a resposta é `401` com `codigo: "NAO_AUTENTICADO"`.
- **CSRF:** `POST`, `PUT`, `PATCH` e `DELETE` exigem o cabeçalho `X-Requested-With: XMLHttpRequest`. Sem ele, a resposta é `403` com `codigo: "CSRF"`.
- **Erros:** sempre `{ "erro": "mensagem para a pessoa", "codigo": "VALIDACAO", "campos": { "campo": "mensagem" } }`. `campos` só aparece em erro de validação.

  | Status | `codigo` |
  |---|---|
  | 400 | `VALIDACAO` |
  | 401 | `NAO_AUTENTICADO` |
  | 403 | `PROIBIDO` / `CSRF` |
  | 404 | `NAO_ENCONTRADO` |
  | 409 | `CONFLITO` |
  | 429 | `MUITAS_TENTATIVAS` |
- **Datas:** ISO 8601 em UTC. Datas de filtro (`de`, `ate`) no formato `AAAA-MM-DD`, no fuso da empresa.
- **Anexos:** `multipart/form-data`, campo `anexos` (até `UPLOAD_MAX_FILES` arquivos).
- **Perfis na coluna "Quem":**
  - **todos:** qualquer usuário autenticado;
  - **equipe:** técnico do departamento ou administrador;
  - **admin:** só administrador.

## Saúde

| Método | Rota | Quem | Descrição |
|---|---|---|---|
| GET | `/api/saude` | público | `{ status, ambiente, versao, banco }`. Retorna 503 se o banco estiver indisponível. Use no monitoramento |

## Autenticação — `/api/auth`

| Método | Rota | Quem | Descrição |
|---|---|---|---|
| GET | `/config` | público | Configuração pública: ambiente, login local e Microsoft habilitados, e-mail da WTI |
| POST | `/login` | público | `{ email, senha }` → cria a sessão. Limite de tentativas |
| POST | `/logout` | todos | Encerra a sessão |
| GET | `/me` | todos | Usuário logado (perfil, departamentos, `deveTrocarSenha`) |
| POST | `/trocar-senha` | todos | `{ senhaAtual, novaSenha }`. `senhaAtual` é dispensada só para quem ainda não tem senha, como contas criadas pelo login Microsoft ou por e-mail. Derruba as outras sessões |
| POST | `/esqueci-senha` | público | `{ email }` → envia o link (resposta sempre igual) |
| POST | `/redefinir-senha` | público | `{ token, novaSenha }` |
| GET | `/sso/entrar` | público | Redireciona para o login Microsoft |
| GET | `/sso/retorno` | público | Retorno do login Microsoft |

## Chamados — `/api/chamados`

| Método | Rota | Quem | Descrição |
|---|---|---|---|
| GET | `/` | todos | Lista paginada (resultado conforme o perfil) |
| POST | `/` | todos | Abre chamado (multipart): `titulo`, `descricao`, `departamentoId`, `categoriaId`, `prioridade`, `dataOcorrencia`, `setorSolicitante`, `ramalContato?`, `anexos[]` |
| GET | `/:id` | todos* | Detalhe: dados, SLA, conversa, anexos, histórico (sem itens internos para o solicitante) |
| GET | `/:id/pdf` | todos* | PDF do chamado |
| PATCH | `/:id` | equipe | `{ prioridade?, categoriaId?, wtiNumeroChamado? }`. Prioridade e categoria recalculam o SLA |
| POST | `/:id/status` | equipe | `{ status, comentario? }`. Comentário obrigatório para `CONCLUIDO`, `CANCELADO` e reabertura. Chamado concluído ou cancelado só volta para `EM_ANDAMENTO` |
| POST | `/:id/responsavel` | equipe | `{ responsavelId }` (`null` remove) |
| POST | `/:id/assumir` | equipe | Torna o usuário logado responsável |
| POST | `/:id/comentarios` | todos* | Multipart `{ texto, interno?, anexos[] }`. `interno=true` só para a equipe |
| GET | `/:id/anexos/:anexoId` | todos* | Download do anexo |
| POST | `/:id/reenviar-wti` | equipe | Coloca de novo o envio à WTI na fila |

\* Quem pode ver o chamado: o solicitante, a equipe do departamento ou o administrador. Para os demais, a resposta é 404.

Filtros de `GET /api/chamados`:

| Parâmetro | Valores |
|---|---|
| `escopo` | `meus`, `atribuidos`, `equipe` |
| `status` | `NOVO`, `EM_ANDAMENTO`, `AGUARDANDO`, `CONCLUIDO`, `CANCELADO`, `TODOS` |
| `prioridade` | `URGENTE`, `IMPORTANTE`, `MEDIA`, `BAIXA` |
| `departamentoId`, `categoriaId`, `responsavelId` | Números |
| `origem` | `PORTAL`, `EMAIL` |
| `setor` | Texto do setor do solicitante |
| `atrasados` | `1` para só os atrasados |
| `de`, `ate` | Período de abertura |
| `busca` | Número, título, descrição ou solicitante |
| `ordenar` | Critério de ordenação da lista |
| `pagina`, `tamanho` | Paginação |

## Cadastros — `/api/cadastros`

| Método | Rota | Quem | Descrição |
|---|---|---|---|
| GET | `/departamentos` | todos | Departamentos (`?todos=1` inclui inativos, para o admin) |
| POST / PUT | `/departamentos`, `/departamentos/:id` | admin | `nome`, `descricao`, `emailNotificacao`, `plannerPlanId`, `plannerBucketId`, `ativo` |
| GET | `/departamentos/:id/equipe` | equipe | Técnicos do departamento (para atribuir) |
| GET | `/categorias` | todos | Categorias (`?todos=1` inclui inativas) |
| POST / PUT | `/categorias`, `/categorias/:id` | admin | `departamentoId`, `nome`, `descricao`, `prioridadePadrao`, `slaPrimeiraRespostaHoras`, `slaResolucaoHoras`, `integrarWti`, `tagAssuntoWti`, `padraoEmailWti`, `ativo` |
| GET | `/prioridades` | todos | Prioridades com SLA e descrição ("quando usar") |
| GET / PUT | `/roteamento-email` | admin | Regras do e-mail da WTI: categoria padrão e tags ([05](05-fluxo-email-wti.md)) |

## Usuários — `/api/usuarios`

| Método | Rota | Quem | Descrição |
|---|---|---|---|
| GET | `/setores` | todos | Setores já usados (sugestões do campo) |
| PATCH | `/me` | todos | `{ nome, setor, ramal }` do próprio usuário |
| GET | `/` | admin | Lista com filtros `busca`, `perfil`, `situacao` |
| GET | `/:id` | admin | Detalhe |
| POST | `/` | admin | Cria usuário (`perfil`, `departamentos`, e senha temporária ou convite) |
| PUT | `/:id` | admin | Edita (inclusive `ativo`) |
| POST | `/:id/redefinir-senha` | admin | Gera nova senha temporária, mostrada uma única vez |
| POST | `/:id/enviar-convite` | admin | Envia link para a pessoa definir a senha |

## Notificações — `/api/notificacoes`

| Método | Rota | Quem | Descrição |
|---|---|---|---|
| GET | `/` | todos | `?limite=&naoLidas=1` |
| GET | `/contagem` | todos | Não lidas (para o sino) |
| POST | `/lidas` | todos | Marca todas como lidas |
| POST | `/:id/lida` | todos | Marca uma como lida |

## Configurações — `/api/configuracoes` (admin)

| Método | Rota | Descrição |
|---|---|---|
| GET / PUT | `/sla` | Prazos por prioridade (horas úteis) e a descrição de cada prioridade |
| GET / PUT | `/expediente` | `{ inicio: "08:00", fim: "18:00", dias: [1,2,3,4,5] }` |
| GET / POST | `/feriados` | Lista e inclui `{ data, descricao }` |
| POST | `/feriados/gerar` | `{ ano }`: inclui os feriados nacionais do ano |
| DELETE | `/feriados/:data` | Remove (`AAAA-MM-DD`) |

## Integrações — `/api/integracoes` (admin)

| Método | Rota | Descrição |
|---|---|---|
| GET | `/status` | Modos (WTI, e-mail), caixa monitorada, Microsoft 365, Planner, resumo da fila |
| POST | `/caixa-entrada/ler` | Lê a caixa monitorada agora |
| GET | `/emails` | Últimos e-mails recebidos e o que foi feito com cada um |
| POST | `/simular-email` | `{ remetenteEmail, remetenteNome?, para?, assunto, corpo? }`: processa como se tivesse chegado na caixa (**bloqueado em produção**). Vários destinatários em `para` são separados por `;` |
| POST | `/testar-graph` | Testa token e acesso à caixa |
| POST | `/fila/processar` | Processa a fila agora |
| POST | `/fila/:id/reprocessar` | Tenta de novo um item com erro |
| POST | `/fila/:id/descartar` | Descarta um item com erro |
| GET | `/planner/planos?grupoId=` | Planos e buckets de um grupo do Microsoft 365 |
| POST | `/planner/sincronizar-tudo` | Coloca todos os chamados com plano na fila de sincronização |

## Relatórios — `/api/relatorios`

| Método | Rota | Quem | Descrição |
|---|---|---|---|
| GET | `/painel` | equipe | Indicadores e séries do painel. Filtros: `de`, `ate`, `departamentoId`, `categoriaId`, `responsavelId` (`nenhum` = sem responsável), `prioridade`, `origem`, `setor` |
| GET | `/exportar` | todos | `formato=xlsx` \| `pdf` \| `csv`. Para CSV: `separador=br` \| `intl` e `conteudo=chamados` \| `historico`. Mesmos filtros, mais `status`. Usuário comum exporta só os próprios chamados |
| GET | `/powerbi` | admin | Servidor, banco e views para conectar o Power BI |
