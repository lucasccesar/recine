import type { Cinema } from '../../src/app/core/models/schedule.ts';

export const cinemas = [
  { id: 'cinemark-riomar', name: 'Cinemark RioMar', shortName: 'Cinemark RioMar', chain: 'Cinemark', unit: 'RioMar Recife', address: 'Av. República do Líbano, 251', neighborhood: 'Pina', category: 'comercial', website: 'https://www.cinemark.com.br/', source: 'ingresso', externalId: '1063' },
  { id: 'uci-shopping-recife', name: 'UCI Kinoplex Shopping Recife', shortName: 'UCI Shopping Recife', chain: 'UCI Kinoplex', unit: 'Shopping Recife', address: 'Av. Padre Carapuceiro, 777', neighborhood: 'Boa Viagem', category: 'comercial', website: 'https://www.ucicinemas.com.br/', source: 'ingresso', externalId: '264' },
  { id: 'uci-recife-de-lux', name: 'UCI Kinoplex Recife De Lux', shortName: 'UCI Recife De Lux', chain: 'UCI Kinoplex', unit: 'Shopping Recife De Lux', address: 'Av. Padre Carapuceiro, 777', neighborhood: 'Boa Viagem', category: 'comercial', website: 'https://www.ucicinemas.com.br/', source: 'ingresso', externalId: '1177' },
  { id: 'uci-tacaruna', name: 'UCI Kinoplex Tacaruna', shortName: 'UCI Tacaruna', chain: 'UCI Kinoplex', unit: 'Shopping Tacaruna', address: 'Av. Gov. Agamenon Magalhães, 153', neighborhood: 'Santo Amaro', category: 'comercial', website: 'https://www.ucicinemas.com.br/', source: 'ingresso', externalId: '265' },
  { id: 'uci-plaza', name: 'UCI Kinoplex Plaza', shortName: 'UCI Plaza', chain: 'UCI Kinoplex', unit: 'Plaza Shopping', address: 'R. Dr. João Santos Filho, 255', neighborhood: 'Casa Forte', category: 'comercial', website: 'https://www.ucicinemas.com.br/', source: 'ingresso', externalId: '697' },
  { id: 'kinoplex-boa-vista', name: 'Kinoplex Boa Vista', shortName: 'Kinoplex Boa Vista', chain: 'Kinoplex', unit: 'Shopping Boa Vista', address: 'R. José de Alencar, 105', neighborhood: 'Boa Vista', category: 'comercial', website: 'https://www.kinoplex.com.br/', source: 'ingresso', externalId: '389' },
  { id: 'fundacao-derby', name: 'Fundação – Derby', shortName: 'Fundação Derby', chain: 'Cinema da Fundação', unit: 'Derby', address: 'R. Henrique Dias, 609', neighborhood: 'Derby', category: 'cultural', website: 'https://www.fundaj.gov.br/', source: 'velox', externalId: 'FJN', externalRoomId: 'FJNS03' },
  { id: 'fundacao-museu', name: 'Fundação – Museu', shortName: 'Fundação Museu', chain: 'Cinema da Fundação', unit: 'Museu', address: 'Av. Dezessete de Agosto, 2187', neighborhood: 'Casa Forte', category: 'cultural', website: 'https://www.fundaj.gov.br/', source: 'velox', externalId: 'FJN', externalRoomId: 'FJNS02' },
  { id: 'fundacao-porto', name: 'Fundação – Porto', shortName: 'Fundação Porto', chain: 'Cinema da Fundação', unit: 'Porto', address: 'Cais do Apolo, 222, 16º andar', neighborhood: 'Recife Antigo', category: 'cultural', website: 'https://www.fundaj.gov.br/', source: 'velox', externalId: 'FJN', externalRoomId: 'FJNS01' },
  { id: 'moviemax-rosa-e-silva', name: 'Moviemax Rosa e Silva', shortName: 'Moviemax Rosa e Silva', chain: 'Moviemax', unit: 'Shopping ETC', address: 'Av. Conselheiro Rosa e Silva, 1460', neighborhood: 'Aflitos', category: 'comercial', website: 'https://www.moviemax.com.br/', source: 'velox', externalId: 'RSV' },
] as const satisfies readonly Cinema[];

export type IngressoCinema = Extract<typeof cinemas[number], { source: 'ingresso' }>;
export const ingressoCinemas = cinemas.filter(cinema => cinema.source === 'ingresso');

export const veloxOrigin = 'https://www.veloxtickets.com';
export const veloxTargets = {
  FJN: 'Fundacao-Joaquim-Nabuco',
  RSV: 'PMC-Moviemax-Rosa-e-Silva',
} as const;
export type VeloxTarget = keyof typeof veloxTargets;

export function ingressoUrl(cinema: IngressoCinema): string {
  return 'https://api-content.ingresso.com/v0/sessions/city/22/theater/' + cinema.externalId + '?partnership=ingresso.com';
}

export function veloxUrl(target: VeloxTarget, date: string): string {
  return veloxOrigin + '/Portal/Local/Cinema/Recife/' + veloxTargets[target] + '/' + target + '/' + date;
}
