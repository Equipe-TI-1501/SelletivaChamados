# 11 — Implantação (homologação e produção)

Público: infraestrutura e DBA. Pré-requisito: [04 — Ambientes e banco de dados](04-ambientes-e-banco-de-dados.md) (banco e logins criados).

## Topologia sugerida

```text
Usuários ──HTTPS──▶ IIS (ARR + URL Rewrite) ou outro proxy reverso ──HTTP──▶ Node.js :3333 (serviço do Windows)
                                                                               │
                                                                               ├─▶ SQL Server da Selletiva (TLS)
                                                                               └─▶ Microsoft Graph (HTTPS de saída)
```

- **Um processo Node.js** serve a API e o portal compilado (`SERVE_FRONTEND=true`), na mesma origem.
- O **HTTPS** fica no proxy, que repassa para `http://127.0.0.1:3333` (a API escuta só nesse endereço: `HOST=127.0.0.1`). Com proxy, use `TRUST_PROXY=true`, para que IP e protocolo corretos cheguem à API (limite de tentativas, cookies seguros).
- O servidor precisa de **saída HTTPS** para `login.microsoftonline.com` e `graph.microsoft.com`, e de acesso ao SQL Server (1433/TCP).
- Homologação e produção em servidores, ou pelo menos pastas, **separados**. Cada um tem seu banco, seu `.env` e seu aplicativo do Entra ID.

## Primeira instalação

1. **Node.js 20.12 LTS ou mais novo** no servidor.
2. Copie o projeto para, por exemplo, `D:\CentralChamados\prd\app`, sem `node_modules` e sem `.env` de desenvolvimento.
3. Instale e compile:

   ```powershell
   npm ci
   npm run build          # gera frontend/dist
   ```

4. **Configuração:** copie `backend/.env.producao.example` para `backend/.env.producao` e preencha. Para segredos, prefira **variáveis do serviço**, que têm precedência sobre o arquivo. O que é obrigatório:
   - `APP_URL`: o endereço HTTPS público;
   - banco: `DB_SERVER`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_ENCRYPT=true`;
   - `JWT_SECRET`: 96 caracteres aleatórios, gerados com `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`;
   - `ADMIN_EMAIL`;
   - Entra ID: `AZURE_*`, `EMAIL_SENDER`, `INBOX_MAILBOX` ([05](05-fluxo-email-wti.md));
   - `WTI_MODE=real` (**somente produção**);
   - `UPLOAD_DIR`: por exemplo `D:\CentralChamados\prd\uploads`.
5. **Banco:**

   ```powershell
   $env:DB_MIGRATION_USER = 'selletiva_chamados_prd_migracao'
   $env:DB_MIGRATION_PASSWORD = '<senha>'      # digite na sessão; não grave em arquivo
   npm run db:migrate -- --env=producao
   npm run db:seed    -- --env=producao
   ```

   Anote a senha temporária do administrador, se o seed a gerar.
6. **Power BI:** o DBA executa `scripts/sql/02-permissoes-power-bi.sql`.
7. **Microsoft 365:** `scripts/exchange/configurar-exchange-online.ps1` (caixa monitorada, regra de transporte e RBAC).
8. **Serviço do Windows:** o projeto não traz instalador de serviço. Uma opção simples é o [NSSM](https://nssm.cc):

   ```powershell
   nssm install CentralChamadosPRD "C:\Program Files\nodejs\node.exe" "src\server.js --env=producao"
   nssm set CentralChamadosPRD AppDirectory D:\CentralChamados\prd\app\backend
   nssm set CentralChamadosPRD AppStdout D:\CentralChamados\prd\logs\api.log
   nssm set CentralChamadosPRD AppStderr D:\CentralChamados\prd\logs\api.log
   nssm set CentralChamadosPRD AppRotateFiles 1
   nssm set CentralChamadosPRD Start SERVICE_AUTO_START
   nssm start CentralChamadosPRD
   ```

   A conta do serviço precisa de **leitura** na pasta do app e de **gravação** em `UPLOAD_DIR`, em `backend/tmp` e na pasta de logs.
9. **Proxy reverso (IIS):** crie o site com o certificado e uma regra de *Reverse Proxy* (ARR) para `http://127.0.0.1:3333` (use o IP, não `localhost`, que pode resolver para `::1`). Repasse `X-Forwarded-For` e `X-Forwarded-Proto` e aumente o limite de upload para pelo menos `UPLOAD_MAX_FILES × UPLOAD_MAX_FILE_MB` (padrão 50 MB).
10. **Verificação:**
    - `https://<endereço>/api/saude` deve responder `{"status":"ok", "ambiente":"producao", ...}`;
    - entre como administrador e confira **Administração → Integrações**: WTI *Real*, caixa monitorada lida, Microsoft 365 com **Testar conexão** ok;
    - envie um e-mail de teste para a WTI com `[SMART]` e confira o chamado criado na Central.

## Atualização de versão

```powershell
nssm stop CentralChamadosPRD
# backup do banco antes de migrar (as migrações só avançam, não há "desfazer")
# substitua os arquivos do app (mantenha backend\.env.producao e a pasta de uploads)
npm ci
npm run build
npm run db:status  -- --env=producao     # mostra o que será aplicado
npm run db:migrate -- --env=producao
nssm start CentralChamadosPRD
```

Faça sempre **primeiro em homologação**, com o roteiro de [02 — Requisitos](02-requisitos.md#roteiro-rápido-de-homologação) e o teste de fumaça:

```powershell
node backend/tests/fumaca.mjs --url=https://chamados-hml.selletivaseguros.com.br --email=<admin> --senha=<senha>
```

> O teste de fumaça cria chamados e comentários: **não rode em produção**.

## Operação

| O quê | Onde |
|---|---|
| Logs da API | Saída padrão do processo (com NSSM: `logs\api.log`). Nível em `LOG_LEVEL` |
| Saúde | `GET /api/saude`: 200 ok, 503 se o banco estiver fora. Use no monitoramento |
| Integrações com erro | Administração → Integrações → Fila: reprocessar ou descartar |
| E-mails que não viraram chamado | Administração → Integrações → Últimos e-mails recebidos. Na caixa monitorada, pasta `Erros-Processamento` |
| Backup | Banco (completo diário + log) **e** a pasta `UPLOAD_DIR` |
| Segredos | Renovar o *client secret* do Entra ID antes de vencer. Trocar `JWT_SECRET` derruba todas as sessões |
