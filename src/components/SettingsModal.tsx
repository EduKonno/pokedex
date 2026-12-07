import React, { useState } from 'react';
import { Check, Download, Eye, EyeOff, KeyRound, X } from 'lucide-react';
import { AnimalTolerance, PokedexSettings } from '../types/pokemon';

const TOLERANCE_OPTIONS: { value: AnimalTolerance; label: string; desc: string }[] = [
  { value: 'strict', label: 'Estrita', desc: 'Só aceita Pokémon oficiais (rejeita todos os animais reais)' },
  { value: 'high_match', label: '85%+', desc: 'Só aceita animais reais com altíssima semelhança (≥ 85%)' },
  { value: 'balanced', label: '65%+', desc: 'Equilibrada: aceita animais reais bem parecidos com Pokémon (≥ 65%)' },
  { value: 'relaxed', label: '45%+', desc: 'Alta: associa quase qualquer pet/animal ao Pokémon mais parecido (≥ 45%)' },
];

interface SettingsModalProps {
  settings: PokedexSettings;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
  onSave: (next: PokedexSettings) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  canInstallPwa,
  onInstallPwa,
  onSave,
  onClose,
}) => {
  const [apiKey, setApiKey] = useState(settings.apiKey);
  const [autoSpeak, setAutoSpeak] = useState(settings.autoSpeak);
  const [playSfx, setPlaySfx] = useState(settings.playSfx);
  const [animalTolerance, setAnimalTolerance] = useState<AnimalTolerance>(settings.animalTolerance);
  const [showKey, setShowKey] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      apiKey: apiKey.trim(),
      autoSpeak,
      playSfx,
      animalTolerance,
    });
    onClose();
  };

  const activeToleranceDesc =
    TOLERANCE_OPTIONS.find((opt) => opt.value === animalTolerance)?.desc || '';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form
        className="modal-card"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="modal-header">
          <h2 className="modal-title">Configurações da Pokédex</h2>
          <button type="button" className="icon-delete-btn" onClick={onClose} aria-label="Fechar">
            <X size={18} />
          </button>
        </div>

        <div>
          <label className="field-label" htmlFor="gemini-key-input">
            Chave da Gemini API (Free Tier)
          </label>
          <div className="search-input-wrap">
            <KeyRound size={15} color="#38bdf8" />
            <input
              id="gemini-key-input"
              type={showKey ? 'text' : 'password'}
              className="search-input"
              placeholder="AIzaSy..."
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              autoComplete="off"
            />
            <button
              type="button"
              className="icon-delete-btn"
              onClick={() => setShowKey((s) => !s)}
              title={showKey ? 'Ocultar chave' : 'Mostrar chave'}
            >
              {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
          <p className="field-help">
            Crie uma chave gratuita sem cartão no{' '}
            <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
              Google AI Studio
            </a>
            . A chave fica salva apenas localmente neste navegador.
          </p>
        </div>

        <div>
          <label className="field-label">Tolerância para animais reais</label>
          <div className="segmented-control" role="radiogroup" aria-label="Tolerância para animais reais">
            {TOLERANCE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={animalTolerance === opt.value}
                className={`segmented-btn ${animalTolerance === opt.value ? 'active' : ''}`}
                onClick={() => setAnimalTolerance(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <p className="field-help">{activeToleranceDesc}</p>
        </div>

        <div className="toggle-row">
          <div>
            <div className="toggle-info">Voz automática da Pokédex</div>
            <div className="toggle-sub">Lê a descrição em voz alta ao abrir um Pokémon</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={autoSpeak}
            className={`switch ${autoSpeak ? 'on' : ''}`}
            onClick={() => setAutoSpeak((v) => !v)}
          />
        </div>

        <div className="toggle-row">
          <div>
            <div className="toggle-info">Efeitos sonoros retrô</div>
            <div className="toggle-sub">Bipes do obturador, botões e identificação</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={playSfx}
            className={`switch ${playSfx ? 'on' : ''}`}
            onClick={() => setPlaySfx((v) => !v)}
          />
        </div>

        {canInstallPwa && (
          <button
            type="button"
            className="btn-secondary"
            style={{ justifyContent: 'center' }}
            onClick={onInstallPwa}
          >
            <Download size={15} />
            Instalar Pokédex como App (PWA)
          </button>
        )}

        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn-primary">
            <Check size={15} />
            Salvar
          </button>
        </div>
      </form>
    </div>
  );
};
