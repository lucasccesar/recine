# Recine

Agregador da programação de cinemas do Recife. A interface consulta arquivos JSON estáticos com filmes, cinemas, sessões e o estado da atualização. Os horários seguem o fuso `America/Recife`.

## Desenvolvimento

Requer Node.js 24.15 ou superior na série 24. Também aceita as séries 22 a partir de 22.22.3 e 26.

```sh
npm ci
npm start
```

Abra [a aplicação local](http://localhost:4200/). O comando `npm run mock:generate` atualiza a janela de 14 dias dos dados simulados em `public/data`. O frontend usa esses arquivos quando `data/real/current.json` contém `{"snapshot":null}`.

O [design system do Recine](design-system/README.md) inclui os tokens e a [galeria de componentes](design-system/index.html). Ao editar os tokens JSON, execute `npm run design:tokens` para atualizar os estilos compartilhados com o aplicativo.

```sh
npm run typecheck
npm test
npm run test:coleta
npm run build
```

## Coleta da programação

```sh
npm run coleta
npm run coleta -- --catalogo-local
npm run coleta -- --fixtures-velox
```

O primeiro comando executa a coleta e publica os quatro JSONs em um diretório versionado em `public/data/real/`. O Angular primeiro lê `current.json`, que aponta para esse diretório. A referência é trocada por uma única operação após a validação dos arquivos e de suas relações. As versões anteriores ficam disponíveis para quem já carregou a referência anterior.

Use `--catalogo-local` para reaplicar a deduplicação e o enriquecimento aos JSONs publicados, mantendo o horário da última coleta. Nesse modo, Ingresso.com e Velox não recebem requisições.

### Catálogo e TMDB

Forneça `TMDB_READ_ACCESS_TOKEN` no ambiente do comando ou no `.env` na raiz. O Node consulta a API oficial v3 com autenticação Bearer. O cache fica em `.cache/recine/tmdb.json`, fora dos arquivos estáticos. Ele armazena identificações, metadados e resultados pendentes. A validade é de 30 dias para metadados completos, sete para incompletos e 14 para buscas inconclusivas. Preserve esse arquivo entre execuções ou ambientes que compartilham o catálogo. Com o TMDB indisponível, a coleta mantém a programação e reaproveita os dados anteriores.

As associações verificadas e as sessões compostas ficam em [scripts/coleta/movie-links.ts](scripts/coleta/movie-links.ts). Uma sessão composta mantém a identidade e o pôster do fornecedor, com o resultado da busca guardado no cache. As URLs antigas dos filmes consolidados continuam funcionando por meio dos aliases. `atualizacao.json` registra divergências, eventos excluídos, buscas pendentes, requisições e cobertura dos metadados. Relançamentos usam sinais explícitos da programação. Nacionalidade usa os países de produção do TMDB e aceita confirmação explícita dos fornecedores como fallback.

Os detalhes do TMDB incluem vídeos do YouTube, como trailers, teasers, clipes e bastidores. O Recine abre a galeria na página do filme e carrega o player só ao escolher reproduzir. Para caches antigos, a primeira atualização dos filmes identificados consulta os detalhes pelo ID já registrado. A lista vazia também é armazenada no cache. O trailer existente cobre catálogos antigos e filmes sem vídeos do TMDB.

A busca usa o título sem qualificadores da versão, preservando o nome exibido. Se os títulos da busca forem inconclusivos, compara títulos alternativos e traduções, datas regionais, direção, elenco e duração quando esses dados estiverem disponíveis. O cache registra a pontuação, a decisão e as evidências dos candidatos examinados. O lançamento brasileiro, a data original e a estreia internacional informados pelo TMDB ficam em campos separados e preservam a data publicada pelo fornecedor.

O relatório em `atualizacao.json` e no terminal distingue escopos com sessões, escopos vazios e falhas. Registra as tentativas HTTP de programação, as datas anunciadas, duplicatas e sessões preservadas. Uma falha mantém as sessões da coleta anterior para o complexo da Ingresso.com ou a data da Velox. Na falha da página inicial da Velox, a programação anterior do complexo é preservada. Uma atualização parcial ou completa retira as sessões de dias civis passados no Recife e mantém as sessões do dia atual, inclusive as já iniciadas. Cada fornecedor mantém o horário de sua última coleta completa. O comando retorna código 1 em coletas parciais ou falhas. Se todos os escopos falharem, o catálogo anterior fica ativo e o diagnóstico sai no terminal.

Cada requisição tem timeout de 15 segundos. Falhas temporárias recebem até uma nova tentativa. Redirecionamentos, recusas de acesso e respostas inválidas são reportados. Se o fornecedor pedir uma espera acima de cinco segundos via `Retry-After`, a tentativa fica para outra execução.

### Ingresso.com

Os IDs fixos ficam em [scripts/coleta/config.ts](scripts/coleta/config.ts). O coletor consulta uma vez por complexo o endpoint de sessões da cidade 22 com `partnership=ingresso.com`. A [documentação da API](https://suporte.ingresso.com/portal/pt-br/kb/articles/integra%C3%A7%C3%A3o-com-a-api-de-conte%C3%BAdo-1-11-2022) descreve um array de todos os dias com filmes, salas e sessões para o complexo. As seis respostas verificadas em 12/12/2026 vieram como arrays completos, sem links ou cabeçalhos de continuação observados. Entre elas havia datas não consecutivas e pré-vendas em janeiro de 2027. Quando informado, `realDate` determina o instante civil de uma sessão na madrugada.

### Velox Tickets

O coletor consulta as duas páginas públicas diretamente com Fetch e o agente `Recine`. Todas as requisições da Velox são sequenciais, com intervalo de pelo menos 1,5 segundo. HTTP 403 encerra a coleta do complexo afetado. HTTP 429 suspende as consultas pendentes da Velox naquela execução. As duas respostas são registradas na primeira ocorrência, preservando os dados anteriores dos escopos afetados.

O modo `--fixtures-velox` extrai apenas as duas capturas locais em [fixtures/velox](fixtures/velox/). Os tokens alheios à programação foram suprimidos das capturas. Elas incluem o seletor `eventDatesData` da primeira página, com nove entradas na Fundação e doze no Moviemax. O template cria a lista inteira a partir desse array. A região visível pode mostrar só parte das entradas. As capturas indicam navegação por URL ao selecionar uma data.

As sessões estão em `placeEventsDetailData`, em `event → rooms → schedules`. Os filtros de idioma e formato acompanham a sala em `rooms[].filters`. Um único documento FJN inclui Porto (`FJNS01`), Museu (`FJNS02`) e Derby (`FJNS03`). As salas RSV pertencem ao mesmo complexo Moviemax. Para cada complexo, o coletor começa pela data atual do Recife e agenda uma única consulta por data habilitada encontrada nos seletores. A data civil das sessões da madrugada é lida de horários como `16/12 00:01`. Os testes simulam falhas, datas distantes e respostas vazias. A execução com capturas é local e apenas exibe o relatório.

## Cloudflare Pages

### Configuração inicial

1. Instale as dependências com `npm ci`. Na conta Cloudflare que corresponde aos secrets do GitHub, autentique o Wrangler com `npx wrangler login` e crie o projeto com `npx wrangler pages project create recine --production-branch main --force`. No Wrangler 4.173.1, essa opção mantém a criação no Cloudflare Pages quando a CLI tenta encaminhá-la para Workers. Confira o domínio retornado. O endereço pretendido é `recine.pages.dev`, sujeito à disponibilidade. Use o modo **Direct Upload**, deixando os gatilhos de publicação no GitHub Actions. O site do Pages pode ser público mesmo com o repositório GitHub privado. [Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/)
2. Use **`main`** como branch padrão do repositório privado. Em um repositório vazio, selecione-a como padrão assim que a branch existir. O workflow lê os secrets `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID` apenas no upload. O token precisa de **Account → Cloudflare Pages → Edit** na conta do projeto. O segredo `TMDB_READ_ACCESS_TOKEN` é usado na coleta. [Credenciais para Direct Upload em CI](https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/)
3. Se **`recine-data`** já tiver um estado válido, use-o. Para inicializar a branch, exporte o catálogo real local e o cache com `npm run pages:state -- export .cache/recine/cloudflare-seed/recine-state`, usando um destino novo. Num clone descartável do remoto, crie a branch órfã com `git switch --orphan recine-data` e copie a pasta exportada como `recine-state/` na raiz, incluindo o arquivo `.gitattributes`. No primeiro commit dessa branch, adicione somente `recine-state/`. A regra de proteção da branch deve permitir os commits do `GITHUB_TOKEN` usados pelo workflow.
4. Quando autorizar os envios, publique a branch `recine-data` com o estado preparado e envie a branch de código `main`. O push em `main` publica o catálogo existente. Para repetir manualmente, execute **Atualizar e publicar Recine** na branch `main` e desmarque **Consultar as fontes antes de publicar**. Confira o resultado no resumo do GitHub Actions e a URL no job de upload.

### Atualizações e deploy

| Dia | Horários no Recife |
| --- | --- |
| Segunda | 10:17 |
| Terça | 10:17 e 18:17 |
| Quarta | 10:17, 14:17 e 18:17 |
| Quinta | 08:17, 12:17 e 18:17 |
| Sexta, sábado e domingo | 10:17 |

As 12 coletas semanais usam cron em UTC, três horas à frente de `America/Recife`. Para mudar os horários, atualize os grupos em [.github/workflows/pages.yml](.github/workflows/pages.yml), a tabela em [scripts/watchdog/schedule.ts](scripts/watchdog/schedule.ts) e o teste de agendamento. A opção manual **coletar** executa `npm run coleta`. Um push em `main` valida, compila e publica a edição já persistida. Pull requests executam testes e build com acesso de leitura.

A fila serializa a leitura, a coleta, a gravação e a publicação. O job de persistência recebe o estado validado e faz um commit antes do build e do upload. O job de deploy restaura o commit exato do estado, compila e usa `wrangler pages deploy` para o projeto `recine`, na branch de produção `main`. O resumo informa as contagens, o status de cada fonte, o modo adotado, os erros e o resultado da publicação.

### Monitor e recuperação automática

O Worker `recine-watchdog` tem um Cron Trigger a cada 15 minutos. Com os horários em `:17`, a primeira verificação é em `:45`. Ele consulta o ponteiro e os metadados do Pages, além do histórico do workflow em `main`. A coleta é considerada concluída quando o catálogo publicado registra uma tentativa do horário e as duas fontes estão `ok` com atualizações a partir desse horário. O Worker usa apenas o Pages, a API do GitHub e o webhook opcional de alertas.

O horário tem um ID UTC em ISO 8601. A recuperação usa `workflow_dispatch` com **coletar** habilitado, o horário e um índice de tentativa. O Durable Object do Worker mantém um único registro com as tentativas do horário mais recente e reserva uma tentativa antes de enviá-la ao GitHub. Isso permite serializar verificações simultâneas e manter o limite de três tentativas mesmo se a resposta do GitHub se perder. O histórico dos disparos permanece nos títulos das execuções do Actions. Execuções em andamento ou na fila adiam o disparo. Após uma tentativa ou uma execução recente, o monitor espera pelo menos 45 minutos antes de tentar novamente. A janela de recuperação anterior termina quando chega o próximo horário programado.

As consultas GET têm até três tentativas quando há falhas temporárias, com 20 segundos por requisição ao GitHub e 15 segundos ao Pages. O monitor respeita `Retry-After` e persiste esperas longas para os próximos crons. Se um dispatch tiver resultado incerto, o monitor procura no histórico o título com o horário e a tentativa reservada antes de considerar outro disparo. Se a programação publicada não puder ser verificada, a decisão fica pendente.

O evento `watchdog_http` registra serviço, endpoint, duração, tentativa, status HTTP e categoria do erro. Os eventos `github_history_verified`, `published_programming_verified` e `monitor_decision` mostram as etapas da decisão em produção.

Dentro da fila do Actions, o agendamento e a recuperação verificam novamente o Pages e a edição restaurada de `recine-data`. Se as duas fontes já estiverem atualizadas no site, a execução termina no modo `skip`. Se o estado persistido tiver a coleta completa e o site ainda estiver atrasado, o modo `deploy` recompila e republica a mesma edição. O modo `collect` executa os coletores existentes quando a atualização está incompleta. Os controles de taxa e as regras de recuperação por fornecedor continuam no coletor. A execução manual continua disponível com as opções de coletar ou apenas publicar, deixando **horário** e **tentativa** vazios.

Os eventos `watchdog_alert` ficam nos Workers Logs quando as tentativas se esgotam, uma execução antiga continua bloqueando a recuperação depois de duas horas, ou o monitor falha consecutivamente ao consultar o GitHub ou disparar o workflow. Para receber esses alertas em outro canal, configure o secret opcional `ALERT_WEBHOOK_URL` com um destino HTTPS que aceite `POST` JSON com a propriedade `text`. Falhas de entrega aparecem como `notification_failed` e são tentadas novamente enquanto o horário ainda está em acompanhamento.

#### Ativação

1. Publique o workflow atualizado em `main` e confira que **Atualizar e publicar Recine** está ativo em GitHub Actions.
2. No GitHub, crie um **fine-grained personal access token** limitado ao repositório `lucasccesar/recine` e conceda **Actions: Read and write**. Defina uma validade e renove o token antes do vencimento. [Permissões para o dispatch](https://docs.github.com/en/rest/actions/workflows#create-a-workflow-dispatch-event)
3. Entre na conta Cloudflare com o Wrangler. Implante o Worker separado e grave o token somente no secret do Worker. Até o secret estar configurado, o monitor registra a falta da credencial e não dispara coletas. O Cron Trigger pode levar alguns minutos para se propagar. [Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/)

```sh
npx wrangler deploy --config scripts/watchdog/wrangler.jsonc
npx wrangler secret put GITHUB_ACTIONS_TOKEN --config scripts/watchdog/wrangler.jsonc
# Opcional
npx wrangler secret put ALERT_WEBHOOK_URL --config scripts/watchdog/wrangler.jsonc
```

4. Confira o Cron Trigger e os logs no painel do Worker ou com `npx wrangler tail --config scripts/watchdog/wrangler.jsonc`. Procure `collection_verified` após uma execução normal ou `recovery_dispatched` quando houver recuperação. Para suspender a recuperação, retire o Cron Trigger da configuração e publique a configuração atualizada do Worker.

O monitor requer um Cron Trigger e faz 96 verificações diárias. Usa um Durable Object com armazenamento SQLite incluído no Workers Free, com um registro pequeno e sem serviço de banco de dados separado. O plano inclui 5 GB de armazenamento SQLite na conta e limites diários de operações. Workers Logs tem retenção de três dias no plano gratuito. Dispatches de recuperação consomem a mesma franquia do GitHub Actions que a coleta normal. [Limites do Workers](https://developers.cloudflare.com/workers/platform/limits/) · [Preços e franquias](https://developers.cloudflare.com/workers/platform/pricing/)

Para validar localmente, execute `npm run test:coleta` e `npx wrangler deploy --dry-run --config scripts/watchdog/wrangler.jsonc --outdir dist/recine-watchdog`. Os testes simulam as chamadas externas e o armazenamento do Worker.

### Estado e recuperação

Cada commit de `recine-data` tem uma única edição ativa. Os commits anteriores são o histórico de recuperação. O estado guarda o cache positivo e negativo do TMDB, as associações históricas por ID, uma cópia das regras de correspondência e os dados recentes de cada fornecedor dentro do catálogo. As regras editáveis continuam em `scripts/coleta/movie-links.ts`. O manifesto valida o conjunto antes da restauração. O estado recuperável é armazenado no Git. O artefato temporário da execução apenas transfere os arquivos ao job com permissão de escrita.

Uma coleta parcial pode publicar quando a edição passou pela validação e preservou os escopos afetados. A falha do TMDB permite atualizar as sessões com os metadados disponíveis no cache. Uma falha completa ou um catálogo vazio ou simulado bloqueiam a publicação. Se a gravação for concluída e o deploy falhar, a edição validada permanece na branch e pode ser publicada pela opção manual com **coletar** desmarcado. Para uma reversão, restaure a pasta `recine-state/` de um commit conhecido em um novo commit na mesma branch e publique novamente com **coletar** desmarcado.

### Hospedagem estática

O Angular compila em `dist/recine/browser` com `base href="/"`. O comando `pages:state stage` monta `dist/cloudflare-pages`, o diretório de upload do Wrangler. Ele inclui os bundles, fontes, mídias necessárias e somente os quatro JSONs da edição ativa com seu ponteiro. Fixtures, dados simulados, catálogos antigos, código dos coletores e cache interno ficam fora do artefato.

O fallback nativo do Pages serve o Angular em acessos diretos e recarregamentos de rotas como `/filmes/<id>?data=2026-12-12` e `/cinemas/<id>`. Rotas desconhecidas exibem a página 404 da aplicação. As pastas de estáticos têm resposta HTTP 404 para arquivos ausentes, inclusive quando uma troca de edição deixa o ponteiro anterior sem o JSON correspondente. Nesse caso, a aplicação relê o ponteiro uma vez. [Comportamento de rotas no Pages](https://developers.cloudflare.com/pages/configuration/serving-pages/)

O empacotamento gera `_headers` para revalidar o HTML, o ponteiro `/data/real/current.json` e os demais recursos sem versão. Bundles e fontes com hash no nome e JSONs identificados pela edição usam cache imutável por um ano. [Cabeçalhos do Pages](https://developers.cloudflare.com/pages/configuration/headers/)

Para testar localmente com o Wrangler, use um diretório de saída novo para o artefato.

```sh
npm run build
npm run pages:state -- stage dist/cloudflare-pages
npm run pages:dev -- --ip 127.0.0.1 --port 8788
```

Abra [o Recine local](http://127.0.0.1:8788/). Essa prévia usa o catálogo real armazenado localmente.

## Contrato dos dados

Os três catálogos são listas JSON. `atualizacao.json` é um objeto. Use UTF-8, preserve os identificadores entre coletas e publique o conjunto como um único snapshot. A referência de tipos está em [schedule.ts](src/app/core/models/schedule.ts) e a validação em [validate.ts](src/app/core/utils/validate.ts).

Datas civis usam `YYYY-MM-DD`. Instantes usam ISO 8601 com segundos e offset explícito, como `2026-12-12T19:30:00-03:00` ou `2026-12-12T22:30:00Z`. Use apenas strings não vazias nos campos de texto. Quando um valor opcional estiver ausente, omita a chave. IDs internos começam com letra minúscula ou número e podem conter letras minúsculas sem acentos, dígitos, hífens ou sublinhados.

### `filmes.json`

| Campo | Tipo e significado |
| --- | --- |
| `id` | Identificador interno estável. Compõe a URL do filme. |
| `title` | Título exibido no catálogo. |
| `externalIds` | Objeto obrigatório, com chaves opcionais `ingresso` e `velox` e os IDs externos como texto. Pode ser vazio. |
| `genres` | Lista de gêneros. Pode ser vazia. |
| `tmdbId`, `durationMinutes`, `releaseYear` | Inteiros positivos opcionais. |
| `originalTitle`, `synopsis` | Textos opcionais. |
| `poster`, `backdrop` | Caminhos locais relativos, como `images/posters/01.webp`, ou URLs HTTPS. Opcionais. |
| `classification` | `L`, `10`, `12`, `14`, `16` ou `18`, como texto. Opcional. |
| `releaseDate` | Data civil de lançamento. Opcional. |
| `score` | Avaliação numérica entre 0 e 10. Opcional. |
| `trailerUrl` | URL HTTPS para uma página de trailer ou caminho relativo para um vídeo local. Opcional. |
| `tmdbVideos` | Lista opcional de vídeos do YouTube vindos do TMDB. Cada entrada inclui chave, nome e tipo, com indicação oficial, idioma e data de publicação quando disponíveis. |

### `cinemas.json`

| Campo | Tipo e significado |
| --- | --- |
| `id` | Identificador interno estável. Compõe a URL da unidade. |
| `name`, `shortName` | Nome completo e abreviado da unidade. |
| `chain`, `unit` | Rede ou instituição e identificação da unidade. |
| `address`, `neighborhood` | Endereço e bairro. |
| `category` | `comercial` ou `cultural`. |
| `website` | URL HTTPS do site oficial. |
| `source` | `ingresso` ou `velox`. |
| `externalId`, `externalRoomId` | Identificadores opcionais do complexo e da sala que identifica uma unidade, quando aplicável. |

### `sessoes.json`

| Campo | Tipo e significado |
| --- | --- |
| `id` | Identificador único e estável da sessão. |
| `movieId`, `cinemaId` | IDs presentes nos respectivos catálogos. |
| `auditorium` | Nome ou número da sala exibido ao visitante, quando informado. |
| `startsAt` | Instante ISO 8601 com offset. A data no Recife deve estar dentro da cobertura. |
| `programmingDate` | Data opcional do agrupamento informado pelo fornecedor. Pode divergir do dia civil de uma sessão na madrugada. |
| `language` | `legendado`, `dublado` ou `nacional`, quando informado. |
| `format`, `formats`, `attributes` | Formato principal opcional, lista de formatos quando coexistem e rótulos da fonte. |
| `price` | Número opcional em reais. Zero indica gratuidade. |
| `bookingUrl` | URL HTTPS opcional fornecida pela fonte. O catálogo simulado omite este campo. |
| `status` | `disponivel`, `indisponivel`, `pre-venda`, `iniciada` ou `encerrada`, quando informado. A interface também calcula horários já iniciados ou encerrados. |
| `preSale` | Indicador opcional de pré-venda que pode coexistir com indisponibilidade de compra. |
| `source` | `ingresso` ou `velox`, igual à fonte do cinema. |
| `externalId`, `externalRoomId` | Identificadores opcionais da sessão e da sala no fornecedor. |

### `atualizacao.json`

```json
{
  "updatedAt": "2026-12-12T20:00:00Z",
  "coverage": { "start": "2026-12-12", "end": "2026-12-25" },
  "sources": {
    "ingresso": { "status": "ok", "updatedAt": "2026-12-12T20:00:00Z" },
    "velox": { "status": "partial", "updatedAt": "2026-12-12T18:00:00Z" }
  },
  "mock": true
}
```

A cobertura é inclusiva e pode conter dias ou unidades sem sessões. Cada fonte usa `ok`, `partial` ou `error`, com `updatedAt` opcional. Os snapshots reais também incluem `dates`, a lista de dias anunciados ou com sessões, e `collection`, o relatório por fornecedor e escopo. A interface exibe as sessões válidas de um snapshot parcial e indica as fontes afetadas. O catálogo é marcado como desatualizado 12 horas depois da última atualização global ou quando a cobertura terminou. Uma falha HTTP ou de validação apresenta um estado de erro com nova tentativa.

O frontend carrega e valida o snapshot uma vez por visita e reutiliza seus índices entre rotas. Um snapshot real usa `mock: false`.

## Navegação e preferências

A aba **Quero assistir** reúne os filmes marcados nos cards ou na página de detalhes. O calendário oferece apenas os dias com sessões dos filmes salvos. A lista fica no armazenamento local do navegador. Os títulos são removidos automaticamente quando uma programação real, completa e atualizada confirma que ficaram sem sessões futuras.

A página inicial **Filmes** reúne as sessões futuras. **Em cartaz** permite consultar um dia. A ordenação aceita título ou data de lançamento, com uma seta para inverter o sentido.

Links diretos de filmes e cinemas preservam a data e os filtros de sessões relevantes. Os parâmetros incluem `data`, `q`, `cinema`, `genero`, `idioma`, `formato`, `ordem`, `direcao`, `categoria` e `tipo`, conforme a tela.

## Imagens locais

O ImageGen integrado gerou quatro pranchas de arte original e a foto do auditório. Os pôsteres WebP estão em [public/images/posters](public/images/posters), e o auditório, a imagem de fundo e o teaser visual estão em [public/images](public/images). As imagens foram recortadas e comprimidas para uso no site. O teaser visual é derivado da arte de A Última Órbita.

<details>
<summary>Prompts usados para gerar as imagens</summary>

1. Photoreal cinematic key art contact sheet, four columns by two rows, exactly eight equally sized full-bleed 2:3 portrait film poster illustrations in a strict edge-to-edge grid. No gutters, borders, letters, or title typography. First row from left: solitary futuristic astronaut silhouetted against an enormous fiery copper sun with black space beyond; young Brazilian woman with windblown hair looking over a teal Atlantic reef and coastal city at dusk, sunlit waters; an expressive fluffy orange fox in an enchanted purple forest with violet fireflies, premium animated feature; hardboiled private detective in long coat at night on an amber rain-soaked city street, noir. Second row from left: bold red sports car silhouette driving in a sunlit orange desert evening, dust; two lovers on a pink rooftop overlooking colorful Recife houses at blue hour; eerie white lighthouse on a jagged cliff in slate-grey storm, horror; young New York female musician in dim golden light at a microphone, intimate drama. Give each cell a strong focal point and deliberate lighting. Rich color contrast, real movie-poster quality, distinct visual tones. Seam boundaries exactly at 25%, 50%, 75% horizontally and 50% vertically. Overall landscape 4:3 aspect, preferably 1536x1152.
2. Eight distinct fictional arthouse and commercial film poster illustrations, in a full-bleed contact sheet grid of 4 columns and 2 rows, no gaps no outlines and NO TEXT, strict equal-width 2:3 portrait cells, overall landscape 4:3. Top row: moonlit silhouetted sailboat on black sea with cobalt blue horizon; martial artist on elevated red walkway above fog; smiling young Cuban chef in saturated colorful kitchen with hanging oranges; solitary mountaineer facing a craggy ice mountain in mist. Bottom row: black woman portrait in buttery yellow sunlight through blinds; Japanese cherry blossoms framing an old heritage garden in emerald green; large retro space station over an amethyst planet; paper-craft illustrated blue whale floating across children's coral reef fantasy. High-end film key art, striking composition, cinematic grade, printed poster texture without text. Exact cell boundaries at 25%, 50%, 75% horizontal and half-way vertical.
3. Eight full-bleed 2:3 portrait film key-art images in an exact 4-column by 2-row edge-to-edge grid, no gutters, margins, borders, text, logos. Landscape 4:3. First row: deserted humid tropical Brazilian alley after rainfall and coral-pink sunset; young girl holding a bright balloon in meadow beside a majestic windmill; rustic couple near a vintage turquoise bus in northeastern Brazil; undersea diver with flashlight in a dark emerald cave. Second row: orchestra conductor in burgundy theatre lit from above; amber image of train tracks leading through orange autumn trees with mist; closely framed happy elderly Brazilian family around a warm dinner table; intimidating rocky coastline panorama with hail and pale blue haze. Each cell completely distinct, professional art for a different original film, deep colors and striking composition.
4. An exact 4x2 tiled contact sheet of eight separate original cinematic portrait key art poster images without any text, logos, margins, guides, or gutters. Each tile has a 2:3 ratio, entire canvas landscape 4:3. Row one left to right: dystopian concrete flooded city at dawn with lone figure under red umbrella; snowy Scandinavian fishing village with pale evergreen hills; capybara and colorful tropical birds in a whimsical rainforest feature animation; young female architect silhouetted in a pastel peach modernist building. Row two left to right: vintage storm-chasing car under dramatic purple lightning; dancer on a cobalt blue stage with sweeping white fabric; dusty rural northeastern Brazilian football pitch and silhouetted children at sunset; empty old movie theater glowing blood red with a pianist at the bottom of the screen. Film poster craftsmanship, strong subject silhouette, vibrant and thoughtful color grading.
5. Create a cinematic horizontal photograph for the right hand side of a dark cinema schedule website page heading background. Very wide 3:1 composition. Empty Brazilian art house cinema seen from slightly low center left aisle, repeating rows of burgundy and plum upholstered seats sweeping from mid-right to far right, distant projector booth, atmospheric deep plum shadows and restrained purple side illumination, refined muted colors, some light on higher right-hand rows so seats are identifiable. Darkest left 40 percent entirely softly fades to very nearly black plum shadows for website text overlay, without objects on the left. No people, no lettering, no logos, no abstract neon, authentic photography with very subtle grain.

</details>
