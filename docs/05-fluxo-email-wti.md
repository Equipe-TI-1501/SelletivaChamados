# 05 — Fluxo de e-mail da WTI (obrigatório)

> **Regra de ouro:** para quem abre chamado por e-mail, **nada muda**. A WTI continua recebendo o e-mail original e abrindo o chamado dela como hoje. A Central só **recebe uma cópia** e, quando o chamado nasce no portal, **envia à WTI um e-mail igual ao que o usuário enviaria**.

## Como a WTI classifica hoje

| E-mail enviado para `chamados@wticorp.com.br` | Categoria na WTI |
|---|---|
| Assunto sem tag | **Dashboard** (Infraestrutura) |
| Assunto com `[SMART]`, em maiúsculas | **Chamados Smart** |

Na Central, o destino de cada caso é **configurável** em **Administração → Categorias e e-mail WTI**:

- **Regra padrão:** a categoria que recebe os e-mails *sem tag*. O seed cria *Infraestrutura › Dashboard*. Só uma categoria pode ser a padrão (`Categoria.PadraoEmailWti`).
- **Regras por tag:** cada tag (ex.: `[SMART]`) aponta para uma categoria. O seed cria `[SMART]` → *Smart › Chamados Smart*. Cada tag pertence a uma única categoria (`Categoria.TagAssuntoWti`).
- A comparação da tag **diferencia maiúsculas de minúsculas**, igual à WTI: `[smart]` ou `[Smart]` caem na categoria padrão. A tag pode estar em qualquer posição do assunto.

## Os dois caminhos

```mermaid
sequenceDiagram
    autonumber
    participant U as Colaborador
    participant O as Outlook / Exchange Online
    participant W as WTI (chamados@wticorp.com.br)
    participant CX as Caixa monitorada
    participant C as Central de Chamados

    rect rgb(245, 240, 240)
    note over U,C: Caminho A — chamado aberto pelo Outlook (fluxo de hoje)
    U->>O: e-mail para chamados@wticorp.com.br ([SMART] opcional)
    O->>W: entrega normal → WTI abre o chamado dela
    O->>CX: regra de transporte: cópia oculta (Cco)
    C->>CX: lê a cada INBOX_POLL_SECONDS (Microsoft Graph)
    C->>C: cria o chamado na categoria da regra (padrão ou tag)
    C->>CX: move a mensagem para "Processados"
    end

    rect rgb(240, 244, 250)
    note over U,C: Caminho B — chamado aberto pelo portal
    U->>C: Abrir chamado (categoria com "Enviar à WTI")
    C->>C: grava o chamado + item WTI_ENVIAR na fila (mesma transação)
    C->>O: envia como o solicitante, assunto "[TAG] título" + cabeçalho x-selletiva-origem
    O->>W: WTI abre o chamado como se o usuário tivesse enviado
    O--xCX: a regra do Exchange NÃO copia (exceção pelo cabeçalho)
    end
```

### Caminho A — e-mail do Outlook → Central

A leitura fica em `backend/src/integracoes/caixa-entrada.js`. Para cada mensagem da caixa monitorada, a Central decide, nesta ordem:

| Ordem | Situação | O que a Central faz | Registro (`EmailEntrada.Acao`) |
|---|---|---|---|
| 1 | Mensagem já processada (mesmo `InternetMessageId`) | Nada | `DUPLICADO` |
| 2 | E-mail que a própria Central enviou à WTI (cabeçalho `x-selletiva-origem: CentralChamados`) ou remetente igual à caixa da Central | Ignora, para não duplicar | `ECO_PLATAFORMA` |
| 3 | Resposta a um chamado existente: `[Chamado #N]` no assunto ou cabeçalhos `In-Reply-To`/`References` | Adiciona a resposta (sem o texto citado) e os anexos à **conversa** do chamado | `COMENTARIO_ADICIONADO` |
| 4 | Mensagem sem `chamados@wticorp.com.br` no Para/Cc (com `INBOX_REQUIRE_WTI_RECIPIENT=true`) | Ignora | `FORA_DO_ESCOPO` |
| 5 | E-mail enviado à WTI | **Cria o chamado** (detalhes abaixo) | `CHAMADO_CRIADO` |

No caso 5, o chamado é montado assim:

- **título:** o assunto, sem a tag;
- **descrição:** o corpo do e-mail;
- **categoria:** a da regra, padrão ou da tag;
- **prioridade:** a sugerida da categoria;
- **data da ocorrência:** a data de envio do e-mail;
- **anexos:** os do e-mail. Imagens embutidas menores que `INBOX_INLINE_MIN_KB`, como logos de assinatura, são descartadas, e extensões não permitidas são ignoradas.

Se o remetente ainda não tem cadastro, ele é criado com o perfil **Usuário**, sem senha: entra pelo login Microsoft ou por "Primeiro acesso".

O chamado criado a partir do e-mail **não é reenviado** à WTI, porque ela já recebeu o original.

Mensagens que dão erro são tentadas de novo nas próximas leituras. Depois de `INBOX_MAX_ATTEMPTS` tentativas, vão para a pasta `Erros-Processamento` da caixa. Todas as mensagens lidas, ignoradas ou com erro aparecem em **Administração → Integrações → Últimos e-mails recebidos**.

### Caminho B — portal → WTI

O envio fica em `backend/src/integracoes/wti.js` e só acontece para categorias com **"Enviar à WTI"** ligado (`Categoria.IntegrarWti`).

- **Destinatário:** `WTI_EMAIL` (`chamados@wticorp.com.br`).
- **Assunto:** `[TAG] Título`, com a tag da categoria quando houver. Exemplo: `[SMART] Erro ao emitir apólice`.
- **Remetente:**
  - `WTI_SENDER_MODE=solicitante` (padrão): o e-mail sai **como o próprio solicitante**, então a WTI registra quem pediu e responde direto a ele. Se o Microsoft 365 recusar o envio em nome do usuário (403/404), a Central usa automaticamente a caixa de serviço (`EMAIL_SENDER`) com *Responder para* o solicitante.
  - `WTI_SENDER_MODE=caixa_servico`: sempre pela caixa de serviço, com *Responder para* o solicitante.
- **Anexos:** vão junto até `WTI_ATTACHMENTS_MAX_MB` (padrão 2 MB, porque o Graph aceita cerca de 4 MB por mensagem com a codificação). Os que passam do limite são listados no corpo do e-mail e no histórico do chamado.
- **Cabeçalhos** `x-selletiva-origem: CentralChamados` e `x-selletiva-chamado: <nº>`: a regra do Exchange **não** copia essa mensagem para a caixa monitorada, e a leitura a reconhece como eco.
- **Fila com novas tentativas:** se o envio falhar, aparece em Integrações → Fila, e a equipe também pode usar **Reenviar à WTI** no chamado.

`WTI_MODE=simulado` (padrão em DEV e HML) **não envia nada**: grava o `.eml` em `backend/tmp/emails` e registra "SIMULADO" no histórico. Só produção usa `WTI_MODE=real`.

O número do chamado na WTI não volta automaticamente. A equipe o informa no campo **Nº do chamado na WTI** do painel Atendimento, e ele aparece nos relatórios.

## Configuração no Microsoft 365 (uma vez por ambiente)

Quem executa: administrador do Exchange Online / Microsoft 365.

### 1. Registro de aplicativo no Microsoft Entra ID

Crie um aplicativo por ambiente (HML e PRD) e gere um *client secret*. Preencha `AZURE_TENANT_ID`, `AZURE_CLIENT_ID` e `AZURE_CLIENT_SECRET`.

Permissões **de aplicativo** no Microsoft Graph, com consentimento do administrador:

| Permissão | Para quê |
|---|---|
| `Mail.Send` | Notificações e envio à WTI (como o solicitante ou pela caixa de serviço) |
| `Mail.ReadWrite` | Ler a caixa monitorada e mover as mensagens para "Processados" |
| `Tasks.ReadWrite.All` | Microsoft Planner ([06](06-microsoft-planner.md)) |
| `User.Read.All` | Encontrar o responsável no Entra ID (Planner) |

Para o login Microsoft (`SSO_ENABLED=true`), cadastre a URL de retorno `https://<endereço>/api/auth/sso/retorno` como plataforma **Web**.

### 2. Caixa monitorada e regra de transporte

Use o script [scripts/exchange/configurar-exchange-online.ps1](../scripts/exchange/configurar-exchange-online.ps1). Pré-requisitos: `Install-Module ExchangeOnlineManagement` e a função *Exchange Administrator*.

```powershell
.\scripts\exchange\configurar-exchange-online.ps1 -CaixaMonitorada central.chamados@selletivaseguros.com.br `
    -AppId <client-id-do-app> -AppObjectId <object-id-da-enterprise-application>
```

O script pode ser executado de novo e:

1. cria a **caixa compartilhada** monitorada (sem licença), se não existir;
2. cria ou atualiza a **regra de transporte**: *se* o remetente é interno *e* algum destinatário é `chamados@wticorp.com.br`, *então* adiciona Cco para a caixa monitorada, *exceto* quando a mensagem tem `x-selletiva-origem: CentralChamados`;
3. com `-AppId`, restringe o aplicativo via **RBAC for Applications**: `Mail.ReadWrite` **somente** na caixa monitorada, e `Mail.Send` nas caixas de usuários e na caixa de serviço. Isso evita que o aplicativo leia qualquer outra caixa da empresa.

Em seguida, no `.env` do ambiente:

```ini
INBOX_ENABLED=true
INBOX_MAILBOX=central.chamados@selletivaseguros.com.br
EMAIL_MODE=graph
EMAIL_SENDER=central.chamados@selletivaseguros.com.br
WTI_MODE=real            # somente produção
```

Para conferir, use **Administração → Integrações → Testar conexão**. O teste mostra se o token do Graph é obtido e se a caixa monitorada está acessível.

## Testar sem a WTI e sem o Exchange

**Administração → Integrações → Simular e-mail do Outlook** (indisponível em produção). A mensagem simulada passa exatamente pelo mesmo caminho da leitura real.

| Assunto | Resultado esperado |
|---|---|
| `Impressora sem toner` | Chamado em **Dashboard** |
| `[SMART] Proposta não grava` | Chamado em **Chamados Smart** |
| `[smart] em minúsculas` | Chamado em **Dashboard**: a tag diferencia maiúsculas |
| Para sem `chamados@wticorp.com.br` | Ignorado (fora do escopo) |
| `RE: [Chamado #123] ...` | Resposta adicionada à conversa do chamado 123 |

O teste de fumaça (`backend/tests/fumaca.mjs`) automatiza essas verificações, e os testes unitários de `lib/roteamento-email.js` cobrem as regras de tag.
