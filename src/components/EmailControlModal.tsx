import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  Mail,
  MailCheck,
  Plus,
  ShieldCheck,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import {
  EmailCheckResult,
  EmailScanResult,
  ExtractedEmailTask,
  UserProfile,
} from '../types';

interface EmailControlModalProps {
  open: boolean;
  initialTab?: 'verify' | 'scan';
  user: UserProfile | null;
  activeGoal: string;
  selectedDateKey: string;
  userApiKey: string;
  onOpenApiKeyModal: () => void;
  onClose: () => void;
  onGoogleSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onAddScannedTasks: (tasks: ExtractedEmailTask[], summary: string) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const EmailControlModal: React.FC<EmailControlModalProps> = ({
  open,
  initialTab = 'verify',
  user,
  activeGoal,
  selectedDateKey,
  userApiKey,
  onOpenApiKeyModal,
  onClose,
  onGoogleSignIn,
  onSignOut,
  onAddScannedTasks,
  onNotify,
}) => {
  const [tab, setTab] = useState<'verify' | 'scan'>(initialTab);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
    }
  }, [open, initialTab]);

  // Tab 1: E-posta Doğrulama & MX Kontrolü
  const [emailInput, setEmailInput] = useState(user?.email || '');
  const [checkingEmail, setCheckingEmail] = useState(false);
  const [checkResult, setCheckResult] = useState<EmailCheckResult | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  // Tab 2: Hızlı E-posta İçerik Tarama (ThinkingLevel.LOW)
  const [mailSubject, setMailSubject] = useState('');
  const [mailBody, setMailBody] = useState('');
  const [scanningMail, setScanningMail] = useState(false);
  const [scanResult, setScanResult] = useState<EmailScanResult | null>(null);
  const [addedIndices, setAddedIndices] = useState<number[]>([]);

  if (!open) return null;

  const handleCheckEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailInput.trim()) return;
    setCheckingEmail(true);
    setCheckResult(null);
    try {
      const res = await fetch('/api/email/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailInput.trim() }),
      });
      const data: EmailCheckResult = await res.json();
      setCheckResult(data);
    } catch {
      onNotify('E-posta kontrol isteği başarısız oldu.', true);
    } finally {
      setCheckingEmail(false);
    }
  };

  const handleScanEmailContent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mailSubject.trim() && !mailBody.trim()) {
      onNotify('Lütfen kontrol edilecek e-posta başlığı veya metni girin.', true);
      return;
    }
    if (!userApiKey) {
      onNotify('Hızlı AI e-posta taraması için kendi Gemini API anahtarınızı girin.', true);
      onOpenApiKeyModal();
      return;
    }
    setScanningMail(true);
    setScanResult(null);
    setAddedIndices([]);
    try {
      const res = await fetch('/api/ai/email-scan', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-gemini-api-key': userApiKey,
        },
        body: JSON.stringify({
          subject: mailSubject.trim(),
          body: mailBody.trim(),
          goal: activeGoal,
          dateKey: selectedDateKey,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify(data.error || 'E-posta analizi yapılamadı.', true);
        if (
          res.status === 401 ||
          data.code === 'API_KEY_REQUIRED' ||
          data.code === 'API_KEY_INVALID'
        ) {
          onOpenApiKeyModal();
        }
        return;
      }
      setScanResult(data as EmailScanResult);
    } catch {
      onNotify('Sunucu ile bağlantı kurulamadı.', true);
    } finally {
      setScanningMail(false);
    }
  };

  const handleGoogleClick = async () => {
    setSigningIn(true);
    try {
      await onGoogleSignIn();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-lagoon/55 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-cardwhite rounded-[22px] max-w-2xl w-full p-6 shadow-2xl border border-lagoon/15 my-auto">
        <div className="flex items-center justify-between pb-3.5 border-b border-lagoon/10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-lagoon text-blush flex items-center justify-center">
              <MailCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display font-bold text-base text-lagoon">
                E-posta Kontrol Merkezi
              </h3>
              <p className="text-xs text-lagoon/65">
                Adres & MX doğrulama, hesap kontrolü ve hızlı AI duyuru/e-posta tarama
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

        {/* Sekmeler */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-vanilla border border-lagoon/10 my-4">
          <button
            type="button"
            onClick={() => setTab('verify')}
            className={`py-2 px-3 rounded-lg text-xs font-display font-bold transition cursor-pointer whitespace-nowrap ${
              tab === 'verify'
                ? 'bg-lagoon text-vanilla'
                : 'text-lagoon/70 hover:text-lagoon'
            }`}
          >
            Adres & Hesap Kontrolü
          </button>
          <button
            type="button"
            onClick={() => setTab('scan')}
            className={`py-2 px-3 rounded-lg text-xs font-display font-bold transition cursor-pointer whitespace-nowrap flex items-center justify-center gap-1.5 ${
              tab === 'scan'
                ? 'bg-lagoon text-vanilla'
                : 'text-lagoon/70 hover:text-lagoon'
            }`}
          >
            <Zap className="w-3.5 h-3.5 text-blush" />
            <span>Hızlı AI E-posta Tarama</span>
          </button>
        </div>

        {tab === 'verify' ? (
          <div className="space-y-4">
            {/* Aktif Hesap Durumu */}
            <div className="p-4 rounded-2xl bg-vanilla/70 border border-lagoon/10 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <span className="text-[11px] font-semibold text-lagoon/60 block">
                  Bulut Hesap & E-posta Durumu
                </span>
                {user ? (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-lagoon">
                    <strong className="font-display">{user.email}</strong>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-lagoon font-semibold">
                      <ShieldCheck className="w-3.5 h-3.5 text-sage" />
                      {user.emailVerified ? 'Doğrulanmış E-posta' : 'Doğrulama Bekleniyor'}
                    </span>
                  </div>
                ) : (
                  <p className="text-xs text-lagoon/80">
                    Şu an yerel moddasın. Google ile giriş yaptığında e-postan otomatik doğrulanır ve verilerin buluta kaydedilir.
                  </p>
                )}
              </div>

              {user ? (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="px-3.5 py-2 rounded-xl bg-rosewood/15 hover:bg-rosewood/25 text-rosewood text-xs font-display font-bold transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  Çıkış Yap
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleGoogleClick}
                  disabled={signingIn}
                  className="px-4 py-2 rounded-xl bg-lagoon hover:bg-lagoon/90 text-vanilla text-xs font-display font-bold flex items-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  {signingIn ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blush" />
                  ) : (
                    <ShieldCheck className="w-3.5 h-3.5 text-blush" />
                  )}
                  <span>Google ile Doğrula & Giriş Yap</span>
                </button>
              )}
            </div>

            {/* Anlık E-posta Format + DNS MX Kontrol Formu */}
            <form onSubmit={handleCheckEmail} className="space-y-3">
              <label className="block text-xs font-bold text-lagoon">
                E-posta Adresini Kontrol Et (Biçim, Yazım Hatası & MX Sunucu Doğrulaması)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Mail className="w-4 h-4 text-lagoon/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="ornek@gmail.com veya ogrenci@edu.tr"
                    required
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-vanilla/80 border border-lagoon/15 text-xs text-lagoon focus:outline-none focus:border-rosewood focus:bg-cardwhite"
                  />
                </div>
                <button
                  type="submit"
                  disabled={checkingEmail}
                  className="px-4 py-2.5 rounded-xl bg-lagoon hover:bg-lagoon/90 text-vanilla text-xs font-display font-bold flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  {checkingEmail ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blush" />
                  ) : (
                    <MailCheck className="w-3.5 h-3.5 text-blush" />
                  )}
                  <span>Kontrol Et</span>
                </button>
              </div>
            </form>

            {checkResult && (
              <div
                className={`p-4 rounded-2xl border text-xs space-y-2 ${
                  checkResult.valid
                    ? 'bg-sage/20 border-sage/60 text-lagoon'
                    : 'bg-blush/35 border-rosewood/40 text-lagoon'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-display font-bold">
                    {checkResult.valid ? (
                      <CheckCircle2 className="w-4 h-4 text-lagoon shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-rosewood shrink-0" />
                    )}
                    <span>{checkResult.message}</span>
                  </div>
                  <span className="font-mono text-[11px] tabular-nums text-lagoon/65 shrink-0">
                    {checkResult.latencyMs} ms
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px] text-lagoon/75">
                  <span>Biçim: {checkResult.syntaxValid ? 'Geçerli' : 'Hatalı'}</span>
                  <span aria-hidden="true">·</span>
                  <span>MX Kaydı: {checkResult.mxValid ? 'Aktif' : 'Bulunamadı'}</span>
                  {checkResult.mxHosts.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono truncate max-w-xs">
                        {checkResult.mxHosts[0]}
                      </span>
                    </>
                  )}
                </div>

                {checkResult.suggestion && (
                  <button
                    type="button"
                    onClick={() => setEmailInput(checkResult.suggestion!)}
                    className="text-xs font-display font-bold text-rosewood underline cursor-pointer"
                  >
                    Öneriyi uygula: {checkResult.suggestion}
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <form onSubmit={handleScanEmailContent} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-lagoon mb-1">
                  E-posta Konusu / Gönderen (Opsiyonel)
                </label>
                <input
                  type="text"
                  value={mailSubject}
                  onChange={(e) => setMailSubject(e.target.value)}
                  placeholder="Örn: C Programlama Ödev Teslimi ve Lab Duyurusu"
                  className="w-full px-3.5 py-2 rounded-xl bg-vanilla/80 border border-lagoon/15 text-xs text-lagoon focus:outline-none focus:border-rosewood focus:bg-cardwhite"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-lagoon mb-1">
                  E-posta İçeriği
                </label>
                <textarea
                  rows={4}
                  value={mailBody}
                  onChange={(e) => setMailBody(e.target.value)}
                  placeholder="Gelen e-posta veya duyuru metnini buraya yapıştırın; düşük düşünme süreli yapay zeka görev ve zaman bloklarını saniyeler içinde çıkarsın."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-vanilla/80 border border-lagoon/15 text-xs text-lagoon focus:outline-none focus:border-rosewood focus:bg-cardwhite"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-lagoon/65">
                  <span>
                    Model: Hızlı Yanıt (Düşük Düşünme) · Seçili tarih: {selectedDateKey}
                  </span>
                  <button
                    type="button"
                    onClick={onOpenApiKeyModal}
                    className="inline-flex items-center gap-1 font-display font-bold text-rosewood underline cursor-pointer whitespace-nowrap"
                  >
                    <KeyRound className="w-3 h-3" />
                    <span>{userApiKey ? 'API Anahtarını Değiştir' : 'API Anahtarı Gir'}</span>
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={scanningMail}
                  className="px-4 py-2 rounded-xl bg-lagoon hover:bg-lagoon/90 text-vanilla text-xs font-display font-bold flex items-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  {scanningMail ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blush" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-blush" />
                  )}
                  <span>Hızlı Analiz Et</span>
                </button>
              </div>
            </form>

            {scanResult && (
              <div className="p-4 rounded-2xl bg-vanilla/70 border border-lagoon/15 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-lagoon">
                    <span className="font-display font-bold">Özet: </span>
                    <span>{scanResult.summary}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-lagoon/70 shrink-0">
                    <span>Aciliyet: {scanResult.urgency}</span>
                    <span aria-hidden="true">·</span>
                    <span>{scanResult.durationMs} ms</span>
                  </div>
                </div>

                {scanResult.extractedTasks.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-display font-bold text-lagoon">
                        Çıkarılan Öğeler ({scanResult.extractedTasks.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onAddScannedTasks(scanResult.extractedTasks, scanResult.summary);
                          setAddedIndices(scanResult.extractedTasks.map((_, i) => i));
                          onClose();
                        }}
                        className="px-3 py-1.5 rounded-lg bg-lagoon text-vanilla text-[11px] font-display font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5 text-blush" />
                        <span>Tümünü Programa Ekle</span>
                      </button>
                    </div>

                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {scanResult.extractedTasks.map((item, idx) => {
                        const isAdded = addedIndices.includes(idx);
                        return (
                          <div
                            key={`${item.title}-${idx}`}
                            className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-cardwhite border border-lagoon/10 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-medium text-lagoon truncate">{item.title}</p>
                              <p className="text-[11px] text-lagoon/65">
                                {item.kind === 'daily'
                                  ? 'Günlük Görev'
                                  : item.kind === 'weekly'
                                  ? 'Haftalık Plan'
                                  : item.kind === 'resource'
                                  ? 'Kaynak'
                                  : 'Zaman Bloğu'}{' '}
                                · {item.timeLabel} · {item.duration}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={isAdded}
                              onClick={() => {
                                onAddScannedTasks([item], scanResult.summary);
                                setAddedIndices((prev) => [...prev, idx]);
                              }}
                              className={`px-3 py-1.5 rounded-lg text-[11px] font-display font-bold shrink-0 cursor-pointer transition ${
                                isAdded
                                  ? 'bg-sage/40 text-lagoon cursor-default'
                                  : 'bg-blush/65 hover:bg-blush text-lagoon'
                              }`}
                            >
                              {isAdded ? 'Eklendi' : 'Ekle'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
