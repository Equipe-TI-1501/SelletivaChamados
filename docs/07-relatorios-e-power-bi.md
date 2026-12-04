# 07 — Relatórios, exportações e Power BI

A Central substitui a exportação manual do Microsoft Planner de três formas:

1. **Painel de indicadores** no próprio portal, para o dia a dia;
2. **Exportações** (Excel, CSV, PDF), para enviar, arquivar ou montar planilhas;
3. **Conexão direta do Power BI** com as views do banco, para painéis que se atualizam sozinhos.

Os números são os mesmos nos três: todos saem das mesmas regras de SLA, expediente e feriados.

## Quem vê o quê

| Perfil | Painel | Exportações |
|---|---|---|
| Usuário | — | Apenas os próprios chamados |
| Técnico | Departamentos em que está na equipe | Departamentos em que está na equipe |
| Administrador | Tudo | Tudo, mais o cartão "Conectar o Power BI direto no banco" |

O filtro de perfil é aplicado **no servidor**, não só na tela.

## Painel de indicadores

Filtros numa linha só, acima dos gráficos. Todos ficam no endereço da página, então dá para salvar e compartilhar o link:

- **período:** 7, 30 ou 90 dias, 12 meses, ano atual ou personalizado. Vale pela data de abertura;
- departamento, categoria, responsável (inclusive "não atribuído"), prioridade, origem e setor do solicitante. Clicar numa barra também aplica o filtro.

| Indicador | Definição |
|---|---|
| Abertos no período | Chamados criados no período (portal + e-mail) |
| Fila em aberto agora | Novo + Em andamento + Aguardando, independente do período, com quantos estão sem responsável |
| Atrasados agora | Em aberto com o prazo de solução vencido |
| SLA de 1ª resposta | % respondidos dentro do prazo, entre os que já tiveram resposta ou já venceram |
| SLA de solução | % concluídos dentro do prazo, entre os concluídos e os em aberto já vencidos |
| Tempo médio de 1ª resposta | Média e mediana em **horas úteis** |
| Tempo médio de solução | Média e mediana em horas úteis, mais o **tempo de execução** (do início do atendimento até a conclusão) |
| Reabertura | Chamados reabertos ÷ (concluídos + cancelados) do período |

Gráficos:

- situação no agrupamento do Planner (Não iniciado, Em andamento, Atrasado, Concluído, Cancelado);
- abertos × concluídos por dia (até 45 dias), semana (até 210 dias) ou mês;
- idade da fila em aberto;
- por departamento e por responsável, empilhados por situação;
- por prioridade, por origem, por categoria e por setor.

Todo gráfico tem o botão **Ver tabela** com os números exatos. Uma tabela final mostra os mais atrasados.

## Exportações (Relatórios e exportação)

Escolha os chamados (período de abertura, situação, departamento, categoria, prioridade, origem) e o formato:

| Formato | Conteúdo | Para quê |
|---|---|---|
| **Excel completo** (.xlsx) | Abas *Resumo*, *Chamados*, *Histórico de status*, *Por departamento*, *Por categoria*, *Por responsável*, já como tabelas do Excel com cabeçalho fixo | Análise e envio |
| **Relatório em PDF** | Indicadores, SLA e a lista de chamados com os filtros aplicados | Reuniões |
| **CSV para Excel** | Separador `;`, vírgula decimal, títulos em português | Abrir direto no Excel em português |
| **CSV para Power BI** | Separador `,`, ponto decimal, `1`/`0` e cabeçalhos técnicos sem acento (os nomes das colunas da view) | Importar no Power BI ou em outras ferramentas |
| **Histórico de status (CSV)** | Uma linha por mudança de status, com o tempo que o chamado ficou na situação anterior | Tempo em fila, tempo aguardando usuário |

Cada chamado também tem o botão **PDF** na própria tela: dados, SLA, conversa pública e histórico.

## Power BI direto no banco

### Conectar

1. O DBA executa [scripts/sql/02-permissoes-power-bi.sql](../scripts/sql/02-permissoes-power-bi.sql) depois das migrações. O login `selletiva_chamados_<ambiente>_powerbi` **só enxerga as duas views**: nenhuma tabela, senha ou e-mail de sistema.
2. Power BI Desktop → **Obter dados → SQL Server**. Informe o servidor e o banco (`Banco_Selletiva_Chamados_PRD`). O cartão em *Relatórios e exportação* mostra os dois e tem botão de copiar.
3. Modo **Importar**, com atualização agendada no gateway. DirectQuery também funciona.
4. Credencial **Banco de dados**: o login do Power BI.
5. Marque `dbo.vw_PowerBI_Chamados` e `dbo.vw_PowerBI_HistoricoStatus` e carregue.

Relacione `vw_PowerBI_HistoricoStatus[Numero]` com `vw_PowerBI_Chamados[Numero]` (muitos para um) e crie uma tabela de calendário ligada a `DataCriacao`.

### `dbo.vw_PowerBI_Chamados` — uma linha por chamado

Datas sem sufixo estão no **horário de Brasília**. Datas com sufixo `Utc` servem para filtros técnicos.

| Coluna | Tipo | Descrição |
|---|---|---|
| `Numero` | int | Nº do chamado |
| `Titulo`, `Descricao` | texto | |
| `DepartamentoId`, `Departamento` | int, texto | Equivale ao *bucket* do Planner |
| `CategoriaId`, `Categoria` | int, texto | |
| `Status` | texto | `NOVO`, `EM_ANDAMENTO`, `AGUARDANDO`, `CONCLUIDO`, `CANCELADO` |
| `StatusDescricao` | texto | Novo, Em andamento, Aguardando, Concluído, Cancelado |
| `ProgressoPlanner` | texto | **Mesmo agrupamento do gráfico de status do Planner:** Não iniciado, Em andamento, Atrasado, Concluído, Cancelado |
| `Prioridade`, `PrioridadeDescricao`, `PrioridadeOrdem` | texto, texto, int | `PrioridadeOrdem`: 1 = Urgente … 4 = Baixa (use para ordenar) |
| `Origem`, `OrigemDescricao` | texto | `PORTAL` / `EMAIL` — Portal / E-mail (Outlook) |
| `SolicitanteId`, `Solicitante`, `SolicitanteEmail` | | |
| `SetorSolicitante` | texto | "Não informado" quando vazio |
| `ResponsavelId`, `Responsavel` | | "Não atribuído" quando vazio (equivale ao *membro* do Planner) |
| `ConcluidoPor` | texto | Quem concluiu |
| `CriadoEm`, `DataCriacao` | datetime, date | Abertura |
| `DataOcorrencia` | datetime | Quando o problema aconteceu (informado pelo solicitante) |
| `PrimeiraRespostaEm`, `IniciadoEm`, `ConcluidoEm`, `DataConclusao`, `CanceladoEm` | datetime / date | |
| `PrazoPrimeiraResposta`, `PrazoResolucao` | datetime | Prazos do SLA (horas úteis) |
| `HorasUteisPrimeiraResposta` | decimal | Abertura → 1ª resposta, em horas úteis |
| `HorasUteisResolucao` | decimal | Abertura → conclusão, em horas úteis |
| `HorasUteisExecucao` | decimal | Início do atendimento → conclusão, em horas úteis |
| `HorasCorridasResolucao` | decimal | Abertura → conclusão, em horas de relógio |
| `IdadeDias` | decimal | Abertura → conclusão, cancelamento ou agora |
| `SlaPrimeiraRespostaCumprido` | 1 / 0 / vazio | 1 = no prazo, 0 = violado, vazio = ainda dentro do prazo ou cancelado |
| `SlaResolucaoCumprido` | 1 / 0 / vazio | Idem, para a solução |
| `Atrasado` | 1 / 0 | Em aberto **e** prazo de solução vencido |
| `ConcluidoComAtraso` | 1 / 0 | Concluído depois do prazo |
| `WtiEnvioStatus`, `WtiNumeroChamado` | texto | Envio à WTI e nº do chamado lá |
| `SincronizadoPlanner` | 1 / 0 | Tem tarefa no Planner |
| `QtdeComentarios`, `QtdeAnexos`, `QtdeReaberturas` | int | Comentários públicos, anexos, reaberturas |
| `CriadoEmUtc`, `ConcluidoEmUtc` | datetime | UTC |

> `Atrasado`, `IdadeDias` e os SLAs ainda em aberto são calculados **no momento da consulta**. No modo Importar, eles valem para o horário da última atualização do conjunto de dados.

### `dbo.vw_PowerBI_HistoricoStatus` — uma linha por mudança de status

| Coluna | Descrição |
|---|---|
| `Id` | Identificador do evento |
| `Numero` | Nº do chamado |
| `StatusAnterior`, `StatusNovo` | Na abertura, `StatusAnterior` é vazio e `StatusNovo` = `NOVO` |
| `AlteradoPor` | Quem alterou ("Sistema" para ações automáticas) |
| `AlteradoEm`, `AlteradoEmUtc` | Quando |
| `MinutosNoStatusAnterior` | Minutos corridos desde o evento anterior do mesmo chamado |

### Medidas DAX sugeridas

```DAX
Chamados = COUNTROWS ( vw_PowerBI_Chamados )

Em aberto =
CALCULATE ( [Chamados], NOT vw_PowerBI_Chamados[Status] IN { "CONCLUIDO", "CANCELADO" } )

Atrasados = SUM ( vw_PowerBI_Chamados[Atrasado] )

% SLA de solução =
DIVIDE (
    CALCULATE ( [Chamados], vw_PowerBI_Chamados[SlaResolucaoCumprido] = 1 ),
    CALCULATE ( [Chamados], NOT ISBLANK ( vw_PowerBI_Chamados[SlaResolucaoCumprido] ) )
)

% SLA de 1ª resposta =
DIVIDE (
    CALCULATE ( [Chamados], vw_PowerBI_Chamados[SlaPrimeiraRespostaCumprido] = 1 ),
    CALCULATE ( [Chamados], NOT ISBLANK ( vw_PowerBI_Chamados[SlaPrimeiraRespostaCumprido] ) )
)

Tempo médio de solução (h úteis) = AVERAGE ( vw_PowerBI_Chamados[HorasUteisResolucao] )
Mediana de solução (h úteis)     = MEDIAN ( vw_PowerBI_Chamados[HorasUteisResolucao] )
Tempo médio de execução (h úteis) = AVERAGE ( vw_PowerBI_Chamados[HorasUteisExecucao] )

% Reabertura =
DIVIDE (
    CALCULATE ( [Chamados], vw_PowerBI_Chamados[QtdeReaberturas] > 0 ),
    CALCULATE ( [Chamados], vw_PowerBI_Chamados[Status] IN { "CONCLUIDO", "CANCELADO" } )
)
```

### Refazendo os gráficos do Planner

| Gráfico do Planner | No Power BI |
|---|---|
| Status (Não iniciado, Em andamento, Atrasado, Concluído) | Rosca ou barra 100% por `ProgressoPlanner` |
| Bucket | Barras por `Departamento` (ou `Categoria`), legenda `ProgressoPlanner` |
| Prioridade | Barras por `PrioridadeDescricao`, ordenadas por `PrioridadeOrdem` |
| Membros | Barras por `Responsavel`, legenda `ProgressoPlanner` |

E o que o Planner não tinha: `% SLA de solução` por mês (linha), tempo médio em horas úteis por categoria, chamados por `SetorSolicitante` e por `OrigemDescricao`, e tempo por situação a partir de `vw_PowerBI_HistoricoStatus`.
