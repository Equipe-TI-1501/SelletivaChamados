# Central de Chamados Selletiva

Portal de chamados de TI da Selletiva (MVP — Versão 1), no estilo do Desk Manager e com a identidade visual da Selletiva.

- **Mantém o fluxo obrigatório da WTI:** quem envia e-mail pelo Outlook para `chamados@wticorp.com.br` continua abrindo o chamado na WTI. A categoria é *Dashboard* ou, com `[SMART]` no assunto, *Chamados Smart*. O mesmo chamado passa a existir também na Central.
- **Acaba com a cópia manual WTI → Microsoft Planner:** os chamados viram tarefas no Planner automaticamente. Painel, relatórios e exportações (Excel, CSV, PDF) trazem SLA, tempos e volumes por departamento, prontos para o Power BI.
- **Stack:** JavaScript de ponta a ponta (Node.js + Express na API, React + Vite no portal) e Microsoft SQL Server.

## Começando (desenvolvimento)

Pré-requisitos:

- Node.js 20.12 ou mais novo;
- SQL Server local (Express ou Developer, instância `SQLEXPRESS`);
- PowerShell com permissão de administrador, para o passo 2.

```powershell
# 1. Dependências (na raiz do projeto)
npm install

# 2. Banco local: execute UMA vez no PowerShell "Executar como administrador".
#    O script pede a SUA senha, cria o banco e o login, grava backend\.env.desenvolvimento
#    e aplica as migrações. Use -ComDadosDemo para carregar chamados de exemplo.
powershell -ExecutionPolicy Bypass -File .\scripts\configurar-sqlserver-dev.ps1 -ComDadosDemo

# 3. API + portal juntos
npm run dev
```

- Portal: http://localhost:5173. API: http://localhost:3333 (o Vite repassa `/api` para ela).
- Login: o `ADMIN_EMAIL` de `backend/.env.desenvolvimento` (padrão `admin@selletiva.local`) com a senha `ADMIN_INITIAL_PASSWORD` do mesmo arquivo. A troca é obrigatória no 1º acesso.
- Em desenvolvimento **nada sai para a WTI** (`WTI_MODE=simulado`) e os e-mails viram arquivos `.eml` em `backend/tmp/emails` (abrem no Outlook com dois cliques).

Passo a passo completo e solução de problemas de conexão: [docs/04-ambientes-e-banco-de-dados.md](docs/04-ambientes-e-banco-de-dados.md).

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | API (porta 3333, recarrega ao salvar) + portal Vite (porta 5173) |
| `npm run build` | Compila o portal em `frontend/dist` |
| `npm start` / `npm run start:hml` / `npm run start:prd` | Sobe a API no ambiente de desenvolvimento / homologação / produção |
| `npm test` | Testes unitários do backend (`node --test`) |
| `npm run db:migrate` | Aplica as migrações pendentes. Para outro ambiente: `npm run db:migrate -- --env=homologacao` |
| `npm run db:status` | Lista as migrações aplicadas |
| `npm run db:seed` | Dados iniciais: SLA, expediente, feriados, departamentos e categorias da WTI, administrador. Pode ser executado de novo |
| `npm run db:seed:demo` | Dados de demonstração (**nunca em produção**) |
| `node backend/tests/fumaca.mjs --url=... --email=... --senha=...` | Teste de fumaça ponta a ponta contra uma API rodando (somente DEV/HML) |

## Estrutura

```text
backend/
  src/
    config/env.js          configuração por ambiente (.env.desenvolvimento | .env.homologacao | .env.producao)
    db/                    conexão, migrações, seed e CLI do banco
    modulos/               auth, cadastros, chamados, notificações, usuários, configurações, integrações, relatórios
    integracoes/           WTI, caixa monitorada, e-mail, Microsoft Graph, Planner, fila (outbox)
    jobs/agendador.js      tarefas em segundo plano (fila, leitura da caixa, limpeza)
    lib/                   expediente/SLA, feriados, roteamento de e-mail, CSV, PDF, senha
  database/migrations/     SQL versionado (estrutura + views do Power BI)
  tests/                   testes unitários e teste de fumaça
frontend/
  src/paginas/             telas (chamados, painel, relatórios, administração...)
  src/graficos/            gráficos do painel (SVG, sem biblioteca)
  src/estilos/             identidade visual
scripts/
  configurar-sqlserver-dev.ps1          banco local de desenvolvimento
  sql/01-criar-banco-e-logins.sql       banco e logins de HML/PRD (DBA)
  sql/02-permissoes-power-bi.sql        login somente leitura do Power BI
  exchange/configurar-exchange-online.ps1  cópia dos e-mails da WTI para a caixa monitorada
docs/                      documentação (abaixo)
```

## Documentação

| Documento | Para quem |
|---|---|
| [00 — Diário de desenvolvimento](docs/00-diario-de-desenvolvimento.md) | Todos: o que foi feito, quando e por quê |
| [01 — Visão geral](docs/01-visao-geral.md) | Todos |
| [02 — Requisitos (RF/RNF)](docs/02-requisitos.md) | Produto, TI, homologação |
| [03 — Arquitetura](docs/03-arquitetura.md) | Desenvolvimento |
| [04 — Ambientes e banco de dados](docs/04-ambientes-e-banco-de-dados.md) | Desenvolvimento, DBA |
| [05 — Fluxo de e-mail da WTI](docs/05-fluxo-email-wti.md) | TI, administrador do Microsoft 365 |
| [06 — Microsoft Planner](docs/06-microsoft-planner.md) | TI, gestores |
| [07 — Relatórios e Power BI](docs/07-relatorios-e-power-bi.md) | Gestores, analistas de BI |
| [08 — Identidade visual](docs/08-identidade-visual.md) | Desenvolvimento, design |
| [09 — Segurança](docs/09-seguranca.md) | TI, segurança da informação |
| [10 — API](docs/10-api.md) | Desenvolvimento |
| [11 — Implantação (HML/PRD)](docs/11-implantacao.md) | Infraestrutura, DBA |
| [12 — Decisões de arquitetura (ADRs)](docs/12-decisoes-de-arquitetura.md) | Desenvolvimento |
| [13 — Testes com colegas via Tailscale](docs/13-testes-com-tailscale.md) | Desenvolvimento (antes da homologação oficial) |
