import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';

const dateFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Recife', year: 'numeric', month: '2-digit', day: '2-digit' });
const now = new Date();
const recifeDate = (value) => {
  const parts = Object.fromEntries(dateFormat.formatToParts(value).map(part => [part.type, part.value]));
  return [parts.year, parts.month, parts.day].join('-');
};
const today = recifeDate(now);
const day = (offset) => {
  const date = new Date(today + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + offset);
  return recifeDate(date);
};

const catalog = [
  ['A Última Órbita', 'The Last Orbit', ['Ficção científica', 'Aventura'], 142, '12', 'Uma astronauta recebe um sinal impossível de uma estação abandonada. Com combustível para uma única manobra, ela precisa decidir se volta à Terra ou descobre quem ainda está do outro lado.'],
  ['Depois da Maré', 'Depois da Maré', ['Drama', 'Nacional'], 108, '12', 'Ao voltar ao Recife para vender a antiga casa da família, Lia descobre as fitas gravadas pela mãe e adia a partida para procurar as vozes que ficaram nelas.'],
  ['O Bosque dos Vagalumes', 'The Firefly Woods', ['Animação', 'Aventura'], 96, 'L', 'Uma raposa e seu pequeno guia luminoso cruzam uma floresta adormecida para devolver as estrelas que caíram na noite mais longa do ano.'],
  ['Cidade sem Rastro', 'City Without a Trace', ['Suspense', 'Policial'], 119, '16', 'Um detetive segue o rastro de uma fotografia anônima pelas madrugadas de uma cidade que parece esquecer um quarteirão a cada noite.'],
  ['Linha de Fuga', 'Escape Line', ['Ação', 'Aventura'], 125, '14', 'Em uma corrida clandestina pelo deserto, uma ex-pilota aceita transportar um mapa que pode mudar o destino das comunidades da região.'],
  ['Quase Setembro', 'Quase Setembro', ['Romance', 'Nacional'], 104, '12', 'Dois vizinhos ensaiam uma despedida no terraço de um prédio do Recife enquanto a última semana de agosto se recusa a terminar.'],
  ['Farol de Inverno', 'Winter Lightkeeper', ['Terror', 'Suspense'], 103, '16', 'Em uma ilha isolada, a nova guardiã do farol percebe que a luz acende sozinha sempre que alguém desaparece no mar.'],
  ['Tudo o que Não Cantamos', 'Songs We Never Sang', ['Drama', 'Música'], 105, '12', 'Uma vocalista volta aos palcos de um clube quase vazio e encontra as canções deixadas por quem se apresentou antes dela.'],
  ['O Mar de Ninguém', 'Nobody’s Sea', ['Aventura', 'Drama'], 101, '12', 'Um velejador sem cartas náuticas segue um pedido de socorro que o rádio repete todas as noites.'],
  ['Distrito Vermelho', 'Red District', ['Ação', 'Policial'], 117, '16', 'Uma lutadora volta ao bairro onde cresceu depois de receber as chaves de uma academia que acreditava ter sido demolida.'],
  ['A Receita de Domingo', 'The Sunday Recipe', ['Comédia', 'Drama'], 98, 'L', 'Uma cozinheira tenta servir o almoço da infância num restaurante em que ninguém concorda sobre os ingredientes.'],
  ['Além da Geada', 'Beyond the Frost', ['Aventura', 'Drama'], 110, '12', 'Nas montanhas, uma guia em sua última expedição investiga as pegadas que surgem do outro lado de uma trilha interditada.'],
  ['Janela para a Rua', 'Janela para a Rua', ['Drama', 'Nacional'], 87, '10', 'De sua janela, uma costureira reúne fotografias do bairro e organiza uma exposição para os vizinhos.'],
  ['A Estação das Cerejeiras', 'The Cherry Blossom Season', ['Romance', 'Drama'], 114, '12', 'Uma paisagista retorna ao jardim onde passou a infância para localizar a árvore que o avô plantou por encomenda.'],
  ['Júpiter em Silêncio', 'Jupiter in Silence', ['Ficção científica', 'Suspense'], 133, '14', 'Depois que a Terra para de responder, a equipe de uma estação espacial decide transmitir uma mensagem que ninguém autorizou.'],
  ['Baleia de Papel', 'The Paper Whale', ['Animação', 'Aventura'], 81, 'L', 'Um menino constrói uma baleia de papel que o leva pelas correntes de um oceano desenhado no seu caderno.'],
  ['Rua que Chove', 'Rua que Chove', ['Drama', 'Nacional'], 90, '12', 'A chuva interrompe o último dia de uma feira livre, reunindo quatro feirantes sob o mesmo toldo.'],
  ['O Balão e o Moinho', 'The Balloon and the Windmill', ['Família', 'Aventura'], 89, 'L', 'Uma menina e o avô atravessam os campos para recuperar um balão que guarda uma mensagem secreta.'],
  ['O Ônibus das Seis', 'O Ônibus das Seis', ['Comédia', 'Nacional'], 95, '10', 'O último ônibus de uma linha do interior atrasa e os passageiros decidem terminar o trajeto juntos.'],
  ['Onde a Luz Afunda', 'Where the Light Sinks', ['Suspense', 'Aventura'], 106, '14', 'Uma equipe de mergulho encontra uma caverna submersa que só pode ser atravessada no ponto mais baixo da maré.'],
  ['O Último Compasso', 'The Last Measure', ['Música', 'Drama'], 109, '12', 'Uma regente reúne uma orquestra dispersa para executar uma partitura que o compositor deixou pela metade.'],
  ['Trilho de Outono', 'Autumn Tracks', ['Drama', 'Romance'], 112, 'L', 'Um ferroviário prestes a se aposentar aceita fazer mais uma viagem com alguém que conheceu no primeiro dia de trabalho.'],
  ['Mesa de Domingo', 'Mesa de Domingo', ['Comédia', 'Nacional'], 99, '10', 'A venda de uma casa de família só pode ser decidida depois do almoço, desde que todos os convidados apareçam.'],
  ['O Sal das Pedras', 'Salt on the Rocks', ['Documentário', 'Nacional'], 84, 'L', 'Pescadoras acompanham um verão de mudanças na costa e registram os nomes dos lugares que o mar vem cobrindo.'],
  ['Chuva de Concreto', 'Concrete Rain', ['Ficção científica', 'Suspense'], 127, '16', 'Numa cidade parcialmente submersa, uma entregadora atravessa áreas interditadas para devolver cartas perdidas durante a cheia.'],
  ['O Porto Branco', 'The White Harbor', ['Drama', 'Mistério'], 102, '14', 'Uma pesquisadora passa o inverno em um porto à procura dos relatos de uma embarcação que ninguém se lembra de ter visto partir.'],
  ['Capivara Voadora', 'The Flying Capybara', ['Animação', 'Família'], 93, 'L', 'Uma capivara aprende a planar com ajuda dos pássaros para levar sementes até o outro lado do vale.'],
  ['A Casa dos Ângulos', 'House of Angles', ['Drama', 'Nacional'], 100, '12', 'Uma arquiteta visita o primeiro prédio que desenhou, agora ocupado por moradores que reinventaram cada cômodo.'],
  ['Caçadores de Trovão', 'Thunder Chasers', ['Ação', 'Aventura'], 122, '12', 'Dois irmãos seguem tempestades por estradas secundárias, levando um velho carro até o limite para concluir a pesquisa do pai.'],
  ['Movimento Azul', 'Blue Movement', ['Música', 'Drama'], 92, '10', 'Uma dançarina recupera os ensaios de sua companhia em fitas antigas e organiza uma nova montagem com o elenco de hoje.'],
  ['Antes do Apito', 'Antes do Apito', ['Família', 'Nacional'], 97, 'L', 'Um time de adolescentes tenta jogar seu último torneio no campo de terra que o bairro está prestes a perder.'],
  ['A Sala Vermelha', 'The Red Auditorium', ['Mistério', 'Nacional'], 91, '14', 'Durante a reforma de um cinema fechado, um pianista encontra as indicações sonoras de um filme que nunca foi projetado.'],
];

const cinemas = [
  ['cinemark-riomar', 'Cinemark RioMar', 'Cinemark RioMar', 'Cinemark', 'RioMar Recife', 'Av. República do Líbano, 251', 'Pina', 'comercial', 'https://www.cinemark.com.br/', 'ingresso'],
  ['uci-shopping-recife', 'UCI Kinoplex Shopping Recife', 'UCI Shopping Recife', 'UCI Kinoplex', 'Shopping Recife', 'R. Padre Carapuceiro, 777', 'Boa Viagem', 'comercial', 'https://www.ucicinemas.com.br/', 'ingresso'],
  ['uci-recife-de-lux', 'UCI Kinoplex Recife De Lux', 'UCI Recife De Lux', 'UCI Kinoplex', 'Shopping Recife De Lux', 'R. Padre Carapuceiro, 777', 'Boa Viagem', 'comercial', 'https://www.ucicinemas.com.br/', 'ingresso'],
  ['uci-tacaruna', 'UCI Kinoplex Tacaruna', 'UCI Tacaruna', 'UCI Kinoplex', 'Shopping Tacaruna', 'Av. Gov. Agamenon Magalhães, 153', 'Santo Amaro', 'comercial', 'https://www.ucicinemas.com.br/', 'ingresso'],
  ['uci-plaza', 'UCI Kinoplex Plaza', 'UCI Plaza', 'UCI Kinoplex', 'Plaza Shopping', 'R. Dr. João Santos Filho, 255', 'Casa Forte', 'comercial', 'https://www.ucicinemas.com.br/', 'ingresso'],
  ['kinoplex-boa-vista', 'Kinoplex Boa Vista', 'Kinoplex Boa Vista', 'Kinoplex', 'Shopping Boa Vista', 'R. do Giriquiti, 48', 'Boa Vista', 'comercial', 'https://www.kinoplex.com.br/', 'ingresso'],
  ['moviemax-rosa-e-silva', 'Moviemax Rosa e Silva', 'Moviemax Rosa e Silva', 'Moviemax', 'Shopping ETC', 'Av. Conselheiro Rosa e Silva, 1460', 'Aflitos', 'comercial', 'https://www.moviemax.com.br/', 'velox'],
  ['fundacao-derby', 'Fundação – Derby', 'Fundação Derby', 'Cinema da Fundação', 'Derby', 'R. Henrique Dias, 609', 'Derby', 'cultural', 'https://www.fundaj.gov.br/', 'velox'],
  ['fundacao-museu', 'Fundação – Museu', 'Fundação Museu', 'Cinema da Fundação', 'Museu', 'Av. Dezessete de Agosto, 2187', 'Casa Forte', 'cultural', 'https://www.fundaj.gov.br/', 'velox'],
  ['fundacao-porto', 'Fundação – Porto', 'Fundação Porto', 'Cinema da Fundação', 'Porto', 'Av. Alfredo Lisboa, s/n', 'Recife Antigo', 'cultural', 'https://www.fundaj.gov.br/', 'velox'],
].map(([id, name, shortName, chain, unit, address, neighborhood, category, website, source]) => (
  { id, name, shortName, chain, unit, address, neighborhood, category, website, source }
));

const slug = (title) => title.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
const openingOffsets = [4, 6, 8, 10, 11, 12, 13];
const movies = catalog.map(([title, originalTitle, genres, durationMinutes, classification, synopsis], index) => ({
  id: slug(title),
  externalIds: {},
  title,
  originalTitle,
  synopsis: index === 23 ? undefined : synopsis,
  poster: index === 23 ? undefined : 'images/posters/' + String(index + 1).padStart(2, '0') + '.webp',
  backdrop: index === 0 ? 'images/orbita.webp' : undefined,
  durationMinutes: index === 23 ? undefined : durationMinutes,
  genres,
  classification: index === 23 ? undefined : classification,
  releaseDate: index >= 25 ? day(openingOffsets[index - 25]) : day(index < 5 ? -2 : -3 - index),
  score: index % 3 === 0 ? [8.1, 7.3, 7.9, 6.8][index % 4] : undefined,
  trailerUrl: index === 0 ? 'images/orbita-teaser.mp4' : undefined,
}));

const reservations = new Map();

function reserve(venue, start, duration, preferredRoom) {
  const cinema = cinemas[venue];
  const limit = cinema.category === 'cultural' ? 1 : 7;
  const dayEnd = Math.floor(start / 1440) * 1440 + 23 * 60 + 15;
  for (let candidate = start; candidate <= Math.min(start + 80, dayEnd); candidate += 20) {
    for (let roomOffset = 0; roomOffset < limit; roomOffset++) {
      const room = (preferredRoom + roomOffset) % limit + 1;
      const key = cinema.id + '_' + room;
      const existing = reservations.get(key) ?? [];
      const end = candidate + duration + 12;
      if (existing.some(slot => candidate < slot.end && end > slot.start)) continue;
      existing.push({ start: candidate, end });
      reservations.set(key, existing);
      return { minuteOfDay: candidate % 1440, auditorium: limit === 1 ? 'Sala principal' : 'Sala ' + room };
    }
  }
}

const sessions = [];
for (let offset = 0; offset < 14; offset++) {
  if (offset === 11) continue;
  movies.forEach((movie, index) => {
    const opening = openingOffsets[index - 25];
    const presale = opening !== undefined && offset < opening;
    if (opening !== undefined && (offset < opening - 2 || offset > opening + 2)) return;
    if (opening === undefined && index >= 15 && (offset + index) % 4 !== 0) return;
    if (opening === undefined && index >= 10 && index < 15 && offset % 4 === 2) return;
    const venues = index < 5
      ? [[0, 1, 3, 4], [7, 8, 9], [0, 1, 3, 5], [1, 3, 6], [0, 1, 2, 4, 6]][index]
      : [(index * 3 + 1) % cinemas.length, (index * 3 + 4) % cinemas.length];
    const screenAt = index >= 15 ? venues.slice(0, 1) : venues;
    screenAt.forEach((venue, locationIndex) => {
      if ((venue >= 7 && offset % 7 === 3) || (venue === 6 && offset === 5)) return;
      const cinema = cinemas[venue];
      let hours = [17 + (index + offset) % 5];
      if (index < 5 && locationIndex < 2) hours = [14, 17, 20];
      if (index >= 15 && cinema.category === 'cultural') hours = [opening === undefined ? 12 : 10];
      hours.forEach((hour, showIndex) => {
        const estimatedMinute = (index * 10 + venue * 5 + showIndex * 15) % 60;
        const slot = reserve(venue, offset * 1440 + hour * 60 + estimatedMinute, catalog[index][3], index + venue);
        if (!slot) return;
        const time = [Math.floor(slot.minuteOfDay / 60), slot.minuteOfDay % 60]
          .map(value => String(value).padStart(2, '0')).join(':');
        const startsAt = day(offset) + 'T' + time + ':00-03:00';
        const seeded = index * 7 + offset * 3 + venue + showIndex;
        const language = movie.genres.includes('Nacional') ? 'nacional' : (showIndex === 0 && index % 3 !== 0 ? 'dublado' : 'legendado');
        const format = venue === 7 || venue === 8 || venue === 9 ? '2D'
          : venue === 2 ? 'VIP' : venue === 0 && index % 2 === 0 && showIndex > 0 ? 'XD'
          : venue === 1 && [0, 4, 14].includes(index) && showIndex > 0 ? 'IMAX'
          : index === 2 && showIndex === 1 ? '3D' : '2D';
        sessions.push({
          id: [movie.id, cinema.id, day(offset), time.replace(':', ''), slot.auditorium.toLowerCase().replace(' ', '-')].join('_'),
          movieId: movie.id, cinemaId: cinema.id, auditorium: slot.auditorium,
          startsAt, language, format, price: venue >= 7 ? (seeded % 3 ? 0 : 10) : seeded % 7 === 0 ? undefined : 26 + (seeded % 5) * 4,
          status: presale ? 'pre-venda' : seeded % 13 === 9 ? 'indisponivel' : Date.parse(startsAt) <= +now ? 'iniciada' : 'disponivel',
          source: cinema.source,
        });
      });
    });
  });
}

const sessionsByMovie = Map.groupBy(sessions, row => row.movieId);
for (const movie of movies) {
  const shows = sessionsByMovie.get(movie.id);
  assert.ok(shows?.length, 'Filme simulado sem sessões: ' + movie.title);
  for (const source of new Set(shows.map(show => show.source))) {
    movie.externalIds[source] = 'sim-' + movie.id;
  }
}

const updatedAt = now.toISOString();
const update = {
  updatedAt, mock: true, coverage: { start: today, end: day(13) },
  sources: { ingresso: { status: 'ok', updatedAt }, velox: { status: 'ok', updatedAt } },
};
const directory = new URL('../public/data/', import.meta.url);
await mkdir(directory, { recursive: true });
const files = { filmes: movies, cinemas, sessoes: sessions, atualizacao: update };
await Promise.all(Object.entries(files).map(([name, data]) =>
  writeFile(new URL(name + '.json', directory), JSON.stringify(data, null, 2) + '\n')));
console.log(movies.length + ' filmes, ' + cinemas.length + ' cinemas e ' + sessions.length + ' sessões a partir de ' + today + ' (Recife).');
