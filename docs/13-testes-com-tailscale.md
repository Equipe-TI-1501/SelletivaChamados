# 13 — Testes com colegas via Tailscale

Público: o desenvolvedor que vai abrir a Central rodando na própria máquina para alguns colegas testarem, antes da homologação oficial ([11](11-implantacao.md)).

O Tailscale cria uma rede privada (*tailnet*) só entre dispositivos autorizados. Neste arranjo os colegas acessam **apenas o portal**, por HTTPS. O banco de desenvolvimento continua inacessível de fora do computador.

> **Antes de instalar:** o Tailscale é um software de acesso remoto. Confirme com a TI / segurança da informação se ele é permitido nos computadores da empresa.

## O que já protege o banco (verificado em 03/12/2026)

| Camada | Situação |
|---|---|
| Banco usado pela aplicação | `Banco_Selletiva_Chamados_DEV` em `localhost`, só com dados de teste. Nenhuma credencial do SQL Server da empresa está na aplicação |
| SQL Server local | Escuta **só em `127.0.0.1` e `::1`**. Pelo IP de rede da máquina, ou pelo do Tailscale, a porta 1433 não responde |
| Login da aplicação | `selletiva_chamados_dev`, dono **só** do banco DEV. A conta `sa` está desativada e o SQL Server Browser também |
| API | Escuta **só em `127.0.0.1`** (`HOST=127.0.0.1`). O portal do Vite (`npm run dev`) escuta só em `localhost` |
| Firewall do Windows | Ligado nos três perfis, sem regras de entrada para 1433, 3333, `node` ou `sqlservr` |
| Integrações | WTI simulada e e-mails gravados em arquivo: nada sai para a WTI nem para caixas de e-mail |

Com isso, mesmo que a política de acesso do Tailscale fique errada, **a única porta alcançável é a do `tailscale serve`**, que repassa para a API dentro do próprio computador.

## O que nunca fazer

- `tailscale funnel`: publica o portal na **internet**.
- Rotas de sub-rede (*subnet router*) ou *exit node*: abririam caminho para a rede da Selletiva.
- Liberar a porta 1433 ou 3333 no firewall, ou trocar `HOST` para vazio ou `0.0.0.0`.
- Passar a testadores as credenciais do SQL Server da empresa ou do SSMS.
- Usar dados reais de clientes ou documentos pessoais nos chamados de teste.

## Passo a passo

### 1. Tailscale nesta máquina

1. Instale o Tailscale para Windows (<https://tailscale.com/download>) e entre com a sua conta. O ideal é que a *tailnet* seja da TI da Selletiva.
2. No painel (<https://login.tailscale.com/admin>), na página **DNS**, ligue **MagicDNS** e **HTTPS Certificates**.
3. Anote o nome e o IP da máquina na tailnet:

   ```powershell
   tailscale status
   tailscale ip -4
   ```

### 2. Política de acesso: só o portal

Em **Access controls**, troque a política padrão, que libera tudo entre todos, por uma que só permita a porta 443 desta máquina. Troque o IP pelo de `tailscale ip -4`:

```json
{
  "hosts": { "central-testes": "100.x.y.z" },
  "acls": [
    { "action": "accept", "src": ["autogroup:member"], "dst": ["central-testes:443"] }
  ]
}
```

Convide para a tailnet **somente** os colegas que vão testar e remova-os ao final.

### 3. Aplicação em "modo testadores"

Neste modo um único processo serve o portal compilado e a API, sem o Vite. Em `backend/.env.desenvolvimento`, ajuste as linhas abaixo e mantenha `HOST=127.0.0.1`:

```ini
APP_URL=https://<maquina>.<tailnet>.ts.net
SERVE_FRONTEND=true
COOKIE_SECURE=true
TRUST_PROXY=true
```

`TRUST_PROXY=true` é seguro aqui: como a API só aceita conexões do próprio computador, o único "proxy" possível é o Tailscale.

Depois, na pasta do projeto (no lugar de `npm run dev`):

```powershell
npm run build
npm start
```

### 4. Publicar só dentro da tailnet

```powershell
tailscale serve --bg http://127.0.0.1:3333
tailscale serve status        # mostra o endereço https://<maquina>.<tailnet>.ts.net
```

### 5. Conferir de outro dispositivo da tailnet

| Teste | Esperado |
|---|---|
| Abrir `https://<maquina>.<tailnet>.ts.net` | Tela de login da Central, com cadeado (HTTPS) |
| `Test-NetConnection <ip-tailscale> -Port 1433` | `TcpTestSucceeded : False` |
| `Test-NetConnection <ip-tailscale> -Port 3333` | `TcpTestSucceeded : False` |

### 6. Contas dos testadores

Como os e-mails não saem em desenvolvimento, "Primeiro acesso" não chega a ninguém. O administrador cria cada testador em **Administração → Usuários → Novo usuário**, com **senha temporária**, e entrega a senha por um canal seguro. O testador troca a senha no primeiro login.

Para ter chamados de exemplo no painel: `npm run db:seed:demo`.

## Encerrar

```powershell
tailscale serve reset
```

Em seguida, pare o `npm start` (Ctrl+C) e volte o `.env.desenvolvimento`:

```ini
APP_URL=http://localhost:5173
SERVE_FRONTEND=false
COOKIE_SECURE=false
TRUST_PROXY=false
```

Por fim, remova os testadores da tailnet.

## Limites deste arranjo

- Funciona só enquanto o computador estiver ligado e com o `npm start` rodando.
- Não substitui a homologação oficial: o banco é local, não há backup e não há o fluxo real da WTI nem do Microsoft 365.
