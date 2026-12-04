# 03 — Arquitetura

## Visão de componentes

```mermaid
flowchart LR
    subgraph Usuarios[Colaboradores e equipe de TI]
        NAV[Navegador]
        OUT[Outlook]
    end

    subgraph Central[Central de Chamados — 1 processo Node.js]
        WEB[Portal React<br/>frontend/dist]
        API[API Express<br/>/api]
        JOBS[Agendador<br/>fila + caixa + limpeza]
    end

    SQL[(SQL Server<br/>Banco_Selletiva_Chamados_*)]
    M365[Microsoft 365<br/>Graph: e-mail, Planner, Entra ID]
    WTI[WTI<br/>chamados@wticorp.com.br]
    PBI[Power BI]

    NAV -- HTTPS --> WEB
    NAV -- HTTPS /api --> API
    API --> SQL
    JOBS --> SQL
    JOBS -- Graph --> M365
    OUT -- e-mail --> WTI
    OUT -. cópia oculta (regra do Exchange) .-> M365
    M365 -- e-mail enviado pela Central --> WTI
    PBI -- login somente leitura --> SQL
```

- **Um único processo** em homologação e produção: a API entrega o portal compilado (`SERVE_FRONTEND=true`), então tudo roda na mesma origem, sem CORS. Em desenvolvimento, o Vite (5173) repassa `/api` para a API (3333).
- **Tarefas em segundo plano** rodam dentro do mesmo processo (`jobs/agendador.js`):
  - fila de integrações a cada `QUEUE_POLL_SECONDS`;
  - leitura da caixa monitorada a cada `INBOX_POLL_SECONDS`;
  - limpeza diária.

  Mais de uma instância é seguro: a fila usa bloqueio `READPAST` e o mesmo e-mail nunca gera dois chamados.
- **Microsoft Graph** com credenciais de aplicativo (*client credentials*) concentra tudo o que fala com o Microsoft 365: envio de e-mails, leitura da caixa monitorada, Planner e login Microsoft.

## Backend (`backend/src`)

| Pasta | Responsabilidade |
|---|---|
| `config/env.js` | Escolhe o ambiente (`--env=` → `APP_ENV` → desenvolvimento), lê `backend/.env.<ambiente>` e valida. Em HML/PRD, configuração inválida **impede a inicialização** |
| `db/` | Pool de conexões (tedious ou msnodesqlv8), migrações (`database/migrations/*.sql`, uma transação por arquivo, controladas em `dbo.__Migracoes`), seeds e CLI (`npm run db:*`) |
| `middlewares/` | Autenticação por cookie (JWT), perfis (`exigirEquipe`, `exigirAdmin`), CSRF, limite de tentativas, upload de anexos, tratamento de erros |
| `modulos/<área>/` | Cada área com `*.rotas.js` (HTTP + validação zod) e `*.servico.js` (regras + SQL). Áreas: auth, cadastros, chamados, notificações, usuários, configurações, integrações, relatórios |
| `integracoes/` | `wti.js` (e-mail para a WTI), `caixa-entrada.js` (leitura da cópia), `email.js` (notificações), `planner.js`, `graph.js` (cliente HTTP), `fila.js` (outbox) |
| `lib/` | Funções puras e testadas: expediente/SLA, feriados, roteamento de e-mail, CSV, limpeza de respostas de e-mail, senha, PDF |

### Padrões

- **Erros:** toda falha de negócio é um `ErroApp` com status HTTP. A resposta é sempre `{ erro, codigo, campos }`, e `campos` traz a mensagem de cada campo inválido para a tela exibir ao lado do campo.
- **Validação nos dois lados:** a tela valida para orientar e o servidor valida para garantir (zod nas rotas e regras de negócio no serviço). Exemplos: campos obrigatórios da abertura, transições de status e comentário obrigatório.
- **Transação + outbox:** o chamado e os efeitos externos são gravados juntos. O chamado vai para as tabelas; o envio à WTI, a sincronização do Planner e o e-mail vão para `dbo.FilaIntegracao`. Se o Graph cair, nada se perde: o item é tentado de novo com espera exponencial (2, 4, 8, 16, 32, 60 min...) até `QUEUE_MAX_ATTEMPTS` e depois fica como **FALHOU**, visível em Administração → Integrações para reprocessar ou descartar.
- **Datas:** gravadas em UTC (`DATETIME2`, `SYSUTCDATETIME()`). A conversão para o horário de Brasília acontece na tela, nos e-mails, nos PDFs e nas views do Power BI.
- **SLA em horas úteis:** `lib/expediente.js` soma e mede minutos úteis com o expediente (padrão 08:00–18:00, segunda a sexta) e os feriados cadastrados. Os prazos são calculados na abertura e recalculados quando a prioridade ou a categoria mudam.

## Banco de dados

```mermaid
erDiagram
    Usuario ||--o{ UsuarioDepartamento : "atende"
    Departamento ||--o{ UsuarioDepartamento : "equipe"
    Departamento ||--o{ Categoria : "tem"
    Categoria ||--o{ Chamado : "classifica"
    Departamento ||--o{ Chamado : "recebe"
    Usuario ||--o{ Chamado : "solicita / atende"
    Chamado ||--o{ ChamadoComentario : "conversa"
    Chamado ||--o{ ChamadoAnexo : "anexos"
    ChamadoComentario ||--o{ ChamadoAnexo : "anexos da mensagem"
    Chamado ||--o{ ChamadoHistorico : "linha do tempo"
    Usuario ||--o{ Notificacao : "recebe"
    Chamado ||--o{ FilaIntegracao : "efeitos externos"
    Chamado ||--o{ EmailEntrada : "e-mails recebidos"
    SlaPrioridade ||--o{ Chamado : "prazos"
```

| Tabela | Conteúdo |
|---|---|
| `Usuario`, `TokenSenha` | Pessoas, perfil (`USUARIO`, `TECNICO`, `ADMIN`), hash da senha, vínculo Microsoft; tokens de redefinição e convite (guardados como hash) |
| `Departamento`, `UsuarioDepartamento` | Áreas de atendimento, e-mail da equipe, plano e bucket do Planner; quem atende cada área |
| `Categoria` | Por departamento: prioridade sugerida, SLA próprio, `IntegrarWti`, `TagAssuntoWti` (única), `PadraoEmailWti` (no máximo uma) |
| `SlaPrioridade`, `Configuracao`, `Feriado` | Prazos por prioridade, expediente e feriados |
| `Chamado` | Dados do chamado, prazos e tempos úteis calculados, campos da WTI e do Planner |
| `ChamadoComentario`, `ChamadoAnexo`, `ChamadoHistorico` | Conversa (pública ou interna), arquivos e linha do tempo |
| `Notificacao` | Itens do sino |
| `FilaIntegracao` | Outbox: `WTI_ENVIAR`, `EMAIL`, `PLANNER_SINCRONIZAR` |
| `EmailEntrada` | Cada e-mail lido da caixa monitorada (`InternetMessageId` único) e o que foi feito com ele |
| `vw_PowerBI_Chamados`, `vw_PowerBI_HistoricoStatus` | Views analíticas ([07](07-relatorios-e-power-bi.md)) |

As migrações ficam em `backend/database/migrations` e só se acrescentam: nunca edite uma migração já aplicada, crie a próxima (`0003_...sql`).

## Frontend (`frontend/src`)

| Pasta / arquivo | Responsabilidade |
|---|---|
| `main.jsx`, `App.jsx` | Rotas (react-router 7) e proteção por perfil |
| `api.js`, `usarDados.js` | Chamadas à API (cookie de sessão + cabeçalho `X-Requested-With`) e carregamento com cancelamento |
| `sessao.jsx`, `avisos.jsx` | Usuário logado e configuração pública; avisos rápidos (toasts) |
| `componentes/` | `Layout` (topo e menu), `Sino` (notificações), `ui.jsx` (Botão, Campo, Dica, Alerta, Modal, chips...), `Anexos` |
| `paginas/` | Chamados, Detalhe, Novo chamado, Painel, Relatórios, Notificações, Perfil, telas de acesso e `admin/` |
| `graficos/` | Gráficos do painel em SVG próprio, sem biblioteca: barras, barra segmentada, linhas, cores validadas |
| `estilos/` | `base.css` (tokens e componentes) e `telas.css` (telas) |

Sem biblioteca de componentes nem de gráficos: o pacote inicial tem cerca de 111 kB gzip, e as telas de gestão e administração (painel, relatórios, cadastros, integrações) são carregadas sob demanda (`lazy`).
