import React, { useMemo, useState } from 'react';
import { Camera, Lock, Search, Trash2 } from 'lucide-react';
import { ScanHistoryEntry } from '../types/pokemon';
import { TYPE_META } from '../data/typeChart';

interface HistoryViewProps {
  entries: ScanHistoryEntry[];
  onSelect: (entry: ScanHistoryEntry) => void;
  onLockedClick: (dexId: number) => void;
  onDelete: (uid: string) => void;
  onClearAll: () => void;
  onOpenCamera: () => void;
}

interface RegionRange {
  id: string;
  label: string;
  start: number;
  end: number;
}

const REGIONS: RegionRange[] = [
  { id: 'kanto', label: 'Kanto', start: 1, end: 151 },
  { id: 'johto', label: 'Johto', start: 152, end: 251 },
  { id: 'hoenn', label: 'Hoenn', start: 252, end: 386 },
  { id: 'sinnoh', label: 'Sinnoh', start: 387, end: 493 },
  { id: 'unova', label: 'Unova', start: 494, end: 649 },
  { id: 'kalos', label: 'Kalos', start: 650, end: 721 },
  { id: 'alola', label: 'Alola', start: 722, end: 809 },
  { id: 'galar', label: 'Galar', start: 810, end: 905 },
  { id: 'paldea', label: 'Paldea', start: 906, end: 1025 },
];

function getArtworkUrl(id: number): string {
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  entries,
  onSelect,
  onLockedClick,
  onDelete,
  onClearAll,
  onOpenCamera,
}) => {
  const [subTab, setSubTab] = useState<'scanned' | 'national'>('scanned');
  const [regionId, setRegionId] = useState<string>('kanto');
  const [filter, setFilter] = useState('');

  // Map each discovered species ID to its latest scan entry
  const discoveredById = useMemo(() => {
    const map = new Map<number, ScanHistoryEntry>();
    for (const entry of entries) {
      if (!map.has(entry.pokemonId)) {
        map.set(entry.pokemonId, entry);
      }
    }
    return map;
  }, [entries]);

  const uniqueCount = discoveredById.size;
  const progressPct = Math.min(100, Number(((uniqueCount / 1025) * 100).toFixed(1)));

  const filteredEntries = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        String(e.pokemonId).includes(q)
    );
  }, [entries, filter]);

  const activeRegion = useMemo(
    () => REGIONS.find((r) => r.id === regionId) || REGIONS[0],
    [regionId]
  );

  const regionSlots = useMemo(() => {
    const ids: number[] = [];
    for (let id = activeRegion.start; id <= activeRegion.end; id++) {
      ids.push(id);
    }
    return ids;
  }, [activeRegion]);

  return (
    <div className="screen-pane">
      <div className="pane-header">
        <div className="pane-title-row">
          <div>
            <h2 className="pane-title">Minha Pokédex</h2>
            <div className="dex-progress-meta">
              {uniqueCount} / 1025 descobertos ({progressPct}%)
            </div>
          </div>

          {entries.length > 0 && (
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: '4px 9px', fontSize: 11 }}
              onClick={onClearAll}
            >
              Resetar
            </button>
          )}
        </div>

        <div className="dex-progress-bar">
          <div className="dex-progress-fill" style={{ width: `${Math.max(uniqueCount > 0 ? 2 : 0, progressPct)}%` }} />
        </div>

        <div className="dex-subtabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'scanned'}
            className={`dex-subtab-btn ${subTab === 'scanned' ? 'active' : ''}`}
            onClick={() => setSubTab('scanned')}
          >
            Escaneados ({uniqueCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'national'}
            className={`dex-subtab-btn ${subTab === 'national' ? 'active' : ''}`}
            onClick={() => setSubTab('national')}
          >
            Dex Nacional
          </button>
        </div>

        {subTab === 'scanned' && entries.length > 0 && (
          <div className="search-input-wrap">
            <Search size={15} color="#94a3b8" />
            <input
              type="text"
              className="search-input"
              placeholder="Filtrar seus Pokémon escaneados..."
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </div>
        )}

        {subTab === 'national' && (
          <div className="region-strip">
            {REGIONS.map((r) => (
              <button
                key={r.id}
                type="button"
                className={`region-pill ${regionId === r.id ? 'active' : ''}`}
                onClick={() => setRegionId(r.id)}
              >
                {r.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="pane-scroll">
        {subTab === 'scanned' ? (
          filteredEntries.length === 0 ? (
            <div className="empty-state">
              <p style={{ margin: 0, lineHeight: 1.5 }}>
                {entries.length === 0
                  ? 'Sua Pokédex ainda está vazia! Aponte a câmera para um Pokémon para registrar sua primeira espécie.'
                  : 'Nenhum Pokémon escaneado corresponde a esse filtro.'}
              </p>
              <button type="button" className="btn-primary" onClick={onOpenCamera}>
                <Camera size={15} />
                Escanear Pokémon
              </button>
            </div>
          ) : (
            filteredEntries.map((item) => {
              const dateStr = new Date(item.scannedAt).toLocaleString('pt-BR', {
                day: '2-digit',
                month: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
              });

              return (
                <div
                  key={item.uid}
                  className="history-card"
                  onClick={() => onSelect(item)}
                >
                  <img
                    src={item.photoThumb || item.artwork}
                    alt={item.name}
                    className={`history-thumb ${item.photoThumb ? '' : 'artwork'}`}
                  />
                  <div className="history-meta">
                    <div className="history-name">
                      <span>{item.name}</span>
                      <span style={{ fontSize: 11, color: '#94a3b8', fontFamily: 'var(--font-mono)' }}>
                        #{String(item.pokemonId).padStart(4, '0')}
                      </span>
                    </div>
                    <div className="type-row" style={{ marginTop: 4 }}>
                      {item.types.map((t) => {
                        const meta = TYPE_META[t];
                        return (
                          <span
                            key={t}
                            className="type-badge"
                            style={{
                              backgroundColor: meta.color,
                              color: meta.textColor,
                              padding: '1px 7px',
                              fontSize: 9.5,
                            }}
                          >
                            {meta.labelPt}
                          </span>
                        );
                      })}
                    </div>
                    <div className="history-date">
                      {item.source === 'camera'
                        ? 'Câmera'
                        : item.source === 'gallery'
                          ? 'Galeria'
                          : 'Registro'}{' '}
                      • {dateStr}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="icon-delete-btn"
                    title="Remover da Pokédex"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(item.uid);
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              );
            })
          )
        ) : (
          <div className="dex-grid">
            {regionSlots.map((id) => {
              const discovered = discoveredById.get(id);
              const isUnlocked = Boolean(discovered);
              return (
                <button
                  key={id}
                  type="button"
                  className={`dex-slot ${isUnlocked ? 'unlocked' : 'locked'}`}
                  onClick={() => (discovered ? onSelect(discovered) : onLockedClick(id))}
                  title={
                    discovered
                      ? `${discovered.name} (#${String(id).padStart(4, '0')})`
                      : `#${String(id).padStart(4, '0')} — Não escaneado`
                  }
                >
                  <span className="dex-slot-num">#{String(id).padStart(3, '0')}</span>
                  {!isUnlocked && (
                    <span className="dex-slot-lock" aria-hidden="true">
                      <Lock size={9} />
                    </span>
                  )}
                  <img
                    src={discovered ? discovered.artwork : getArtworkUrl(id)}
                    alt={discovered ? discovered.name : 'Pokémon não descoberto'}
                    className={`dex-slot-img ${!isUnlocked ? 'silhouette-img' : ''}`}
                    loading="lazy"
                    draggable={false}
                  />
                  <span className="dex-slot-name">
                    {discovered ? discovered.name : '???'}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
