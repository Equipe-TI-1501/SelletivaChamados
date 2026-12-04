/*
  Central de Chamados Selletiva — banco e logins de HOMOLOGAÇÃO / PRODUÇÃO
  -------------------------------------------------------------------------
  Quem executa: DBA (sysadmin) no servidor SQL da Selletiva.
  Como: sqlcmd, ou SSMS com "Consulta > Modo SQLCMD" ligado.

  Logins criados (autenticação SQL, política de senhas do Windows ligada):
    LoginApp       a aplicação (backend): lê e grava dados, sem alterar estrutura  -> DB_USER / DB_PASSWORD
    LoginMigracao  só no deploy, para "npm run db:migrate" e "db:seed"            -> DB_MIGRATION_USER / DB_MIGRATION_PASSWORD
    LoginPowerBI   leitura das views do Power BI (permissão dada no script 02)

  Para não deixar senhas no histórico do terminal, defina-as como variáveis de ambiente
  (o sqlcmd usa variáveis de ambiente como variáveis de script) e não use aspas simples (') nelas:

    set SenhaApp=...
    set SenhaMigracao=...
    set SenhaPowerBI=...
    sqlcmd -S <servidor> -E -C -f 65001 -i scripts\sql\01-criar-banco-e-logins.sql ^
      -v Banco="Banco_Selletiva_Chamados_HML" LoginApp="selletiva_chamados_hml" ^
         LoginMigracao="selletiva_chamados_hml_migracao" LoginPowerBI="selletiva_chamados_hml_powerbi"

  Produção: troque HML por PRD (Banco_Selletiva_Chamados_PRD, selletiva_chamados_prd, ...).
  Depois: npm run db:migrate -- --env=homologacao   e então o script 02 (Power BI).
  O script pode ser executado de novo: o que já existe é mantido.
*/
:on error exit
SET NOCOUNT ON;
USE master;
GO

IF DB_ID(N'$(Banco)') IS NULL
BEGIN
  PRINT N'Criando o banco $(Banco)...';
  CREATE DATABASE [$(Banco)];
  -- Recuperação FULL permite restaurar a um ponto no tempo (combine com a rotina de backup do DBA)
  ALTER DATABASE [$(Banco)] SET RECOVERY FULL;
END
ELSE
  PRINT N'O banco $(Banco) já existe.';
GO

IF SUSER_ID(N'$(LoginApp)') IS NULL
  CREATE LOGIN [$(LoginApp)] WITH PASSWORD = N'$(SenhaApp)', DEFAULT_DATABASE = [$(Banco)], CHECK_POLICY = ON, CHECK_EXPIRATION = OFF;
IF SUSER_ID(N'$(LoginMigracao)') IS NULL
  CREATE LOGIN [$(LoginMigracao)] WITH PASSWORD = N'$(SenhaMigracao)', DEFAULT_DATABASE = [$(Banco)], CHECK_POLICY = ON, CHECK_EXPIRATION = OFF;
IF SUSER_ID(N'$(LoginPowerBI)') IS NULL
  CREATE LOGIN [$(LoginPowerBI)] WITH PASSWORD = N'$(SenhaPowerBI)', DEFAULT_DATABASE = [$(Banco)], CHECK_POLICY = ON, CHECK_EXPIRATION = OFF;
GO

USE [$(Banco)];
GO

IF USER_ID(N'$(LoginApp)') IS NULL CREATE USER [$(LoginApp)] FOR LOGIN [$(LoginApp)];
IF USER_ID(N'$(LoginMigracao)') IS NULL CREATE USER [$(LoginMigracao)] FOR LOGIN [$(LoginMigracao)];
IF USER_ID(N'$(LoginPowerBI)') IS NULL CREATE USER [$(LoginPowerBI)] FOR LOGIN [$(LoginPowerBI)];

-- Aplicação: somente dados (SELECT/INSERT/UPDATE/DELETE). Não altera tabelas.
ALTER ROLE db_datareader ADD MEMBER [$(LoginApp)];
ALTER ROLE db_datawriter ADD MEMBER [$(LoginApp)];

-- Migração: cria e altera tabelas/views. Usado apenas durante o deploy.
ALTER ROLE db_owner ADD MEMBER [$(LoginMigracao)];

-- Power BI: nenhum papel aqui. Recebe SELECT apenas nas views (script 02, depois das migrações).
PRINT N'Logins e usuários prontos em $(Banco).';
GO
