import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Code2,
  GitBranch,
  KeyRound,
  Loader2,
  PlayCircle,
  ShieldAlert,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { RiskItem, RoadmapConfig, ScenarioKey, ScenarioPlan } from '../types';
import {
  ClientApiError,
  generateRoadmapWithGemini,
  hasUserApiKey,
  MISSING_API_KEY_MESSAGE,
} from '../services/clientServices';

interface BuilderViewProps {
  config: RoadmapConfig;
  userApiKey: string;
  onOpenApiKeyModal: () => void;
  onApplyScenario: (key: ScenarioKey, goal: string, hours: number, style: string, constraints: string) => void;
  onUpdateGeneratedPlan: (
    goal: string,
    hours: number,
    style: string,
    constraints: string,
    scenarios: Record<ScenarioKey, ScenarioPlan>,
    risks: RiskItem[]
  ) => void;
  onBackToDashboard: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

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

export const BuilderView: React.FC<BuilderViewProps> = ({
  config,
  userApiKey,
  onOpenApiKeyModal,
  onApplyScenario,
  onUpdateGeneratedPlan,
  onBackToDashboard,
  onNotify,
}) => {
  const [goal, setGoal] = useState(config.goal === 'İlk Odak Hedefim' ? '' : config.goal);
  const [hours, setHours] = useState(config.hours);
  const [selectedStyles, setSelectedStyles] = useState<string[]>(() =>
    parseSelectedStyles(config.style || 'Uygulama / Proje')
  );
  const style = selectedStyles.join(' + ');
  const [constraints, setConstraints] = useState(config.constraints);
  const [loading, setLoading] = useState(false);
  const [lastLatencyMs, setLastLatencyMs] = useState<number | null>(null);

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

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanGoal = goal.trim();
    if (!cleanGoal) {
      onNotify('Lütfen bir hedef veya proje adı girin.', true);
      return;
    }

    if (!hasUserApiKey(userApiKey)) {
      onNotify(MISSING_API_KEY_MESSAGE, true);
      onOpenApiKeyModal();
      return;
    }

    setLoading(true);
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

      onUpdateGeneratedPlan(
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
          `AI servisi şu an yoğun olduğu için hedefinize özel 3 strateji ve risk analizi yerel olarak hazırlandı!`
        );
      } else {
        onNotify(
          `3 strateji ve risk analizi ${data.durationMs ? `${data.durationMs} ms içinde ` : ''}üretildi!`
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Yol haritası üretilemedi.';
      onNotify(msg, true);
      if (
        err instanceof ClientApiError &&
        (err.code === 'API_KEY_REQUIRED' || err.code === 'API_KEY_INVALID')
      ) {
        onOpenApiKeyModal();
      }
    } finally {
      setLoading(false);
    }
  };

  const scenarioMeta: Record<ScenarioKey, { tag: string; bg: string }> = {
    A: { tag: 'Seçenek A · Sprint', bg: 'bg-blush/40' },
    B: { tag: 'Seçenek B · Önerilen', bg: 'bg-sage/35' },
    C: { tag: 'Seçenek C · Düşük Risk', bg: 'bg-misty/35' },
  };

  return (
    <div className="lg:col-span-9 xl:col-span-10 flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div>
          <p className="text-xs font-semibold text-lagoon/65 mb-1 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-rosewood" />
            <span>Düşük Düşünme Süreli Hızlı Strateji Üreticisi</span>
            {lastLatencyMs !== null && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-lagoon">
                  Son yanıt: {lastLatencyMs} ms
                </span>
              </>
            )}
          </p>
          <h1 className="font-display font-extrabold text-2xl text-lagoon">
            Yeni Yol Haritası ve Strateji Oluşturucu
          </h1>
        </div>

        <button
          type="button"
          onClick={onBackToDashboard}
          className="px-4 py-2 rounded-2xl bg-cardwhite hover:bg-vanilla text-lagoon border border-lagoon/15 text-xs font-display font-bold flex items-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Ana Panoya Dön</span>
        </button>
      </div>

      {/* Parametre Formu */}
      <section className="bg-cardwhite rounded-[22px] p-5 sm:p-6 border border-lagoon/10">
        <form onSubmit={handleGenerate} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-lagoon mb-1.5">
                Hedefin veya Projen Nedir?
              </label>
              <input
                type="text"
                required
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="Örn: C Programlama, Devre Analizi veya Gömülü Sistemler"
                className="w-full px-4 py-2.5 rounded-2xl bg-vanilla/80 border border-lagoon/15 text-sm text-lagoon focus:outline-none focus:border-rosewood focus:bg-cardwhite transition"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-bold text-lagoon">Haftalık Süre</label>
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
                className="w-full accent-lagoon cursor-pointer mt-2.5"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-lagoon mb-1.5">
                Tercih Ettiğin Öğrenme Tarzı (Çoklu Seçim)
              </label>
              <div className="grid grid-cols-3 gap-2">
                {LEARNING_STYLES.map((item) => {
                  const Icon = item.icon;
                  const active = selectedStyles.includes(item.label);
                  return (
                    <button
                      key={item.label}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleToggleStyle(item.label)}
                      className={`px-3 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-lagoon text-vanilla border-lagoon'
                          : 'bg-vanilla/70 border-lagoon/15 text-lagoon/80 hover:bg-vanilla'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.short}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-lagoon mb-1.5">
                Kısıtların ve Mevcut Seviyen
              </label>
              <input
                type="text"
                value={constraints}
                onChange={(e) => setConstraints(e.target.value)}
                placeholder="Örn: Hafta içi akşamları 1 saat müsaitim, başlangıç seviyesindeyim..."
                className="w-full px-4 py-2.5 rounded-xl bg-vanilla/80 border border-lagoon/15 text-sm text-lagoon focus:outline-none focus:border-rosewood focus:bg-cardwhite transition"
              />
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-lagoon/65">
              <span>
                Düşük düşünme modunda 3 senaryo ve risk analizi kendi API anahtarınızla
                hızlıca üretilir.
              </span>
              <button
                type="button"
                onClick={onOpenApiKeyModal}
                className="inline-flex items-center gap-1 font-display font-bold text-rosewood underline cursor-pointer whitespace-nowrap"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>
                  {hasUserApiKey(userApiKey)
                    ? 'API Anahtarını Değiştir'
                    : 'Kendi API Anahtarını Gir'}
                </span>
              </button>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2.5 rounded-2xl bg-lagoon hover:bg-lagoon/90 text-vanilla font-display font-bold text-sm flex items-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin text-blush" />
              ) : (
                <Wand2 className="w-4 h-4 text-blush" />
              )}
              <span>
                {loading
                  ? 'Hızlı Analiz Üretiliyor...'
                  : '3 Strateji & Risk Analizi Üret'}
              </span>
            </button>
          </div>
        </form>
      </section>

      {/* 3 Senaryo Kartı */}
      <section>
        <h2 className="font-display font-bold text-base text-lagoon mb-3 px-1 flex items-center gap-2">
          <GitBranch className="w-4 h-4 text-rosewood" />
          <span>Üretilen 3 Strateji Senaryosu</span>
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(['A', 'B', 'C'] as ScenarioKey[]).map((key) => {
            const sc = config.scenarios[key];
            const meta = scenarioMeta[key];
            const isSelected = config.activeScenarioKey === key;

            return (
              <div
                key={key}
                className={`rounded-[22px] p-5 ${meta.bg} border-2 flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5 ${
                  isSelected ? 'border-lagoon' : 'border-transparent'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2.5 text-xs">
                    <span className="font-display font-bold text-lagoon">
                      {meta.tag}
                    </span>
                    <span className="font-semibold text-lagoon/75 tabular-nums">
                      {sc.duration}
                    </span>
                  </div>
                  <h3 className="font-display font-bold text-lg text-lagoon leading-snug">
                    {sc.title}
                  </h3>
                  <p className="text-xs font-semibold text-lagoon/70 mt-1 mb-2.5">
                    {sc.pace}
                  </p>
                  <p className="text-xs text-lagoon/85 leading-relaxed mb-4">
                    {sc.desc}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onApplyScenario(
                      key,
                      goal.trim() || config.goal,
                      hours,
                      style,
                      constraints.trim() || config.constraints
                    )
                  }
                  className={`w-full py-2.5 px-4 rounded-xl font-display font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap ${
                    isSelected
                      ? 'bg-lagoon text-vanilla'
                      : 'bg-cardwhite/90 hover:bg-lagoon hover:text-vanilla text-lagoon'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    {isSelected
                      ? 'Panoda Aktif · Yeniden Aktar'
                      : 'Bu Planı Panoya Aktar'}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Self-Critique Risk Analizi */}
      <section className="bg-cardwhite rounded-[22px] p-5 sm:p-6 border border-rosewood/35">
        <div className="flex items-center gap-2.5 mb-3">
          <div className="w-9 h-9 rounded-2xl bg-rosewood/15 text-rosewood flex items-center justify-center">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display font-bold text-base text-lagoon">
              Risk Analizi ve Kritik Uyarılar
            </h3>
            <p className="text-xs text-lagoon/65">
              Planını aksatabilecek darboğazlar ve öğrenme tuzakları için otomatik kontrol
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 mt-3">
          {config.risks.map((risk, idx) => (
            <div
              key={`${risk.title}-${idx}`}
              className="p-4 rounded-2xl bg-blush/25 border border-rosewood/20"
            >
              <h4 className="font-display font-bold text-xs text-rosewood flex items-center gap-1.5 mb-1">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{risk.title}</span>
              </h4>
              <p className="text-xs text-lagoon/85 leading-relaxed">{risk.detail}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
