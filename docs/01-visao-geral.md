# 01 — Visão geral

## O problema

Até hoje, os chamados de TI da Selletiva funcionavam assim:

1. O colaborador envia um e-mail pelo Outlook para `chamados@wticorp.com.br`.
2. A WTI abre o chamado na plataforma dela:
   - na categoria **Dashboard** (Infraestrutura), quando o assunto não tem tag;
   - na categoria **Chamados Smart**, quando o assunto contém `[SMART]` em maiúsculas.
3. Alguém da TI copia cada demanda **à mão** para o Microsoft Planner.
4. Os indicadores (SLA, tempo de execução, quantidade por departamento) saem da exportação CSV do Planner e, depois, vão para o Power BI.

A cópia manual consome tempo e se desatualiza. Ela também não registra o que o Planner não mede: SLA de 1ª resposta, horas úteis, setor do solicitante e origem do chamado.

## A solução (Versão 1)

A **Central de Chamados Selletiva** é um portal web com a cara da Selletiva, no estilo do Desk Manager, onde:

- o colaborador abre e acompanha chamados pelo portal **ou continua usando o e-mail**: o fluxo da WTI não muda. Veja [05 — Fluxo de e-mail da WTI](05-fluxo-email-wti.md);
- os chamados abertos pelo portal **também são enviados à WTI**, do mesmo jeito que um e-mail do Outlook (mesmo endereço e a tag `[SMART]` quando a categoria exigir);
- a equipe de TI atende, conversa com o solicitante, muda a situação, atribui responsáveis e registra notas internas;
- cada chamado vira uma **tarefa no Microsoft Planner**, sincronizada automaticamente. Veja [06 — Microsoft Planner](06-microsoft-planner.md);
- o **Painel de indicadores** e as exportações (Excel, CSV, PDF) substituem a exportação do Planner, e o **Power BI** pode ler direto do banco. Veja [07 — Relatórios e Power BI](07-relatorios-e-power-bi.md).

## Perfis de acesso

| Perfil | O que faz |
|---|---|
| **Usuário** | Abre chamados, acompanha os próprios chamados, conversa com a TI, recebe avisos no sino e no Outlook |
| **Técnico** | Tudo do usuário, mais atender os chamados dos **departamentos em que está na equipe**: assumir, atribuir, mudar situação, prioridade e categoria, notas internas, painel e exportações desses departamentos |
| **Administrador** | Tudo do técnico em **todos** os departamentos, mais usuários, departamentos, categorias e regras do e-mail da WTI, SLA, expediente, feriados e integrações |

## Ciclo de vida do chamado

```mermaid
stateDiagram-v2
    [*] --> NOVO: aberto (portal ou e-mail)
    NOVO --> EM_ANDAMENTO: assumir / iniciar
    NOVO --> AGUARDANDO
    NOVO --> CONCLUIDO
    NOVO --> CANCELADO
    EM_ANDAMENTO --> AGUARDANDO: aguardar retorno do usuário
    AGUARDANDO --> EM_ANDAMENTO: retomar
    EM_ANDAMENTO --> CONCLUIDO
    AGUARDANDO --> CONCLUIDO
    EM_ANDAMENTO --> CANCELADO
    AGUARDANDO --> CANCELADO
    CONCLUIDO --> EM_ANDAMENTO: reabrir
    CANCELADO --> EM_ANDAMENTO: reabrir
```

- Quem muda a situação é a equipe (técnico ou administrador). A tela e a API aplicam as mesmas regras.
- **Concluir, cancelar e reabrir exigem um comentário**, que vai para o solicitante. Chamado concluído ou cancelado só pode ser reaberto.
- Quem coloca em andamento um chamado sem responsável passa a ser o responsável.
- **"Atrasado" não é uma situação, é uma condição:** o chamado está em aberto e o prazo de solução venceu. É o mesmo critério do grupo "Atrasado" do gráfico de status do Planner.
- Os prazos de SLA contam **horas úteis** (expediente e feriados configuráveis) e dependem da prioridade: Urgente, Importante, Média ou Baixa. Cada categoria pode ter prazos próprios.

## Fora do escopo da Versão 1

- Ler de volta as respostas e os números de chamado da WTI. O número do chamado na WTI é informado pela equipe na tela do chamado.
- Aplicativo móvel nativo: o portal é responsivo e funciona no navegador do celular.
- Modo escuro, pesquisa de satisfação, base de conhecimento e automações por regra, como atribuição automática. São candidatos para as próximas versões.
