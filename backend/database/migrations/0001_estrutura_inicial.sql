/* =====================================================================
   0001 - Estrutura inicial da Central de Chamados Selletiva (MVP v1)
   Banco ...: Microsoft SQL Server 2019+ (validado no SQL Server 2025 Express)
   Datas ...: todas armazenadas em UTC (SYSUTCDATETIME()); a conversão para
              o horário de Brasília acontece na aplicação e nas views de BI.
   Execução : npm run db:migrate  (ou manualmente no SSMS/sqlcmd, na ordem)
   ===================================================================== */

/* Observação: IDs do Microsoft Graph/Planner e Message-IDs diferenciam maiúsculas de minúsculas,
   por isso essas colunas usam collation binária (Latin1_General_100_BIN2). */

/* ---------- Usuários e acesso ---------- */
CREATE TABLE dbo.Usuario (
    Id               INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Usuario PRIMARY KEY,
    Nome             NVARCHAR(150) NOT NULL,
    Email            NVARCHAR(254) NOT NULL,
    SenhaHash        NVARCHAR(100) NULL,           -- NULL = sem senha local (SSO ou cadastrado via e-mail)
    DeveTrocarSenha  BIT NOT NULL CONSTRAINT DF_Usuario_DeveTrocarSenha DEFAULT (0),
    VersaoSessao     INT NOT NULL CONSTRAINT DF_Usuario_VersaoSessao DEFAULT (0),  -- incrementada para derrubar sessões abertas
    Perfil           VARCHAR(20) NOT NULL CONSTRAINT DF_Usuario_Perfil DEFAULT ('USUARIO'),
    Setor            NVARCHAR(100) NULL,           -- setor/área do colaborador (ex.: Comercial, Sinistros)
    Ramal            NVARCHAR(30) NULL,
    EntraObjectId    NVARCHAR(64) NULL,            -- id do usuário no Microsoft Entra ID (SSO e Planner)
    OrigemCadastro   VARCHAR(20) NOT NULL CONSTRAINT DF_Usuario_OrigemCadastro DEFAULT ('MANUAL'),
    Ativo            BIT NOT NULL CONSTRAINT DF_Usuario_Ativo DEFAULT (1),
    UltimoLoginEm    DATETIME2(0) NULL,
    CriadoEm         DATETIME2(0) NOT NULL CONSTRAINT DF_Usuario_CriadoEm DEFAULT (SYSUTCDATETIME()),
    AtualizadoEm     DATETIME2(0) NOT NULL CONSTRAINT DF_Usuario_AtualizadoEm DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT UQ_Usuario_Email UNIQUE (Email),
    CONSTRAINT CK_Usuario_Perfil CHECK (Perfil IN ('USUARIO', 'TECNICO', 'ADMIN')),
    CONSTRAINT CK_Usuario_OrigemCadastro CHECK (OrigemCadastro IN ('MANUAL', 'EMAIL', 'SSO', 'SEED'))
);
GO

CREATE TABLE dbo.TokenSenha (
    Id         INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_TokenSenha PRIMARY KEY,
    UsuarioId  INT NOT NULL CONSTRAINT FK_TokenSenha_Usuario REFERENCES dbo.Usuario (Id) ON DELETE CASCADE,
    TokenHash  CHAR(64) NOT NULL,                  -- SHA-256 do token enviado por e-mail (o token em si não é gravado)
    ExpiraEm   DATETIME2(0) NOT NULL,
    UsadoEm    DATETIME2(0) NULL,
    CriadoEm   DATETIME2(0) NOT NULL CONSTRAINT DF_TokenSenha_CriadoEm DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT UQ_TokenSenha_TokenHash UNIQUE (TokenHash)
);
GO

/* ---------- Departamentos e categorias ---------- */
CREATE TABLE dbo.Departamento (
    Id                INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Departamento PRIMARY KEY,
    Nome              NVARCHAR(100) NOT NULL,
    Descricao         NVARCHAR(500) NULL,          -- exibida como dica (tooltip) na abertura do chamado
    EmailNotificacao  NVARCHAR(254) NULL,          -- caixa da equipe que recebe cópia das aberturas
    PlannerPlanId     NVARCHAR(100) COLLATE Latin1_General_100_BIN2 NULL,          -- plano do Microsoft Planner sincronizado
    PlannerBucketId   NVARCHAR(100) COLLATE Latin1_General_100_BIN2 NULL,          -- bucket (coluna) do plano
    Ativo             BIT NOT NULL CONSTRAINT DF_Departamento_Ativo DEFAULT (1),
    CriadoEm          DATETIME2(0) NOT NULL CONSTRAINT DF_Departamento_CriadoEm DEFAULT (SYSUTCDATETIME()),
    AtualizadoEm      DATETIME2(0) NOT NULL CONSTRAINT DF_Departamento_AtualizadoEm DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT UQ_Departamento_Nome UNIQUE (Nome)
);
GO

-- Técnicos x departamentos que eles atendem
CREATE TABLE dbo.UsuarioDepartamento (
    UsuarioId       INT NOT NULL CONSTRAINT FK_UsuarioDepartamento_Usuario REFERENCES dbo.Usuario (Id) ON DELETE CASCADE,
    DepartamentoId  INT NOT NULL CONSTRAINT FK_UsuarioDepartamento_Departamento REFERENCES dbo.Departamento (Id) ON DELETE CASCADE,
    CONSTRAINT PK_UsuarioDepartamento PRIMARY KEY (UsuarioId, DepartamentoId)
);
GO

-- SLA por prioridade (horas ÚTEIS). Prioridades espelham o Microsoft Planner.
CREATE TABLE dbo.SlaPrioridade (
    Prioridade             VARCHAR(12) NOT NULL CONSTRAINT PK_SlaPrioridade PRIMARY KEY,
    Rotulo                 NVARCHAR(30) NOT NULL,
    Ordem                  TINYINT NOT NULL,
    PrimeiraRespostaHoras  DECIMAL(7,2) NOT NULL,
    ResolucaoHoras         DECIMAL(7,2) NOT NULL,
    PlannerPrioridade      TINYINT NOT NULL,       -- 1 Urgente, 3 Importante, 5 Média, 9 Baixa
    Descricao              NVARCHAR(300) NULL,     -- dica exibida ao usuário
    AtualizadoEm           DATETIME2(0) NOT NULL CONSTRAINT DF_SlaPrioridade_AtualizadoEm DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT CK_SlaPrioridade_Prioridade CHECK (Prioridade IN ('URGENTE', 'IMPORTANTE', 'MEDIA', 'BAIXA')),
    CONSTRAINT CK_SlaPrioridade_Horas CHECK (PrimeiraRespostaHoras > 0 AND ResolucaoHoras > 0)
);
GO

CREATE TABLE dbo.Categoria (
    Id                        INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Categoria PRIMARY KEY,
    DepartamentoId            INT NOT NULL CONSTRAINT FK_Categoria_Departamento REFERENCES dbo.Departamento (Id),
    Nome                      NVARCHAR(100) NOT NULL,
    Descricao                 NVARCHAR(500) NULL,  -- dica (tooltip) exibida ao escolher a categoria
    PrioridadePadrao          VARCHAR(12) NOT NULL CONSTRAINT DF_Categoria_PrioridadePadrao DEFAULT ('MEDIA')
                              CONSTRAINT FK_Categoria_SlaPrioridade REFERENCES dbo.SlaPrioridade (Prioridade),
    SlaPrimeiraRespostaHoras  DECIMAL(7,2) NULL,   -- se preenchido, substitui o SLA da prioridade
    SlaResolucaoHoras         DECIMAL(7,2) NULL,
    -- Integração WTI (fluxo obrigatório chamados@wticorp.com.br)
    IntegrarWti               BIT NOT NULL CONSTRAINT DF_Categoria_IntegrarWti DEFAULT (0),   -- chamados abertos no portal também são enviados por e-mail à WTI
    TagAssuntoWti             NVARCHAR(30) NULL,  -- ex.: [SMART] (comparação sensível a maiúsculas)
    PadraoEmailWti            BIT NOT NULL CONSTRAINT DF_Categoria_PadraoEmailWti DEFAULT (0), -- destino dos e-mails à WTI sem tag
    Ativo                     BIT NOT NULL CONSTRAINT DF_Categoria_Ativo DEFAULT (1),
    CriadoEm                  DATETIME2(0) NOT NULL CONSTRAINT DF_Categoria_CriadoEm DEFAULT (SYSUTCDATETIME()),
    AtualizadoEm              DATETIME2(0) NOT NULL CONSTRAINT DF_Categoria_AtualizadoEm DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT UQ_Categoria_Departamento_Nome UNIQUE (DepartamentoId, Nome),
    CONSTRAINT CK_Categoria_Sla CHECK ((SlaPrimeiraRespostaHoras IS NULL OR SlaPrimeiraRespostaHoras > 0)
                                   AND (SlaResolucaoHoras IS NULL OR SlaResolucaoHoras > 0))
);
GO

-- Só pode existir UMA categoria padrão para e-mails enviados à WTI sem tag
CREATE UNIQUE INDEX UX_Categoria_PadraoEmailWti ON dbo.Categoria (PadraoEmailWti) WHERE PadraoEmailWti = 1;
-- A mesma tag não pode apontar para duas categorias
CREATE UNIQUE INDEX UX_Categoria_TagAssuntoWti ON dbo.Categoria (TagAssuntoWti) WHERE TagAssuntoWti IS NOT NULL;
GO

/* ---------- Configurações gerais ---------- */
CREATE TABLE dbo.Configuracao (
    Chave            VARCHAR(80) NOT NULL CONSTRAINT PK_Configuracao PRIMARY KEY,
    Valor            NVARCHAR(2000) NULL,
    Descricao        NVARCHAR(300) NULL,
    AtualizadoEm     DATETIME2(0) NOT NULL CONSTRAINT DF_Configuracao_AtualizadoEm DEFAULT (SYSUTCDATETIME()),
    AtualizadoPorId  INT NULL CONSTRAINT FK_Configuracao_Usuario REFERENCES dbo.Usuario (Id)
);
GO

-- Feriados (não contam como horário útil no cálculo de SLA)
CREATE TABLE dbo.Feriado (
    Data       DATE NOT NULL CONSTRAINT PK_Feriado PRIMARY KEY,
    Descricao  NVARCHAR(120) NOT NULL
);
GO

/* ---------- Chamados ---------- */
CREATE TABLE dbo.Chamado (
    Id                            INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Chamado PRIMARY KEY,
    Titulo                        NVARCHAR(200) NOT NULL,
    Descricao                     NVARCHAR(MAX) NOT NULL,
    DepartamentoId                INT NOT NULL CONSTRAINT FK_Chamado_Departamento REFERENCES dbo.Departamento (Id),
    CategoriaId                   INT NOT NULL CONSTRAINT FK_Chamado_Categoria REFERENCES dbo.Categoria (Id),
    Prioridade                    VARCHAR(12) NOT NULL CONSTRAINT FK_Chamado_SlaPrioridade REFERENCES dbo.SlaPrioridade (Prioridade),
    Status                        VARCHAR(20) NOT NULL CONSTRAINT DF_Chamado_Status DEFAULT ('NOVO'),
    SolicitanteId                 INT NOT NULL CONSTRAINT FK_Chamado_Solicitante REFERENCES dbo.Usuario (Id),
    SetorSolicitante              NVARCHAR(100) NULL,       -- foto do setor do solicitante na abertura (indicadores por setor)
    ResponsavelId                 INT NULL CONSTRAINT FK_Chamado_Responsavel REFERENCES dbo.Usuario (Id),
    Origem                        VARCHAR(10) NOT NULL,     -- PORTAL | EMAIL
    DataOcorrencia                DATETIME2(0) NOT NULL,    -- quando o problema aconteceu (informado pelo usuário)
    RamalContato                  NVARCHAR(30) NULL,
    -- SLA (prazos calculados em horário útil)
    PrazoPrimeiraResposta         DATETIME2(0) NOT NULL,
    PrazoResolucao                DATETIME2(0) NOT NULL,
    PrimeiraRespostaEm            DATETIME2(0) NULL,
    IniciadoEm                    DATETIME2(0) NULL,        -- primeira vez em "Em andamento"
    ConcluidoEm                   DATETIME2(0) NULL,
    ConcluidoPorId                INT NULL CONSTRAINT FK_Chamado_ConcluidoPor REFERENCES dbo.Usuario (Id),
    CanceladoEm                   DATETIME2(0) NULL,
    MinutosUteisPrimeiraResposta  INT NULL,
    MinutosUteisResolucao         INT NULL,                 -- abertura -> conclusão
    MinutosUteisExecucao          INT NULL,                 -- início do atendimento -> conclusão
    -- Integração WTI
    WtiEnvioStatus                VARCHAR(15) NOT NULL CONSTRAINT DF_Chamado_WtiEnvioStatus DEFAULT ('NAO_APLICA'),
    WtiEnviadoEm                  DATETIME2(0) NULL,
    WtiAssuntoEnviado             NVARCHAR(300) NULL,
    WtiNumeroChamado              NVARCHAR(50) NULL,        -- número do chamado no portal da WTI (informado pelo técnico)
    -- Origem por e-mail
    EmailAssuntoOriginal          NVARCHAR(400) NULL,
    EmailInternetMessageId        NVARCHAR(400) COLLATE Latin1_General_100_BIN2 NULL,
    EmailConversationId           NVARCHAR(400) COLLATE Latin1_General_100_BIN2 NULL,
    -- Microsoft Planner
    PlannerTaskId                 NVARCHAR(100) COLLATE Latin1_General_100_BIN2 NULL,
    PlannerSincronizadoEm         DATETIME2(0) NULL,
    CriadoEm                      DATETIME2(0) NOT NULL CONSTRAINT DF_Chamado_CriadoEm DEFAULT (SYSUTCDATETIME()),
    AtualizadoEm                  DATETIME2(0) NOT NULL CONSTRAINT DF_Chamado_AtualizadoEm DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT CK_Chamado_Status CHECK (Status IN ('NOVO', 'EM_ANDAMENTO', 'AGUARDANDO', 'CONCLUIDO', 'CANCELADO')),
    CONSTRAINT CK_Chamado_Origem CHECK (Origem IN ('PORTAL', 'EMAIL')),
    CONSTRAINT CK_Chamado_WtiEnvioStatus CHECK (WtiEnvioStatus IN ('NAO_APLICA', 'PENDENTE', 'ENVIADO', 'SIMULADO', 'ERRO', 'RECEBIDO_EMAIL'))
);
GO

CREATE INDEX IX_Chamado_Status ON dbo.Chamado (Status) INCLUDE (DepartamentoId, ResponsavelId, PrazoResolucao);
CREATE INDEX IX_Chamado_Departamento_Status ON dbo.Chamado (DepartamentoId, Status);
CREATE INDEX IX_Chamado_Solicitante ON dbo.Chamado (SolicitanteId, CriadoEm DESC);
CREATE INDEX IX_Chamado_Responsavel ON dbo.Chamado (ResponsavelId) WHERE ResponsavelId IS NOT NULL;
CREATE INDEX IX_Chamado_CriadoEm ON dbo.Chamado (CriadoEm);
CREATE INDEX IX_Chamado_EmailConversationId ON dbo.Chamado (EmailConversationId) WHERE EmailConversationId IS NOT NULL;
GO

-- Conversa do chamado: comentários públicos (usuário <-> TI) e notas internas (somente equipe de TI)
CREATE TABLE dbo.ChamadoComentario (
    Id         INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_ChamadoComentario PRIMARY KEY,
    ChamadoId  INT NOT NULL CONSTRAINT FK_ChamadoComentario_Chamado REFERENCES dbo.Chamado (Id) ON DELETE CASCADE,
    AutorId    INT NOT NULL CONSTRAINT FK_ChamadoComentario_Autor REFERENCES dbo.Usuario (Id),
    Texto      NVARCHAR(MAX) NOT NULL,
    Interno    BIT NOT NULL CONSTRAINT DF_ChamadoComentario_Interno DEFAULT (0),
    Origem     VARCHAR(10) NOT NULL CONSTRAINT DF_ChamadoComentario_Origem DEFAULT ('PORTAL'),
    CriadoEm   DATETIME2(0) NOT NULL CONSTRAINT DF_ChamadoComentario_CriadoEm DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT CK_ChamadoComentario_Origem CHECK (Origem IN ('PORTAL', 'EMAIL'))
);
GO
CREATE INDEX IX_ChamadoComentario_Chamado ON dbo.ChamadoComentario (ChamadoId, CriadoEm);
GO

CREATE TABLE dbo.ChamadoAnexo (
    Id              INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_ChamadoAnexo PRIMARY KEY,
    ChamadoId       INT NOT NULL CONSTRAINT FK_ChamadoAnexo_Chamado REFERENCES dbo.Chamado (Id) ON DELETE CASCADE,
    ComentarioId    INT NULL CONSTRAINT FK_ChamadoAnexo_Comentario REFERENCES dbo.ChamadoComentario (Id),
    NomeOriginal    NVARCHAR(260) NOT NULL,
    NomeArmazenado  NVARCHAR(120) NOT NULL,       -- nome aleatório no disco (UPLOAD_DIR)
    TipoMime        NVARCHAR(150) NOT NULL,
    TamanhoBytes    BIGINT NOT NULL,
    EnviadoPorId    INT NULL CONSTRAINT FK_ChamadoAnexo_Usuario REFERENCES dbo.Usuario (Id),
    Origem          VARCHAR(10) NOT NULL CONSTRAINT DF_ChamadoAnexo_Origem DEFAULT ('PORTAL'),
    CriadoEm        DATETIME2(0) NOT NULL CONSTRAINT DF_ChamadoAnexo_CriadoEm DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT UQ_ChamadoAnexo_NomeArmazenado UNIQUE (NomeArmazenado)
);
GO
CREATE INDEX IX_ChamadoAnexo_Chamado ON dbo.ChamadoAnexo (ChamadoId);
GO

-- Histórico/auditoria de tudo que acontece no chamado
CREATE TABLE dbo.ChamadoHistorico (
    Id             BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_ChamadoHistorico PRIMARY KEY,
    ChamadoId      INT NOT NULL CONSTRAINT FK_ChamadoHistorico_Chamado REFERENCES dbo.Chamado (Id) ON DELETE CASCADE,
    UsuarioId      INT NULL CONSTRAINT FK_ChamadoHistorico_Usuario REFERENCES dbo.Usuario (Id), -- NULL = sistema
    Tipo           VARCHAR(30) NOT NULL,
    Descricao      NVARCHAR(500) NOT NULL,
    ValorAnterior  NVARCHAR(200) NULL,
    ValorNovo      NVARCHAR(200) NULL,
    Interno        BIT NOT NULL CONSTRAINT DF_ChamadoHistorico_Interno DEFAULT (0), -- visível somente para a equipe de TI
    CriadoEm       DATETIME2(0) NOT NULL CONSTRAINT DF_ChamadoHistorico_CriadoEm DEFAULT (SYSUTCDATETIME())
);
GO
CREATE INDEX IX_ChamadoHistorico_Chamado ON dbo.ChamadoHistorico (ChamadoId, CriadoEm);
CREATE INDEX IX_ChamadoHistorico_Tipo ON dbo.ChamadoHistorico (Tipo, CriadoEm) INCLUDE (ChamadoId, ValorAnterior, ValorNovo);
GO

/* ---------- Notificações na plataforma ---------- */
CREATE TABLE dbo.Notificacao (
    Id         BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Notificacao PRIMARY KEY,
    UsuarioId  INT NOT NULL CONSTRAINT FK_Notificacao_Usuario REFERENCES dbo.Usuario (Id) ON DELETE CASCADE,
    ChamadoId  INT NULL CONSTRAINT FK_Notificacao_Chamado REFERENCES dbo.Chamado (Id),
    Tipo       VARCHAR(30) NOT NULL,
    Titulo     NVARCHAR(200) NOT NULL,
    Mensagem   NVARCHAR(500) NOT NULL,
    Lida       BIT NOT NULL CONSTRAINT DF_Notificacao_Lida DEFAULT (0),
    LidaEm     DATETIME2(0) NULL,
    CriadoEm   DATETIME2(0) NOT NULL CONSTRAINT DF_Notificacao_CriadoEm DEFAULT (SYSUTCDATETIME())
);
GO
CREATE INDEX IX_Notificacao_Usuario ON dbo.Notificacao (UsuarioId, Lida, CriadoEm DESC);
GO

/* ---------- Fila de integrações (envio à WTI, Planner, e-mails) ----------
   Padrão "outbox": a ação é gravada junto com o chamado e processada em seguida,
   com novas tentativas automáticas em caso de falha (Graph indisponível, etc.). */
CREATE TABLE dbo.FilaIntegracao (
    Id                  BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_FilaIntegracao PRIMARY KEY,
    Tipo                VARCHAR(30) NOT NULL,
    ChamadoId           INT NULL CONSTRAINT FK_FilaIntegracao_Chamado REFERENCES dbo.Chamado (Id),
    Payload             NVARCHAR(MAX) NULL,       -- JSON
    Status              VARCHAR(15) NOT NULL CONSTRAINT DF_FilaIntegracao_Status DEFAULT ('PENDENTE'),
    Tentativas          INT NOT NULL CONSTRAINT DF_FilaIntegracao_Tentativas DEFAULT (0),
    ProximaTentativaEm  DATETIME2(0) NOT NULL CONSTRAINT DF_FilaIntegracao_ProximaTentativaEm DEFAULT (SYSUTCDATETIME()),
    UltimoErro          NVARCHAR(2000) NULL,
    CriadoEm            DATETIME2(0) NOT NULL CONSTRAINT DF_FilaIntegracao_CriadoEm DEFAULT (SYSUTCDATETIME()),
    AtualizadoEm        DATETIME2(0) NOT NULL CONSTRAINT DF_FilaIntegracao_AtualizadoEm DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT CK_FilaIntegracao_Tipo CHECK (Tipo IN ('WTI_ENVIAR', 'PLANNER_SINCRONIZAR', 'EMAIL')),
    CONSTRAINT CK_FilaIntegracao_Status CHECK (Status IN ('PENDENTE', 'PROCESSANDO', 'CONCLUIDO', 'ERRO', 'FALHOU', 'DESCARTADO'))
);
GO
CREATE INDEX IX_FilaIntegracao_Pendentes ON dbo.FilaIntegracao (Status, ProximaTentativaEm) INCLUDE (Tipo, ChamadoId);
GO

/* ---------- E-mails lidos da caixa monitorada ----------
   Cópia (Cco) dos e-mails que os usuários enviam para chamados@wticorp.com.br,
   feita por regra de fluxo de e-mail do Exchange Online. */
CREATE TABLE dbo.EmailEntrada (
    Id                 BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_EmailEntrada PRIMARY KEY,
    InternetMessageId  NVARCHAR(400) COLLATE Latin1_General_100_BIN2 NOT NULL,
    GraphMessageId     NVARCHAR(400) COLLATE Latin1_General_100_BIN2 NULL,
    ConversationId     NVARCHAR(400) COLLATE Latin1_General_100_BIN2 NULL,
    Remetente          NVARCHAR(254) NULL,
    Assunto            NVARCHAR(400) NULL,
    RecebidoEm         DATETIME2(0) NULL,
    Status             VARCHAR(15) NOT NULL,      -- PROCESSADO | IGNORADO | ERRO
    Acao               VARCHAR(30) NULL,          -- CHAMADO_CRIADO | COMENTARIO_ADICIONADO | ECO_PLATAFORMA | FORA_DO_ESCOPO
    ChamadoId          INT NULL CONSTRAINT FK_EmailEntrada_Chamado REFERENCES dbo.Chamado (Id),
    Erro               NVARCHAR(2000) NULL,
    Tentativas         INT NOT NULL CONSTRAINT DF_EmailEntrada_Tentativas DEFAULT (0),
    CriadoEm           DATETIME2(0) NOT NULL CONSTRAINT DF_EmailEntrada_CriadoEm DEFAULT (SYSUTCDATETIME()),
    AtualizadoEm       DATETIME2(0) NOT NULL CONSTRAINT DF_EmailEntrada_AtualizadoEm DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT UQ_EmailEntrada_InternetMessageId UNIQUE (InternetMessageId),
    CONSTRAINT CK_EmailEntrada_Status CHECK (Status IN ('PROCESSADO', 'IGNORADO', 'ERRO'))
);
GO
CREATE INDEX IX_EmailEntrada_Chamado ON dbo.EmailEntrada (ChamadoId) WHERE ChamadoId IS NOT NULL;
GO
