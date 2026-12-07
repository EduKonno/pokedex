import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  History,
  KeyRound,
  Search,
  Settings,
} from 'lucide-react';
import { CameraScanner, CameraScannerHandle } from './components/CameraScanner';
import { InfoTab, PokemonInfoView } from './components/PokemonInfoView';
import { HistoryView } from './components/HistoryView';
import { SearchOverlay } from './components/SearchOverlay';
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

type ScreenMode = 'camera' | 'scanning' | 'scan-fallback' | 'info' | 'history' | 'search';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const INFO_TABS: InfoTab[] = ['about', 'stats', 'evolution'];

export default function App() {
  const cameraRef = useRef<CameraScannerHandle | null>(null);

  const [mode, setMode] = useState<ScreenMode>('camera');
  const [infoTab, setInfoTab] = useState<InfoTab>('about');
  const [settings, setSettings] = useState<PokedexSettings>(() => loadSettings());
  const [history, setHistory] = useState<ScanHistoryEntry[]>(() => loadHistory());
  const [pokemonIndex, setPokemonIndex] = useState<PokemonIndexItem[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [currentPokemon, setCurrentPokemon] = useState<PokemonDetails | null>(null);
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);
  const [capturedSource, setCapturedSource] = useState<'camera' | 'gallery' | 'manual'>('manual');
  const [visualNote, setVisualNote] = useState<string | null>(null);
  const [customDescriptionPt, setCustomDescriptionPt] = useState<string | null>(null);

  const [scanStatusText, setScanStatusText] = useState('ANALISANDO ESPÉCIE...');
  const [fallbackNotice, setFallbackNotice] = useState<{
    message: string;
    isError: boolean;
    needsKey: boolean;
  } | null>(null);
  const [fallbackSearch, setFallbackSearch] = useState('');

  const [isSpeaking, setIsSpeaking] = useState(false);
  const [orbFlash, setOrbFlash] = useState<'idle' | 'success' | 'error'>('idle');
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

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
    return () => stopPokedexSpeech();
  }, []);

  const flashOrb = (state: 'success' | 'error') => {
    setOrbFlash(state);
    setTimeout(() => setOrbFlash('idle'), 1400);
  };

  const announcePokemon = useCallback(
    (pokemon: PokemonDetails, descriptionPt: string | null) => {
      const typesPt = pokemon.types.join(' e ');
      const desc = descriptionPt || pokemon.description;
      const speechText = `${pokemon.name}. ${pokemon.genus}. ${desc}`;
      if (!speechText.trim()) return;
      void typesPt;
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
      setScanStatusText(`CONSULTANDO POKÉAPI...`);
      setMode('scanning');

      try {
        const details = await fetchPokemonDetails(query);
        const photoToUse = opts?.photo !== undefined ? opts.photo : null;
        const sourceToUse = opts?.source ?? 'manual';
        const noteToUse = opts?.visualNote ?? null;
        const descToUse = opts?.descriptionPt ?? null;

        setCurrentPokemon(details);
        setCapturedPhoto(photoToUse);
        setCapturedSource(sourceToUse);
        setVisualNote(noteToUse);
        setCustomDescriptionPt(descToUse);
        setInfoTab('about');
        setMode('info');
        flashOrb('success');
        playScanMatchSfx(settings.playSfx);

        if (opts?.recordHistory !== false) {
          void registerHistoryEntry(details, photoToUse, sourceToUse, noteToUse, descToUse);
        }

        if (settings.autoSpeak) {
          playPokemonCry(details.cryUrl).then(() => {
            announcePokemon(details, descToUse);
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
    [announcePokemon, registerHistoryEntry, settings.autoSpeak, settings.playSfx]
  );

  const handleCaptureImage = useCallback(
    async (dataUrl: string, source: 'camera' | 'gallery') => {
      stopPokedexSpeech();
      setIsSpeaking(false);
      playShutterSfx(settings.playSfx);

      setCapturedPhoto(dataUrl);
      setCapturedSource(source);
      setFallbackNotice(null);
      setFallbackSearch('');

      if (!settings.apiKey.trim()) {
        setFallbackNotice({
          message:
            'Foto capturada! Configure sua chave gratuita da Gemini API (Google AI Studio) para identificar automaticamente, ou digite o Pokémon abaixo.',
          isError: false,
          needsKey: true,
        });
        setMode('scan-fallback');
        return;
      }

      setScanStatusText('IDENTIFICANDO VIA GEMINI VISION...');
      setMode('scanning');

      try {
        const result = await identifyPokemonWithGemini(dataUrl, settings.apiKey);

        if (!result.identified) {
          playErrorSfx(settings.playSfx);
          flashOrb('error');
          setFallbackNotice({
            message:
              result.visualNote ||
              'Nenhum Pokémon reconhecível foi detectado nesta foto. Tente aproximar ou busque manualmente abaixo.',
            isError: false,
            needsKey: false,
          });
          setMode('scan-fallback');
          return;
        }

        const lookupQuery = result.englishSlug || result.pokedexNumber || result.pokemonName;
        await openPokemonByQuery(lookupQuery, {
          photo: dataUrl,
          source,
          visualNote: result.visualNote || `Confiança ${result.confidence}`,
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
    [openPokemonByQuery, settings.apiKey, settings.playSfx]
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
          announcePokemon(currentPokemon, customDescriptionPt);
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
      } else if (dir === 'up') {
        const prevId = currentPokemon.id > 1 ? currentPokemon.id - 1 : 1025;
        void openPokemonByQuery(prevId, { recordHistory: false });
      } else if (dir === 'down') {
        const nextId = currentPokemon.id < 1025 ? currentPokemon.id + 1 : 1;
        void openPokemonByQuery(nextId, { recordHistory: false });
      }
      return;
    }

    if (dir === 'left') setMode('camera');
    if (dir === 'right') setMode('search');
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
    lcdSub = isSpeaking ? 'VOZ POKÉDEX ATIVA...' : `D-PAD: ABAS / ±1 DEX`;
  } else if (mode === 'history') {
    lcdTitle = `DEX: ${new Set(history.map((h) => h.pokemonId)).size} ESPÉCIES`;
    lcdSub = `${history.length} REGISTROS SALVOS`;
  } else if (mode === 'search') {
    lcdTitle = 'BUSCA POKÉAPI';
    lcdSub = '1025 POKÉMON INDEXADOS';
  } else if (mode === 'scan-fallback') {
    lcdTitle = 'AÇÃO NECESSÁRIA';
    lcdSub = 'BUSQUE OU CONFIGURE IA';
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
                setMode((m) => (m === 'history' ? 'camera' : 'history'));
              }}
              title="Histórico de Pokémon escaneados"
            >
              <History size={16} />
              {history.length > 0 && <span className="badge-count">{history.length}</span>}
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
                  onCapture={handleCaptureImage}
                  onOpenSearch={() => {
                    playClickSfx(settings.playSfx);
                    setMode('search');
                  }}
                  onQuickPick={(slug) => void openPokemonByQuery(slug, { source: 'manual' })}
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
                        <span>{fallbackNotice.message}</span>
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
                    <div className="section-heading">Identificar manualmente na PokéAPI</div>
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
                          visualNote: capturedPhoto ? 'Identificado manualmente a partir da foto' : null,
                        });
                      }}
                    >
                      <Search size={15} color="#94a3b8" />
                      <input
                        type="text"
                        className="search-input"
                        placeholder="Digite o nome ou nº (ex: Pikachu)..."
                        value={fallbackSearch}
                        onChange={(e) => setFallbackSearch(e.target.value)}
                      />
                      {fallbackSearch.trim() && (
                        <button
                          type="submit"
                          className="btn-primary"
                          style={{ padding: '5px 10px', fontSize: 11.5 }}
                        >
                          Buscar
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
                                  ? 'Identificado manualmente a partir da foto'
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
                  capturedPhoto={capturedPhoto}
                  visualNote={visualNote}
                  customDescriptionPt={customDescriptionPt}
                  isSpeaking={isSpeaking}
                  onSpeak={() => announcePokemon(currentPokemon, customDescriptionPt)}
                  onStopSpeak={() => {
                    stopPokedexSpeech();
                    setIsSpeaking(false);
                  }}
                  onPlayCry={() => void playPokemonCry(currentPokemon.cryUrl)}
                  onSelectEvolution={(slug) =>
                    void openPokemonByQuery(slug, {
                      photo: null,
                      source: 'manual',
                      recordHistory: true,
                    })
                  }
                />
              )}

              {mode === 'history' && (
                <HistoryView
                  entries={history}
                  onSelect={(entry) =>
                    void openPokemonByQuery(entry.slug, {
                      photo: entry.photoThumb,
                      source: entry.source,
                      visualNote: entry.visualNote,
                      descriptionPt: entry.descriptionPt,
                      recordHistory: false,
                    })
                  }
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
                  onOpenCamera={() => setMode('camera')}
                />
              )}

              {mode === 'search' && (
                <SearchOverlay
                  pokemonIndex={pokemonIndex}
                  onSelectPokemon={(q) =>
                    void openPokemonByQuery(q, {
                      photo: null,
                      source: 'manual',
                      recordHistory: true,
                    })
                  }
                />
              )}
            </div>

            <div className="bezel-footer">
              <span className="bezel-power-dot" aria-hidden="true" />
              <span className="bezel-hint">
                {mode === 'camera'
                  ? 'APONTE PARA UM POKÉMON'
                  : mode === 'info'
                    ? 'KANTO DEX • POKEAPI'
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
                  setMode('search');
                }}
              >
                <Search size={11} />
                Buscar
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
              title="Pokémon anterior / Histórico"
            >
              <ChevronUp size={15} />
            </button>
            <button
              type="button"
              className="dpad-btn dpad-down"
              onClick={() => handleDpad('down')}
              aria-label="Próximo"
              title="Próximo Pokémon"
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
              title="Próxima aba / Busca"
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
