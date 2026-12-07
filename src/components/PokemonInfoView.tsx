import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  Camera,
  Eye,
  Sparkles,
  Square,
  Volume2,
  Waves,
} from 'lucide-react';
import { EvolutionStage, PokemonDetails } from '../types/pokemon';
import { calculateDefenseProfile, TYPE_META } from '../data/typeChart';

export type InfoTab = 'about' | 'stats' | 'evolution';

interface PokemonInfoViewProps {
  pokemon: PokemonDetails;
  activeTab: InfoTab;
  onTabChange: (tab: InfoTab) => void;
  capturedPhoto: string | null;
  visualNote: string | null;
  customDescriptionPt: string | null;
  isSpeaking: boolean;
  onSpeak: () => void;
  onStopSpeak: () => void;
  onPlayCry: () => void;
  onSelectEvolution: (slug: string) => void;
}

function getStatColor(val: number): string {
  if (val >= 115) return '#22c55e';
  if (val >= 80) return '#38bdf8';
  if (val >= 55) return '#facc15';
  return '#f97316';
}

const EvolutionTree: React.FC<{
  stage: EvolutionStage;
  currentId: number;
  onSelect: (slug: string) => void;
}> = ({ stage, currentId, onSelect }) => {
  return (
    <div className="evo-branch">
      {stage.triggerText && (
        <div className="evo-arrow">
          <ArrowDown size={14} />
          <span>{stage.triggerText}</span>
        </div>
      )}

      <button
        type="button"
        className={`evo-card ${stage.id === currentId ? 'current' : ''}`}
        onClick={() => onSelect(stage.slug)}
      >
        <img src={stage.sprite} alt={stage.name} loading="lazy" />
        <span className="evo-card-name">{stage.name}</span>
        <span className="evo-card-id">#{String(stage.id).padStart(4, '0')}</span>
      </button>

      {stage.evolvesTo.length > 0 && (
        <div className="evo-children">
          {stage.evolvesTo.map((child) => (
            <EvolutionTree
              key={child.id}
              stage={child}
              currentId={currentId}
              onSelect={onSelect}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export const PokemonInfoView: React.FC<PokemonInfoViewProps> = ({
  pokemon,
  activeTab,
  onTabChange,
  capturedPhoto,
  visualNote,
  customDescriptionPt,
  isSpeaking,
  onSpeak,
  onStopSpeak,
  onPlayCry,
  onSelectEvolution,
}) => {
  const [showShiny, setShowShiny] = useState(false);
  const [showCapturedPhoto, setShowCapturedPhoto] = useState(false);

  const primaryColor = TYPE_META[pokemon.types[0]]?.color || '#38bdf8';
  const secondaryColor = TYPE_META[pokemon.types[1]]?.color || primaryColor;

  const defense = useMemo(() => calculateDefenseProfile(pokemon.types), [pokemon.types]);
  const statTotal = useMemo(
    () => pokemon.stats.reduce((sum, s) => sum + s.value, 0),
    [pokemon.stats]
  );

  const activeDescription = customDescriptionPt || pokemon.description;

  const currentImage =
    showCapturedPhoto && capturedPhoto
      ? capturedPhoto
      : showShiny
        ? pokemon.shinyArtwork
        : pokemon.artwork;

  return (
    <div className="info-screen">
      <div
        className="info-hero"
        style={{
          background: `radial-gradient(circle at 55% 32%, ${primaryColor}55 0%, ${secondaryColor}24 46%, #0c1322 100%)`,
        }}
      >
        <div className="info-top-row">
          <div>
            <div className="pokemon-dex-num">#{String(pokemon.id).padStart(4, '0')}</div>
            <h1 className="pokemon-title">{pokemon.name}</h1>
            <div className="pokemon-genus">{pokemon.genus}</div>
          </div>

          <div className="info-audio-btns">
            {pokemon.cryUrl && (
              <button
                type="button"
                className="audio-pill"
                onClick={onPlayCry}
                title="Ouvir som original do Pokémon"
              >
                <Waves size={14} />
                Cry
              </button>
            )}
            <button
              type="button"
              className={`audio-pill ${isSpeaking ? 'active' : ''}`}
              onClick={isSpeaking ? onStopSpeak : onSpeak}
              title={isSpeaking ? 'Parar voz da Pokédex' : 'Ouvir voz da Pokédex'}
            >
              {isSpeaking ? <Square size={13} /> : <Volume2 size={14} />}
              {isSpeaking ? 'Parar' : 'Voz'}
            </button>
          </div>
        </div>

        <div className="artwork-stage">
          <img
            src={currentImage}
            alt={pokemon.name}
            className={`artwork-img ${showCapturedPhoto && capturedPhoto ? 'photo-mode' : ''}`}
          />

          <div className="artwork-toggles">
            <button
              type="button"
              className={`mini-toggle ${showShiny && !showCapturedPhoto ? 'active' : ''}`}
              onClick={() => {
                setShowCapturedPhoto(false);
                setShowShiny((s) => !s);
              }}
              title="Alternar forma Shiny"
            >
              <Sparkles size={12} />
              Shiny
            </button>

            {capturedPhoto && (
              <button
                type="button"
                className={`mini-toggle ${showCapturedPhoto ? 'active' : ''}`}
                onClick={() => setShowCapturedPhoto((p) => !p)}
                title="Alternar entre sua foto e arte oficial"
              >
                <Camera size={12} />
                {showCapturedPhoto ? 'Arte' : 'Foto'}
              </button>
            )}
          </div>
        </div>

        <div className="type-row">
          {pokemon.types.map((t) => {
            const meta = TYPE_META[t];
            return (
              <span
                key={t}
                className="type-badge"
                style={{ backgroundColor: meta.color, color: meta.textColor }}
              >
                {meta.labelPt}
              </span>
            );
          })}
          {pokemon.isLegendary && <span className="rarity-badge">★ LENDÁRIO</span>}
          {pokemon.isMythical && <span className="rarity-badge">✦ MÍTICO</span>}
        </div>
      </div>

      <div className="info-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'about'}
          className={`info-tab-btn ${activeTab === 'about' ? 'active' : ''}`}
          onClick={() => onTabChange('about')}
        >
          SOBRE
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'stats'}
          className={`info-tab-btn ${activeTab === 'stats' ? 'active' : ''}`}
          onClick={() => onTabChange('stats')}
        >
          STATUS & TIPOS
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'evolution'}
          className={`info-tab-btn ${activeTab === 'evolution' ? 'active' : ''}`}
          onClick={() => onTabChange('evolution')}
        >
          EVOLUÇÃO
        </button>
      </div>

      <div className="info-body">
        {activeTab === 'about' && (
          <>
            {visualNote && (
              <div className="visual-note-banner">
                <Eye size={14} style={{ flexShrink: 0 }} />
                <span>Scanner: {visualNote}</span>
              </div>
            )}

            <div className="flavor-card">{activeDescription}</div>

            <div className="metrics-grid">
              <div className="metric-card">
                <div className="metric-label">Altura</div>
                <div className="metric-value">{pokemon.heightMeters} m</div>
              </div>
              <div className="metric-card">
                <div className="metric-label">Peso</div>
                <div className="metric-value">{pokemon.weightKg} kg</div>
              </div>
              <div className="metric-card">
                <div className="metric-label">Taxa Captura</div>
                <div className="metric-value">{pokemon.captureRate} / 255</div>
              </div>
              <div className="metric-card">
                <div className="metric-label">Habitat</div>
                <div className="metric-value">{pokemon.habitat || 'Desconhecido'}</div>
              </div>
            </div>

            <div>
              <h3 className="section-heading">Habilidades</h3>
              <div className="ability-list">
                {pokemon.abilities.map((ab) => (
                  <span key={ab.name} className="ability-chip">
                    {ab.name}
                    {ab.isHidden && <span className="hidden-tag">Oculta</span>}
                  </span>
                ))}
              </div>
            </div>
          </>
        )}

        {activeTab === 'stats' && (
          <>
            <div>
              <h3 className="section-heading">Atributos Base</h3>
              <div className="stat-list">
                {pokemon.stats.map((st) => {
                  const pct = Math.min(100, Math.round((st.value / 200) * 100));
                  return (
                    <div key={st.key} className="stat-row">
                      <span className="stat-name">{st.label}</span>
                      <span className="stat-val">{st.value}</span>
                      <div className="stat-track">
                        <div
                          className="stat-fill"
                          style={{ width: `${pct}%`, backgroundColor: getStatColor(st.value) }}
                        />
                      </div>
                    </div>
                  );
                })}
                <div className="stat-total-row">
                  <span>TOTAL BASE</span>
                  <span>{statTotal}</span>
                </div>
              </div>
            </div>

            <div className="matchup-group">
              <div>
                <h3 className="section-heading">Fraquezas (Dano Recebido)</h3>
                <div className="matchup-chips">
                  {defense.weaknesses.length === 0 ? (
                    <span style={{ fontSize: 12, color: '#94a3b8' }}>Nenhuma fraqueza direta.</span>
                  ) : (
                    defense.weaknesses.map((w) => {
                      const meta = TYPE_META[w.type];
                      return (
                        <span
                          key={w.type}
                          className="matchup-pill"
                          style={{ backgroundColor: meta.color, color: meta.textColor }}
                        >
                          {meta.labelPt}
                          <span className="mult-tag">{w.multiplier}x</span>
                        </span>
                      );
                    })
                  )}
                </div>
              </div>

              {defense.resistances.length > 0 && (
                <div>
                  <h3 className="section-heading">Resistências</h3>
                  <div className="matchup-chips">
                    {defense.resistances.map((r) => {
                      const meta = TYPE_META[r.type];
                      return (
                        <span
                          key={r.type}
                          className="matchup-pill"
                          style={{ backgroundColor: meta.color, color: meta.textColor }}
                        >
                          {meta.labelPt}
                          <span className="mult-tag">{r.multiplier}x</span>
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}

              {defense.immunities.length > 0 && (
                <div>
                  <h3 className="section-heading">Imunidades</h3>
                  <div className="matchup-chips">
                    {defense.immunities.map((im) => {
                      const meta = TYPE_META[im.type];
                      return (
                        <span
                          key={im.type}
                          className="matchup-pill"
                          style={{ backgroundColor: meta.color, color: meta.textColor }}
                        >
                          {meta.labelPt}
                          <span className="mult-tag">0x</span>
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {activeTab === 'evolution' && (
          <div className="evo-list">
            <h3 className="section-heading" style={{ textAlign: 'center' }}>
              Toque em qualquer estágio para abrir
            </h3>
            {pokemon.evolutionChain ? (
              <EvolutionTree
                stage={pokemon.evolutionChain}
                currentId={pokemon.id}
                onSelect={onSelectEvolution}
              />
            ) : (
              <div className="empty-state">Este Pokémon não possui cadeia de evolução registrada.</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
