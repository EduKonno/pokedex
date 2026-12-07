import { GeminiScanResult } from '../types/pokemon';

const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash'];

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

const PROMPT = `Você é o sistema de visão computacional de uma Pokédex oficial.
Analise a imagem enviada e identifique qual Pokémon aparece nela (pode ser uma carta TCG, pelúcia, boneco/action figure, desenho, tela de celular/TV/jogo, pôster ou ilustração).
Responda EXCLUSIVAMENTE em JSON válido com esta estrutura exata:
{
  "identified": true ou false,
  "pokemonName": "Nome oficial do Pokémon (ex: Pikachu, Charizard, Mr. Mime)",
  "englishSlug": "slug em inglês compatível com a PokéAPI (tudo minúsculo com hífen, ex: pikachu, mr-mime, ho-oh, nidoran-m, charizard)",
  "pokedexNumber": número inteiro da Pokédex Nacional ou null,
  "confidence": "alta" | "media" | "baixa",
  "visualNote": "frase curta em português (até 70 caracteres) descrevendo como ele aparece na foto, ex: 'Carta ilustrada do Pikachu' ou 'Pelúcia do Eevee'",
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

  let lastError: GeminiApiError | null = null;

  for (const model of GEMINI_MODELS) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(cleanKey)}`;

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

    if (res.status === 404) {
      lastError = new GeminiApiError(`Modelo ${model} indisponível.`, 'UNKNOWN');
      continue;
    }

    if (res.status === 400 || res.status === 401 || res.status === 403) {
      const errBody = await res.json().catch(() => null);
      const msg = errBody?.error?.message || 'Chave da Gemini API inválida ou sem permissão.';
      throw new GeminiApiError(msg, 'INVALID_KEY');
    }

    if (res.status === 429) {
      throw new GeminiApiError(
        'Limite gratuito da Gemini API atingido no momento. Aguarde alguns segundos ou use a busca manual.',
        'RATE_LIMIT'
      );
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
      throw new GeminiApiError('A IA não retornou uma resposta legível.', 'PARSE');
    }

    try {
      const cleaned = rawText
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```$/i, '')
        .trim();
      const parsed = JSON.parse(cleaned) as Partial<GeminiScanResult>;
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
      throw new GeminiApiError('Não foi possível interpretar a resposta do scanner.', 'PARSE');
    }
  }

  throw lastError || new GeminiApiError('Falha ao consultar a Gemini Vision API.', 'UNKNOWN');
}
