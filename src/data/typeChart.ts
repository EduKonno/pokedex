import { PokemonTypeKey } from '../types/pokemon';

export interface TypeMeta {
  key: PokemonTypeKey;
  labelPt: string;
  color: string;
  textColor: string;
}

export const TYPE_META: Record<PokemonTypeKey, TypeMeta> = {
  normal: { key: 'normal', labelPt: 'Normal', color: '#A8A77A', textColor: '#1e293b' },
  fire: { key: 'fire', labelPt: 'Fogo', color: '#EE8130', textColor: '#ffffff' },
  water: { key: 'water', labelPt: 'Água', color: '#6390F0', textColor: '#ffffff' },
  electric: { key: 'electric', labelPt: 'Elétrico', color: '#F7D02C', textColor: '#1e293b' },
  grass: { key: 'grass', labelPt: 'Planta', color: '#7AC74C', textColor: '#0f172a' },
  ice: { key: 'ice', labelPt: 'Gelo', color: '#96D9D6', textColor: '#0f172a' },
  fighting: { key: 'fighting', labelPt: 'Lutador', color: '#C22E28', textColor: '#ffffff' },
  poison: { key: 'poison', labelPt: 'Venenoso', color: '#A33EA1', textColor: '#ffffff' },
  ground: { key: 'ground', labelPt: 'Terrestre', color: '#E2BF65', textColor: '#1e293b' },
  flying: { key: 'flying', labelPt: 'Voador', color: '#A98FF3', textColor: '#0f172a' },
  psychic: { key: 'psychic', labelPt: 'Psíquico', color: '#F95587', textColor: '#ffffff' },
  bug: { key: 'bug', labelPt: 'Inseto', color: '#A6B91A', textColor: '#0f172a' },
  rock: { key: 'rock', labelPt: 'Pedra', color: '#B6A136', textColor: '#ffffff' },
  ghost: { key: 'ghost', labelPt: 'Fantasma', color: '#735797', textColor: '#ffffff' },
  dragon: { key: 'dragon', labelPt: 'Dragão', color: '#6F35FC', textColor: '#ffffff' },
  dark: { key: 'dark', labelPt: 'Sombrio', color: '#705746', textColor: '#ffffff' },
  steel: { key: 'steel', labelPt: 'Aço', color: '#B7B7CE', textColor: '#0f172a' },
  fairy: { key: 'fairy', labelPt: 'Fada', color: '#D685AD', textColor: '#0f172a' },
};

// Attacking type -> Defending type -> multiplier (omitted = 1)
const EFFECTIVENESS: Record<PokemonTypeKey, Partial<Record<PokemonTypeKey, number>>> = {
  normal: { rock: 0.5, ghost: 0, steel: 0.5 },
  fire: { fire: 0.5, water: 0.5, grass: 2, ice: 2, bug: 2, rock: 0.5, dragon: 0.5, steel: 2 },
  water: { fire: 2, water: 0.5, grass: 0.5, ground: 2, rock: 2, dragon: 0.5 },
  electric: { water: 2, electric: 0.5, grass: 0.5, ground: 0, flying: 2, dragon: 0.5 },
  grass: { fire: 0.5, water: 2, grass: 0.5, poison: 0.5, ground: 2, flying: 0.5, bug: 0.5, rock: 2, dragon: 0.5, steel: 0.5 },
  ice: { fire: 0.5, water: 0.5, grass: 2, ice: 0.5, ground: 2, flying: 2, dragon: 2, steel: 0.5 },
  fighting: { normal: 2, ice: 2, poison: 0.5, flying: 0.5, psychic: 0.5, bug: 0.5, rock: 2, ghost: 0, dark: 2, steel: 2, fairy: 0.5 },
  poison: { grass: 2, poison: 0.5, ground: 0.5, rock: 0.5, ghost: 0.5, steel: 0, fairy: 2 },
  ground: { fire: 2, electric: 2, grass: 0.5, poison: 2, flying: 0, bug: 0.5, rock: 2, steel: 2 },
  flying: { electric: 0.5, grass: 2, fighting: 2, bug: 2, rock: 0.5, steel: 0.5 },
  psychic: { fighting: 2, poison: 2, psychic: 0.5, dark: 0, steel: 0.5 },
  bug: { fire: 0.5, grass: 2, fighting: 0.5, poison: 0.5, flying: 0.5, psychic: 2, ghost: 0.5, dark: 2, steel: 0.5, fairy: 0.5 },
  rock: { fire: 2, ice: 2, fighting: 0.5, ground: 0.5, flying: 2, bug: 2, steel: 0.5 },
  ghost: { normal: 0, psychic: 2, ghost: 2, dark: 0.5 },
  dragon: { dragon: 2, steel: 0.5, fairy: 0 },
  dark: { fighting: 0.5, psychic: 2, ghost: 2, dark: 0.5, fairy: 0.5 },
  steel: { fire: 0.5, water: 0.5, electric: 0.5, ice: 2, rock: 2, steel: 0.5, fairy: 2 },
  fairy: { fire: 0.5, fighting: 2, poison: 0.5, dragon: 2, dark: 2, steel: 0.5 },
};

export interface TypeMatchupItem {
  type: PokemonTypeKey;
  multiplier: number;
}

export interface DefenseProfile {
  weaknesses: TypeMatchupItem[];
  resistances: TypeMatchupItem[];
  immunities: TypeMatchupItem[];
}

export function calculateDefenseProfile(defenderTypes: PokemonTypeKey[]): DefenseProfile {
  const weaknesses: TypeMatchupItem[] = [];
  const resistances: TypeMatchupItem[] = [];
  const immunities: TypeMatchupItem[] = [];

  const allTypes = Object.keys(TYPE_META) as PokemonTypeKey[];

  for (const atk of allTypes) {
    let mult = 1;
    for (const def of defenderTypes) {
      const m = EFFECTIVENESS[atk][def];
      if (m !== undefined) {
        mult *= m;
      }
    }
    if (mult === 0) {
      immunities.push({ type: atk, multiplier: 0 });
    } else if (mult > 1) {
      weaknesses.push({ type: atk, multiplier: mult });
    } else if (mult < 1) {
      resistances.push({ type: atk, multiplier: mult });
    }
  }

  weaknesses.sort((a, b) => b.multiplier - a.multiplier);
  resistances.sort((a, b) => a.multiplier - b.multiplier);

  return { weaknesses, resistances, immunities };
}
