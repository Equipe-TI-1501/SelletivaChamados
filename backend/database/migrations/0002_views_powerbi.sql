/* =====================================================================
   0002 - Views analíticas para Power BI e exportações (CSV/Excel/PDF)

   Substituem a exportação manual do Microsoft Planner. Cada view já entrega:
     - datas no horário de Brasília (colunas sem sufixo) e em UTC (sufixo Utc);
     - tempos em horas ÚTEIS (expediente + feriados configurados na aplicação);
     - indicadores de SLA (1 = cumprido, 0 = violado, NULL = ainda em aberto e dentro do prazo).

   O Power BI pode ler estas views diretamente (Obter dados > SQL Server),
   usando um login somente-leitura (veja docs/07-relatorios-e-power-bi.md).
   ===================================================================== */

CREATE OR ALTER VIEW dbo.vw_PowerBI_Chamados
AS
SELECT
    c.Id                                   AS Numero,
    c.Titulo,
    c.DepartamentoId,
    d.Nome                                 AS Departamento,
    c.CategoriaId,
    cat.Nome                               AS Categoria,
    c.Status,
    CASE c.Status
        WHEN 'NOVO'         THEN N'Novo'
        WHEN 'EM_ANDAMENTO' THEN N'Em andamento'
        WHEN 'AGUARDANDO'   THEN N'Aguardando'
        WHEN 'CONCLUIDO'    THEN N'Concluído'
        WHEN 'CANCELADO'    THEN N'Cancelado'
    END                                    AS StatusDescricao,
    -- Mesmo agrupamento do gráfico de status do Microsoft Planner
    CASE
        WHEN c.Status = 'CONCLUIDO' THEN N'Concluído'
        WHEN c.Status = 'CANCELADO' THEN N'Cancelado'
        WHEN c.PrazoResolucao < SYSUTCDATETIME() THEN N'Atrasado'
        WHEN c.Status = 'NOVO' THEN N'Não iniciado'
        ELSE N'Em andamento'
    END                                    AS ProgressoPlanner,
    c.Prioridade,
    sp.Rotulo                              AS PrioridadeDescricao,
    sp.Ordem                               AS PrioridadeOrdem,
    c.Origem,
    CASE c.Origem WHEN 'EMAIL' THEN N'E-mail (Outlook)' ELSE N'Portal' END AS OrigemDescricao,
    c.SolicitanteId,
    sol.Nome                               AS Solicitante,
    sol.Email                              AS SolicitanteEmail,
    COALESCE(c.SetorSolicitante, N'Não informado') AS SetorSolicitante,
    c.ResponsavelId,
    COALESCE(resp.Nome, N'Não atribuído')  AS Responsavel,
    conc.Nome                              AS ConcluidoPor,
    -- Datas no horário de Brasília
    CAST(c.CriadoEm              AT TIME ZONE 'UTC' AT TIME ZONE 'E. South America Standard Time' AS DATETIME2(0)) AS CriadoEm,
    CAST(CAST(c.CriadoEm         AT TIME ZONE 'UTC' AT TIME ZONE 'E. South America Standard Time' AS DATETIME2(0)) AS DATE) AS DataCriacao,
    CAST(c.DataOcorrencia        AT TIME ZONE 'UTC' AT TIME ZONE 'E. South America Standard Time' AS DATETIME2(0)) AS DataOcorrencia,
    CAST(c.PrimeiraRespostaEm    AT TIME ZONE 'UTC' AT TIME ZONE 'E. South America Standard Time' AS DATETIME2(0)) AS PrimeiraRespostaEm,
    CAST(c.IniciadoEm            AT TIME ZONE 'UTC' AT TIME ZONE 'E. South America Standard Time' AS DATETIME2(0)) AS IniciadoEm,
    CAST(c.ConcluidoEm           AT TIME ZONE 'UTC' AT TIME ZONE 'E. South America Standard Time' AS DATETIME2(0)) AS ConcluidoEm,
    CAST(CAST(c.ConcluidoEm      AT TIME ZONE 'UTC' AT TIME ZONE 'E. South America Standard Time' AS DATETIME2(0)) AS DATE) AS DataConclusao,
    CAST(c.CanceladoEm           AT TIME ZONE 'UTC' AT TIME ZONE 'E. South America Standard Time' AS DATETIME2(0)) AS CanceladoEm,
    CAST(c.PrazoPrimeiraResposta AT TIME ZONE 'UTC' AT TIME ZONE 'E. South America Standard Time' AS DATETIME2(0)) AS PrazoPrimeiraResposta,
    CAST(c.PrazoResolucao        AT TIME ZONE 'UTC' AT TIME ZONE 'E. South America Standard Time' AS DATETIME2(0)) AS PrazoResolucao,
    -- Tempos (horas)
    CAST(c.MinutosUteisPrimeiraResposta / 60.0 AS DECIMAL(10,2)) AS HorasUteisPrimeiraResposta,
    CAST(c.MinutosUteisResolucao / 60.0 AS DECIMAL(10,2))        AS HorasUteisResolucao,
    CAST(c.MinutosUteisExecucao / 60.0 AS DECIMAL(10,2))         AS HorasUteisExecucao,
    CAST(DATEDIFF(MINUTE, c.CriadoEm, c.ConcluidoEm) / 60.0 AS DECIMAL(10,2)) AS HorasCorridasResolucao,
    CAST(DATEDIFF(MINUTE, c.CriadoEm, COALESCE(c.ConcluidoEm, c.CanceladoEm, SYSUTCDATETIME())) / 1440.0 AS DECIMAL(10,2)) AS IdadeDias,
    -- Indicadores de SLA
    CASE
        WHEN c.Status = 'CANCELADO' THEN NULL
        WHEN c.PrimeiraRespostaEm IS NOT NULL THEN CASE WHEN c.PrimeiraRespostaEm <= c.PrazoPrimeiraResposta THEN 1 ELSE 0 END
        WHEN SYSUTCDATETIME() > c.PrazoPrimeiraResposta THEN 0
        ELSE NULL
    END                                    AS SlaPrimeiraRespostaCumprido,
    CASE
        WHEN c.Status = 'CANCELADO' THEN NULL
        WHEN c.ConcluidoEm IS NOT NULL THEN CASE WHEN c.ConcluidoEm <= c.PrazoResolucao THEN 1 ELSE 0 END
        WHEN SYSUTCDATETIME() > c.PrazoResolucao THEN 0
        ELSE NULL
    END                                    AS SlaResolucaoCumprido,
    CASE WHEN c.Status NOT IN ('CONCLUIDO', 'CANCELADO') AND SYSUTCDATETIME() > c.PrazoResolucao THEN 1 ELSE 0 END AS Atrasado,
    CASE WHEN c.ConcluidoEm IS NOT NULL AND c.ConcluidoEm > c.PrazoResolucao THEN 1 ELSE 0 END AS ConcluidoComAtraso,
    -- Integrações
    c.WtiEnvioStatus,
    c.WtiNumeroChamado,
    CASE WHEN c.PlannerTaskId IS NULL THEN 0 ELSE 1 END AS SincronizadoPlanner,
    -- Volumes
    (SELECT COUNT(*) FROM dbo.ChamadoComentario cc WHERE cc.ChamadoId = c.Id AND cc.Interno = 0) AS QtdeComentarios,
    (SELECT COUNT(*) FROM dbo.ChamadoAnexo a WHERE a.ChamadoId = c.Id)                           AS QtdeAnexos,
    (SELECT COUNT(*) FROM dbo.ChamadoHistorico h
      WHERE h.ChamadoId = c.Id AND h.Tipo = 'STATUS_ALTERADO'
        AND h.ValorAnterior IN ('CONCLUIDO', 'CANCELADO') AND h.ValorNovo NOT IN ('CONCLUIDO', 'CANCELADO')) AS QtdeReaberturas,
    c.Descricao,
    -- Colunas técnicas (filtros por período em UTC)
    c.CriadoEm                             AS CriadoEmUtc,
    c.ConcluidoEm                          AS ConcluidoEmUtc
FROM dbo.Chamado c
JOIN dbo.Departamento d     ON d.Id = c.DepartamentoId
JOIN dbo.Categoria cat      ON cat.Id = c.CategoriaId
JOIN dbo.SlaPrioridade sp   ON sp.Prioridade = c.Prioridade
JOIN dbo.Usuario sol        ON sol.Id = c.SolicitanteId
LEFT JOIN dbo.Usuario resp  ON resp.Id = c.ResponsavelId
LEFT JOIN dbo.Usuario conc  ON conc.Id = c.ConcluidoPorId;
GO

/* Linha do tempo de status: uma linha por mudança de status (inclui a abertura).
   MinutosNoStatusAnterior permite medir tempo em fila, tempo aguardando usuário etc. */
CREATE OR ALTER VIEW dbo.vw_PowerBI_HistoricoStatus
AS
SELECT
    h.Id,
    h.ChamadoId                            AS Numero,
    CASE WHEN h.Tipo = 'CRIADO' THEN NULL ELSE h.ValorAnterior END AS StatusAnterior,
    CASE WHEN h.Tipo = 'CRIADO' THEN 'NOVO' ELSE h.ValorNovo END   AS StatusNovo,
    COALESCE(u.Nome, N'Sistema')           AS AlteradoPor,
    CAST(h.CriadoEm AT TIME ZONE 'UTC' AT TIME ZONE 'E. South America Standard Time' AS DATETIME2(0)) AS AlteradoEm,
    h.CriadoEm                             AS AlteradoEmUtc,
    DATEDIFF(MINUTE,
             LAG(h.CriadoEm) OVER (PARTITION BY h.ChamadoId ORDER BY h.CriadoEm, h.Id),
             h.CriadoEm)                   AS MinutosNoStatusAnterior
FROM dbo.ChamadoHistorico h
LEFT JOIN dbo.Usuario u ON u.Id = h.UsuarioId
WHERE h.Tipo IN ('CRIADO', 'STATUS_ALTERADO');
GO
