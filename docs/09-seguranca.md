# 09 — Segurança

## Autenticação

| Item | Como funciona |
|---|---|
| Login local | E-mail e senha. Senhas com **bcrypt (custo 12)**, nunca em texto. Política: 10 ou mais caracteres, com letras e números |
| Login com Microsoft | OAuth 2.0 *authorization code* **com PKCE** e `state` verificado (`SSO_ENABLED=true`). Só aceita contas dos domínios em `AUTH_ALLOWED_DOMAINS` (padrão `selletivaseguros.com.br`). Com `SSO_AUTO_PROVISION=true`, o primeiro login cria o usuário com o perfil **Usuário** |
| Sessão | JWT assinado (`JWT_SECRET`, 32 caracteres ou mais em HML/PRD) num cookie `sel_sessao` **httpOnly**, **SameSite=Lax** e **Secure** em HML/PRD. Dura `SESSION_HOURS` (padrão 10 h) |
| Revogação imediata | O usuário é recarregado do banco **a cada requisição**. Desativar o usuário, trocar a senha ou redefini-la derruba todas as sessões abertas (`VersaoSessao`) |
| Primeiro acesso | Senha temporária (gerada pelo admin ou pelo seed) obriga a troca antes de qualquer outra ação |
| Redefinição e convite | Link de uso único, válido por **1 hora**. O banco guarda só o **hash** do token. A resposta de "esqueci minha senha" é a mesma, exista ou não o e-mail (não revela quem tem cadastro) |
| Força bruta | Login, "esqueci minha senha" e redefinição: até **20 tentativas por IP a cada 15 minutos** |

## Autorização

- **Três perfis:** Usuário, Técnico e Administrador. As regras são verificadas **no servidor** em toda rota (`exigirEquipe`, `exigirAdmin` e checagens no serviço). A tela só esconde o que o perfil não pode usar.
- **Técnico:** vê, atende e exporta apenas os chamados dos departamentos em que está na equipe.
- **Usuário:** vê apenas os próprios chamados. Notas internas, anexos de notas internas e eventos internos do histórico **não saem do servidor** para ele.
- Chamado de outra pessoa responde **404**, não 403, para não confirmar que o número existe.
- O administrador não pode rebaixar o próprio perfil nem se desativar, para evitar ficar sem administrador.

## Proteções da aplicação web

| Ameaça | Proteção |
|---|---|
| CSRF | Toda requisição que altera dados exige o cabeçalho `X-Requested-With: XMLHttpRequest`. Outro site só conseguiria enviá-lo com uma pré-checagem CORS, que a API não autoriza. Somado ao cookie SameSite=Lax |
| XSS | React escapa todo conteúdo. **CSP** restritiva: `default-src 'self'`, `script-src 'self'`, sem scripts de terceiros. Os e-mails recebidos são convertidos em texto, não em HTML |
| Clickjacking | `frame-ancestors 'none'` |
| Cabeçalhos | Helmet: `X-Content-Type-Options`, `Referrer-Policy`, HSTS quando o cookie é seguro. `Cache-Control: no-store` em toda a API |
| Anexos | Lista de **extensões permitidas** (executáveis e scripts são recusados). Nome gerado no servidor e caminho verificado contra *path traversal*. Download sempre como **anexo**, com `nosniff` e `CSP: sandbox` (nunca abre dentro do portal). Limite de tamanho e quantidade (`UPLOAD_MAX_FILE_MB`, `UPLOAD_MAX_FILES`) |
| Entrada de dados | Validação com zod em todas as rotas. Corpo JSON limitado a 1 MB. SQL **sempre parametrizado** |
| Erros | A resposta traz mensagem amigável e código, nunca *stack trace*. O detalhe fica só no log do servidor |

## Banco de dados

- **Menor privilégio:** a aplicação usa um login com `db_datareader` + `db_datawriter`. Alterar a estrutura é tarefa de um login separado, usado só no deploy. O Power BI usa um login que só lê as duas views ([04](04-ambientes-e-banco-de-dados.md)).
- **Criptografia em trânsito** em HML/PRD: `DB_ENCRYPT=true` e `DB_TRUST_SERVER_CERTIFICATE=false`.
- O ambiente de desenvolvimento usa outro banco, local, com senha do próprio desenvolvedor. Não há dados de produção na máquina de desenvolvimento.
- **Exposição de rede:**
  - em desenvolvimento, o SQL Server escuta só em `127.0.0.1` e `::1`, e a API só em `127.0.0.1` (`HOST`). Nada é acessível pela rede;
  - em HML/PRD, `HOST=127.0.0.1` deixa a API acessível apenas ao proxy (IIS) da mesma máquina;
  - para testes com colegas via Tailscale, veja [13](13-testes-com-tailscale.md).

## Microsoft 365

- O registro de aplicativo usa permissões de **aplicativo**. Por isso elas devem ser **restringidas** com *RBAC for Applications* do Exchange Online: `Mail.ReadWrite` só na caixa monitorada, `Mail.Send` só nas caixas necessárias. O script `configurar-exchange-online.ps1 -AppId ...` faz isso ([05](05-fluxo-email-wti.md)).
- Use um registro de aplicativo **por ambiente** e troque o *client secret* antes de vencer (anote a data de validade).

## Segredos

- Ficam em `backend/.env.<ambiente>` (fora do Git, ver `.gitignore`) ou, preferencialmente em HML/PRD, em **variáveis do serviço**, que têm precedência sobre o arquivo.
- São segredos: `JWT_SECRET`, `DB_PASSWORD`, `DB_MIGRATION_PASSWORD`, `AZURE_CLIENT_SECRET`, `ADMIN_INITIAL_PASSWORD`.
- Trocar o `JWT_SECRET` derruba todas as sessões, o que é útil em caso de suspeita de vazamento.
- Em HML/PRD a API não sobe com segredo fraco ou com texto de exemplo (`<...>`).

## Dados pessoais (LGPD)

- **Dados tratados:** nome, e-mail corporativo, setor e ramal dos colaboradores, além do conteúdo dos chamados e dos anexos. A finalidade é o atendimento de TI e os indicadores internos.
- **Acesso** limitado por perfil, como descrito acima. As exportações respeitam o mesmo filtro.
- **Limpeza automática diária** de dados técnicos:

  | Dado | Removido depois de |
  |---|---|
  | Itens da fila concluídos ou descartados | 90 dias |
  | Notificações lidas | 180 dias |
  | Tokens de senha vencidos | 7 dias |

- **Chamados e conversas não são apagados automaticamente.** A política de retenção deve ser definida pela Selletiva antes de produção.

## Checklist antes de produção

- [ ] HTTPS no endereço público, com `COOKIE_SECURE=true` e `TRUST_PROXY=true` atrás de proxy
- [ ] `JWT_SECRET` aleatório e diferente da homologação
- [ ] Logins SQL criados pelo script 01, com senhas fortes e TLS ligado
- [ ] Aplicativo do Entra ID com consentimento do administrador e RBAC for Applications aplicado
- [ ] `WTI_MODE=real` **somente** em produção
- [ ] Backup do banco **e** da pasta `UPLOAD_DIR`
- [ ] Senha inicial do administrador trocada e `ADMIN_INITIAL_PASSWORD` apagado do `.env`
