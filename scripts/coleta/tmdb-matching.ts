import type { Movie, TmdbCandidateReview } from '../../src/app/core/models/schedule.ts';
import { titleForMatching } from './catalog.ts';
import { datePart } from './common.ts';

const editionLabel = /^(?:vers[aã]o\s+estendida|corte\s+estendido|vers[aã]o\s+do\s+diretor|(?:vers[aã]o\s+)?(?:restaura(?:do|da|ção)|remasteriza(?:do|da|ção)|restored|restoration)(?:\s+(?:em\s+)?[248]k)?|[248]k\s+(?:restoration|restored)|(?:vers[aã]o\s+(?:em\s+)?)?preto\s+e\s+branco|extended\s+(?:cut|version)|director['’]s\s+cut|black\s+(?:and|&)\s+white|minus\s+colou?r)$/iu;

export function titleForTmdbSearch(title: string): string {
  let current = title.trim();
  while (current) {
    const base = titleForMatching(current);
    const parenthetical = /\s*\(([^()]*)\)\s*$/.exec(base);
    const separator = [...base.matchAll(/\s+[-–]\s*|:\s*/g)].at(-1);
    const label = parenthetical?.[1] ?? (separator ? base.slice(separator.index + separator[0].length) : '');
    const suffixStart = parenthetical?.index ?? separator?.index;
    const cleaned = (suffixStart !== undefined && editionLabel.test(label.trim())
      ? base.slice(0, suffixStart) : base.replace(/(?:\s*\/\s*(?:c|minus\s+colou?r)|\s+minus\s+colou?r)\s*$/iu, '')).trim();
    if (!cleaned || current === cleaned) return current;
    current = cleaned;
  }
  return current;
}

const textKey = (text: string) => text.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const tmdbTitleKey = (title?: string) => textKey(titleForTmdbSearch(title ?? ''));
const normalized = tmdbTitleKey;
const article = /^(?:o|a|os|as|the|le|la|les|el|los|las) /;
const previousYear = (movie: Movie) => movie.originalReleaseYear ?? movie.releaseYear;
const overlap = (a: readonly string[] | undefined, b: readonly string[] | undefined) => {
  const keys = new Set(a?.map(textKey));
  return (b ?? []).some(value => keys.has(textKey(value)));
};

export interface TmdbIdentity {
  id: number;
  title: string;
  originalTitle: string;
  originalReleaseDate?: string;
  internationalReleaseDate?: string;
  brazilianReleaseDate?: string;
  brazilianDates?: string[];
  durationMinutes?: number;
  countries?: string[];
  alternatives?: string[];
  directors?: string[];
  cast?: string[];
}

export function candidateScore(movie: Movie, candidate: TmdbIdentity) {
  const localized = normalized(movie.title);
  const original = normalized(movie.originalTitle);
  const titles = new Set([candidate.title, candidate.originalTitle, ...candidate.alternatives ?? []].map(normalized).filter(Boolean));
  const matchesLocal = localized.length > 0 && titles.has(localized);
  const matchesOriginal = original.length > 0 && titles.has(original);
  const exact = matchesLocal || matchesOriginal;
  const dualTitle = matchesLocal && matchesOriginal && localized !== original;
  const articleMatch = !exact && [localized, original].filter(Boolean).some(title =>
    [...titles].some(other => title.replace(article, '') === other.replace(article, '')));
  const reasons: string[] = [];
  let score = 0;
  function evidence(value: number, reason: string): void {
    score += value;
    reasons.push(reason);
  }

  if (exact) evidence(6, dualTitle ? 'Títulos local e original confirmados' : 'Título confirmado após normalização');
  else if (articleMatch) evidence(3, 'Título equivalente após remoção de artigo');
  else evidence(0, 'Nenhum título original, local, alternativo ou traduzido coincide');
  if (matchesOriginal && original === normalized(candidate.originalTitle)) evidence(2, 'Título original coincide com o principal do TMDB');
  if (dualTitle) evidence(4, 'Dois títulos distintos identificam a mesma obra');

  const year = previousYear(movie);
  const originalReleaseDate = datePart(candidate.originalReleaseDate);
  const candidateYear = originalReleaseDate ? Number(originalReleaseDate.slice(0, 4)) : undefined;
  const internationalYear = candidate.internationalReleaseDate ? Number(candidate.internationalReleaseDate.slice(0, 4)) : undefined;
  if (year && (candidateYear || internationalYear)) {
    const gap = Math.min(...[candidateYear, internationalYear].filter(value => value !== undefined).map(value => Math.abs(year - value)));
    if (gap === 0) evidence(4, 'Ano informado coincide com a estreia original ou internacional');
    else if (gap === 1) evidence(1, 'Ano original ou internacional próximo ao informado');
    else if (!movie.isRerelease) evidence(-2, 'Ano informado diverge do lançamento original ou internacional');
  }

  const localDate = movie.releaseDate;
  const brazilianDates = candidate.brazilianDates ?? (candidate.brazilianReleaseDate ? [candidate.brazilianReleaseDate] : []);
  if (localDate && brazilianDates.includes(localDate)) evidence(5, 'Data do fornecedor coincide com uma estreia ou exibição brasileira');
  else if (localDate && !movie.isRerelease && brazilianDates.some(date => date.slice(0, 4) === localDate.slice(0, 4))) {
    evidence(2, 'Ano da data local coincide com o de uma exibição brasileira');
  }

  const runtimeGap = movie.durationMinutes && candidate.durationMinutes
    ? Math.abs(movie.durationMinutes - candidate.durationMinutes) : undefined;
  if (runtimeGap === 0) evidence(3, 'Duração idêntica');
  else if (runtimeGap !== undefined && runtimeGap <= 5) evidence(2, 'Duração próxima');
  else if (runtimeGap !== undefined && runtimeGap > 10) {
    const version = titleForTmdbSearch(movie.title) !== titleForMatching(movie.title);
    evidence(version ? 0 : -2, version ? 'Duração diverge em uma versão anunciada pelo fornecedor' : 'Duração diverge em mais de dez minutos');
  }

  const sameCountry = overlap(movie.productionCountries, candidate.countries);
  const sameDirector = overlap(movie.identityCredits?.directors, candidate.directors);
  const sameCast = overlap(movie.identityCredits?.cast, candidate.cast);
  if (sameCountry) evidence(2, 'País de produção coincide');
  else if (movie.productionCountries?.length && candidate.countries?.length) evidence(-2, 'Países de produção divergem');
  if (sameDirector) evidence(5, 'Direção coincide');
  if (sameCast) evidence(3, 'Elenco coincide');

  return { candidate, score, exact, articleMatch, reasons, candidateYear };
}

export type ScoredCandidate = ReturnType<typeof candidateScore>;
export const byScore = (a: ScoredCandidate, b: ScoredCandidate) => b.score - a.score || a.candidate.id - b.candidate.id;
export function reviewCandidate(ranked: ScoredCandidate, accepted: boolean, reason: string): TmdbCandidateReview {
  const { candidate, candidateYear, score, reasons } = ranked;
  return {
    id: candidate.id, title: candidate.title, originalTitle: candidate.originalTitle, year: candidateYear,
    durationMinutes: candidate.durationMinutes, internationalReleaseDate: candidate.internationalReleaseDate,
    brazilianReleaseDate: candidate.brazilianReleaseDate, score, decision: accepted ? 'accepted' : 'rejected',
    reasons: [...reasons, reason],
  };
}
