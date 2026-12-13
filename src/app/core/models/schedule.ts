export type ScheduleSource = 'ingresso' | 'velox';
export type CinemaCategory = 'comercial' | 'cultural';
export type Language = 'legendado' | 'dublado' | 'nacional';
export type Format = '2D' | '3D' | 'IMAX' | 'XD' | 'VIP' | 'XPLUS' | '4DX' | 'Infinity Vision';
export type Rating = 'L' | '10' | '12' | '14' | '16' | '18';
export type SessionStatus = 'disponivel' | 'indisponivel' | 'pre-venda' | 'iniciada' | 'encerrada';

export const YOUTUBE_VIDEO_KEY = /^[A-Za-z0-9_-]{11}$/;

export interface MovieVideo {
  key: string;
  name: string;
  type: string;
  official?: boolean;
  language?: string;
  publishedAt?: string;
}

export interface Movie {
  id: string;
  tmdbId?: number;
  imdbId?: string;
  aliasIds?: string[];
  externalIds: Partial<Record<ScheduleSource, string>>;
  title: string;
  originalTitle?: string;
  tmdbOriginalTitle?: string;
  synopsis?: string;
  poster?: string;
  tmdbPosterUrl?: string;
  tmdbFallbackPosterUrl?: string;
  providerPosterUrl?: string;
  backdrop?: string;
  durationMinutes?: number;
  genres: string[];
  classification?: Rating;
  releaseDate?: string;
  tmdbOriginalReleaseDate?: string;
  tmdbInternationalReleaseDate?: string;
  tmdbBrazilianReleaseDate?: string;
  releaseYear?: number;
  originalReleaseYear?: number;
  score?: number;
  voteCount?: number;
  trailerUrl?: string;
  tmdbVideos?: MovieVideo[];
  productionCountries?: string[];
  identityCredits?: { directors?: string[]; cast?: string[] };
  isNational?: boolean;
  isRerelease?: boolean;
  specialScreening?: 'compilation';
}

export interface TmdbCandidateReview {
  id: number;
  title: string;
  originalTitle: string;
  year?: number;
  durationMinutes?: number;
  internationalReleaseDate?: string;
  brazilianReleaseDate?: string;
  score: number;
  decision: 'accepted' | 'rejected';
  reasons: string[];
}

export interface MetadataConflict {
  movieId: string;
  title: string;
  field: string;
  ingresso: string | number;
  velox: string | number;
}

export interface ExcludedEvent {
  title: string;
  externalIds: Movie['externalIds'];
  reason: string;
  sessions: number;
}

export interface TmdbReport {
  status: 'ok' | 'partial' | 'offline';
  requests: { search: number; details: number };
  matched: number;
  ambiguous: number;
  unmatched: number;
  unchecked: number;
  special?: number;
  cached: number;
  filled: Record<string, number>;
  errors: string[];
  review: { movieId: string; title: string; status: 'ambiguous' | 'unmatched' | 'special';
    candidates: number[]; evidence?: TmdbCandidateReview[]; reason?: string }[];
}

export interface Cinema {
  id: string;
  name: string;
  shortName: string;
  chain: string;
  unit: string;
  address: string;
  neighborhood: string;
  category: CinemaCategory;
  website: string;
  source: ScheduleSource;
  externalId?: string;
  externalRoomId?: string;
}

export interface Session {
  id: string;
  movieId: string;
  cinemaId: string;
  auditorium?: string;
  startsAt: string;
  programmingDate?: string;
  language?: Language;
  format?: Format;
  formats?: Format[];
  attributes?: string[];
  price?: number;
  bookingUrl?: string;
  status?: SessionStatus;
  preSale?: boolean;
  source: ScheduleSource;
  externalId?: string;
  externalRoomId?: string;
}

export interface CollectionScope {
  target: string;
  date?: string;
  dates: string[];
  status: 'ok' | 'empty' | 'error';
  sessions: number;
  error?: string;
}

export interface CollectionReport {
  attemptedAt: string;
  requests: Record<ScheduleSource, { programming: number; policy?: number }>;
  scopes: Record<ScheduleSource, CollectionScope[]>;
  duplicateFilms: number;
  duplicateSessions: number;
  retainedSessions: number;
}

export interface UpdateMetadata {
  updatedAt: string;
  coverage: { start: string; end: string };
  sources: Record<ScheduleSource, { status: 'ok' | 'partial' | 'error'; updatedAt?: string }>;
  mock: boolean;
  dates?: string[];
  collection?: CollectionReport;
  catalog?: { conflicts: MetadataConflict[]; excludedEvents: ExcludedEvent[] };
  tmdb?: TmdbReport;
}

export interface Schedule {
  movies: Movie[];
  cinemas: Cinema[];
  sessions: Session[];
  update: UpdateMetadata;
}

export const SOURCES = { ingresso: 'Ingresso.com', velox: 'Velox Tickets' } as const;
export const LANGUAGES = { legendado: 'Legendado', dublado: 'Dublado', nacional: 'Nacional' } as const;
export const FORMATS: readonly Format[] = ['2D', '3D', 'IMAX', 'XD', 'VIP', 'XPLUS', '4DX', 'Infinity Vision'];
export const RATINGS: readonly Rating[] = ['L', '10', '12', '14', '16', '18'];
