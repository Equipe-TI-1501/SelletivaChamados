# 08 — Identidade visual

Tirada do site da Selletiva e da assinatura de e-mail: vermelho e vinho da marca, cinza institucional, logo com o "S" e tipografia geométrica nos títulos.

## Marca

| Token (`frontend/src/estilos/base.css`) | Cor | Uso |
|---|---|---|
| `--selletiva-vermelho` / `--selletiva-vinho` / `--selletiva-profundo` | `#AB322B` / `#870102` / `#5A0201` | Cores fixas da marca: degradê do topo e da tela de login, selos brancos sobre o topo |
| `--marca` | `#AB322B` | Links, item ativo do menu, ícones de seção, bordas de destaque |
| `--marca-escura` | `#870102` | Texto de destaque (aba e menu ativos), anel de foco (`--foco`) |
| `--marca-solida` / `--marca-solida-forte` | `#AB322B` / `#870102` | Fundos cheios com texto branco: botão primário (e o seu hover), selos |
| `--cinza-marca` | `#575656` | Textos de apoio institucionais, ícones neutros |
| `--marca-clara` | `#F9ECEA` | Fundo do item ativo, avatares |
| `--texto` / `--texto-suave` | `#191919` / `#5F5F5F` | Texto principal / secundário (contraste AA sobre branco e sobre `--fundo`) |
| `--fundo` / `--superficie` | `#F6F4F3` / `#FFFFFF` | Fundo da página / cartões |
| `--borda` / `--borda-forte` | `#E3E1E0` / `#C8C5C4` | Divisórias / campos |
| `--sucesso`, `--erro`, `--aviso`, `--info` | `#006C10`, `#B3261E`, `#7A5200`, `#154A8A` | Mensagens. Sempre com ícone e texto, nunca só cor |

As cores ficam **só nas variáveis** de `base.css` (interface) e `graficos/graficos.css` (dados). Os componentes nunca usam um valor fixo: é isso que permite o tema escuro sem duplicar regras.

**Tipografia:** *Montserrat* (500/600/700) nos títulos e *Open Sans* (400/600/700) no texto. As duas vêm empacotadas via `@fontsource`, sem depender de CDN externo.

**Logo:** `frontend/public/brand/` (versões branca e colorida, e o "S" para favicon e telas pequenas). Os e-mails e PDFs usam `backend/assets/`.

## Layout

- **Topo** de 60 px com degradê da marca (`#AB322B` → `#870102`), logo branco, "Central de Chamados", selo do ambiente (*Desenvolvimento* / *Homologação*; não aparece em produção), sino, botão de tema (lua/sol) e menu do usuário.
- **Menu lateral** de 252 px. Abaixo de 960 px vira gaveta (botão ☰).
- **Telas abaixo de 760 px:** as tabelas viram cartões (rótulo à esquerda, valor à direita).
- **Telas abaixo de 640 px:** o topo mostra só o logo, o selo abreviado (DEV/HML), o sino, o botão de tema e o avatar.

## Tema claro e tema escuro

- **Botão** no topo, ao lado do menu do usuário: a **lua** liga o tema escuro e o **sol** volta ao claro. O rótulo para leitores de tela diz a ação ("Usar tema escuro" / "Usar tema claro").
- **Padrão:** tema claro na primeira visita. A escolha fica salva no navegador (`localStorage`, chave `selletiva-tema`) e vale ao atualizar ou reabrir a aplicação, inclusive na tela de login. Outras abas abertas acompanham a troca.
- **Como funciona:** o atributo `data-tema="escuro"` no `<html>` troca os valores das variáveis de cor (`:root[data-tema='escuro']`). Código em `frontend/src/tema.js`. O arquivo `frontend/public/tema-inicial.js` aplica o tema salvo antes da primeira pintura, para a tela não piscar em claro. É um arquivo separado porque a CSP só permite scripts do próprio site.
- **Impressão** sai sempre no tema claro: o tema escuro vale só na tela (`@media screen`).
- **Escuro:** fundo `#121010`, cartões `#1C1A1A` (menus e modais `#252222`), texto `#ECE9E8` e texto de apoio `#ABA5A3`. O vermelho da marca, como texto e ícone, clareia para `#E8685E`, com contraste de 5,4:1. Botões e selos cheios mantêm o `#AB322B` com texto branco (6,5:1). O topo usa um degradê mais escuro da marca (`#8E2822` → `#5A0201`).
- **Contraste verificado:** nas capturas automáticas das telas no tema escuro (1440 px e 390 px), nenhum texto ficou abaixo de 4,5:1 (3:1 para texto grande).
- **Ícones de estado** (`#0AAC23`, `#C98A00`, `#DC3C3D`) são os mesmos nos dois temas.
- **Prioridade:** no tema escuro, a rampa azul se inverte, e o tom mais claro indica o mais urgente.
- **Logo colorido** (tela de login no celular): fica branco no tema escuro.

## Componentes recorrentes

| Componente | Regra |
|---|---|
| Chips de situação | Novo (âmbar), Em andamento (azul), Aguardando (lilás), Concluído (verde), Cancelado (cinza). O selo **Atrasado** é separado, com ícone ⚠ |
| Chips de prioridade | Rampa de azul: no tema claro vai do claro (Baixa) ao escuro (Urgente), no tema escuro é o inverso. Não é vermelho, para não competir com a marca nem com "Atrasado" |
| Dica (ⓘ) | Balão em cores invertidas (escuro no tema claro, claro no tema escuro), no máximo 300 px, que se reposiciona para caber na tela. Abre com mouse e com teclado, fecha com Esc |
| Campos | Rótulo acima, `*` vermelho nos obrigatórios, ajuda e erro abaixo, ligados ao campo (`aria-describedby`) |
| Botões | Primário (vermelho cheio), secundário (contorno), fantasma, perigo. Um único primário por área |

## Cores dos gráficos (paleta de dados)

O vermelho da marca é da **interface**, não dos **dados**. Os gráficos usam uma paleta própria, validada para contraste e para daltonismo (protanopia, deuteranopia, tritanopia). Os valores ficam em `frontend/src/graficos/graficos.css` e a validação está registrada em `frontend/src/graficos/cores.js`. Tema claro:

| Uso | Cores |
|---|---|
| Situação no estilo do Planner (ordem fixa) | Não iniciado `#F2A600` · Em andamento `#257DE0` · Atrasado `#EC4647` · Concluído `#008A17` · Cancelado `#C2C2C2` |
| Série temporal | Abertos `#6A4CE2` · Concluídos `#008A17` |
| Barras de uma série | `#257DE0`; "Outros" `#C2C2C2` |
| Prioridade (ordinal) | Baixa `#84B9F3` → Média `#338CED` → Importante `#1B64BE` → Urgente `#0E3D7E` |
| Idade da fila (ordinal) | `#84B9F3` → `#519CED` → `#257DE0` → `#1B64BE` → `#0F4A96` |
| Estado (indicadores) | Bom `#0AAC23` · Atenção `#FBB315` · Crítico `#DC3C3D`, sempre com ícone e texto |

Tema escuro (validado contra o fundo dos cartões, `#1C1A1A`):

| Uso | Cores |
|---|---|
| Situação (mesma ordem) | Não iniciado `#D28E05` · Em andamento `#338CED` · Atrasado `#EB6263` · Concluído `#008A17` · Cancelado `#625D5D` |
| Série temporal | Abertos `#9887EF` · Concluídos `#008A17` |
| Barras de uma série | `#338CED`; "Outros" `#625D5D` |
| Prioridade (ordinal, invertida) | Baixa `#1757AC` → Média `#2370CD` → Importante `#519CED` → Urgente `#9DC8F7` |
| Idade da fila (ordinal, invertida) | `#1757AC` → `#2370CD` → `#338CED` → `#6AABF1` → `#9DC8F7` |

O verde de "Concluído" é o mesmo nos dois temas. O verde mais claro (`#0AAC23`) foi testado, mas se confundia com o vermelho de "Atrasado" para quem tem deuteranopia (ΔE 4,7, abaixo do mínimo de 8).

Regras aplicadas em todos os gráficos:

- Texto **nunca** na cor da série: números e rótulos usam as tintas de texto (`#191919` / `#666666` no claro, `#ECE9E8` / `#A29D9B` no escuro), e a cor fica no marcador ao lado.
- Toda série tem legenda, e todo gráfico tem **Ver tabela** com os números exatos. O amarelo "Não iniciado" tem contraste baixo, por isso legenda e tabela são obrigatórias.
- Cada entidade mantém sempre a mesma cor: filtrar não repinta as séries.
- **Barra segmentada** (situação): 28 px de altura, 2 px de vão entre os blocos, cantos de 4 px. O percentual só aparece dentro do bloco quando cabe.
- **Barras:** 20 px de espessura, ponta arredondada, valor na ponta. Acima de 8 itens, o restante vira "Outros".
- **Linhas:** traço de 2 px, linha-guia e balão com todas as séries ao passar o mouse, navegação por setas, Home e End.
- Um único eixo vertical por gráfico (nunca dois eixos).

## Verificação visual

As telas foram verificadas com capturas automáticas no Microsoft Edge (Playwright), em 1440 px e 390 px, com os perfis Administrador, Técnico e Usuário, e depois nos dois temas. Os critérios foram:

- nenhuma página pode rolar na horizontal;
- todo balão de dica precisa caber na janela;
- nenhum erro no console;
- no tema escuro, nenhum texto com contraste abaixo de 4,5:1 e nenhum fundo branco esquecido.

O registro das correções está no [diário](00-diario-de-desenvolvimento.md).
