import {
  EvolutionStage,
  PokemonDetails,
  PokemonIndexItem,
  PokemonStat,
  PokemonTypeKey,
} from '../types/pokemon';
import { TYPE_META } from '../data/typeChart';

const POKEAPI_BASE = 'https://pokeapi.co/api/v2';
const INDEX_CACHE_KEY = 'pokedex_pokemon_index_v1';
const detailsMemoryCache = new Map<string, PokemonDetails>();

const STAT_LABELS: Record<string, string> = {
  hp: 'HP',
  attack: 'ATK',
  defense: 'DEF',
  'special-attack': 'SP.ATK',
  'special-defense': 'SP.DEF',
  speed: 'VEL',
};

const HABITAT_PT: Record<string, string> = {
  cave: 'Caverna',
  forest: 'Floresta',
  grassland: 'Campina',
  mountain: 'Montanha',
  rare: 'Raro',
  'rough-terrain': 'Terreno Áspero',
  sea: 'Mar',
  urban: 'Urbano',
  'waters-edge': 'Beira d’água',
};

export function formatPokemonName(raw: string): string {
  return raw
    .split('-')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
    .join(' ');
}

function extractIdFromUrl(url: string): number {
  const match = url.match(/\/(\d+)\/?$/);
  return match ? Number(match[1]) : 0;
}

function formatEvolutionTrigger(detail: any): string | null {
  if (!detail) return null;
  const parts: string[] = [];

  if (detail.min_level) {
    parts.push(`Nv. ${detail.min_level}`);
  }
  if (detail.item?.name) {
    parts.push(formatPokemonName(detail.item.name));
  }
  if (detail.held_item?.name) {
    parts.push(`Segurando ${formatPokemonName(detail.held_item.name)}`);
  }
  if (detail.min_happiness) {
    parts.push('Amizade');
  }
  if (detail.min_affection) {
    parts.push('Afeição');
  }
  if (detail.time_of_day) {
    parts.push(detail.time_of_day === 'day' ? 'Dia' : 'Noite');
  }
  if (detail.trigger?.name === 'trade') {
    parts.push('Troca');
  }
  if (detail.known_move?.name) {
    parts.push(`Golpe ${formatPokemonName(detail.known_move.name)}`);
  }

  return parts.length > 0 ? parts.join(' + ') : null;
}

function parseEvolutionNode(node: any): EvolutionStage {
  const id = extractIdFromUrl(node.species.url);
  const slug = node.species.name as string;
  const firstDetail = node.evolution_details?.[0];
  return {
    id,
    slug,
    name: formatPokemonName(slug),
    sprite: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`,
    triggerText: formatEvolutionTrigger(firstDetail),
    evolvesTo: (node.evolves_to || []).map((child: any) => parseEvolutionNode(child)),
  };
}

function cleanFlavorText(text: string): string {
  return text.replace(/[\n\f\r]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

export function normalizeQuery(input: string): string {
  const trimmed = input.trim().toLowerCase().replace(/^#/, '');
  if (/^\d+$/.test(trimmed)) {
    return String(Number(trimmed));
  }
  return trimmed
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-');
}

export async function fetchPokemonDetails(query: string | number): Promise<PokemonDetails> {
  const normalized = typeof query === 'number' ? String(query) : normalizeQuery(query);
  if (!normalized) {
    throw new Error('Informe o nome ou número de um Pokémon.');
  }

  const cached = detailsMemoryCache.get(normalized);
  if (cached) {
    return cached;
  }

  // Fetch pokemon and species in parallel to cut round-trip latency in half
  const [pokemonInitialRes, speciesInitialRes] = await Promise.all([
    fetch(`${POKEAPI_BASE}/pokemon/${encodeURIComponent(normalized)}`).catch(() => null),
    fetch(`${POKEAPI_BASE}/pokemon-species/${encodeURIComponent(normalized)}`).catch(() => null),
  ]);

  let pokemonRes = pokemonInitialRes;
  let speciesData: any = null;

  if (speciesInitialRes && speciesInitialRes.ok) {
    speciesData = await speciesInitialRes.json().catch(() => null);
  }

  // Fallback: if species slug works (e.g. "deoxys", "giratina", "mimikyu", "wormadam")
  if (!pokemonRes || !pokemonRes.ok) {
    const defaultVariety = speciesData?.varieties?.find((v: any) => v.is_default)?.pokemon?.name;
    if (defaultVariety) {
      pokemonRes = await fetch(`${POKEAPI_BASE}/pokemon/${encodeURIComponent(defaultVariety)}`);
    }
  }

  if (!pokemonRes || !pokemonRes.ok) {
    throw new Error(`Pokémon "${query}" não encontrado na PokéAPI.`);
  }

  const pData = await pokemonRes.json();

  if (!speciesData && pData.species?.url) {
    try {
      const spRes = await fetch(pData.species.url);
      if (spRes.ok) {
        speciesData = await spRes.json();
      }
    } catch {
      // Species metadata is optional
    }
  }

  let evolutionChain: EvolutionStage | null = null;
  if (speciesData?.evolution_chain?.url) {
    try {
      const evoRes = await fetch(speciesData.evolution_chain.url);
      if (evoRes.ok) {
        const evoData = await evoRes.json();
        if (evoData?.chain) {
          evolutionChain = parseEvolutionNode(evoData.chain);
        }
      }
    } catch {
      // Evolution chain optional
    }
  }

  const types: PokemonTypeKey[] = (pData.types || [])
    .map((t: any) => t.type.name as PokemonTypeKey)
    .filter((t: PokemonTypeKey) => t in TYPE_META);

  const stats: PokemonStat[] = (pData.stats || []).map((s: any) => ({
    key: s.stat.name,
    label: STAT_LABELS[s.stat.name] || s.stat.name.toUpperCase(),
    value: s.base_stat,
  }));

  const abilities = (pData.abilities || []).map((a: any) => ({
    name: formatPokemonName(a.ability.name),
    isHidden: Boolean(a.is_hidden),
  }));

  const flavorEntries: any[] = speciesData?.flavor_text_entries || [];
  const ptFlavor = flavorEntries.find((e) => e.language?.name === 'pt-BR' || e.language?.name === 'pt');
  const enFlavor =
    flavorEntries.find((e) => e.language?.name === 'en' && e.version?.name === 'scarlet') ||
    flavorEntries.find((e) => e.language?.name === 'en' && e.version?.name === 'sword') ||
    flavorEntries.find((e) => e.language?.name === 'en');

  const description = ptFlavor
    ? cleanFlavorText(ptFlavor.flavor_text)
    : enFlavor
      ? cleanFlavorText(enFlavor.flavor_text)
      : 'Sem registro detalhado disponível para esta espécie.';

  const genera: any[] = speciesData?.genera || [];
  const genusEntry =
    genera.find((g) => g.language?.name === 'pt-BR' || g.language?.name === 'pt') ||
    genera.find((g) => g.language?.name === 'en');

  const artwork =
    pData.sprites?.other?.['official-artwork']?.front_default ||
    pData.sprites?.other?.home?.front_default ||
    pData.sprites?.front_default ||
    '';

  const shinyArtwork =
    pData.sprites?.other?.['official-artwork']?.front_shiny ||
    pData.sprites?.other?.home?.front_shiny ||
    pData.sprites?.front_shiny ||
    artwork;

  const habitatRaw = speciesData?.habitat?.name as string | undefined;

  const result: PokemonDetails = {
    id: pData.id,
    slug: pData.name,
    name: formatPokemonName(speciesData?.name || pData.name),
    genus: genusEntry?.genus || 'Pokémon',
    types,
    heightMeters: Number((pData.height / 10).toFixed(1)),
    weightKg: Number((pData.weight / 10).toFixed(1)),
    stats,
    abilities,
    artwork,
    shinyArtwork,
    pixelSprite: pData.sprites?.front_default || artwork,
    cryUrl: pData.cries?.latest || pData.cries?.legacy || null,
    description,
    habitat: habitatRaw ? HABITAT_PT[habitatRaw] || formatPokemonName(habitatRaw) : null,
    captureRate: speciesData?.capture_rate ?? 0,
    isLegendary: Boolean(speciesData?.is_legendary),
    isMythical: Boolean(speciesData?.is_mythical),
    evolutionChain,
  };

  detailsMemoryCache.set(normalized, result);
  detailsMemoryCache.set(String(result.id), result);
  detailsMemoryCache.set(result.slug, result);
  return result;
}

export async function fetchPokemonIndex(): Promise<PokemonIndexItem[]> {
  try {
    const cached = localStorage.getItem(INDEX_CACHE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached) as PokemonIndexItem[];
      if (Array.isArray(parsed) && parsed.length > 100) {
        return parsed;
      }
    }
  } catch {
    // ignore cache error
  }

  const res = await fetch(`${POKEAPI_BASE}/pokemon?limit=1025`);
  if (!res.ok) return [];
  const data = await res.json();
  const list: PokemonIndexItem[] = (data.results || []).map((item: any, idx: number) => ({
    id: extractIdFromUrl(item.url) || idx + 1,
    slug: item.name,
    name: formatPokemonName(item.name),
  }));

  try {
    localStorage.setItem(INDEX_CACHE_KEY, JSON.stringify(list));
  } catch {
    // ignore quota
  }

  return list;
}
