import { PokedexSettings, ScanHistoryEntry } from '../types/pokemon';

const HISTORY_KEY = 'pokedex_scan_history_v1';
const SETTINGS_KEY = 'pokedex_settings_v1';
const MAX_HISTORY_ITEMS = 60;

export function loadHistory(): ScanHistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveHistory(entries: ScanHistoryEntry[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(entries.slice(0, MAX_HISTORY_ITEMS)));
  } catch {
    // If quota exceeded, strip photoThumb from older entries
    const trimmed = entries.slice(0, 30).map((item, idx) =>
      idx > 10 ? { ...item, photoThumb: null } : item
    );
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed));
    } catch {
      // ignore
    }
  }
}

export function loadSettings(): PokedexSettings {
  const envKey = (import.meta.env.VITE_GEMINI_API_KEY as string | undefined) || '';
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) {
      return { apiKey: envKey, autoSpeak: true, playSfx: true, animalTolerance: 'balanced' };
    }
    const parsed = JSON.parse(raw) as Partial<PokedexSettings>;
    const validTolerance =
      parsed.animalTolerance === 'strict' ||
      parsed.animalTolerance === 'high_match' ||
      parsed.animalTolerance === 'balanced' ||
      parsed.animalTolerance === 'relaxed'
        ? parsed.animalTolerance
        : 'balanced';
    return {
      apiKey: parsed.apiKey !== undefined ? parsed.apiKey : envKey,
      autoSpeak: parsed.autoSpeak ?? true,
      playSfx: parsed.playSfx ?? true,
      animalTolerance: validTolerance,
    };
  } catch {
    return { apiKey: envKey, autoSpeak: true, playSfx: true, animalTolerance: 'balanced' };
  }
}

export function saveSettings(settings: PokedexSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}
