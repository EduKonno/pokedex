import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  KeyRound,
  Lock,
  Search,
  Settings,
} from 'lucide-react';
import { CameraScanner, CameraScannerHandle } from './components/CameraScanner';
import { InfoTab, PokemonInfoView } from './components/PokemonInfoView';
import { HistoryView } from './components/HistoryView';
import { SettingsModal } from './components/SettingsModal';
import {
  PokedexSettings,
  PokemonDetails,
  PokemonIndexItem,
  ScanHistoryEntry,
} from './types/pokemon';
import { fetchPokemonDetails, fetchPokemonIndex } from './services/pokeapi';
import {
  GeminiApiError,
  identifyPokemonWithGemini,
  resizeImageDataUrl,
} from './services/geminiVision';
import {
  playClickSfx,
  playErrorSfx,
  playPokemonCry,
  playScanMatchSfx,
  playShutterSfx,
  speakPokedexEntry,
  stopPokedexSpeech,
} from './services/pokedexAudio';
import { loadHistory, loadSettings, saveHistory, saveSettings } from './services/storage';

type ScreenMode = 'camera' | 'scanning' | 'scan-fallback' | 'info' | 'history';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const INFO_TABS: InfoTab[] = ['about', 'stats', 'evolution'];

export default function App() {
  const cameraRef = useRef<CameraScannerHandle | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [mode, setMode] = useState<ScreenMode>('camera');
  const [infoTab, setInfoTab] = useState<InfoTab>('about');
  const [settings, setSettings] = useState<PokedexSettings>(() => loadSettings());
  const [history, setHistory] = useState<ScanHistoryEntry[]>(() => loadHistory());
  const [pokemonIndex, setPokemonIndex] = useState<PokemonIndexItem[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [currentPokemon, setCurrentPokemon] = useState<PokemonDetails | null>(null);
  const [isNewDiscovery, setIsNewDiscovery] = useState(false);
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);
  const [capturedSource, setCapturedSource] = useState<'camera' | 'gallery' | 'manual'>('camera');
  const [visualNote, setVisualNote] = useState<string | null>(null);
  const [customDescriptionPt, setCustomDescriptionPt] = useState<string | null>(null);

  const [scanStatusText, setScanStatusText] = useState('ANALISANDO ESPÉCIE...');
  const [fallbackNotice, setFallbackNotice] = useState<{
    title?: string;
    message: string;
    isError: boolean;
    needsKey: boolean;
    lcdLabel?: string;
  } | null>(null);
  const [fallbackSearch, setFallbackSearch] = useState('');
  const [lockedToast, setLockedToast] = useState<string | null>(null);

  const [isSpeaking, setIsSpeaking] = useState(false);
  const [orbFlash, setOrbFlash] = useState<'idle' | 'success' | 'error'>('idle');
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  // Set of all discovered Pokémon IDs (only species the user has scanned)
  const discoveredIds = useMemo(
    () => new Set(history.map((entry) => entry.pokemonId)),
    [history]
  );

  // Sorted list of latest scan entry per unique discovered species (for D-Pad browsing)
  const discoveredList = useMemo(() => {
    const map = new Map<number, ScanHistoryEntry>();
    for (const entry of history) {
      if (!map.has(entry.pokemonId)) {
        map.set(entry.pokemonId, entry);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.pokemonId - b.pokemonId);
  }, [history]);

  useEffect(() => {
    fetchPokemonIndex()
      .then(setPokemonIndex)
      .catch(() => {});
  }, []);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  useEffect(() => {
    return () => {
      stopPokedexSpeech();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showLockedToast = useCallback(
    (dexId: number) => {
      playErrorSfx(settings.playSfx);
      const formattedId = `#${String(dexId).padStart(4, '0')}`;
      setLockedToast(`${formattedId} ainda não escaneado! Aponte a câmera para desbloquear.`);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => setLockedToast(null), 3400);
    },
    [settings.playSfx]
  );

  const flashOrb = (state: 'success' | 'error') => {
    setOrbFlash(state);
    setTimeout(() => setOrbFlash('idle'), 1400);
  };

  const announcePokemon = useCallback(
    (pokemon: PokemonDetails, descriptionPt: string | null, isNew: boolean) => {
      const desc = descriptionPt || pokemon.description;
      const prefix = isNew ? 'Novo registro na Pokédex! ' : '';
      const speechText = `${prefix}${pokemon.name}. ${pokemon.genus}. ${desc}`;
      if (!speechText.trim()) return;
      speakPokedexEntry(
        speechText,
        () => setIsSpeaking(true),
        () => setIsSpeaking(false)
      );
    },
    []
  );

  const registerHistoryEntry = useCallback(
    async (
      pokemon: PokemonDetails,
      photoDataUrl: string | null,
      source: 'camera' | 'gallery' | 'manual',
      note: string | null,
      descPt: string | null
    ) => {
      let thumb: string | null = null;
      if (photoDataUrl) {
        try {
          thumb = await resizeImageDataUrl(photoDataUrl, 160, 0.72);
        } catch {
          thumb = null;
        }
      }

      const newEntry: ScanHistoryEntry = {
        uid: `${Date.now()}-${pokemon.id}`,
        pokemonId: pokemon.id,
        slug: pokemon.slug,
        name: pokemon.name,
        types: pokemon.types,
        artwork: pokemon.artwork,
        photoThumb: thumb,
        visualNote: note,
        descriptionPt: descPt,
        scannedAt: Date.now(),
        source,
      };

      setHistory((prev) => {
        const next = [newEntry, ...prev];
        saveHistory(next);
        return next;
      });
    },
    []
  );

  const openPokemonByQuery = useCallback(
    async (
      query: string | number,
      opts?: {
        photo?: string | null;
        source?: 'camera' | 'gallery' | 'manual';
        visualNote?: string | null;
        descriptionPt?: string | null;
        recordHistory?: boolean;
      }
    ) => {
      stopPokedexSpeech();
      setIsSpeaking(false);
      setLockedToast(null);
      setScanStatusText(`CONSULTANDO POKÉAPI...`);
      setMode('scanning');

      try {
        const details = await fetchPokemonDetails(query);
        const photoToUse = opts?.photo !== undefined ? opts.photo : null;
        const sourceToUse = opts?.source ?? 'camera';
        const noteToUse = opts?.visualNote ?? null;
        const descToUse = opts?.descriptionPt ?? null;
        const shouldRecord = opts?.recordHistory !== false;
        const newlyDiscovered = shouldRecord && !discoveredIds.has(details.id);

        setCurrentPokemon(details);
        setIsNewDiscovery(newlyDiscovered);
        setCapturedPhoto(photoToUse);
        setCapturedSource(sourceToUse);
        setVisualNote(noteToUse);
        setCustomDescriptionPt(descToUse);
        setInfoTab('about');
        setMode('info');
        flashOrb('success');
        playScanMatchSfx(settings.playSfx);

        if (shouldRecord) {
          void registerHistoryEntry(details, photoToUse, sourceToUse, noteToUse, descToUse);
        }

        if (settings.autoSpeak) {
          playPokemonCry(details.cryUrl).then(() => {
            announcePokemon(details, descToUse, newlyDiscovered);
          });
        }
      } catch (err: any) {
        playErrorSfx(settings.playSfx);
        flashOrb('error');
        setFallbackNotice({
          message: err?.message || 'Não foi possível carregar este Pokémon na PokéAPI.',
          isError: true,
          needsKey: false,
        });
        setMode('scan-fallback');
      }
    },
    [announcePokemon, discoveredIds, registerHistoryEntry, settings.autoSpeak, settings.playSfx]
  );

  const openDiscoveredEntry = useCallback(
    (entry: ScanHistoryEntry) => {
      void openPokemonByQuery(entry.slug, {
        photo: entry.photoThumb,
        source: entry.source,
        visualNote: entry.visualNote,
        descriptionPt: entry.descriptionPt,
        recordHistory: false,
      });
    },
    [openPokemonByQuery]
  );

  const handleCaptureImage = useCallback(
    async (dataUrl: string, source: 'camera' | 'gallery') => {
      stopPokedexSpeech();
      setIsSpeaking(false);
      setLockedToast(null);
      playShutterSfx(settings.playSfx);

      setCapturedPhoto(dataUrl);
      setCapturedSource(source);
      setFallbackNotice(null);
      setFallbackSearch('');

      if (!settings.apiKey.trim()) {
        setFallbackNotice({
          message:
            'Foto capturada! Configure sua chave gratuita da Gemini API (Google AI Studio) para identificar automaticamente, ou informe qual Pokémon você fotografou abaixo.',
          isError: false,
          needsKey: true,
        });
        setMode('scan-fallback');
        return;
      }

      setScanStatusText('IDENTIFICANDO VIA GEMINI VISION...');
      setMode('scanning');

      try {
        const result = await identifyPokemonWithGemini(
          dataUrl,
          settings.apiKey,
          settings.animalTolerance
        );

        if (!result.identified) {
          playErrorSfx(settings.playSfx);
          flashOrb('error');

          if (result.rejectionType === 'not_pokemon_animal') {
            const detail = result.visualNote
              ? `Detectado: ${result.visualNote}. Aponte para um Pokémon!`
              : 'Aponte a câmera para um Pokémon para registrar.';
            setFallbackNotice({
              title: 'Isso não é um Pokémon.',
              message: detail,
              isError: false,
              needsKey: false,
              lcdLabel: 'NÃO É POKÉMON',
            });
            if (settings.autoSpeak) {
              speakPokedexEntry(
                'Isso não é um Pokémon.',
                () => setIsSpeaking(true),
                () => setIsSpeaking(false)
              );
            }
          } else {
            setFallbackNotice({
              title: 'Nenhum Pokémon encontrado.',
              message: 'Não há nenhum Pokémon ou criatura visível nesta foto. Tente aproximar e fotografar novamente.',
              isError: false,
              needsKey: false,
              lcdLabel: 'NENHUM POKÉMON',
            });
            if (settings.autoSpeak) {
              speakPokedexEntry(
                'Nenhum Pokémon encontrado.',
                () => setIsSpeaking(true),
                () => setIsSpeaking(false)
              );
            }
          }

          setMode('scan-fallback');
          return;
        }

        const lookupQuery = result.englishSlug || result.pokedexNumber || result.pokemonName;
        const noteText = result.isRealAnimalMatch
          ? `Semelhança com animal real${
              result.similarityPercent !== null ? ` (${result.similarityPercent}%)` : ''
            }${result.visualNote ? ` — ${result.visualNote}` : ''}`
          : result.visualNote || `Confiança ${result.confidence}`;

        await openPokemonByQuery(lookupQuery, {
          photo: dataUrl,
          source,
          visualNote: noteText,
          descriptionPt: result.descriptionPt || null,
          recordHistory: true,
        });
      } catch (err: any) {
        playErrorSfx(settings.playSfx);
        flashOrb('error');
        const isGeminiErr = err instanceof GeminiApiError;
        setFallbackNotice({
          message: err?.message || 'Erro ao analisar a imagem com Gemini Vision.',
          isError: true,
          needsKey: isGeminiErr && (err.code === 'MISSING_KEY' || err.code === 'INVALID_KEY'),
        });
        setMode('scan-fallback');
      }
    },
    [openPokemonByQuery, settings.animalTolerance, settings.apiKey, settings.autoSpeak, settings.playSfx]
  );

  const handleSaveSettings = (next: PokedexSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null);
    }
  };

  const handlePrimaryShutter = () => {
    if (mode === 'camera') {
      cameraRef.current?.captureFrame();
    } else {
      playClickSfx(settings.playSfx);
      stopPokedexSpeech();
      setIsSpeaking(false);
      setLockedToast(null);
      setMode('camera');
    }
  };

  const handleDpad = (dir: 'up' | 'down' | 'left' | 'right' | 'center') => {
    playClickSfx(settings.playSfx);

    if (dir === 'center') {
      if (mode === 'camera') {
        cameraRef.current?.captureFrame();
      } else if (mode === 'info' && currentPokemon) {
        if (isSpeaking) {
          stopPokedexSpeech();
          setIsSpeaking(false);
        } else {
          announcePokemon(currentPokemon, customDescriptionPt, false);
        }
      }
      return;
    }

    if (mode === 'info' && currentPokemon) {
      if (dir === 'left' || dir === 'right') {
        const idx = INFO_TABS.indexOf(infoTab);
        const nextIdx =
          dir === 'right'
            ? (idx + 1) % INFO_TABS.length
            : (idx - 1 + INFO_TABS.length) % INFO_TABS.length;
        setInfoTab(INFO_TABS[nextIdx]);
      } else if ((dir === 'up' || dir === 'down') && discoveredList.length > 1) {
        // Only navigate among discovered Pokémon (never spoil unscanned ones!)
        const currentIdx = discoveredList.findIndex((e) => e.pokemonId === currentPokemon.id);
        const safeIdx = currentIdx >= 0 ? currentIdx : 0;
        const nextIdx =
          dir === 'down'
            ? (safeIdx + 1) % discoveredList.length
            : (safeIdx - 1 + discoveredList.length) % discoveredList.length;
        openDiscoveredEntry(discoveredList[nextIdx]);
      }
      return;
    }

    if (dir === 'left') setMode('camera');
    if (dir === 'right') setMode('history');
    if (dir === 'up') setMode('history');
    if (dir === 'down' && currentPokemon) setMode('info');
  };

  // Status text for the iconic retro green LCD strip
  let lcdTitle = 'CÂMERA PRONTA';
  let lcdSub = settings.apiKey ? 'GEMINI VISION ATIVO' : 'TOQUE ⚙ PARA IA';
  if (mode === 'scanning') {
    lcdTitle = 'ESCANEANDO...';
    lcdSub = scanStatusText;
  } else if (mode === 'info' && currentPokemon) {
    lcdTitle = `#${String(currentPokemon.id).padStart(4, '0')} ${currentPokemon.name}`;
    lcdSub = isSpeaking
      ? 'VOZ POKÉDEX ATIVA...'
      : isNewDiscovery
        ? '★ NOVO REGISTRO!'
        : `DEX: ${discoveredIds.size} DESCOBERTOS`;
  } else if (mode === 'history') {
    lcdTitle = `DEX: ${discoveredIds.size} / 1025`;
    lcdSub = `${history.length} ESCANEAMENTOS`;
  } else if (mode === 'scan-fallback') {
    lcdTitle = fallbackNotice?.lcdLabel || 'AÇÃO NECESSÁRIA';
    lcdSub = fallbackNotice?.lcdLabel ? 'TENTE OUTRA FOTO' : 'IDENTIFIQUE OU CONFIGURE IA';
  }

  const orbClass = [
    'camera-orb',
    mode === 'scanning' ? 'scanning' : '',
    isSpeaking ? 'speaking' : '',
    orbFlash === 'success' ? 'success' : '',
    orbFlash === 'error' ? 'error' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const ledActive = mode === 'scanning' || isSpeaking;

  const fallbackMatches = fallbackSearch.trim()
    ? pokemonIndex
        .filter(
          (p) =>
            p.name.toLowerCase().includes(fallbackSearch.trim().toLowerCase()) ||
            String(p.id) === fallbackSearch.trim()
        )
        .slice(0, 6)
    : [];

  return (
    <div className="pokedex-stage">
      <main className="pokedex-shell" aria-label="Pokédex Scanner">
        {/* TOP VISOR HEADER */}
        <header className="pokedex-header">
          <div className="header-left">
            <button
              type="button"
              className={orbClass}
              title="Abrir câmera scanner"
              aria-label="Abrir câmera scanner"
              onClick={() => {
                playClickSfx(settings.playSfx);
                stopPokedexSpeech();
                setIsSpeaking(false);
                setLockedToast(null);
                setMode('camera');
              }}
            />
            <div className="led-cluster">
              <div className="led-row" aria-hidden="true">
                <span className={`led led-red ${ledActive ? 'blink-1' : ''}`} />
                <span className={`led led-yellow ${ledActive ? 'blink-2' : ''}`} />
                <span className={`led led-green ${ledActive ? 'blink-3' : ''}`} />
              </div>
              <span className="brand-label">POKÉDEX OS v2</span>
            </div>
          </div>

          <div className="header-actions">
            {installPrompt && (
              <button
                type="button"
                className="hw-icon-btn install-btn"
                onClick={handleInstallPwa}
                title="Instalar App Pokédex"
              >
                <Download size={15} />
              </button>
            )}
            <button
              type="button"
              className={`hw-icon-btn ${mode === 'history' ? 'active' : ''}`}
              onClick={() => {
                playClickSfx(settings.playSfx);
                setLockedToast(null);
                setMode((m) => (m === 'history' ? 'camera' : 'history'));
              }}
              title="Minha Pokédex (espécies descobertas)"
            >
              <BookOpen size={16} />
              {discoveredIds.size > 0 && <span className="badge-count">{discoveredIds.size}</span>}
            </button>
            <button
              type="button"
              className={`hw-icon-btn ${settingsOpen ? 'active' : ''}`}
              onClick={() => {
                playClickSfx(settings.playSfx);
                setSettingsOpen(true);
              }}
              title="Configurações e chave Gemini API"
            >
              <Settings size={16} />
            </button>
          </div>
        </header>

        {/* CLASSIC RECESSED SCREEN BEZEL */}
        <section className="screen-frame-wrap">
          <div className="screen-bezel">
            <div className="bezel-top-dots" aria-hidden="true">
              <span className="bezel-dot" />
              <span className="bezel-dot" />
            </div>

            <div className="screen-viewport">
              {mode === 'camera' && (
                <CameraScanner
                  ref={cameraRef}
                  hasApiKey={Boolean(settings.apiKey.trim())}
                  discoveredCount={discoveredIds.size}
                  onCapture={handleCaptureImage}
                  onOpenPokedex={() => {
                    playClickSfx(settings.playSfx);
                    setMode('history');
                  }}
                />
              )}

              {mode === 'scanning' && (
                <div className="scanning-screen">
                  {capturedPhoto && (
                    <img src={capturedPhoto} alt="Foto capturada" className="scanning-photo" />
                  )}
                  <div className="laser-beam" />
                  <div className="scanning-badge">
                    <div className="scanning-title">ESCANEANDO</div>
                    <div className="scanning-sub">{scanStatusText}</div>
                  </div>
                </div>
              )}

              {mode === 'scan-fallback' && (
                <div className="scan-notice-screen">
                  {capturedPhoto && (
                    <div className="captured-preview-row">
                      <img src={capturedPhoto} alt="Captura" className="captured-preview-img" />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            fontFamily: 'var(--font-display)',
                            fontWeight: 700,
                            fontSize: 14,
                            marginBottom: 4,
                          }}
                        >
                          Foto capturada
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {settings.apiKey.trim() && (
                            <button
                              type="button"
                              className="btn-primary"
                              style={{ padding: '5px 10px', fontSize: 11.5 }}
                              onClick={() =>
                                handleCaptureImage(
                                  capturedPhoto,
                                  capturedSource === 'gallery' ? 'gallery' : 'camera'
                                )
                              }
                            >
                              Tentar IA novamente
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '5px 10px', fontSize: 11.5 }}
                            onClick={() => setMode('camera')}
                          >
                            Nova foto
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {fallbackNotice && (
                    <div className={`notice-box ${fallbackNotice.isError ? 'error' : ''}`}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                        <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                        <div>
                          {fallbackNotice.title && (
                            <div
                              style={{
                                fontFamily: 'var(--font-display)',
                                fontWeight: 700,
                                fontSize: 14,
                                marginBottom: 3,
                              }}
                            >
                              {fallbackNotice.title}
                            </div>
                          )}
                          <span>{fallbackNotice.message}</span>
                        </div>
                      </div>
                      {fallbackNotice.needsKey && (
                        <button
                          type="button"
                          className="btn-primary"
                          style={{ marginTop: 10, width: '100%', justifyContent: 'center' }}
                          onClick={() => setSettingsOpen(true)}
                        >
                          <KeyRound size={14} />
                          Inserir chave gratuita do Gemini
                        </button>
                      )}
                    </div>
                  )}

                  <div>
                    <div className="section-heading">Registrar manualmente a partir da foto</div>
                    <form
                      className="search-input-wrap"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!fallbackSearch.trim()) return;
                        const target =
                          fallbackMatches.length > 0
                            ? fallbackMatches[0].slug
                            : fallbackSearch.trim();
                        void openPokemonByQuery(target, {
                          photo: capturedPhoto,
                          source: capturedSource,
                          visualNote: capturedPhoto ? 'Registrado a partir da sua foto' : null,
                        });
                      }}
                    >
                      <Search size={15} color="#94a3b8" />
                      <input
                        type="text"
                        className="search-input"
                        placeholder="Qual Pokémon está na foto? (ex: Pikachu)"
                        value={fallbackSearch}
                        onChange={(e) => setFallbackSearch(e.target.value)}
                      />
                      {fallbackSearch.trim() && (
                        <button
                          type="submit"
                          className="btn-primary"
                          style={{ padding: '5px 10px', fontSize: 11.5 }}
                        >
                          Registrar
                        </button>
                      )}
                    </form>

                    {fallbackMatches.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                        {fallbackMatches.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            className="search-result-row"
                            onClick={() =>
                              void openPokemonByQuery(m.slug, {
                                photo: capturedPhoto,
                                source: capturedSource,
                                visualNote: capturedPhoto
                                  ? 'Registrado a partir da sua foto'
                                  : null,
                              })
                            }
                          >
                            <span>
                              #{String(m.id).padStart(4, '0')} {m.name}
                            </span>
                            <ChevronRight size={15} color="#38bdf8" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {mode === 'info' && currentPokemon && (
                <PokemonInfoView
                  pokemon={currentPokemon}
                  activeTab={infoTab}
                  onTabChange={(tab) => {
                    playClickSfx(settings.playSfx);
                    setInfoTab(tab);
                  }}
                  discoveredIds={discoveredIds}
                  isNewDiscovery={isNewDiscovery}
                  capturedPhoto={capturedPhoto}
                  visualNote={visualNote}
                  customDescriptionPt={customDescriptionPt}
                  isSpeaking={isSpeaking}
                  onSpeak={() => announcePokemon(currentPokemon, customDescriptionPt, false)}
                  onStopSpeak={() => {
                    stopPokedexSpeech();
                    setIsSpeaking(false);
                  }}
                  onPlayCry={() => void playPokemonCry(currentPokemon.cryUrl)}
                  onSelectEvolution={(slug) => {
                    const match = discoveredList.find((e) => e.slug === slug);
                    if (match) {
                      openDiscoveredEntry(match);
                    }
                  }}
                  onSelectLockedEvolution={showLockedToast}
                />
              )}

              {mode === 'history' && (
                <HistoryView
                  entries={history}
                  onSelect={openDiscoveredEntry}
                  onLockedClick={showLockedToast}
                  onDelete={(uid) => {
                    setHistory((prev) => {
                      const next = prev.filter((item) => item.uid !== uid);
                      saveHistory(next);
                      return next;
                    });
                  }}
                  onClearAll={() => {
                    setHistory([]);
                    saveHistory([]);
                  }}
                  onOpenCamera={() => {
                    setLockedToast(null);
                    setMode('camera');
                  }}
                />
              )}

              {lockedToast && (
                <div className="locked-toast" role="status">
                  <Lock size={14} style={{ flexShrink: 0, color: '#facc15' }} />
                  <span style={{ flex: 1 }}>{lockedToast}</span>
                  <button
                    type="button"
                    className="toast-scan-btn"
                    onClick={() => {
                      setLockedToast(null);
                      stopPokedexSpeech();
                      setIsSpeaking(false);
                      setMode('camera');
                    }}
                  >
                    <Camera size={12} />
                    Câmera
                  </button>
                </div>
              )}
            </div>

            <div className="bezel-footer">
              <span className="bezel-power-dot" aria-hidden="true" />
              <span className="bezel-hint">
                {mode === 'camera'
                  ? 'APONTE PARA UM POKÉMON'
                  : mode === 'info'
                    ? 'KANTO DEX • DESCOBERTO'
                    : 'SISTEMA POKÉDEX'}
              </span>
              <div className="speaker-grille" aria-hidden="true">
                <span />
                <span />
                <span />
                <span />
              </div>
            </div>
          </div>
        </section>

        {/* TACTILE BOTTOM HARDWARE DECK */}
        <footer className="controls-deck">
          <button
            type="button"
            className={`shutter-hw-btn ${mode === 'camera' ? 'camera-active' : ''}`}
            onClick={handlePrimaryShutter}
            title={mode === 'camera' ? 'Tirar foto e escanear' : 'Voltar para a câmera'}
            aria-label={mode === 'camera' ? 'Tirar foto e escanear' : 'Voltar para a câmera'}
          >
            <Camera size={24} />
          </button>

          <div className="center-deck">
            <div className="pill-row">
              <button
                type="button"
                className="pill-btn pill-red"
                onClick={() => {
                  playClickSfx(settings.playSfx);
                  stopPokedexSpeech();
                  setIsSpeaking(false);
                  setLockedToast(null);
                  setMode('camera');
                }}
              >
                <Camera size={11} />
                Câmera
              </button>
              <button
                type="button"
                className="pill-btn pill-blue"
                onClick={() => {
                  playClickSfx(settings.playSfx);
                  setLockedToast(null);
                  setMode('history');
                }}
              >
                <BookOpen size={11} />
                Pokédex
              </button>
            </div>

            <div className="green-lcd" aria-live="polite">
              <div className="green-lcd-title">{lcdTitle}</div>
              <div className="green-lcd-sub">{lcdSub}</div>
            </div>
          </div>

          <div className="dpad" role="group" aria-label="Controles direcionais da Pokédex">
            <button
              type="button"
              className="dpad-btn dpad-up"
              onClick={() => handleDpad('up')}
              aria-label="Anterior"
              title="Pokémon descoberto anterior / Pokédex"
            >
              <ChevronUp size={15} />
            </button>
            <button
              type="button"
              className="dpad-btn dpad-down"
              onClick={() => handleDpad('down')}
              aria-label="Próximo"
              title="Próximo Pokémon descoberto"
            >
              <ChevronDown size={15} />
            </button>
            <button
              type="button"
              className="dpad-btn dpad-left"
              onClick={() => handleDpad('left')}
              aria-label="Aba anterior"
              title="Aba anterior / Câmera"
            >
              <ChevronLeft size={15} />
            </button>
            <button
              type="button"
              className="dpad-btn dpad-right"
              onClick={() => handleDpad('right')}
              aria-label="Próxima aba"
              title="Próxima aba / Pokédex"
            >
              <ChevronRight size={15} />
            </button>
            <button
              type="button"
              className="dpad-btn dpad-center"
              onClick={() => handleDpad('center')}
              aria-label="Ação central"
              title="Capturar / Voz da Pokédex"
            />
          </div>
        </footer>

        {settingsOpen && (
          <SettingsModal
            settings={settings}
            canInstallPwa={Boolean(installPrompt)}
            onInstallPwa={handleInstallPwa}
            onSave={handleSaveSettings}
            onClose={() => setSettingsOpen(false)}
          />
        )}
      </main>
    </div>
  );
}
