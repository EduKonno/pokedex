import React, { useMemo, useState } from 'react';
import { Camera, Search, Trash2 } from 'lucide-react';
import { ScanHistoryEntry } from '../types/pokemon';
import { TYPE_META } from '../data/typeChart';

interface HistoryViewProps {
  entries: ScanHistoryEntry[];
  onSelect: (entry: ScanHistoryEntry) => void;
  onDelete: (uid: string) => void;
  onClearAll: () => void;
  onOpenCamera: () => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  entries,
  onSelect,
  onDelete,
  onClearAll,
  onOpenCamera,
}) => {
  const [filter, setFilter] = useState('');

  const uniqueCount = useMemo(
    () => new Set(entries.map((e) => e.pokemonId)).size,
    [entries]
  );

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        String(e.pokemonId).includes(q)
    );
  }, [entries, filter]);

  return (
    <div className="screen-pane">
      <div className="pane-header">
        <div className="pane-title-row">
          <h2 className="pane-title">Histórico ({uniqueCount} espécies)</h2>
          {entries.length > 0 && (
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: '4px 9px', fontSize: 11 }}
              onClick={onClearAll}
            >
              Limpar
            </button>
          )}
        </div>

        {entries.length > 0 && (
          <div className="search-input-wrap">
            <Search size={15} color="#94a3b8" />
            <input
              type="text"
              className="search-input"
              placeholder="Filtrar no histórico..."
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </div>
        )}
      </div>

      <div className="pane-scroll">
        {filtered.length === 0 ? (
          <div className="empty-state">
            <p style={{ margin: 0 }}>
              {entries.length === 0
                ? 'Nenhum Pokémon escaneado ainda. Tire uma foto ou busque para começar sua coleção!'
                : 'Nenhum registro encontrado com esse filtro.'}
            </p>
            <button type="button" className="btn-primary" onClick={onOpenCamera}>
              <Camera size={15} />
              Abrir câmera
            </button>
          </div>
        ) : (
          filtered.map((item) => {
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
                        : 'Busca'}{' '}
                    • {dateStr}
                  </div>
                </div>
                <button
                  type="button"
                  className="icon-delete-btn"
                  title="Remover do histórico"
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
        )}
      </div>
    </div>
  );
};
