<#
.SYNOPSIS
  Configura no Exchange Online (Microsoft 365) a cópia dos e-mails enviados para a WTI,
  para que a Central de Chamados registre também os chamados abertos pelo Outlook.

.DESCRIPTION
  O fluxo OBRIGATÓRIO continua igual para o usuário: ele envia o e-mail para chamados@wticorp.com.br
  (com [SMART] no assunto quando for do Smart) e a WTI abre o chamado dela. Este script apenas faz o
  Exchange entregar uma CÓPIA OCULTA dessa mensagem numa caixa compartilhada que a Central lê.

  O que o script faz (pode ser executado de novo; atualiza o que já existe):
    1. Cria a caixa compartilhada monitorada (sem licença), se não existir.
    2. Cria/atualiza a regra de transporte:
         SE remetente é interno E algum destinatário é chamados@wticorp.com.br
         ENTÃO adiciona Cco para a caixa monitorada
         EXCETO quando a mensagem tem o cabeçalho  x-selletiva-origem: CentralChamados
                (são os e-mails que a própria Central envia à WTI — evita duplicar o chamado).
    3. (Opcional, com -AppId) Restringe o aplicativo do Entra ID com "RBAC for Applications":
         - Mail.ReadWrite somente na caixa monitorada;
         - Mail.Send nas caixas de usuários (envio à WTI em nome do solicitante) e na caixa de serviço.

  Pré-requisitos:
    Install-Module ExchangeOnlineManagement -Scope CurrentUser
    Conta com a função "Exchange Administrator" (ou Organization Management).

  Exemplo:
    .\scripts\exchange\configurar-exchange-online.ps1 -CaixaMonitorada central.chamados@selletivaseguros.com.br
    .\scripts\exchange\configurar-exchange-online.ps1 -CaixaMonitorada central.chamados@selletivaseguros.com.br `
        -AppId <client-id-do-app> -AppObjectId <object-id-da-enterprise-application>

  Use -WhatIf para ver o que seria feito sem alterar nada.
#>
[CmdletBinding(SupportsShouldProcess)]
param(
  [Parameter(Mandatory)] [string]$CaixaMonitorada,
  [string]$NomeExibicao = 'Central de Chamados Selletiva',
  [string]$EnderecoWti = 'chamados@wticorp.com.br',
  [string]$NomeRegra = 'Central de Chamados - copia dos e-mails enviados a WTI',
  [string]$AppId,
  [string]$AppObjectId
)

$ErrorActionPreference = 'Stop'
if (-not (Get-Module -ListAvailable -Name ExchangeOnlineManagement)) {
  throw 'Instale o módulo antes: Install-Module ExchangeOnlineManagement -Scope CurrentUser'
}
Import-Module ExchangeOnlineManagement
if (-not (Get-ConnectionInformation -ErrorAction SilentlyContinue)) {
  Connect-ExchangeOnline -ShowBanner:$false
}

# 1) Caixa compartilhada monitorada ---------------------------------------------------------
$caixa = Get-EXOMailbox -Identity $CaixaMonitorada -ErrorAction SilentlyContinue
if (-not $caixa) {
  $alias = ($CaixaMonitorada.Split('@')[0]) -replace '[^A-Za-z0-9._-]', ''
  if ($PSCmdlet.ShouldProcess($CaixaMonitorada, 'Criar caixa compartilhada')) {
    New-Mailbox -Shared -Name $NomeExibicao -DisplayName $NomeExibicao -Alias $alias -PrimarySmtpAddress $CaixaMonitorada | Out-Null
    Write-Host "Caixa compartilhada criada: $CaixaMonitorada" -ForegroundColor Green
  }
} else {
  Write-Host "Caixa já existe: $CaixaMonitorada ($($caixa.RecipientTypeDetails))"
}

# 2) Regra de transporte ---------------------------------------------------------------------
$parametrosRegra = @{
  FromScope                           = 'InOrganization'
  AnyOfRecipientAddressContainsWords  = $EnderecoWti
  BlindCopyTo                         = $CaixaMonitorada
  ExceptIfHeaderContainsMessageHeader = 'x-selletiva-origem'
  ExceptIfHeaderContainsWords         = 'CentralChamados'
  Mode                                = 'Enforce'
  Comments                            = "Fluxo obrigatório da WTI: copia para a Central de Chamados os e-mails enviados a $EnderecoWti. Não altera a mensagem original."
}
$regra = Get-TransportRule -Identity $NomeRegra -ErrorAction SilentlyContinue
if ($regra) {
  if ($PSCmdlet.ShouldProcess($NomeRegra, 'Atualizar regra de transporte')) {
    Set-TransportRule -Identity $NomeRegra @parametrosRegra
    Write-Host "Regra atualizada: $NomeRegra" -ForegroundColor Green
  }
} elseif ($PSCmdlet.ShouldProcess($NomeRegra, 'Criar regra de transporte')) {
  New-TransportRule -Name $NomeRegra -Priority 0 @parametrosRegra | Out-Null
  Write-Host "Regra criada: $NomeRegra" -ForegroundColor Green
}

# 3) RBAC for Applications (opcional) ---------------------------------------------------------
if ($AppId) {
  if (-not $AppObjectId) { throw 'Informe também -AppObjectId (Object ID da Enterprise Application / service principal no Entra ID).' }
  $escopoCaixa = 'Central Chamados - caixa monitorada'
  $escopoEnvio = 'Central Chamados - envio em nome dos usuarios'

  if (-not (Get-ServicePrincipal -Identity $AppId -ErrorAction SilentlyContinue)) {
    if ($PSCmdlet.ShouldProcess($AppId, 'Registrar service principal no Exchange')) {
      New-ServicePrincipal -AppId $AppId -ObjectId $AppObjectId -DisplayName $NomeExibicao | Out-Null
    }
  }
  if ($PSCmdlet.ShouldProcess($CaixaMonitorada, 'Marcar caixa (CustomAttribute10 = CentralChamados)')) {
    Set-Mailbox -Identity $CaixaMonitorada -CustomAttribute10 'CentralChamados'
  }
  $escopos = @{
    $escopoCaixa = "CustomAttribute10 -eq 'CentralChamados'"
    $escopoEnvio = "RecipientTypeDetails -eq 'UserMailbox' -or CustomAttribute10 -eq 'CentralChamados'"
  }
  foreach ($nome in $escopos.Keys) {
    if (-not (Get-ManagementScope -Identity $nome -ErrorAction SilentlyContinue)) {
      if ($PSCmdlet.ShouldProcess($nome, 'Criar escopo de gerenciamento')) {
        New-ManagementScope -Name $nome -RecipientRestrictionFilter $escopos[$nome] | Out-Null
      }
    }
  }
  $atribuicoes = @(
    @{ Papel = 'Application Mail.ReadWrite'; Escopo = $escopoCaixa },
    @{ Papel = 'Application Mail.Send'; Escopo = $escopoEnvio }
  )
  foreach ($a in $atribuicoes) {
    $existe = Get-ManagementRoleAssignment -RoleAssignee $AppId -Role $a.Papel -ErrorAction SilentlyContinue
    if (-not $existe -and $PSCmdlet.ShouldProcess("$($a.Papel) / $($a.Escopo)", 'Atribuir papel ao aplicativo')) {
      New-ManagementRoleAssignment -App $AppId -Role $a.Papel -CustomResourceScope $a.Escopo | Out-Null
    }
  }
  Write-Host ''
  Write-Host 'RBAC for Applications configurado. IMPORTANTE: no Entra ID, REMOVA do aplicativo as permissões' -ForegroundColor Yellow
  Write-Host 'de APLICATIVO Mail.ReadWrite e Mail.Send do Microsoft Graph — senão elas continuam valendo para' -ForegroundColor Yellow
  Write-Host 'todas as caixas da empresa. Teste com: Test-ServicePrincipalAuthorization -Identity <AppId> -Resource <caixa>' -ForegroundColor Yellow
}

Write-Host ''
Write-Host 'Concluído. Para testar: envie pelo Outlook um e-mail para' $EnderecoWti '(assunto "[SMART] teste da Central")' -ForegroundColor Green
Write-Host 'e confira que a cópia chegou em' $CaixaMonitorada '— a Central cria o chamado na próxima leitura da caixa.' -ForegroundColor Green
Write-Host 'A regra pode levar alguns minutos para entrar em vigor.'
