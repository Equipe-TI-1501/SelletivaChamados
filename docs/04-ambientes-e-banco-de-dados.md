# 04 — Ambientes e banco de dados

## Os três ambientes

| | Desenvolvimento | Homologação | Produção |
|---|---|---|---|
| Banco | `Banco_Selletiva_Chamados_DEV` | `Banco_Selletiva_Chamados_HML` | `Banco_Selletiva_Chamados_PRD` |
| Servidor SQL | **localhost** (sua máquina, instância `SQLEXPRESS`) | servidor SQL da Selletiva | servidor SQL da Selletiva |
| Login da aplicação | `selletiva_chamados_dev` (senha **sua**) | `selletiva_chamados_hml` | `selletiva_chamados_prd` |
| Arquivo de configuração | `backend/.env.desenvolvimento` | `backend/.env.homologacao` (modelo: `.env.homologacao.example`) | `backend/.env.producao` (modelo: `.env.producao.example`) |
| Como sobe | `npm run dev` | `npm run start:hml` | `npm run start:prd` |
| Endereço | http://localhost:5173 | https://chamados-hml.selletivaseguros.com.br (sugestão) | https://chamados.selletivaseguros.com.br (sugestão) |
| WTI | `simulado`: nada sai | `simulado`: nada sai | **`real`** |
| E-mails | arquivos `.eml` em `backend/tmp/emails` | Microsoft 365 (`graph`), caixa de serviço de HML | Microsoft 365 (`graph`) |
| Caixa monitorada, Planner | desligados (teste com "Simular e-mail") | opcionais, com grupo de teste | ligados |

**Como o ambiente é escolhido:** argumento `--env=` → variável `APP_ENV` → padrão `desenvolvimento`. Em seguida, a API lê `backend/.env.<ambiente>`. Variáveis do sistema operacional ou do serviço **têm precedência** sobre o arquivo, e é assim que se recomenda guardar segredos em HML/PRD.

Os arquivos `.env.*` reais estão no `.gitignore`: **nunca** os coloque no Git. A referência completa de todas as variáveis, comentada, é `backend/.env.example`.

Em HML e PRD, a API **não sobe** com configuração inválida. Exemplos: `JWT_SECRET` com menos de 32 caracteres, textos de exemplo `<...>` não substituídos, Graph sem credenciais com e-mail ou WTI real ligados.

## Desenvolvimento: banco na sua máquina

### Pré-requisitos

- SQL Server 2019 ou mais novo (Express ou Developer). O script assume a instância `SQLEXPRESS`; para a instância padrão, use `-Instancia MSSQLSERVER`.
- Node.js 20.12 ou mais novo e `npm install` já executado na raiz.

### Passo único (PowerShell como administrador)

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\configurar-sqlserver-dev.ps1 -ComDadosDemo
```

O script ([scripts/configurar-sqlserver-dev.ps1](../scripts/configurar-sqlserver-dev.ps1)):

1. Liga o **TCP/IP** da instância na porta fixa **1433**, porque o driver do Node conecta por TCP. A escuta fica **só neste computador** (`127.0.0.1` e `::1`): o banco não é acessível pela rede, VPN ou Tailscale.
2. Liga a **autenticação mista** (Windows + login SQL) e reinicia o serviço do SQL Server.
3. **Pede a sua senha** (digitada na hora, não fica no histórico), com 10 ou mais caracteres, letras e números.
4. Cria o banco `Banco_Selletiva_Chamados_DEV` e o login `selletiva_chamados_dev`. O login é dono **somente desse banco**, porque em DEV ele também aplica as migrações.
5. Grava a senha em `backend/.env.desenvolvimento`, um arquivo fora do Git.
6. Roda `db:migrate` e `db:seed`, e `db:seed:demo` com `-ComDadosDemo`.

Parâmetros: `-Instancia`, `-Porta`, `-Banco`, `-Login`, `-SemMigracoes`, `-ComDadosDemo`. Pode ser executado de novo: o que existe é mantido e a senha do login é atualizada.

> O passo 1 altera a configuração de rede e o passo 2, o modo de autenticação da instância local. Se preferir não mexer nisso, use a alternativa abaixo.

### Alternativa: autenticação do Windows (sem login SQL)

No `backend/.env.desenvolvimento`:

```ini
DB_DRIVER=msnodesqlv8
DB_NAME=Banco_Selletiva_Chamados_DEV
DB_CONNECTION_STRING=Driver={ODBC Driver 18 for SQL Server};Server=lpc:.\SQLEXPRESS;Trusted_Connection=yes;TrustServerCertificate=yes;
```

Exige o **ODBC Driver 18 for SQL Server** instalado. O pacote `msnodesqlv8` é uma dependência opcional e o `npm install` já o instala no Windows. Crie o banco com `npm run db:criar` (sua conta do Windows precisa de permissão `CREATE DATABASE`) e depois rode `npm run db:migrate` e `npm run db:seed`.

### Dados de demonstração

`npm run db:seed:demo` cria:

- usuários de exemplo em `@demo.selletiva.local`, com a mesma senha `ADMIN_INITIAL_PASSWORD`;
- técnicos nos departamentos;
- cerca de 160 chamados espalhados pelos últimos meses, com SLA cumprido e violado, conversas e reaberturas, para o painel e as exportações terem o que mostrar.

**Nunca rode em homologação ou produção.**

### Problemas comuns

| Sintoma | Causa provável e solução |
|---|---|
| `ECONNREFUSED 127.0.0.1:1433` / "Failed to connect" | TCP/IP desligado ou porta diferente. Rode o script de novo ou, no *SQL Server Configuration Manager*, ligue o TCP/IP com *Escutar em todos* = Não e porta 1433 nas entradas `127.0.0.1` e `::1`, e reinicie o serviço |
| `Login failed for user 'selletiva_chamados_dev'` | Autenticação mista desligada (o script liga) ou senha diferente da gravada no `.env.desenvolvimento`. Rode o script de novo para redefinir |
| Instância nomeada sem porta fixa | Defina `DB_INSTANCE=SQLEXPRESS` e deixe o serviço **SQL Server Browser** ligado, ou fixe a porta (o script fixa 1433) |
| `Cannot open database` | Banco não criado. Rode o script ou `npm run db:criar` com um login que tenha `CREATE DATABASE` |
| Sessão cai a cada reinício da API | `JWT_SECRET` vazio em DEV gera um segredo temporário. Defina um valor fixo no `.env.desenvolvimento` |

## Homologação e produção: banco no servidor da Selletiva

Quem executa: **DBA** (sysadmin no servidor SQL). Os scripts estão em [scripts/sql](../scripts/sql).

1. **Banco e logins**, com `01-criar-banco-e-logins.sql`. Ele cria o banco e três logins com política de senhas do Windows ligada:

   | Login | Uso | Permissões |
   |---|---|---|
   | `selletiva_chamados_hml` (ou `_prd`) | a aplicação (`DB_USER`) | `db_datareader` + `db_datawriter`: lê e grava dados, **sem** alterar estrutura |
   | `selletiva_chamados_hml_migracao` | só no deploy (`DB_MIGRATION_USER`) | `db_owner` **deste banco**, para `db:migrate` e `db:seed` |
   | `selletiva_chamados_hml_powerbi` | Power BI | `SELECT` só nas duas views (passo 3) |

   As senhas vêm de variáveis de ambiente, para não ficarem no histórico do terminal:

   ```bat
   set SenhaApp=...
   set SenhaMigracao=...
   set SenhaPowerBI=...
   sqlcmd -S <servidor> -E -C -f 65001 -i scripts\sql\01-criar-banco-e-logins.sql ^
     -v Banco="Banco_Selletiva_Chamados_HML" LoginApp="selletiva_chamados_hml" ^
        LoginMigracao="selletiva_chamados_hml_migracao" LoginPowerBI="selletiva_chamados_hml_powerbi"
   ```

   Para produção, troque `HML` por `PRD` e `hml` por `prd`.
2. **Estrutura e dados iniciais**, no servidor da aplicação, com `DB_MIGRATION_USER` e `DB_MIGRATION_PASSWORD` definidos:

   ```powershell
   npm run db:migrate -- --env=homologacao
   npm run db:seed    -- --env=homologacao
   ```

   O seed cria SLA, expediente, feriados nacionais, os departamentos Infraestrutura e Smart com as categorias **Dashboard** (padrão dos e-mails) e **Chamados Smart** (tag `[SMART]`), e o administrador (`ADMIN_EMAIL`). Se `ADMIN_INITIAL_PASSWORD` estiver vazio, o seed gera uma senha temporária e a mostra **uma vez** no terminal. A troca é obrigatória no 1º acesso.
3. **Power BI**, com `02-permissoes-power-bi.sql`, sempre depois do `db:migrate`, porque as views são criadas pelas migrações.
4. **TLS:** em HML/PRD use `DB_ENCRYPT=true` e `DB_TRUST_SERVER_CERTIFICATE=false`, com certificado válido no SQL Server.

Atualizações de versão: `npm run db:status -- --env=producao` mostra o que falta, e `npm run db:migrate -- --env=producao` aplica. Cada migração roda numa transação e é registrada em `dbo.__Migracoes`.

### Backup

O banco guarda os chamados, as conversas e os metadados dos anexos. Os **arquivos** dos anexos ficam em `UPLOAD_DIR` (ex.: `D:\CentralChamados\prd\uploads`). O backup precisa incluir os dois: backup do SQL Server (completo diário + log) e cópia da pasta de anexos.
