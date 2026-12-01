import React from 'react';
import { ArrowLeft, Flower2, Lock, MessageSquareHeart, ShieldCheck, Sparkles } from 'lucide-react';
import { BOTANICAL_SPECIES, getGrowthStageInfo } from '../data/botanicalSpecies';
import { RoadmapConfig } from '../types';
import { BotanicalSvg } from './BotanicalSvg';

interface SeraViewProps {
  config: RoadmapConfig;
  onBackToDashboard: () => void;
}

export const SeraView: React.FC<SeraViewProps> = ({ config, onBackToDashboard }) => {
  const activePlant = BOTANICAL_SPECIES[config.activePlantIndex] || BOTANICAL_SPECIES[0];
  const stageInfo = getGrowthStageInfo(config.activePlantGrowth);
  const lockedCount = BOTANICAL_SPECIES.length - config.unlockedCount;

  return (
    <div className="lg:col-span-9 xl:col-span-10 flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div>
          <p className="text-xs font-semibold text-lagoon/65 mb-1 flex items-center gap-1.5">
            <Flower2 className="w-3.5 h-3.5 text-rosewood" />
            <span>Görev Odaklı Sıfır Suçluluk Botanik Sistemi</span>
          </p>
          <h1 className="font-display font-extrabold text-2xl text-lagoon">
            Dijital Sera ve Herbaryum Koleksiyonu
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs font-medium text-lagoon/75 tabular-nums">
            Her tamamlanan görev +%25 büyüme sağlar
          </span>
          <button
            type="button"
            onClick={onBackToDashboard}
            className="px-4 py-2 rounded-2xl bg-cardwhite hover:bg-vanilla text-lagoon border border-lagoon/15 text-xs font-display font-bold flex items-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Ana Panoya Dön</span>
          </button>
        </div>
      </div>

      {/* Aktif Bitki Vitrini + AI Botanik Mentor Notu */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7 bg-cardwhite rounded-[22px] p-6 border border-lagoon/10 flex flex-col sm:flex-row items-center gap-6">
          <div
            className={`w-32 h-32 rounded-3xl ${activePlant.cardBg} border border-lagoon/10 flex items-center justify-center shrink-0 animate-float-slow`}
          >
            <BotanicalSvg
              plant={activePlant}
              growthPct={config.activePlantGrowth}
              className="w-24 h-24"
            />
          </div>
          <div className="flex-1 w-full">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
              <span className="text-xs font-semibold text-lagoon/65">
                {activePlant.tier}
              </span>
              <span className="text-xs font-display font-extrabold text-rosewood tabular-nums">
                %{config.activePlantGrowth} Büyüme
              </span>
            </div>
            <h2 className="font-display font-extrabold text-xl text-lagoon">
              {activePlant.name}
            </h2>
            <p className="text-xs italic text-lagoon/60 mb-2">
              {activePlant.latin} · {stageInfo.label}
            </p>
            <p className="text-xs text-lagoon/80 leading-relaxed mb-3">
              {activePlant.meaning}
            </p>
            <div className="w-full h-2.5 rounded-full bg-vanilla border border-lagoon/10 overflow-hidden">
              <div
                style={{ width: `${config.activePlantGrowth}%` }}
                className="h-full rounded-full bg-gradient-to-r from-sage via-blush to-rosewood transition-all duration-300"
              />
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 bg-lagoon text-vanilla rounded-[22px] p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-display font-bold text-blush flex items-center gap-1.5">
                <MessageSquareHeart className="w-4 h-4" />
                <span>AI Botanik Mentor Notu</span>
              </span>
              <span className="text-[11px] text-misty">Otomatik Analiz</span>
            </div>
            <p className="text-xs sm:text-sm text-vanilla/90 leading-relaxed bg-white/5 p-4 rounded-2xl border border-white/10">
              “{config.latestBotanicalNote}”
            </p>
          </div>

          <div className="mt-4 pt-3 border-t border-white/10 flex items-start gap-2.5 text-xs text-misty">
            <ShieldCheck className="w-4 h-4 text-sage shrink-0 mt-0.5" />
            <span>
              <strong className="text-vanilla">Sıfır Suçluluk Kuralı:</strong> Programın
              aksadığında bitkilerin solmaz; yalnızca büyümesi duraklatılır ve geri
              döndüğünde kaldığı yerden devam eder.
            </span>
          </div>
        </div>
      </section>

      {/* 12 Tür Koleksiyonu */}
      <section>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3 px-1">
          <h2 className="font-display font-bold text-base text-lagoon">
            Sera Koleksiyonu (12 Özel Botanik Türü)
          </h2>
          <span className="text-xs font-semibold text-lagoon/70 tabular-nums">
            {config.unlockedCount} Tür Açıldı · {lockedCount} Tür Kilitli
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {BOTANICAL_SPECIES.map((plant, idx) => {
            const isUnlocked = idx < config.unlockedCount;
            const isCurrent = idx === config.activePlantIndex;
            const displayGrowth = isCurrent
              ? config.activePlantGrowth
              : isUnlocked
              ? 100
              : 0;

            return (
              <div
                key={plant.id}
                className={`rounded-[22px] p-5 border flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5 ${
                  isUnlocked
                    ? `${plant.cardBg} border-lagoon/15`
                    : 'bg-cardwhite/70 border-dashed border-lagoon/20 opacity-80'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-3 text-[11px] font-semibold">
                    <span
                      className={
                        isCurrent
                          ? 'text-lagoon font-bold'
                          : isUnlocked
                          ? 'text-lagoon/80'
                          : 'text-lagoon/50'
                      }
                    >
                      {isCurrent
                        ? 'Aktif Büyüyor'
                        : isUnlocked
                        ? 'Kilidi Açıldı'
                        : 'Kilitli Tür'}
                    </span>
                    {isUnlocked ? (
                      <Sparkles className="w-4 h-4 text-rosewood" />
                    ) : (
                      <Lock className="w-4 h-4 text-lagoon/40" />
                    )}
                  </div>

                  <div className="w-24 h-24 mx-auto my-2 rounded-2xl bg-cardwhite/75 flex items-center justify-center">
                    {isUnlocked ? (
                      <BotanicalSvg
                        plant={plant}
                        growthPct={displayGrowth}
                        className="w-20 h-20"
                      />
                    ) : (
                      <div className="text-center text-lagoon/35">
                        <Lock className="w-7 h-7 mx-auto mb-1" />
                        <span className="text-[10px] font-bold block">Tohum</span>
                      </div>
                    )}
                  </div>

                  <h3 className="font-display font-bold text-base text-lagoon text-center mt-2">
                    {plant.name}
                  </h3>
                  <p className="text-[11px] italic text-lagoon/60 text-center">
                    {plant.latin}
                  </p>
                  <p className="text-xs text-lagoon/75 text-center mt-2 leading-relaxed">
                    {plant.meaning}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-lagoon/10 text-center">
                  <span className="text-[11px] font-semibold text-lagoon/70">
                    {plant.tier}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
