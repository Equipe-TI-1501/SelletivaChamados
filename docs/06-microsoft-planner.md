# 06 — Microsoft Planner

## O que muda

| Antes | Agora |
|---|---|
| Alguém copiava cada chamado da WTI para o Planner, à mão | A Central cria e atualiza a tarefa **automaticamente** a cada mudança |
| Os indicadores vinham do CSV do Planner (status, bucket, membro, prioridade, atrasadas) | O **Painel de indicadores** e as exportações trazem os mesmos agrupamentos **e** o SLA em horas úteis ([07](07-relatorios-e-power-bi.md)) |

O Planner continua disponível para quem gosta do quadro (no Teams, por exemplo). A **fonte da verdade é a Central**: o que for alterado direto no Planner é sobrescrito na próxima sincronização.

## O que a Central sincroniza

Para cada chamado de um departamento que tem plano configurado, existe **uma tarefa**:

| Campo da tarefa | Valor |
|---|---|
| Título | `#<nº> · <título do chamado>` |
| Bucket | O bucket configurado no departamento (opcional) |
| Progresso (`percentComplete`) | Novo → **Não iniciada** (0) · Em andamento / Aguardando → **Em andamento** (50) · Concluído / Cancelado → **Concluída** (100) |
| Prioridade | Urgente → Urgente (1) · Importante → Importante (3) · Média → Média (5) · Baixa → Baixa (9) |
| Data de conclusão (`dueDateTime`) | Prazo de solução do SLA |
| Atribuído a | O responsável do chamado, localizado no Entra ID pelo e-mail |
| Observações | Link para o chamado, solicitante e setor, departamento/categoria, prioridade e status, datas e descrição |

Quando sincroniza:

- na abertura;
- na mudança de status;
- na atribuição;
- na mudança de prioridade ou categoria.

Se a categoria mudar para um departamento com **outro** plano, a tarefa antiga é excluída e uma nova é criada no plano certo. Tudo passa pela fila de integrações (`PLANNER_SINCRONIZAR`), com novas tentativas.

### O gráfico de status do Planner e o grupo "Atrasado"

O Planner agrupa as tarefas em *Não iniciado*, *Em andamento*, *Atrasado* e *Concluído*. A Central usa **o mesmo agrupamento**:

- na barra "Situação dos chamados" do painel;
- na coluna `ProgressoPlanner` das exportações e da view do Power BI.

*Atrasado* = em aberto com prazo de solução vencido. Isso permite refazer no Power BI os gráficos que antes vinham do Planner.

## Configuração

1. **Permissões do aplicativo** (Entra ID): `Tasks.ReadWrite.All` e `User.Read.All`. O mesmo registro de aplicativo do e-mail serve ([05](05-fluxo-email-wti.md#1-registro-de-aplicativo-no-microsoft-entra-id)).
2. **Plano:** crie (ou reaproveite) um plano no grupo do Microsoft 365 da equipe. São planos *básicos*; planos *premium* (Project) não são compatíveis com essa API.
3. **No `.env` do ambiente:** `PLANNER_ENABLED=true`.
4. **Em Administração → Departamentos → Editar:**
   - informe o **ID do grupo** do Microsoft 365 e clique em **Buscar planos**. A Central lista os planos e buckets do grupo;
   - escolha o plano e, se quiser, o bucket;
   - salve.
5. Para levar ao Planner os chamados que já existiam, use **Administração → Integrações → Sincronizar Planner**.

Os técnicos que vão aparecer como responsáveis precisam ser **membros do grupo** do plano. O Planner só aceita atribuir tarefas a membros.

## Limitações conhecidas

- A sincronização é **de mão única** (Central → Planner).
- Comentários e anexos não vão para o Planner: ficam na Central, e o link da tarefa leva até eles.
- Excluir a tarefa direto no Planner faz a Central recriá-la na próxima sincronização do chamado.
