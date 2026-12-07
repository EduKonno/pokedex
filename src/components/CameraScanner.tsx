import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { BookOpen, Camera, ImagePlus, RefreshCw, SwitchCamera } from 'lucide-react';

export interface CameraScannerHandle {
  captureFrame: () => void;
}

interface CameraScannerProps {
  hasApiKey: boolean;
  discoveredCount: number;
  onCapture: (dataUrl: string, source: 'camera' | 'gallery') => void;
  onOpenPokedex: () => void;
}

export const CameraScanner = React.forwardRef<CameraScannerHandle, CameraScannerProps>(
  ({ hasApiKey, discoveredCount, onCapture, onOpenPokedex }, ref) => {
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
    const [cameraState, setCameraState] = useState<'starting' | 'ready' | 'unavailable'>('starting');
    const [errorMsg, setErrorMsg] = useState<string>('');
    const [flashActive, setFlashActive] = useState(false);

    const stopStream = () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };

    const startCamera = async (mode: 'environment' | 'user') => {
      stopStream();
      setCameraState('starting');
      setErrorMsg('');

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraState('unavailable');
        setErrorMsg('Câmera ao vivo requer HTTPS ou navegador compatível.');
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: mode },
              width: { ideal: 1280 },
              height: { ideal: 960 },
            },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraState('ready');
      } catch (err: any) {
        setCameraState('unavailable');
        if (err?.name === 'NotAllowedError') {
          setErrorMsg('Permissão da câmera negada. Libere no navegador ou envie uma foto da galeria.');
        } else {
          setErrorMsg('Nenhuma câmera disponível neste dispositivo. Envie uma foto da galeria para escanear!');
        }
      }
    };

    useEffect(() => {
      startCamera(facingMode);
      return () => stopStream();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [facingMode]);

    const captureFrame = () => {
      const video = videoRef.current;
      if (!video || cameraState !== 'ready' || video.videoWidth === 0) {
        fileInputRef.current?.click();
        return;
      }

      setFlashActive(true);
      setTimeout(() => setFlashActive(false), 180);

      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      if (facingMode === 'user') {
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
      onCapture(dataUrl, 'camera');
    };

    useImperativeHandle(ref, () => ({ captureFrame }));

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          onCapture(reader.result, 'gallery');
        }
      };
      reader.readAsDataURL(file);
      e.target.value = '';
    };

    return (
      <div className="camera-screen">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={handleFileChange}
        />

        {cameraState !== 'unavailable' ? (
          <>
            <video
              ref={videoRef}
              className={`camera-video ${facingMode === 'user' ? 'mirrored' : ''}`}
              playsInline
              muted
              autoPlay
            />

            {flashActive && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: '#ffffff',
                  opacity: 0.78,
                  zIndex: 10,
                  pointerEvents: 'none',
                }}
              />
            )}

            <div className="camera-hud">
              <div className="hud-top-bar">
                <div className="hud-chip">
                  <span className={`hud-dot ${hasApiKey ? '' : 'warn'}`} />
                  {cameraState === 'starting'
                    ? 'INICIANDO CÂMERA...'
                    : hasApiKey
                      ? 'SCANNER IA PRONTO'
                      : 'MODO SEM CHAVE IA'}
                </div>

                <div className="hud-action-group">
                  <button
                    type="button"
                    className="hud-mini-btn"
                    title="Alternar câmera frontal/traseira"
                    onClick={() => setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))}
                  >
                    <SwitchCamera size={16} />
                  </button>
                </div>
              </div>

              <div className="reticle-wrap">
                <span className="reticle-corner tl" />
                <span className="reticle-corner tr" />
                <span className="reticle-corner bl" />
                <span className="reticle-corner br" />
                <div className="reticle-pokeball" />
              </div>

              <div className="hud-bottom-bar">
                <button
                  type="button"
                  className="hud-pill-btn"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <ImagePlus size={14} />
                  Galeria
                </button>

                <button
                  type="button"
                  className="hud-capture-btn"
                  onClick={captureFrame}
                >
                  <Camera size={15} />
                  ESCANEAR
                </button>

                <button
                  type="button"
                  className="hud-pill-btn"
                  onClick={onOpenPokedex}
                >
                  <BookOpen size={14} />
                  Dex ({discoveredCount})
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="camera-fallback">
            <div className="fallback-icon-ring">
              <Camera size={26} />
            </div>
            <h2 className="fallback-title">Scanner Pokédex</h2>
            <p className="fallback-desc">{errorMsg}</p>

            <div className="fallback-actions">
              <button
                type="button"
                className="btn-primary"
                onClick={() => fileInputRef.current?.click()}
              >
                <ImagePlus size={15} />
                Escanear foto da galeria
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => startCamera(facingMode)}
              >
                <RefreshCw size={15} />
                Tentar câmera
              </button>
            </div>

            <div className="quick-demo-strip">
              <div className="quick-demo-label">
                {discoveredCount > 0
                  ? `${discoveredCount} espécies registradas na sua Pokédex`
                  : 'Escaneie Pokémon para desbloqueá-los na Pokédex'}
              </div>
              <button
                type="button"
                className="btn-secondary"
                onClick={onOpenPokedex}
                style={{ margin: '0 auto' }}
              >
                <BookOpen size={14} />
                Abrir Minha Pokédex
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }
);

CameraScanner.displayName = 'CameraScanner';
