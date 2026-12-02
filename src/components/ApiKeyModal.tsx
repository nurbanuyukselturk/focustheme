import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, ShieldCheck, Trash2, X } from 'lucide-react';
import { ENV_GEMINI_API_KEY } from '../services/clientServices';

interface ApiKeyModalProps {
  open: boolean;
  currentKey: string;
  onClose: () => void;
  onSaveKey: (key: string) => void;
  onClearKey: () => void;
}

export const ApiKeyModal: React.FC<ApiKeyModalProps> = ({
  open,
  currentKey,
  onClose,
  onSaveKey,
  onClearKey,
}) => {
  const [inputKey, setInputKey] = useState(currentKey);
  const [showKey, setShowKey] = useState(false);
  const hasEnvFallback = Boolean(ENV_GEMINI_API_KEY);

  useEffect(() => {
    if (open) {
      setInputKey(currentKey);
      setShowKey(false);
    }
  }, [open, currentKey]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inputKey.trim();
    if (!cleaned) return;
    onSaveKey(cleaned);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-lagoon/55 backdrop-blur-xs p-4">
      <div className="bg-cardwhite rounded-[22px] max-w-md w-full p-6 shadow-2xl border border-lagoon/15">
        <div className="flex items-center justify-between pb-3 border-b border-lagoon/10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-lagoon text-blush flex items-center justify-center">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display font-bold text-base text-lagoon">
                Gemini API Anahtarı (Tarayıcı)
              </h3>
              <p className="text-xs text-lagoon/65">
                AI istekleri doğrudan tarayıcıdan Gemini API&apos;ye gider
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-vanilla text-lagoon/70 cursor-pointer"
            aria-label="Kapat"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 mt-4">
          {hasEnvFallback && !currentKey && (
            <div className="p-3 rounded-2xl bg-sage/25 border border-sage/60 text-xs text-lagoon">
              <strong className="font-display">Ortam Anahtarı Aktif:</strong>{' '}
              Dağıtım sırasında tanımlanan <code className="font-mono">VITE_GEMINI_API_KEY</code> şu an
              kullanılıyor. İstersen aşağıdan kendi kişisel anahtarınla üzerine yazabilirsin.
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-lagoon mb-1.5">
              Kendi Gemini API Anahtarın *
            </label>
            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                required
                value={inputKey}
                onChange={(e) => setInputKey(e.target.value)}
                placeholder="AIzaSy..."
                autoComplete="off"
                className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-vanilla/80 border border-lagoon/15 text-xs font-mono text-lagoon focus:outline-none focus:border-rosewood focus:bg-cardwhite"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-lagoon/55 hover:text-lagoon cursor-pointer"
                aria-label={showKey ? 'Anahtarı gizle' : 'Anahtarı göster'}
              >
                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-vanilla/75 border border-lagoon/10 flex items-start gap-2.5 text-xs text-lagoon/80">
            <ShieldCheck className="w-4 h-4 text-sage shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p>
                Buraya girdiğiniz anahtar yalnızca <strong>kendi tarayıcınızda</strong> (localStorage)
                saklanır ve harici bir backend sunucusuna gönderilmez.
              </p>
              <p className="text-[11px] text-lagoon/65">
                Ücretsiz anahtar için Google AI Studio (aistudio.google.com) üzerinden anahtar
                oluşturabilirsiniz. Statik dağıtımda <code className="font-mono">VITE_GEMINI_API_KEY</code>{' '}
                kullanılırsa bu anahtar tarayıcı paketinde görünür olacağından alan adı kısıtı eklemeniz önerilir.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            {currentKey ? (
              <button
                type="button"
                onClick={() => {
                  onClearKey();
                  onClose();
                }}
                className="px-3 py-2 rounded-xl bg-rosewood/15 hover:bg-rosewood/25 text-rosewood text-xs font-display font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Anahtarı Sil</span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl bg-vanilla text-lagoon text-xs font-semibold hover:bg-lagoon/10 cursor-pointer"
              >
                İptal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-lagoon hover:bg-lagoon/90 text-vanilla text-xs font-display font-bold cursor-pointer"
              >
                Kaydet ve Kullan
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
