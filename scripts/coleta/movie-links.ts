// Identificadores dos fornecedores verificados em conjunto. Acrescente novos pares aqui.
export const providerLinks = [
  { ingresso: '31537', velox: '90062' },
  { ingresso: '25347', velox: '90060' },
] as const;

// Use a chave fornecedor:ID para associações TMDB verificadas manualmente.
export const tmdbLinks: Readonly<Record<string, number>> = {
  'ingresso:33386': 1401757,
  'ingresso:32271': 1615391,
  'velox:98054': 848700,
  'velox:99172': 1800849,
  'velox:94140': 11645,
  'velox:98088': 1437981,
  'velox:100360': 47244,
  'velox:100294': 1422562,
  'velox:96978': 1291199,
  'velox:99732': 31767,
  'ingresso:34541': 969681,
  'ingresso:34551': 1381071,
  'velox:95822': 1061798,
};

export const specialScreenings: Readonly<Record<string, string>> = {
  'ingresso:34531': 'Sessão especial com dois filmes e dois curtas. A identificação individual não se aplica ao pacote.',
};

export const excludedPerformances: Readonly<Record<string, string>> = {
  'ingresso:34380': 'Show musical transmitido na sessão Live Viewing.',
  'ingresso:32896': 'Exibição de espetáculo de balé identificada pelo título e gênero do fornecedor.',
};
