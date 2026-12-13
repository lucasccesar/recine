# Design system do Recine

O Recine reúne a programação dos cinemas do Recife. Os padrões desta pasta cobrem a descoberta de filmes, a escolha da data e dos filtros, e a consulta de horários por cinema. A interface e os exemplos usam português do Brasil.

[Galeria de componentes](index.html) · [Princípios de aplicação](principios-de-design.md) · [Tokens](tokens.json)

## Identidade

A marca usa o nome Recine e o ícone de ingresso Lucide. Em interfaces, a assinatura aparece em caixa baixa e leva à página Em cartaz. Os pôsteres têm prioridade visual no catálogo. Use imagens de fundo com camadas de proteção à leitura e formato de mídia local otimizado.

## Fundamentos

| Papel | Padrão |
| --- | --- |
| Superfícies | Fundo `#181818`, painel `#1C1C1C`, elevação neutra `#30343B`. |
| Ações | Azul `#2563EB` com texto claro para a ação principal. Azul claro `#93C5FD` para links, foco e seleção sobre fundos escuros. |
| Destaques | Âmbar `#F59E0B` para pré-vendas e avaliações. Use as cores semânticas de erro, sucesso e aviso para os respectivos estados. |
| Tipografia | Inter local. Títulos de página de 30 a 48 px, seções de 20 a 24 px, texto de 16 px, controles de 14 px e metadados de 12 px. |
| Espaçamento | Escala de 4 px. Use 8 px entre elementos próximos, 16–24 px entre grupos e 32–48 px entre blocos principais. |
| Largura | 70% do viewport a partir de 1024 px, 92% entre 640 e 1023 px e margens de 16 px no celular. |
| Cantos e elevação | Raio de 8 px nos controles e cards, 12 px em diálogos. Reserve a sombra para superfícies flutuantes. |
| Ícones | Lucide em traço. Ações apenas com ícone recebem nome acessível. |

O cabeçalho agrupa marca, localização e rotas principais. No celular, a navegação fica fixa na parte inferior da tela. A seção Sobre reúne informações do produto e das fontes.

## Padrões do produto

- [Identidade Recine](components/Cover/README.md)
- [Cabeçalho](components/Header/README.md)
- [Botões](components/Buttons/README.md)
- [Busca](components/Inputs/README.md)
- [Seleção](components/Select/README.md)
- [Caixa de seleção](components/Checkbox/README.md)
- [Filtros segmentados](components/Button%20Group/README.md)
- [Indicadores](components/Badge/README.md)
- [Seletor de datas](components/Calendar/README.md)
- [Card de filme](components/Movie%20Card/README.md)
- [Card de cinema](components/Cinema%20Card/README.md)
- [Horário de sessão](components/Session/README.md)
- [Atualização e estados](components/Feedback/README.md)

## Implementação

Edite `tokens.json` e execute `npm run design:tokens` na raiz do projeto. O Angular e a galeria leem o mesmo `tokens.css` gerado. O comando de build confere a sincronização. A galeria usa a fonte Inter instalada com as dependências da aplicação.
