export type PokemonTypeKey =
  | 'normal'
  | 'fire'
  | 'water'
  | 'electric'
  | 'grass'
  | 'ice'
  | 'fighting'
  | 'poison'
  | 'ground'
  | 'flying'
  | 'psychic'
  | 'bug'
  | 'rock'
  | 'ghost'
  | 'dragon'
  | 'dark'
  | 'steel'
  | 'fairy';

export interface PokemonStat {
  key: string;
  label: string;
  value: number;
}

export interface PokemonAbility {
  name: string;
  isHidden: boolean;
}

export interface EvolutionStage {
  id: number;
  name: string;
  slug: string;
  sprite: string;
  triggerText: string | null;
  evolvesTo: EvolutionStage[];
}

export interface PokemonDetails {
  id: number;
  slug: string;
  name: string;
  genus: string;
  types: PokemonTypeKey[];
  heightMeters: number;
  weightKg: number;
  stats: PokemonStat[];
  abilities: PokemonAbility[];
  artwork: string;
  shinyArtwork: string;
  pixelSprite: string;
  cryUrl: string | null;
  description: string;
  habitat: string | null;
  captureRate: number;
  isLegendary: boolean;
  isMythical: boolean;
  evolutionChain: EvolutionStage | null;
}

export type ScanRejectionType = 'none' | 'not_pokemon_animal' | 'no_pokemon';
export type AnimalTolerance = 'strict' | 'high_match' | 'balanced' | 'relaxed';

export interface GeminiScanResult {
  identified: boolean;
  rejectionType: ScanRejectionType;
  isRealAnimalMatch: boolean;
  similarityPercent: number | null;
  pokemonName: string;
  englishSlug: string;
  pokedexNumber: number | null;
  confidence: 'alta' | 'media' | 'baixa';
  visualNote: string;
  descriptionPt: string;
}

export interface ScanHistoryEntry {
  uid: string;
  pokemonId: number;
  slug: string;
  name: string;
  types: PokemonTypeKey[];
  artwork: string;
  photoThumb: string | null;
  visualNote: string | null;
  descriptionPt: string | null;
  scannedAt: number;
  source: 'camera' | 'gallery' | 'manual';
}

export interface PokedexSettings {
  apiKey: string;
  autoSpeak: boolean;
  playSfx: boolean;
  animalTolerance: AnimalTolerance;
}

export interface PokemonIndexItem {
  id: number;
  name: string;
  slug: string;
}
