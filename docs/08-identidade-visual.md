# 08 — Identidade visual

Tirada do site da Selletiva e da assinatura de e-mail: vermelho e vinho da marca, cinza institucional, logo com o "S" e tipografia geométrica nos títulos.

## Marca

| Token (`frontend/src/estilos/base.css`) | Cor | Uso |
|---|---|---|
| `--marca` | `#AB322B` | Botões primários, links, item ativo do menu, ícones de seção |
| `--marca-escura` | `#870102` | Hover de botões, anel de foco (`--foco`), selo de ambiente |
| `--marca-profunda` | `#5A0201` | Fim do degradê do topo e da tela de login |
| `--cinza-marca` | `#575656` | Textos de apoio institucionais, ícones neutros |
| `--marca-clara` | `#F9ECEA` | Fundo do item ativo, avatares |
| `--texto` / `--texto-suave` | `#191919` / `#5F5F5F` | Texto principal / secundário (contraste AA sobre branco e sobre `--fundo`) |
| `--fundo` / `--superficie` | `#F6F4F3` / `#FFFFFF` | Fundo da página / cartões |
| `--borda` / `--borda-forte` | `#E3E1E0` / `#C8C5C4` | Divisórias / campos |
| `--sucesso`, `--erro`, `--aviso`, `--info` | `#006C10`, `#B3261E`, `#7A5200`, `#154A8A` | Mensagens. Sempre com ícone e texto, nunca só cor |

**Tipografia:** *Montserrat* (500/600/700) nos títulos e *Open Sans* (400/600/700) no texto. As duas vêm empacotadas via `@fontsource`, sem depender de CDN externo.

**Logo:** `frontend/public/brand/` (versões branca e colorida, e o "S" para favicon e telas pequenas). Os e-mails e PDFs usam `backend/assets/`.

## Layout

- **Topo** de 60 px com degradê da marca (`#AB322B` → `#870102`), logo branco, "Central de Chamados", selo do ambiente (*Desenvolvimento* / *Homologação*; não aparece em produção), sino e menu do usuário.
- **Menu lateral** de 252 px. Abaixo de 960 px vira gaveta (botão ☰).
- **Telas abaixo de 760 px:** as tabelas viram cartões (rótulo à esquerda, valor à direita).
- **Telas abaixo de 640 px:** o topo mostra só o logo, o selo abreviado (DEV/HML), o sino e o avatar.
- Apenas **modo claro** na Versão 1.

## Componentes recorrentes

| Componente | Regra |
|---|---|
| Chips de situação | Novo (âmbar), Em andamento (azul), Aguardando (lilás), Concluído (verde), Cancelado (cinza). O selo **Atrasado** é separado, com ícone ⚠ |
| Chips de prioridade | Rampa de azul, do claro (Baixa) ao escuro (Urgente). Não é vermelho, para não competir com a marca nem com "Atrasado" |
| Dica (ⓘ) | Balão escuro, no máximo 300 px, que se reposiciona para caber na tela. Abre com mouse e com teclado, fecha com Esc |
| Campos | Rótulo acima, `*` vermelho nos obrigatórios, ajuda e erro abaixo, ligados ao campo (`aria-describedby`) |
| Botões | Primário (vermelho cheio), secundário (contorno), fantasma, perigo. Um único primário por área |

## Cores dos gráficos (paleta de dados)

O vermelho da marca é da **interface**, não dos **dados**. Os gráficos usam uma paleta própria, validada para contraste e para daltonismo (protanopia, deuteranopia, tritanopia), definida em `frontend/src/graficos/cores.js`:

| Uso | Cores |
|---|---|
| Situação no estilo do Planner (ordem fixa) | Não iniciado `#F2A600` · Em andamento `#257DE0` · Atrasado `#EC4647` · Concluído `#008A17` · Cancelado `#C2C2C2` |
| Série temporal | Abertos `#6A4CE2` · Concluídos `#008A17` |
| Barras de uma série | `#257DE0`; "Outros" `#C2C2C2` |
| Prioridade (ordinal) | Baixa `#84B9F3` → Média `#338CED` → Importante `#1B64BE` → Urgente `#0E3D7E` |
| Idade da fila (ordinal) | `#84B9F3` → `#519CED` → `#257DE0` → `#1B64BE` → `#0F4A96` |
| Estado (indicadores) | Bom `#0AAC23` · Atenção `#FBB315` · Crítico `#DC3C3D`, sempre com ícone e texto |

Regras aplicadas em todos os gráficos:

- Texto **nunca** na cor da série: números e rótulos usam as tintas de texto (`#191919` / `#666666`), e a cor fica no marcador ao lado.
- Toda série tem legenda, e todo gráfico tem **Ver tabela** com os números exatos. O amarelo "Não iniciado" tem contraste baixo, por isso legenda e tabela são obrigatórias.
- Cada entidade mantém sempre a mesma cor: filtrar não repinta as séries.
- **Barra segmentada** (situação): 28 px de altura, 2 px de vão entre os blocos, cantos de 4 px. O percentual só aparece dentro do bloco quando cabe.
- **Barras:** 20 px de espessura, ponta arredondada, valor na ponta. Acima de 8 itens, o restante vira "Outros".
- **Linhas:** traço de 2 px, linha-guia e balão com todas as séries ao passar o mouse, navegação por setas, Home e End.
- Um único eixo vertical por gráfico (nunca dois eixos).

## Verificação visual

As telas foram verificadas com capturas automáticas no Microsoft Edge (Playwright), em 1440 px e 390 px, com os perfis Administrador, Técnico e Usuário. Os critérios foram:

- nenhuma página pode rolar na horizontal;
- todo balão de dica precisa caber na janela;
- nenhum erro no console.

O registro das correções está no [diário](00-diario-de-desenvolvimento.md).
