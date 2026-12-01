import React from 'react';
import { BotanicalSpecies } from '../types';
import { getGrowthStageInfo } from '../data/botanicalSpecies';

interface BotanicalSvgProps {
  plant: BotanicalSpecies;
  growthPct: number;
  className?: string;
}

export const BotanicalSvg: React.FC<BotanicalSvgProps> = ({
  plant,
  growthPct,
  className = 'w-24 h-24',
}) => {
  const { stage } = getGrowthStageInfo(growthPct);
  const c1 = plant.accentHex;
  const c2 = plant.petalHex;

  if (stage === 1) {
    return (
      <svg viewBox="0 0 100 100" className={className} aria-label={`${plant.name} - Tohum`}>
        <path d="M28 65 H72 L66 88 H34 Z" fill="#B46A72" opacity="0.85" />
        <rect x="24" y="60" width="52" height="7" rx="3.5" fill="#2D3A47" />
        <ellipse cx="50" cy="56" rx="14" ry="5" fill="#A8B58A" />
        <circle cx="50" cy="50" r="5" fill={c2} />
      </svg>
    );
  }

  if (stage === 2) {
    return (
      <svg viewBox="0 0 100 100" className={className} aria-label={`${plant.name} - Filizlenme`}>
        <path d="M28 65 H72 L66 88 H34 Z" fill="#B46A72" opacity="0.85" />
        <rect x="24" y="60" width="52" height="7" rx="3.5" fill="#2D3A47" />
        <path d="M50 60 Q48 45 50 35" stroke="#2D3A47" strokeWidth="3.5" strokeLinecap="round" fill="none" />
        <path d="M50 46 Q35 38 36 30 Q47 32 50 46 Z" fill={c1} />
        <path d="M50 42 Q65 34 64 26 Q53 28 50 42 Z" fill={c2} />
      </svg>
    );
  }

  if (stage === 3) {
    return (
      <svg viewBox="0 0 100 100" className={className} aria-label={`${plant.name} - Yapraklı Dal`}>
        <path d="M28 65 H72 L66 88 H34 Z" fill="#B46A72" opacity="0.85" />
        <rect x="24" y="60" width="52" height="7" rx="3.5" fill="#2D3A47" />
        <path d="M50 60 Q46 40 50 22" stroke="#2D3A47" strokeWidth="4" strokeLinecap="round" fill="none" />
        <path d="M50 50 Q30 42 32 32 Q46 34 50 50 Z" fill={c1} />
        <path d="M50 44 Q70 36 68 26 Q54 28 50 44 Z" fill={c1} />
        <path d="M50 34 Q34 22 38 14 Q48 18 50 34 Z" fill={c2} />
        <circle cx="50" cy="20" r="6" fill={c2} />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 100 100" className={className} aria-label={`${plant.name} - Tam Çiçeklenme`}>
      <path d="M28 67 H72 L66 90 H34 Z" fill="#B46A72" />
      <rect x="24" y="62" width="52" height="7" rx="3.5" fill="#2D3A47" />
      <path d="M50 62 Q47 42 50 24" stroke="#2D3A47" strokeWidth="4" strokeLinecap="round" fill="none" />
      <path d="M50 52 Q28 45 30 34 Q45 36 50 52 Z" fill="#A8B58A" />
      <path d="M50 46 Q72 39 70 28 Q55 30 50 46 Z" fill="#A8B58A" />
      <circle cx="50" cy="22" r="14" fill={c1} opacity="0.9" />
      <circle cx="40" cy="26" r="8" fill={c2} opacity="0.85" />
      <circle cx="60" cy="26" r="8" fill={c2} opacity="0.85" />
      <circle cx="50" cy="14" r="8" fill={c2} opacity="0.85" />
      <circle cx="50" cy="22" r="5" fill="#FFF7E6" />
    </svg>
  );
};
