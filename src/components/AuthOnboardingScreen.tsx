import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Code2,
  KeyRound,
  Loader2,
  LogOut,
  MailCheck,
  PlayCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sprout,
  UserPlus,
  Wand2,
} from 'lucide-react';
import { BotanicalSvg } from './BotanicalSvg';
import { BOTANICAL_SPECIES } from '../data/botanicalSpecies';
import {
  EmailCheckResult,
  RiskItem,
  RoadmapConfig,
  ScenarioKey,
  ScenarioPlan,
  UserProfile,
} from '../types';
import {
  checkEmailInBrowser,
  ClientApiError,
  generateRoadmapWithGemini,
  hasUserApiKey,
  MISSING_API_KEY_MESSAGE,
} from '../services/clientServices';

export type OnboardingStage = 'auth' | 'goal';

interface AuthOnboardingScreenProps {
  stage: OnboardingStage;
  user: UserProfile | null;
  unverifiedEmail: string | null;
  config: RoadmapConfig;
  userApiKey: string;
  onGoogleSignIn: () => Promise<{ ok: boolean; error?: string; needsDomainGuide?: boolean }>;
  onEmailSignIn: (email: string, password: string) => Promise<{ ok: boolean; needsConsoleEnable?: boolean; error?: string }>;
  onEmailSignUp: (
    displayName: string,
    email: string,
    password: string
  ) => Promise<{ ok: boolean; needsVerification?: boolean; needsConsoleEnable?: boolean; error?: string }>;
  onResendVerification: () => Promise<void>;
  onCheckVerification: () => Promise<void>;
  onContinueUnverifiedLocal: () => void;
  onContinueGuest: (displayName: string) => void;
  onSignOutToAuth: () => Promise<void>;
  onOpenApiKeyModal: () => void;
  onUpdateGeneratedPlan: (
    goal: string,
    hours: number,
    style: string,
    constraints: string,
    scenarios: Record<ScenarioKey, ScenarioPlan>,
    risks: RiskItem[]
  ) => Promise<void>;
  onCompleteGoalSetup: (
    key: ScenarioKey,
    goal: string,
    hours: number,
    style: string,
    constraints: string
  ) => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

const GOAL_PRESETS = [
  'C Programlama Temelleri',
  'React & TypeScript',
  'İngilizce B2 Akıcılık',
  'Veri Yapıları ve Algoritmalar',
  'Sınav & Ders Programı',
];

const LEARNING_STYLES = [
  { label: 'Video İzleyerek', short: 'Video', icon: PlayCircle },
  { label: 'Doküman / Kitap', short: 'Doküman', icon: BookOpen },
  { label: 'Uygulama / Proje', short: 'Uygulama', icon: Code2 },
];

function parseSelectedStyles(raw: string): string[] {
  const matched = LEARNING_STYLES.map((s) => s.label).filter((label) =>
    raw.includes(label)
  );
  return matched.length > 0 ? matched : ['Uygulama / Proje'];
}

export const AuthOnboardingScreen: React.FC<AuthOnboardingScreenProps> = ({
  stage,
  user,
  unverifiedEmail,
  config,
  userApiKey,
  onGoogleSignIn,
  onEmailSignIn,
  onEmailSignUp,
  onResendVerification,
  onCheckVerification,
  onContinueUnverifiedLocal,
  onContinueGuest,
  onSignOutToAuth,
  onOpenApiKeyModal,
  onUpdateGeneratedPlan,
  onCompleteGoalSetup,
  onNotify,
}) => {
  // Step 1: Auth state
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showConsoleGuide, setShowConsoleGuide] = useState(false);
  const [showDomainGuide, setShowDomainGuide] = useState(false);
  const [emailCheck, setEmailCheck] = useState<EmailCheckResult | null>(null);
  const [checkingEmail, setCheckingEmail] = useState(false);

  // Guest quick form toggle
  const [guestModeOpen, setGuestModeOpen] = useState(false);
  const [guestName, setGuestName] = useState('');

  // Step 2: Goal & Roadmap state
  const [goal, setGoal] = useState(
    config.goal && config.goal !== 'İlk Odak Hedefim' ? config.goal : ''
  );
  const [hours, setHours] = useState(config.hours || 6);
  const [selectedStyles, setSelectedStyles] = useState<string[]>(() =>
    parseSelectedStyles(config.style || 'Uygulama / Proje')
  );
  const style = selectedStyles.join(' + ');
  const [constraints, setConstraints] = useState(config.constraints || '');
  const [selectedScenario, setSelectedScenario] = useState<ScenarioKey>(
    config.activeScenarioKey || 'B'
  );
  const [generatingAi, setGeneratingAi] = useState(false);
  const [completingSetup, setCompletingSetup] = useState(false);
  const [lastLatencyMs, setLastLatencyMs] = useState<number | null>(null);

  const starterPlant = BOTANICAL_SPECIES[0];

  const handleToggleStyle = (label: string) => {
    setSelectedStyles((prev) => {
      if (prev.includes(label)) {
        return prev.length > 1 ? prev.filter((item) => item !== label) : prev;
      }
      return LEARNING_STYLES.map((s) => s.label).filter(
        (l) => l === label || prev.includes(l)
      );
    });
  };

  const handleCheckEmailAddress = async () => {
    const clean = email.trim();
    if (!clean) return;
    setCheckingEmail(true);
    try {
      const data = await checkEmailInBrowser(clean);
      setEmailCheck(data);
    } catch {
      // ignore passive check failure
    } finally {
      setCheckingEmail(false);
    }
  };

  const handleGoogleClick = async () => {
    setAuthError(null);
    setShowConsoleGuide(false);
    setShowDomainGuide(false);
    setGoogleLoading(true);
    try {
      const res = await onGoogleSignIn();
      if (!res.ok) {
        setAuthError(res.error || 'Google ile giriş tamamlanamadı.');
        if (res.needsDomainGuide) setShowDomainGuide(true);
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setShowConsoleGuide(false);

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setAuthError('Lütfen e-posta adresinizi ve şifrenizi girin.');
      return;
    }

    if (authTab === 'register' && !displayName.trim()) {
      setAuthError('Hesap oluşturmak için adınızı girin.');
      return;
    }

    if (password.length < 6) {
      setAuthError('Şifre en az 6 karakter olmalıdır.');
      return;
    }

    setAuthLoading(true);
    try {
      if (authTab === 'login') {
        const res = await onEmailSignIn(cleanEmail, password);
        if (!res.ok) {
          setAuthError(res.error || 'Giriş yapılamadı.');
          if (res.needsConsoleEnable) setShowConsoleGuide(true);
        }
      } else {
        const res = await onEmailSignUp(displayName.trim(), cleanEmail, password);
        if (!res.ok) {
          setAuthError(res.error || 'Hesap oluşturulamadı.');
          if (res.needsConsoleEnable) setShowConsoleGuide(true);
        }
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGuestSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onContinueGuest(guestName.trim() || 'Öğrenci');
  };

  const handleGenerateAiScenarios = async () => {
    const cleanGoal = goal.trim();
    if (!cleanGoal) {
      onNotify('Lütfen önce hedefini veya projeni yaz.', true);
      return;
    }
    if (!hasUserApiKey(userApiKey)) {
      onNotify(MISSING_API_KEY_MESSAGE, true);
      onOpenApiKeyModal();
      return;
    }

    setGeneratingAi(true);
    try {
      const data = await generateRoadmapWithGemini(
        {
          goal: cleanGoal,
          hours,
          style,
          constraints: constraints.trim() || 'Özel kısıt yok.',
        },
        userApiKey
      );

      await onUpdateGeneratedPlan(
        cleanGoal,
        hours,
        style,
        constraints.trim() || 'Özel kısıt yok.',
        data.scenarios,
        data.risks
      );
      setLastLatencyMs(data.durationMs ?? null);
      if (data.usedLocalFallback) {
        onNotify(
          `AI servisi şu an yoğun olduğu için hedefine özel 3 strateji kartı yerel olarak hazırlandı!`
        );
      } else {
        onNotify(
          `Hedefine özel 3 strateji ${data.durationMs ? `${data.durationMs} ms içinde ` : ''}oluşturuldu!`
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Stratejiler üretilemedi.';
      onNotify(msg, true);
      if (
        err instanceof ClientApiError &&
        (err.code === 'API_KEY_REQUIRED' || err.code === 'API_KEY_INVALID')
      ) {
        onOpenApiKeyModal();
      }
    } finally {
      setGeneratingAi(false);
    }
  };

  const handleLaunchDashboard = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanGoal = goal.trim();
    if (!cleanGoal) {
      onNotify('Ana ekrana geçmeden önce hedefini yazmalısın.', true);
      return;
    }
    setCompletingSetup(true);
    try {
      await onCompleteGoalSetup(
        selectedScenario,
        cleanGoal,
        hours,
        style,
        constraints.trim() || 'Özel kısıt yok.'
      );
    } finally {
      setCompletingSetup(false);
    }
  };

  const scenarioMeta: Record<ScenarioKey, { tag: string; bg: string }> = {
    A: { tag: 'Seçenek A · Sprint', bg: 'bg-blush/35' },
    B: { tag: 'Seçenek B · Önerilen', bg: 'bg-sage/35' },
    C: { tag: 'Seçenek C · Düşük Risk', bg: 'bg-misty/35' },
  };

  return (
    <div className="min-h-screen bg-vanilla text-lagoon flex items-center justify-center p-4 sm:p-6 lg:p-10">
      <div className="w-full max-w-[1280px] grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* SOL EDİTORYAL REHBER PANELİ */}
        <aside className="lg:col-span-5 bg-lagoon text-vanilla rounded-[26px] p-6 sm:p-8 flex flex-col justify-between gap-8">
          <div className="space-y-6">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-blush text-lagoon flex items-center justify-center shrink-0">
                  <Sprout className="w-5 h-5" />
                </div>
                <span className="font-display font-extrabold text-lg tracking-tight whitespace-nowrap">
                  Yol Haritam
                </span>
              </div>
              <button
                type="button"
                onClick={onOpenApiKeyModal}
                className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-display font-semibold text-vanilla flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <KeyRound className="w-3.5 h-3.5 text-blush" />
                <span>{hasUserApiKey(userApiKey) ? 'API Hazır' : 'API Anahtarı'}</span>
              </button>
            </div>

            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-misty">
                Kişisel Çalışma Asistanı ve Dijital Sera
              </p>
              <h1 className="font-display font-extrabold text-2xl sm:text-3xl leading-tight text-vanilla [text-wrap:balance]">
                {stage === 'auth'
                  ? 'Önce hesabını aç, ardından sana özel yol haritanı kur.'
                  : 'Şimdi hedefini seç ve çalışma temposunu belirle.'}
              </h1>
              <p className="text-sm text-vanilla/75 leading-relaxed">
                {stage === 'auth'
                  ? 'Hesabınla verilerin güvenle saklanır; devamında hedefine uygun günlük görevler, zaman blokları ve sera fidanın oluşturulur.'
                  : 'Hedefini ve haftalık çalışma süreni belirledikten sonra 3 senaryodan birini seçip ana panona geçebilirsin.'}
              </p>
            </div>

            {/* 3 Adımlı Yolculuk Göstergesi */}
            <ol className="space-y-3 pt-2">
              <li
                className={`p-3.5 rounded-2xl border transition ${
                  stage === 'auth'
                    ? 'bg-white/10 border-blush/50'
                    : 'bg-white/5 border-white/10 opacity-85'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs font-display font-bold">
                  <span className="flex items-center gap-2">
                    <span className="font-mono tabular-nums text-blush">01.</span>
                    <span>Giriş & Hesap Açma</span>
                  </span>
                  {stage === 'goal' ? (
                    <span className="text-sage flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Tamamlandı</span>
                    </span>
                  ) : (
                    <span className="text-blush">Şu anki adım</span>
                  )}
                </div>
              </li>

              <li
                className={`p-3.5 rounded-2xl border transition ${
                  stage === 'goal'
                    ? 'bg-white/10 border-blush/50'
                    : 'bg-white/5 border-white/10 opacity-65'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs font-display font-bold">
                  <span className="flex items-center gap-2">
                    <span className="font-mono tabular-nums text-blush">02.</span>
                    <span>Hedef Seçimi & Yol Haritası</span>
                  </span>
                  {stage === 'goal' && <span className="text-blush">Şu anki adım</span>}
                </div>
              </li>

              <li className="p-3.5 rounded-2xl border bg-white/5 border-white/10 opacity-60">
                <div className="flex items-center justify-between gap-2 text-xs font-display font-bold">
                  <span className="flex items-center gap-2">
                    <span className="font-mono tabular-nums text-sage">03.</span>
                    <span>Ana Pano, Geri Bildirim & Sera</span>
                  </span>
                </div>
              </li>
            </ol>
          </div>

          {/* Alt Botanik Fidan Önizlemesi */}
          <div className="bg-white/5 rounded-2xl p-4 border border-white/10 flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-vanilla/95 p-1.5 flex items-center justify-center shrink-0">
              <BotanicalSvg
                plant={starterPlant}
                growthPct={25}
                className="w-14 h-14"
              />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-display font-bold text-sage">
                İlk Sera Türün: {starterPlant.name}
              </p>
              <p className="text-xs text-misty mt-0.5 leading-relaxed">
                Hedefini seçtiğinde görevlerinle birlikte ilk fidanın da büyüyecek.
              </p>
            </div>
          </div>
        </aside>

        {/* SAĞ ETKİLEŞİMLİ ADIM ALANI */}
        <main className="lg:col-span-7 bg-cardwhite rounded-[26px] p-6 sm:p-8 border border-lagoon/10 flex flex-col justify-between">
          {stage === 'auth' ? (
            <div className="space-y-6 my-auto">
              {unverifiedEmail ? (
                /* E-posta Doğrulama Bekleniyor Ekranı */
                <div className="space-y-5">
                  <div className="w-12 h-12 rounded-2xl bg-blush/60 text-rosewood flex items-center justify-center">
                    <MailCheck className="w-6 h-6" />
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="font-display font-extrabold text-2xl text-lagoon">
                      E-posta Doğrulaması Bekleniyor
                    </h2>
                    <p className="text-sm text-lagoon/75 leading-relaxed">
                      <strong>{unverifiedEmail}</strong> adresine doğrulama bağlantısı gönderdik.
                      E-postandaki bağlantıya tıkladıktan sonra aşağıdaki butonla devam edebilirsin.
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      onClick={onCheckVerification}
                      className="px-4 py-2.5 rounded-xl bg-lagoon hover:bg-lagoon/90 text-vanilla text-xs font-display font-bold flex items-center gap-2 transition cursor-pointer whitespace-nowrap"
                    >
                      <RefreshCw className="w-3.5 h-3.5 text-blush" />
                      <span>Doğrulamayı Kontrol Et</span>
                    </button>
                    <button
                      type="button"
                      onClick={onResendVerification}
                      className="px-4 py-2.5 rounded-xl bg-vanilla hover:bg-blush/35 text-lagoon border border-lagoon/15 text-xs font-display font-bold transition cursor-pointer whitespace-nowrap"
                    >
                      Tekrar Gönder
                    </button>
                  </div>

                  <div className="pt-4 border-t border-lagoon/10 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <button
                      type="button"
                      onClick={onContinueUnverifiedLocal}
                      className="font-display font-bold text-rosewood underline cursor-pointer"
                    >
                      Şimdilik yerel modda hedef seçimine geç
                    </button>
                    <button
                      type="button"
                      onClick={onSignOutToAuth}
                      className="text-lagoon/65 hover:text-lagoon flex items-center gap-1 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Başka hesapla dene</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="text-xs font-semibold text-rosewood">
                        1. Adım · Hesap Erişimi
                      </span>
                      <h2 className="font-display font-extrabold text-2xl text-lagoon mt-0.5">
                        {authTab === 'login' ? 'Hesabına Giriş Yap' : 'Yeni Hesap Oluştur'}
                      </h2>
                    </div>

                    {/* Giriş / Hesap Aç Sekmesi */}
                    <div className="flex items-center gap-1 p-1 rounded-xl bg-vanilla border border-lagoon/10">
                      <button
                        type="button"
                        onClick={() => {
                          setAuthTab('login');
                          setAuthError(null);
                          setShowConsoleGuide(false);
                        }}
                        className={`px-3.5 py-2 rounded-lg text-xs font-display font-bold transition cursor-pointer whitespace-nowrap ${
                          authTab === 'login'
                            ? 'bg-lagoon text-vanilla'
                            : 'text-lagoon/70 hover:text-lagoon'
                        }`}
                      >
                        Giriş Yap
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthTab('register');
                          setAuthError(null);
                          setShowConsoleGuide(false);
                        }}
                        className={`px-3.5 py-2 rounded-lg text-xs font-display font-bold transition cursor-pointer whitespace-nowrap ${
                          authTab === 'register'
                            ? 'bg-lagoon text-vanilla'
                            : 'text-lagoon/70 hover:text-lagoon'
                        }`}
                      >
                        Hesap Aç
                      </button>
                    </div>
                  </div>

                  {/* Google ile Tek Tıkla Giriş / Hesap Açma */}
                  <button
                    type="button"
                    onClick={handleGoogleClick}
                    disabled={googleLoading}
                    className="w-full py-3 px-4 rounded-2xl bg-lagoon hover:bg-lagoon/90 text-vanilla font-display font-bold text-sm flex items-center justify-center gap-2.5 transition cursor-pointer whitespace-nowrap disabled:opacity-60"
                  >
                    {googleLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin text-blush" />
                    ) : (
                      <ShieldCheck className="w-4 h-4 text-blush" />
                    )}
                    <span>
                      {authTab === 'login'
                        ? 'Google Hesabıyla Giriş Yap'
                        : 'Google ile Hızlı Hesap Aç'}
                    </span>
                  </button>

                  <div className="flex items-center gap-3 text-xs text-lagoon/50">
                    <div className="h-px flex-1 bg-lagoon/10" />
                    <span>veya e-posta ile devam et</span>
                    <div className="h-px flex-1 bg-lagoon/10" />
                  </div>

                  {/* E-posta & Şifre Formu */}
                  <form onSubmit={handleAuthSubmit} className="space-y-3.5">
                    {authTab === 'register' && (
                      <div>
                        <label className="block text-xs font-bold text-lagoon mb-1">
                          Adın Soyadın
                        </label>
                        <input
                          type="text"
                          required
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="Örn: Zeynep Yılmaz"
                          className="w-full px-4 py-2.5 rounded-xl bg-vanilla/80 border border-lagoon/15 text-sm text-lagoon focus:outline-none focus:border-rosewood focus:bg-cardwhite"
                        />
                      </div>
                    )}

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-bold text-lagoon">E-posta Adresi</label>
                        {authTab === 'register' && checkingEmail && (
                          <span className="text-[11px] text-lagoon/60">Kontrol ediliyor...</span>
                        )}
                      </div>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          setEmailCheck(null);
                        }}
                        onBlur={() => {
                          if (authTab === 'register') void handleCheckEmailAddress();
                        }}
                        placeholder="ornek@gmail.com"
                        className="w-full px-4 py-2.5 rounded-xl bg-vanilla/80 border border-lagoon/15 text-sm text-lagoon focus:outline-none focus:border-rosewood focus:bg-cardwhite"
                      />
                      {authTab === 'register' && emailCheck && !emailCheck.valid && (
                        <div className="mt-1.5 text-xs text-rosewood flex flex-wrap items-center gap-2">
                          <span>{emailCheck.message}</span>
                          {emailCheck.suggestion && (
                            <button
                              type="button"
                              onClick={() => {
                                setEmail(emailCheck.suggestion!);
                                setEmailCheck(null);
                              }}
                              className="underline font-bold cursor-pointer"
                            >
                              {emailCheck.suggestion} kullan
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-lagoon mb-1">
                        Şifre (en az 6 karakter)
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full px-4 py-2.5 rounded-xl bg-vanilla/80 border border-lagoon/15 text-sm text-lagoon focus:outline-none focus:border-rosewood focus:bg-cardwhite"
                      />
                    </div>

                    {authError && (
                      <div className="p-3.5 rounded-2xl bg-blush/35 border border-rosewood/35 text-xs text-lagoon space-y-1.5">
                        <div className="flex items-start gap-2 font-semibold">
                          <AlertCircle className="w-4 h-4 text-rosewood shrink-0 mt-0.5" />
                          <span>{authError}</span>
                        </div>
                        {showConsoleGuide && (
                          <p className="text-[11px] text-lagoon/80 pl-6 leading-relaxed">
                            Firebase Console &gt; Authentication &gt; Sign-in method bölümünden{' '}
                            <strong>E-posta/Şifre</strong> sağlayıcısını etkinleştirebilir veya yukarıdaki{' '}
                            <strong>Google ile Giriş</strong> butonunu ya da aşağıdaki yerel modu kullanabilirsin.
                          </p>
                        )}
                        {showDomainGuide && (
                          <p className="text-[11px] text-lagoon/80 pl-6 leading-relaxed">
                            Firebase Console &gt; Authentication &gt; Settings &gt; Authorized domains
                            bölümüne bu alan adını ekleyebilir veya hemen aşağıdaki{' '}
                            <strong>Yerel Modda Devam Et</strong> seçeneğini kullanabilirsin.
                          </p>
                        )}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={authLoading}
                      className="w-full py-3 px-4 rounded-2xl bg-blush/75 hover:bg-blush text-lagoon font-display font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap disabled:opacity-60"
                    >
                      {authLoading ? (
                        <Loader2 className="w-4 h-4 animate-spin text-rosewood" />
                      ) : (
                        <UserPlus className="w-4 h-4 text-rosewood" />
                      )}
                      <span>
                        {authTab === 'login' ? 'E-posta ile Giriş Yap' : 'Hesap Oluştur ve İlerle'}
                      </span>
                    </button>
                  </form>

                  {/* Yerel / Misafir Girişi */}
                  <div className="pt-4 border-t border-lagoon/10">
                    {!guestModeOpen ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-lagoon/70">
                        <span>Hesap açmadan hemen denemek ister misin?</span>
                        <button
                          type="button"
                          onClick={() => setGuestModeOpen(true)}
                          className="font-display font-bold text-lagoon hover:text-rosewood underline cursor-pointer whitespace-nowrap"
                        >
                          Yerel Modda Devam Et
                        </button>
                      </div>
                    ) : (
                      <form onSubmit={handleGuestSubmit} className="space-y-2.5 bg-vanilla/70 p-3.5 rounded-2xl border border-lagoon/10">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-display font-bold text-lagoon">
                            Yerel Profil Bilgisi (Tarayıcında Saklanır)
                          </span>
                          <button
                            type="button"
                            onClick={() => setGuestModeOpen(false)}
                            className="text-xs text-lagoon/60 hover:text-lagoon cursor-pointer"
                          >
                            Kapat
                          </button>
                        </div>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            required
                            value={guestName}
                            onChange={(e) => setGuestName(e.target.value)}
                            placeholder="Adın (örn: Zeynep)"
                            className="flex-1 px-3.5 py-2 rounded-xl bg-cardwhite border border-lagoon/15 text-xs text-lagoon focus:outline-none focus:border-rosewood"
                          />
                          <button
                            type="submit"
                            className="py-2 px-4 rounded-xl bg-lagoon text-vanilla text-xs font-display font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <span>Hedef Seçimine Geç</span>
                            <ArrowRight className="w-3.5 h-3.5 text-blush" />
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                </>
              )}
            </div>
          ) : (
            /* ADIM 2: HEDEF SEÇİMİ & YOL HARİTASI OLUŞTURMA */
            <form onSubmit={handleLaunchDashboard} className="space-y-5 my-auto">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-lagoon/10">
                <div>
                  <span className="text-xs font-semibold text-rosewood">
                    2. Adım · Hedef & Strateji Seçimi
                  </span>
                  <h2 className="font-display font-extrabold text-2xl text-lagoon mt-0.5">
                    Hoş geldin{user?.displayName ? `, ${user.displayName.split(' ')[0]}` : ''}! Hedefin nedir?
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={onSignOutToAuth}
                  className="px-3 py-1.5 rounded-xl bg-vanilla hover:bg-blush/35 text-lagoon/80 text-xs font-display font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Girişe Dön</span>
                </button>
              </div>

              {/* Hızlı Hedef Önerileri */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-lagoon">
                  Hazır hedeflerden birini seç veya kendi hedefini yaz
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {GOAL_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setGoal(preset)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer whitespace-nowrap ${
                        goal === preset
                          ? 'bg-lagoon text-vanilla border-lagoon'
                          : 'bg-vanilla/70 hover:bg-vanilla text-lagoon border-lagoon/15'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  required
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  placeholder="Örn: C Programlama, Devre Analizi veya IELTS 7.5..."
                  className="w-full px-4 py-2.5 rounded-xl bg-vanilla/80 border border-lagoon/15 text-sm text-lagoon focus:outline-none focus:border-rosewood focus:bg-cardwhite"
                />
              </div>

              {/* Süre ve Öğrenme Tarzı */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-lagoon">Haftalık Çalışma Süresi</label>
                    <span className="text-xs font-display font-extrabold text-rosewood tabular-nums">
                      {hours} Saat
                    </span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={25}
                    value={hours}
                    onChange={(e) => setHours(Number(e.target.value))}
                    className="w-full accent-lagoon cursor-pointer mt-2"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-lagoon mb-1.5">
                    Öğrenme Tarzın (Çoklu Seçim)
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {LEARNING_STYLES.map((item) => {
                      const Icon = item.icon;
                      const active = selectedStyles.includes(item.label);
                      return (
                        <button
                          key={item.label}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleToggleStyle(item.label)}
                          className={`px-2.5 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1 transition cursor-pointer whitespace-nowrap ${
                            active
                              ? 'bg-lagoon text-vanilla border-lagoon'
                              : 'bg-vanilla/70 border-lagoon/15 text-lagoon/80 hover:bg-vanilla'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5 shrink-0" />
                          <span>{item.short}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-lagoon mb-1">
                  Kısıtların (Opsiyonel)
                </label>
                <input
                  type="text"
                  value={constraints}
                  onChange={(e) => setConstraints(e.target.value)}
                  placeholder="Örn: Hafta içi akşamları 1 saat müsaitim..."
                  className="w-full px-3.5 py-2 rounded-xl bg-vanilla/80 border border-lagoon/15 text-xs text-lagoon focus:outline-none focus:border-rosewood focus:bg-cardwhite"
                />
              </div>

              {/* İsteğe Bağlı AI ile Özelleştirme Satırı */}
              <div className="p-3.5 rounded-2xl bg-vanilla/75 border border-lagoon/10 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-lagoon/80">
                  <span className="font-display font-bold text-lagoon block">
                    Yapay Zeka ile Hedefe Özel 3 Strateji Üret
                  </span>
                  <span className="text-[11px] text-lagoon/65">
                    {lastLatencyMs !== null
                      ? `Son analiz ${lastLatencyMs} ms içinde hazırlandı.`
                      : 'Kendi Gemini API anahtarınla kişiselleştir veya aşağıdaki hazır planlardan seç.'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateAiScenarios}
                  disabled={generatingAi}
                  className="px-3.5 py-2 rounded-xl bg-cardwhite hover:bg-blush/35 text-lagoon border border-lagoon/15 text-xs font-display font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  {generatingAi ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-rosewood" />
                  ) : (
                    <Wand2 className="w-3.5 h-3.5 text-rosewood" />
                  )}
                  <span>{generatingAi ? 'Üretiliyor...' : 'AI ile Üret'}</span>
                </button>
              </div>

              {/* 3 Strateji Senaryosu Seçimi */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(['A', 'B', 'C'] as ScenarioKey[]).map((key) => {
                  const sc = config.scenarios[key];
                  const meta = scenarioMeta[key];
                  const active = selectedScenario === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSelectedScenario(key)}
                      className={`text-left p-3.5 rounded-2xl ${meta.bg} border-2 transition cursor-pointer ${
                        active ? 'border-lagoon' : 'border-transparent hover:border-lagoon/25'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px] font-display font-bold text-lagoon mb-1">
                        <span>{meta.tag}</span>
                        <span className="tabular-nums text-lagoon/70">{sc.duration}</span>
                      </div>
                      <p className="font-display font-bold text-sm text-lagoon leading-snug">
                        {sc.title}
                      </p>
                      <p className="text-[11px] text-lagoon/70 mt-1 line-clamp-2">{sc.pace}</p>
                    </button>
                  );
                })}
              </div>

              {/* Ana Ekrana Geçiş Butonu */}
              <button
                type="submit"
                disabled={completingSetup}
                className="w-full py-3.5 px-5 rounded-2xl bg-lagoon hover:bg-lagoon/90 text-vanilla font-display font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                {completingSetup ? (
                  <Loader2 className="w-4 h-4 animate-spin text-blush" />
                ) : (
                  <Sparkles className="w-4 h-4 text-blush" />
                )}
                <span>Yol Haritasını Başlat ve Ana Ekrana Geç</span>
                <ArrowRight className="w-4 h-4 text-blush" />
              </button>
            </form>
          )}
        </main>
      </div>
    </div>
  );
};
