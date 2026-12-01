export type ViewName = 'dashboard' | 'builder' | 'sera';
export type TaskTab = 'daily' | 'weekly' | 'resources';
export type TaskKind = 'daily' | 'weekly' | 'resource' | 'timeline';
export type TaskSource = 'manual' | 'ai' | 'ai-feedback' | 'email-scan';
export type ScenarioKey = 'A' | 'B' | 'C';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: string;
  emailVerified: boolean;
}

export interface RoadmapTask {
  id: string;
  kind: TaskKind;
  dateKey: string; // e.g. '2026-12-01' for daily/timeline, 'general' for weekly/resource
  timeLabel: string;
  title: string;
  duration: string;
  durationMins: number;
  tag: string;
  resourceType: string;
  done: boolean;
  source: TaskSource;
  feedbackNote: string;
}

export interface FeedbackEntry {
  id: string;
  userPrompt: string;
  aiReply: string;
  feedbackSummary: string;
  affectedCount: number;
  dateKey: string;
  durationMs: number;
  createdAtIso: string;
}

export interface ScenarioTaskSeed {
  time?: string;
  week?: string;
  type?: string;
  title: string;
  duration: string;
  durationMins: number;
  tag?: string;
}

export interface ScenarioPlan {
  title: string;
  duration: string;
  pace: string;
  desc: string;
  dailyTasks: Array<{ time: string; title: string; duration: string; durationMins: number }>;
  weeklyTasks: Array<{ week: string; title: string; duration: string; durationMins: number }>;
  resources: Array<{ type: string; title: string; duration: string; durationMins: number; tag: string }>;
}

export interface RiskItem {
  title: string;
  detail: string;
}

export interface ChartDay {
  day: string;
  mins: number;
  active: boolean;
}

export interface RoadmapConfig {
  goal: string;
  hours: number;
  style: string;
  constraints: string;
  activeScenarioKey: ScenarioKey;
  activePlantIndex: number;
  activePlantGrowth: number;
  unlockedCount: number;
  awardedTaskIds: string[];
  latestBotanicalNote: string;
  weeklyChartMinutes: ChartDay[];
  scenarios: Record<ScenarioKey, ScenarioPlan>;
  risks: RiskItem[];
}

export interface BotanicalSpecies {
  id: string;
  name: string;
  latin: string;
  tier: string;
  meaning: string;
  cardBg: string;
  accentHex: string;
  petalHex: string;
  aiUnlockNote: string;
}

export interface EmailCheckResult {
  email: string;
  valid: boolean;
  syntaxValid: boolean;
  mxValid: boolean;
  disposable: boolean;
  suggestion: string | null;
  mxHosts: string[];
  message: string;
  latencyMs: number;
}

export interface ExtractedEmailTask {
  kind: TaskKind;
  timeLabel: string;
  title: string;
  duration: string;
  durationMins: number;
  tag: string;
  resourceType: string;
}

export interface EmailScanResult {
  summary: string;
  urgency: 'Yüksek' | 'Orta' | 'Düşük';
  extractedTasks: ExtractedEmailTask[];
  durationMs: number;
}

export interface ChatBubble {
  id: string;
  role: 'user' | 'ai' | 'botanical';
  text: string;
  meta?: string;
}
