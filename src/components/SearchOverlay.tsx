import React, { useMemo, useState } from 'react';
import { ArrowRight, Dices, Search } from 'lucide-react';
import { PokemonIndexItem } from '../types/pokemon';

interface SearchOverlayProps {
  pokemonIndex: PokemonIndexItem[];
  onSelectPokemon: (query: string) => void;
  title?: string;
}

const FEATURED = [
  { id: 25, slug: 'pikachu', name: 'Pikachu' },
  { id: 6, slug: 'charizard', name: 'Charizard' },
  { id: 1, slug: 'bulbasaur', name: 'Bulbasaur' },
  { id: 7, slug: 'squirtle', name: 'Squirtle' },
  { id: 94, slug: 'gengar', name: 'Gengar' },
  { id: 133, slug: 'eevee', name: 'Eevee' },
  { id: 150, slug: 'mewtwo', name: 'Mewtwo' },
  { id: 448, slug: 'lucario', name: 'Lucario' },
];

export const SearchOverlay: React.FC<SearchOverlayProps> = ({
  pokemonIndex,
  onSelectPokemon,
  title = 'Buscar na Pokédex',
}) => {
  const [query, setQuery] = useState('');

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^#/, '');
    if (!q) return [];
    return pokemonIndex
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.slug.includes(q) ||
          String(p.id) === q ||
          String(p.id).padStart(4, '0').includes(q)
      )
      .slice(0, 25);
  }, [query, pokemonIndex]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    if (matches.length > 0) {
      onSelectPokemon(matches[0].slug);
    } else {
      onSelectPokemon(query.trim());
    }
  };

  const handleRandom = () => {
    const randomId = Math.floor(Math.random() * 1025) + 1;
    onSelectPokemon(String(randomId));
  };

  return (
    <div className="screen-pane">
      <div className="pane-header">
        <div className="pane-title-row">
          <h2 className="pane-title">{title}</h2>
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: '5px 10px', fontSize: 11.5 }}
            onClick={handleRandom}
          >
            <Dices size={14} />
            Aleatório
          </button>
        </div>

        <form onSubmit={handleSubmit} className="search-input-wrap">
          <Search size={15} color="#94a3b8" />
          <input
            type="text"
            className="search-input"
            placeholder="Nome ou número (ex: Pikachu, 25, Gengar)..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
          {query.trim() && (
            <button
              type="submit"
              className="btn-primary"
              style={{ padding: '5px 10px', fontSize: 11.5 }}
            >
              Ir
            </button>
          )}
        </form>
      </div>

      <div className="pane-scroll">
        {query.trim() ? (
          matches.length > 0 ? (
            matches.map((item) => (
              <button
                key={item.id}
                type="button"
                className="search-result-row"
                onClick={() => onSelectPokemon(item.slug)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: '#94a3b8' }}>
                    #{String(item.id).padStart(4, '0')}
                  </span>
                  <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 14 }}>
                    {item.name}
                  </span>
                </div>
                <ArrowRight size={15} color="#38bdf8" />
              </button>
            ))
          ) : (
            <div className="empty-state">
              <p style={{ margin: 0 }}>
                Pressione Enter para buscar “{query}” diretamente na PokéAPI.
              </p>
              <button
                type="button"
                className="btn-primary"
                onClick={() => onSelectPokemon(query.trim())}
              >
                Buscar “{query}”
              </button>
            </div>
          )
        ) : (
          <div>
            <h3 className="section-heading">Clássicos para testar</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              {FEATURED.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="search-result-row"
                  onClick={() => onSelectPokemon(item.slug)}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: '#94a3b8' }}>
                      #{String(item.id).padStart(4, '0')}
                    </span>
                    <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 14 }}>
                      {item.name}
                    </span>
                  </div>
                  <ArrowRight size={15} color="#38bdf8" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
