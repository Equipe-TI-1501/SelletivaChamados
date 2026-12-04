#Requires -RunAsAdministrator
<#
.SYNOPSIS
  Prepara o SQL Server local para o ambiente de DESENVOLVIMENTO da Central de Chamados Selletiva.

.DESCRIPTION
  Execute UMA vez, no PowerShell "Executar como administrador":

      powershell -ExecutionPolicy Bypass -File .\scripts\configurar-sqlserver-dev.ps1

  O script:
    1. Habilita o protocolo TCP/IP da instância na porta fixa 1433 (o driver do Node conecta por TCP),
       escutando SOMENTE neste computador (127.0.0.1 e ::1): o banco não fica acessível pela rede.
    2. Habilita a autenticação mista (Windows + login SQL).
    3. Reinicia o serviço do SQL Server.
    4. Pede a SUA senha (digitada aqui, não fica no histórico) e cria:
         - o banco  Banco_Selletiva_Chamados_DEV
         - o login  selletiva_chamados_dev  (dono apenas desse banco)
    5. Grava a senha em backend\.env.desenvolvimento (arquivo fora do Git).
    6. Aplica as migrações e os dados iniciais (use -SemMigracoes para pular; -ComDadosDemo para incluir a demonstração).

  Pode ser executado de novo: o que já existe é mantido e a senha do login é atualizada.

.PARAMETER Instancia
  Nome da instância do SQL Server. Padrão: SQLEXPRESS. Para a instância padrão, use MSSQLSERVER.
#>
[CmdletBinding()]
param(
  [string]$Instancia = 'SQLEXPRESS',
  [int]$Porta = 1433,
  [string]$Banco = 'Banco_Selletiva_Chamados_DEV',
  [string]$Login = 'selletiva_chamados_dev',
  [switch]$SemMigracoes,
  [switch]$ComDadosDemo
)

$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent $PSScriptRoot
$pastaBackend = Join-Path $raiz 'backend'
$arquivoEnv = Join-Path $pastaBackend '.env.desenvolvimento'

function Escrever-Etapa([string]$texto) { Write-Host ''; Write-Host "==> $texto" -ForegroundColor Cyan }
function Escrever-Ok([string]$texto) { Write-Host "    $texto" -ForegroundColor Green }

if ($Banco -notmatch '^[A-Za-z0-9_]+$') { throw "Nome de banco inválido: $Banco" }
if ($Login -notmatch '^[A-Za-z0-9_]+$') { throw "Nome de login inválido: $Login" }

# --------------------------------------------------------------------------------------------
Escrever-Etapa "Localizando a instância '$Instancia'"
$chaveInstancias = 'HKLM:\SOFTWARE\Microsoft\Microsoft SQL Server\Instance Names\SQL'
$idInstancia = (Get-ItemProperty -Path $chaveInstancias -ErrorAction SilentlyContinue).$Instancia
if (-not $idInstancia) {
  $existentes = (Get-ItemProperty -Path $chaveInstancias -ErrorAction SilentlyContinue).PSObject.Properties |
    Where-Object { $_.Name -notlike 'PS*' } | ForEach-Object { $_.Name }
  throw "Instância '$Instancia' não encontrada. Instâncias neste computador: $($existentes -join ', '). Use -Instancia <nome>."
}
$chaveServidor = "HKLM:\SOFTWARE\Microsoft\Microsoft SQL Server\$idInstancia\MSSQLServer"
$servico = if ($Instancia -eq 'MSSQLSERVER') { 'MSSQLSERVER' } else { "MSSQL`$$Instancia" }
$servidorLocal = if ($Instancia -eq 'MSSQLSERVER') { '.' } else { ".\$Instancia" }
Escrever-Ok "Instância $idInstancia (serviço $servico)"

# --------------------------------------------------------------------------------------------
Escrever-Etapa "Habilitando TCP/IP na porta $Porta e autenticação mista"
$pidServico = (Get-CimInstance Win32_Service -Filter "Name='$servico'" -ErrorAction SilentlyContinue).ProcessId
$outros = Get-NetTCPConnection -LocalPort $Porta -State Listen -ErrorAction SilentlyContinue |
  Where-Object { $_.OwningProcess -ne $pidServico } |
  ForEach-Object { (Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue).ProcessName } | Select-Object -Unique
if ($outros) {
  Write-Warning "A porta $Porta já está em uso por: $($outros -join ', '). Rode de novo com -Porta <outro número>."
}
$chaveTcp = "$chaveServidor\SuperSocketNetLib\Tcp"
Set-ItemProperty -Path $chaveTcp -Name Enabled -Value 1 -Type DWord
Set-ItemProperty -Path "$chaveTcp\IPAll" -Name TcpPort -Value "$Porta" -Type String
Set-ItemProperty -Path "$chaveTcp\IPAll" -Name TcpDynamicPorts -Value '' -Type String
# Só este computador: o TCP escuta apenas em 127.0.0.1 e ::1. Nada chega pela rede, VPN ou Tailscale,
# mesmo que o firewall seja liberado por engano.
$enderecosLocais = 0
foreach ($ip in Get-ChildItem $chaveTcp | Where-Object { $_.PSChildName -like 'IP*' -and $_.PSChildName -ne 'IPAll' }) {
  $local = (Get-ItemProperty $ip.PSPath).IpAddress -in @('127.0.0.1', '::1')
  Set-ItemProperty -Path $ip.PSPath -Name Enabled -Value ([int]$local) -Type DWord
  if ($local) {
    Set-ItemProperty -Path $ip.PSPath -Name TcpPort -Value "$Porta" -Type String
    Set-ItemProperty -Path $ip.PSPath -Name TcpDynamicPorts -Value '' -Type String
    $enderecosLocais++
  }
}
if ($enderecosLocais -gt 0) {
  Set-ItemProperty -Path $chaveTcp -Name ListenOnAllIPs -Value 0 -Type DWord
} else {
  Write-Warning 'A instância não lista 127.0.0.1 nem ::1: o TCP vai escutar em todas as placas de rede. Mantenha a porta bloqueada no firewall.'
  Set-ItemProperty -Path $chaveTcp -Name ListenOnAllIPs -Value 1 -Type DWord
}
Set-ItemProperty -Path $chaveServidor -Name LoginMode -Value 2 -Type DWord
Escrever-Ok 'Configuração gravada.'

Escrever-Etapa "Reiniciando o serviço $servico"
Restart-Service -Name $servico -Force
Escrever-Ok 'Serviço reiniciado.'

# --------------------------------------------------------------------------------------------
Escrever-Etapa "Senha do login '$Login'"
Write-Host '    Requisitos: 10+ caracteres, com letras e números (a política de senhas do Windows também se aplica).'
function Ler-SenhaTexto([string]$rotulo) {
  $segura = Read-Host -Prompt $rotulo -AsSecureString
  $ponteiro = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($segura)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ponteiro) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ponteiro) }
}
while ($true) {
  $senha = Ler-SenhaTexto '    Digite a senha'
  $confirmacao = Ler-SenhaTexto '    Confirme a senha'
  if ($senha -ne $confirmacao) { Write-Warning 'As senhas não conferem.'; continue }
  if ($senha.Length -lt 10 -or $senha -notmatch '[A-Za-z]' -or $senha -notmatch '\d') { Write-Warning 'Use 10+ caracteres com letras e números.'; continue }
  if ($senha -match "[\r\n]") { Write-Warning 'A senha não pode ter quebra de linha.'; continue }
  if ($senha.Contains("'") -and $senha.Contains('"') -and $senha.Contains('`')) { Write-Warning "Use no máximo dois destes três caracteres: ' `" ``"; continue }
  break
}

# --------------------------------------------------------------------------------------------
Escrever-Etapa "Criando o banco $Banco e o login $Login"
Add-Type -AssemblyName System.Data
function Abrir-Conexao([string]$banco) {
  $texto = "Server=$servidorLocal;Database=$banco;Integrated Security=True;Connect Timeout=5"
  for ($tentativa = 1; $tentativa -le 20; $tentativa++) {
    try {
      $conexao = New-Object System.Data.SqlClient.SqlConnection $texto
      $conexao.Open()
      return $conexao
    } catch {
      if ($tentativa -eq 20) { throw "Não foi possível conectar em $servidorLocal ($banco): $($_.Exception.Message)" }
      Start-Sleep -Seconds 2
    }
  }
}
function Executar-Sql($conexao, [string]$sql, [hashtable]$parametros) {
  $comando = $conexao.CreateCommand()
  $comando.CommandText = $sql
  foreach ($nome in $parametros.Keys) { [void]$comando.Parameters.AddWithValue("@$nome", [string]$parametros[$nome]) }
  [void]$comando.ExecuteNonQuery()
}

$master = Abrir-Conexao 'master'
try {
  # Nomes e senha vão como parâmetros; a senha é escapada (aspas simples duplicadas) dentro do SQL dinâmico.
  # EXEC (...) não aceita chamadas de função: o comando é montado numa variável antes.
  Executar-Sql $master @"
DECLARE @sql nvarchar(max);
IF DB_ID(@banco) IS NULL
BEGIN
  SET @sql = N'CREATE DATABASE ' + QUOTENAME(@banco);
  EXEC sys.sp_executesql @sql;
END;
DECLARE @literal nvarchar(max) = N'''' + REPLACE(@senha, N'''', N'''''') + N'''';
IF SUSER_ID(@login) IS NULL
  SET @sql = N'CREATE LOGIN ' + QUOTENAME(@login) + N' WITH PASSWORD = ' + @literal + N', DEFAULT_DATABASE = ' + QUOTENAME(@banco) + N', CHECK_POLICY = ON, CHECK_EXPIRATION = OFF';
ELSE
  SET @sql = N'ALTER LOGIN ' + QUOTENAME(@login) + N' WITH PASSWORD = ' + @literal + N'; ALTER LOGIN ' + QUOTENAME(@login) + N' ENABLE;';
EXEC sys.sp_executesql @sql;
"@ @{ banco = $Banco; login = $Login; senha = $senha }
} catch {
  throw "Falha ao criar banco/login: $($_.Exception.Message)"
} finally { $master.Close() }

$conexaoBanco = Abrir-Conexao $Banco
try {
  # Em DEV o mesmo login aplica as migrações, por isso é dono (db_owner) — APENAS deste banco.
  Executar-Sql $conexaoBanco @"
DECLARE @sql nvarchar(max);
IF USER_ID(@login) IS NULL
BEGIN
  SET @sql = N'CREATE USER ' + QUOTENAME(@login) + N' FOR LOGIN ' + QUOTENAME(@login);
  EXEC sys.sp_executesql @sql;
END;
SET @sql = N'ALTER ROLE db_owner ADD MEMBER ' + QUOTENAME(@login);
EXEC sys.sp_executesql @sql;
"@ @{ login = $Login }
} finally { $conexaoBanco.Close() }
Escrever-Ok "Banco $Banco e login $Login prontos."

# --------------------------------------------------------------------------------------------
Escrever-Etapa "Gravando a conexão em backend\.env.desenvolvimento"
if (-not (Test-Path $arquivoEnv)) {
  Copy-Item (Join-Path $pastaBackend '.env.example') $arquivoEnv
  Write-Warning '.env.desenvolvimento não existia: criado a partir do .env.example (revise JWT_SECRET e ADMIN_INITIAL_PASSWORD).'
}
# Aspas que não aparecem na senha (o leitor de .env do Node aceita ', " e `)
$aspas = if (-not $senha.Contains("'")) { "'" } elseif (-not $senha.Contains('"') -and -not $senha.Contains('\')) { '"' } else { '`' }
$valores = [ordered]@{
  DB_DRIVER   = 'tedious'
  DB_SERVER   = 'localhost'
  DB_PORT     = "$Porta"
  DB_INSTANCE = ''
  DB_NAME     = $Banco
  DB_USER     = $Login
  DB_PASSWORD = "$aspas$senha$aspas"
}
$linhas = [System.Collections.Generic.List[string]]([IO.File]::ReadAllLines($arquivoEnv))
foreach ($chave in $valores.Keys) {
  $indice = -1
  for ($i = 0; $i -lt $linhas.Count; $i++) { if ($linhas[$i] -match "^\s*$chave\s*=") { $indice = $i; break } }
  $nova = "$chave=$($valores[$chave])"
  if ($indice -ge 0) { $linhas[$indice] = $nova } else { $linhas.Add($nova) }
}
[IO.File]::WriteAllLines($arquivoEnv, $linhas, (New-Object Text.UTF8Encoding $false))
$senha = $null; $confirmacao = $null
Escrever-Ok 'Arquivo atualizado (ele está no .gitignore e não vai para o repositório).'

# --------------------------------------------------------------------------------------------
if (-not $SemMigracoes) {
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Warning 'Node.js não encontrado no PATH: rode depois "npm run db:migrate" e "npm run db:seed" na pasta do projeto.'
  } else {
    Push-Location $pastaBackend
    try {
      $etapas = @('migrar', 'seed')
      if ($ComDadosDemo) { $etapas += 'seed-demo' }
      foreach ($etapa in $etapas) {
        Escrever-Etapa "npm run db:$etapa"
        & node src/db/cli.js $etapa --env=desenvolvimento
        if ($LASTEXITCODE -ne 0) { throw "A etapa '$etapa' falhou (código $LASTEXITCODE)." }
      }
    } finally { Pop-Location }
  }
}

Write-Host ''
Write-Host 'Pronto! Próximos passos:' -ForegroundColor Green
Write-Host '  npm run dev          (na pasta do projeto; abre API em :3333 e o portal em http://localhost:5173)'
Write-Host '  Login: o ADMIN_EMAIL de backend\.env.desenvolvimento; senha inicial: ADMIN_INITIAL_PASSWORD (troca obrigatória no 1º acesso).'
