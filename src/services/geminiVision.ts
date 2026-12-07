import { GeminiScanResult } from '../types/pokemon';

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

const discoveredCache = new Map<string, string[]>();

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
  quality = 0.82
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

function scoreModel(id: string): number {
  const lower = id.toLowerCase();
  let score = 0;

  if (lower.includes('flash')) score += 1000;
  if (lower.includes('flash-lite')) score -= 40;
  if (lower.includes('latest')) score += 25;
  if (lower.includes('preview') || lower.includes('exp')) score -= 15;

  const verMatch = lower.match(/gemini-(\d+(?:\.\d+)?)/);
  if (verMatch) {
    score += parseFloat(verMatch[1]) * 100;
  }

  return score;
}

async function discoverAvailableModels(apiKey: string): Promise<string[]> {
  const cached = discoveredCache.get(apiKey);
  if (cached && cached.length > 0) {
    return cached;
  }

  let res: Response;
  try {
    res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
    );
  } catch {
    throw new GeminiApiError(
      'Sem conexão com a Gemini API. Verifique sua internet ou use a busca manual.',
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
  }
  return unique;
}

const PROMPT = `Você é o sistema de visão computacional de uma Pokédex oficial.
Analise a imagem enviada e identifique qual Pokémon aparece nela (pode ser uma carta TCG, pelúcia, boneco/action figure, desenho feito à mão, tela de celular/TV/jogo, pôster ou ilustração).
Responda EXCLUSIVAMENTE em JSON válido com esta estrutura exata:
{
  "identified": true ou false,
  "pokemonName": "Nome oficial do Pokémon (ex: Pikachu, Charizard, Mr. Mime)",
  "englishSlug": "slug em inglês compatível com a PokéAPI (tudo minúsculo com hífen, ex: pikachu, mr-mime, ho-oh, nidoran-m, charizard)",
  "pokedexNumber": número inteiro da Pokédex Nacional ou null,
  "confidence": "alta" | "media" | "baixa",
  "visualNote": "frase curta em português (até 70 caracteres) descrevendo como ele aparece na foto, ex: 'Desenho do Pikachu no papel' ou 'Carta ilustrada do Pikachu'",
  "descriptionPt": "descrição envolvente estilo Pokédex em português do Brasil (2 frases curtas, máximo 220 caracteres) sobre este Pokémon"
}
Regras:
- Se houver vários Pokémon na imagem, identifique o mais central ou em maior destaque.
- Se realmente não houver nenhum Pokémon reconhecível na foto, retorne "identified": false, "pokemonName": "", "englishSlug": "", "pokedexNumber": null, "confidence": "baixa", "visualNote": "Nenhum Pokémon identificado na imagem", "descriptionPt": "".
- Para formas regionais ou mega evoluções, use o slug base da PokéAPI (ex: "vulpix" ou "charizard") para garantir que seja encontrado na PokéAPI.`;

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

  const compressed = await resizeImageDataUrl(imageDataUrl, 840, 0.82);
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
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(cleanKey)}`;

    let res: Response;
    try {
      res = await fetch(endpoint, {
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
          generationConfig: {
            temperature: 0.2,
            responseMimeType: 'application/json',
          },
        }),
      });
    } catch {
      throw new GeminiApiError(
        'Sem conexão com a Gemini API. Verifique sua internet ou use a busca manual.',
        'NETWORK'
      );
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
        'Limite gratuito da Gemini API atingido no momento. Aguarde alguns segundos ou use a busca manual.',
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
    const rawText: string | undefined = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      lastError = new GeminiApiError('A IA não retornou uma resposta legível.', 'PARSE');
      continue;
    }

    try {
      const cleaned = rawText
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```$/i, '')
        .trim();
      const parsed = JSON.parse(cleaned) as Partial<GeminiScanResult>;

      // Promote working model to front of cache for instant future scans
      discoveredCache.set(cleanKey, [model, ...candidateModels.filter((m) => m !== model)]);

      return {
        identified: Boolean(parsed.identified && (parsed.englishSlug || parsed.pokemonName)),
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
      'Limite gratuito da Gemini API atingido no momento. Aguarde alguns segundos ou use a busca manual.',
      'RATE_LIMIT'
    );
  }

  throw lastError || new GeminiApiError('Falha ao consultar a Gemini Vision API.', 'UNKNOWN');
}
