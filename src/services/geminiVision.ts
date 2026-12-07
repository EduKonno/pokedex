import { GeminiScanResult, ScanRejectionType } from '../types/pokemon';

const FALLBACK_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-3.8-flash',
  'gemini-flash-latest',
];

const EXCLUDED_TOKENS = [
  'embedding',
  'imagen',
  'veo',
  'tts',
  'aqa',
  'audio',
  'live',
  'robotics',
  'computer-use',
  'deep-research',
  'image-generation',
  'bisociative',
];

const MODEL_CACHE_STORAGE_KEY = 'pokedex_gemini_models_v3';
const MODEL_CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 3; // 3 days

const discoveredCache = new Map<string, string[]>();
const noThinkingModels = new Set<string>();

export class GeminiApiError extends Error {
  code: 'MISSING_KEY' | 'INVALID_KEY' | 'RATE_LIMIT' | 'NETWORK' | 'PARSE' | 'UNKNOWN';
  constructor(
    message: string,
    code: 'MISSING_KEY' | 'INVALID_KEY' | 'RATE_LIMIT' | 'NETWORK' | 'PARSE' | 'UNKNOWN'
  ) {
    super(message);
    this.name = 'GeminiApiError';
    this.code = code;
  }
}

export async function resizeImageDataUrl(
  dataUrl: string,
  maxDimension: number,
  quality = 0.8
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Falha ao processar imagem no navegador.'));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => reject(new Error('Não foi possível ler a imagem capturada.'));
    img.src = dataUrl;
  });
}

function getKeyFingerprint(apiKey: string): string {
  return apiKey.slice(-8);
}

function readPersistedModels(apiKey: string): string[] | null {
  try {
    const raw = localStorage.getItem(MODEL_CACHE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      fp?: string;
      ts?: number;
      models?: string[];
    };
    if (
      parsed.fp === getKeyFingerprint(apiKey) &&
      typeof parsed.ts === 'number' &&
      Date.now() - parsed.ts < MODEL_CACHE_TTL_MS &&
      Array.isArray(parsed.models) &&
      parsed.models.length > 0
    ) {
      return parsed.models;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function persistModels(apiKey: string, models: string[]): void {
  try {
    localStorage.setItem(
      MODEL_CACHE_STORAGE_KEY,
      JSON.stringify({
        fp: getKeyFingerprint(apiKey),
        ts: Date.now(),
        models: models.slice(0, 8),
      })
    );
  } catch {
    // ignore storage errors
  }
}

function scoreModel(id: string): number {
  const lower = id.toLowerCase();
  let score = 0;

  if (lower.includes('flash')) score += 1000;
  if (lower.includes('flash-lite')) score -= 40;
  if (lower.includes('latest')) score += 25;
  if (lower.includes('preview') || lower.includes('exp')) score -= 20;

  const verMatch = lower.match(/gemini-(\d+(?:\.\d+)?)/);
  if (verMatch) {
    score += parseFloat(verMatch[1]) * 100;
  }

  return score;
}

async function discoverAvailableModels(apiKey: string): Promise<string[]> {
  const memCached = discoveredCache.get(apiKey);
  if (memCached && memCached.length > 0) {
    return memCached;
  }

  const stored = readPersistedModels(apiKey);
  if (stored) {
    discoveredCache.set(apiKey, stored);
    return stored;
  }

  let res: Response;
  try {
    res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
    );
  } catch {
    throw new GeminiApiError(
      'Sem conexão com a Gemini API. Verifique sua internet ou tente novamente.',
      'NETWORK'
    );
  }

  if (res.status === 400 || res.status === 401 || res.status === 403) {
    const errBody = await res.json().catch(() => null);
    const msg = errBody?.error?.message || 'Chave da Gemini API inválida ou sem permissão.';
    throw new GeminiApiError(msg, 'INVALID_KEY');
  }

  if (!res.ok) {
    return FALLBACK_MODELS;
  }

  const data = await res.json().catch(() => null);
  const rawModels: any[] = Array.isArray(data?.models) ? data.models : [];

  const candidates = rawModels
    .filter((m) => {
      const methods: string[] = Array.isArray(m.supportedGenerationMethods)
        ? m.supportedGenerationMethods
        : [];
      if (!methods.includes('generateContent')) return false;
      const id = String(m.name || '').replace(/^models\//, '').toLowerCase();
      if (!id.startsWith('gemini-')) return false;
      return !EXCLUDED_TOKENS.some((tok) => id.includes(tok));
    })
    .map((m) => String(m.name).replace(/^models\//, ''))
    .sort((a, b) => scoreModel(b) - scoreModel(a));

  const unique = Array.from(new Set([...candidates, ...FALLBACK_MODELS]));
  if (candidates.length > 0) {
    discoveredCache.set(apiKey, unique);
    persistModels(apiKey, unique);
  }
  return unique;
}

const PROMPT = `Você é o scanner visual de uma Pokédex oficial.
Analise a foto e verifique se há um Pokémon oficial (carta TCG, pelúcia, boneco, desenho feito à mão, tela de celular/TV/jogo, pôster ou ilustração).
Responda EXCLUSIVAMENTE em JSON válido:
{
  "identified": true ou false,
  "rejectionType": "none" | "not_pokemon_animal" | "no_pokemon",
  "pokemonName": "Nome oficial do Pokémon (ex: Pikachu, Charizard)",
  "englishSlug": "slug base da PokéAPI (ex: pikachu, mr-mime, ho-oh, charizard)",
  "pokedexNumber": número inteiro da Pokédex Nacional ou null,
  "confidence": "alta" | "media" | "baixa",
  "visualNote": "frase curta em português (até 60 caracteres)",
  "descriptionPt": "descrição estilo Pokédex em PT-BR (1-2 frases curtas, máximo 190 caracteres)"
}
Regras:
1. Se houver um Pokémon oficial (mesmo em desenho simples feito à mão): identified=true, rejectionType="none", preencha pokemonName, englishSlug, visualNote e descriptionPt.
2. Se NÃO for Pokémon, mas houver um animal real (ex: cachorro, gato, pássaro, peixe, inseto) ou criatura/personagem de outra obra: identified=false, rejectionType="not_pokemon_animal", visualNote="nome curto do animal em PT-BR (ex: Cachorro)", pokemonName="", englishSlug="", pokedexNumber=null, descriptionPt="".
3. Se NÃO houver Pokémon nem animal na foto (objeto comum, parede, mesa, paisagem, ambiente vazio ou imagem borrada): identified=false, rejectionType="no_pokemon", visualNote="", pokemonName="", englishSlug="", pokedexNumber=null, descriptionPt="".`;

async function requestModel(
  model: string,
  apiKey: string,
  base64Data: string,
  disableThinking: boolean
): Promise<Response> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const generationConfig: Record<string, unknown> = {
    temperature: 0.15,
    responseMimeType: 'application/json',
  };

  if (disableThinking) {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }

  return fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: PROMPT },
            {
              inline_data: {
                mime_type: 'image/jpeg',
                data: base64Data,
              },
            },
          ],
        },
      ],
      generationConfig,
    }),
  });
}

function extractResponseText(payload: any): string | undefined {
  const parts: any[] = payload?.candidates?.[0]?.content?.parts || [];
  const answerParts = parts.filter((p) => !p?.thought && typeof p?.text === 'string' && p.text.trim());
  if (answerParts.length > 0) {
    return answerParts[answerParts.length - 1].text;
  }
  const anyTextPart = parts.find((p) => typeof p?.text === 'string' && p.text.trim());
  return anyTextPart?.text;
}

function parseJsonResponse(rawText: string): Partial<GeminiScanResult> {
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned) as Partial<GeminiScanResult>;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as Partial<GeminiScanResult>;
    }
    throw new Error('JSON inválido');
  }
}

export async function identifyPokemonWithGemini(
  imageDataUrl: string,
  apiKey: string
): Promise<GeminiScanResult> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    throw new GeminiApiError(
      'Configure sua chave gratuita do Google AI Studio para escanear automaticamente com IA.',
      'MISSING_KEY'
    );
  }

  // 640px JPEG (~50-75KB): fast on mobile while preserving crisp details for hand drawings
  const compressed = await resizeImageDataUrl(imageDataUrl, 640, 0.8);
  const base64Data = compressed.split(',')[1];
  if (!base64Data) {
    throw new GeminiApiError('Imagem inválida para análise.', 'PARSE');
  }

  const candidateModels = await discoverAvailableModels(cleanKey);
  const maxAttempts = Math.min(candidateModels.length, 6);

  let lastError: GeminiApiError | null = null;
  let hitRateLimit = false;

  for (let i = 0; i < maxAttempts; i++) {
    const model = candidateModels[i];
    const tryDisableThinking = !noThinkingModels.has(model);

    let res: Response;
    try {
      res = await requestModel(model, cleanKey, base64Data, tryDisableThinking);
    } catch {
      throw new GeminiApiError(
        'Sem conexão com a Gemini API. Verifique sua internet ou tente novamente.',
        'NETWORK'
      );
    }

    // If HTTP 400 happens while sending thinkingConfig, retry the same model without thinkingConfig
    if (res.status === 400 && tryDisableThinking) {
      const errBody = await res.json().catch(() => null);
      const msg = String(errBody?.error?.message || '');
      if (msg.toLowerCase().includes('api key')) {
        throw new GeminiApiError(msg, 'INVALID_KEY');
      }
      noThinkingModels.add(model);
      try {
        res = await requestModel(model, cleanKey, base64Data, false);
      } catch {
        throw new GeminiApiError(
          'Sem conexão com a Gemini API. Verifique sua internet ou tente novamente.',
          'NETWORK'
        );
      }
    }

    if (res.status === 401 || res.status === 403) {
      const errBody = await res.json().catch(() => null);
      const msg = errBody?.error?.message || 'Chave da Gemini API inválida ou sem permissão.';
      throw new GeminiApiError(msg, 'INVALID_KEY');
    }

    if (res.status === 404 || res.status === 400) {
      const errBody = await res.json().catch(() => null);
      const msg = errBody?.error?.message || `Modelo ${model} indisponível.`;
      if (msg.toLowerCase().includes('api key')) {
        throw new GeminiApiError(msg, 'INVALID_KEY');
      }
      lastError = new GeminiApiError(msg, 'UNKNOWN');
      continue;
    }

    if (res.status === 429) {
      hitRateLimit = true;
      lastError = new GeminiApiError(
        'Limite gratuito da Gemini API atingido no momento. Aguarde alguns segundos ou tente novamente.',
        'RATE_LIMIT'
      );
      continue;
    }

    if (!res.ok) {
      const errBody = await res.json().catch(() => null);
      lastError = new GeminiApiError(
        errBody?.error?.message || `Erro HTTP ${res.status} na Gemini API.`,
        'UNKNOWN'
      );
      continue;
    }

    const payload = await res.json();
    const rawText = extractResponseText(payload);
    if (!rawText) {
      lastError = new GeminiApiError('A IA não retornou uma resposta legível.', 'PARSE');
      continue;
    }

    try {
      const parsed = parseJsonResponse(rawText);

      // Promote & persist working model for fast subsequent scans
      const reordered = [model, ...candidateModels.filter((m) => m !== model)];
      discoveredCache.set(cleanKey, reordered);
      persistModels(cleanKey, reordered);

      const identified = Boolean(parsed.identified && (parsed.englishSlug || parsed.pokemonName));
      let rejectionType: ScanRejectionType = 'none';
      if (!identified) {
        rejectionType =
          parsed.rejectionType === 'not_pokemon_animal' ? 'not_pokemon_animal' : 'no_pokemon';
      }

      return {
        identified,
        rejectionType,
        pokemonName: parsed.pokemonName || '',
        englishSlug: (parsed.englishSlug || parsed.pokemonName || '').toLowerCase().trim(),
        pokedexNumber: typeof parsed.pokedexNumber === 'number' ? parsed.pokedexNumber : null,
        confidence:
          parsed.confidence === 'alta' || parsed.confidence === 'media' || parsed.confidence === 'baixa'
            ? parsed.confidence
            : 'media',
        visualNote: parsed.visualNote || '',
        descriptionPt: parsed.descriptionPt || '',
      };
    } catch {
      lastError = new GeminiApiError('Não foi possível interpretar a resposta do scanner.', 'PARSE');
    }
  }

  if (hitRateLimit) {
    throw new GeminiApiError(
      'Limite gratuito da Gemini API atingido no momento. Aguarde alguns segundos ou tente novamente.',
      'RATE_LIMIT'
    );
  }

  throw lastError || new GeminiApiError('Falha ao consultar a Gemini Vision API.', 'UNKNOWN');
}
