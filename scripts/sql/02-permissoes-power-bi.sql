/*
  Central de Chamados Selletiva — permissão de leitura para o Power BI
  ---------------------------------------------------------------------
  Execute DEPOIS de "npm run db:migrate" (as views são criadas pelas migrações).
  O login do Power BI só enxerga as duas views abaixo — nenhuma tabela, e-mail de sistema ou senha.

    sqlcmd -S <servidor> -E -C -f 65001 -i scripts\sql\02-permissoes-power-bi.sql ^
      -v Banco="Banco_Selletiva_Chamados_HML" LoginPowerBI="selletiva_chamados_hml_powerbi"

  No Power BI Desktop: Obter dados > SQL Server > servidor + banco > modo Importar >
  Banco de dados (login SQL) > selecione dbo.vw_PowerBI_Chamados e dbo.vw_PowerBI_HistoricoStatus.
  Detalhes e sugestões de medidas DAX: docs/07-relatorios-e-power-bi.md
*/
:on error exit
SET NOCOUNT ON;
USE [$(Banco)];
GO

IF OBJECT_ID(N'dbo.vw_PowerBI_Chamados', N'V') IS NULL OR OBJECT_ID(N'dbo.vw_PowerBI_HistoricoStatus', N'V') IS NULL
BEGIN
  RAISERROR(N'As views do Power BI não existem em $(Banco). Rode "npm run db:migrate" antes deste script.', 16, 1);
  RETURN;
END

IF USER_ID(N'$(LoginPowerBI)') IS NULL
BEGIN
  RAISERROR(N'O usuário $(LoginPowerBI) não existe em $(Banco). Rode antes o script 01.', 16, 1);
  RETURN;
END

GRANT SELECT ON dbo.vw_PowerBI_Chamados TO [$(LoginPowerBI)];
GRANT SELECT ON dbo.vw_PowerBI_HistoricoStatus TO [$(LoginPowerBI)];
PRINT N'Permissão de leitura concedida a $(LoginPowerBI) nas views do Power BI.';
GO
