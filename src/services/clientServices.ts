import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  EmailCheckResult,
  EmailScanResult,
  RiskItem,
  RoadmapTask,
  ScenarioKey,
  ScenarioPlan,
} from '../types';

const MODEL_NAME = 'gemini-4-hydrogen';

export const ENV_GEMINI_API_KEY: string = (
  (import.meta.env.VITE_GEMINI_API_KEY as string | undefined) || ''
).trim();

export type ClientApiErrorCode =
  | 'API_KEY_REQUIRED'
  | 'API_KEY_INVALID'
  | 'RATE_LIMIT'
  | 'BAD_INPUT'
  | 'UNKNOWN';

export class ClientApiError extends Error {
  code: ClientApiErrorCode;

  constructor(message: string, code: ClientApiErrorCode = 'UNKNOWN') {
    super(message);
    this.name = 'ClientApiError';
    this.code = code;
  }
}

export function resolveEffectiveApiKey(userApiKey?: string): string {
  const custom = typeof userApiKey === 'string' ? userApiKey.trim() : '';
  if (custom) return custom;
  return ENV_GEMINI_API_KEY;
}

export function hasEffectiveApiKey(userApiKey?: string): boolean {
  return Boolean(resolveEffectiveApiKey(userApiKey));
}

export function getApiKeySource(userApiKey?: string): 'user' | 'env' | 'none' {
  if (typeof userApiKey === 'string' && userApiKey.trim()) return 'user';
  if (ENV_GEMINI_API_KEY) return 'env';
  return 'none';
}

function getBrowserGeminiClient(userApiKey?: string): GoogleGenAI {
  const apiKey = resolveEffectiveApiKey(userApiKey);
  if (!apiKey || apiKey.length > 256 || /\s/.test(apiKey)) {
    throw new ClientApiError(
      'AI özellikleri için tarayıcıdan kendi Gemini API anahtarınızı girin veya VITE_GEMINI_API_KEY tanımlayın.',
      'API_KEY_REQUIRED'
    );
  }
  return new GoogleGenAI({ apiKey });
}

function normalizeGeminiError(err: unknown, fallbackMessage: string): ClientApiError {
  if (err instanceof ClientApiError) return err;
  const msg = err instanceof Error ? err.message : fallbackMessage;
  if (/API_KEY_INVALID|API key not valid|PERMISSION_DENIED|UNAUTHENTICATED|401|403/i.test(msg)) {
    return new ClientApiError(
      'Girdiğiniz Gemini API anahtarı geçersiz veya yetkisiz görünüyor. Lütfen anahtarınızı kontrol edin.',
      'API_KEY_INVALID'
    );
  }
  if (/RESOURCE_EXHAUSTED|429|quota|rate limit/i.test(msg)) {
    return new ClientApiError(
      'API istek sınırına ulaşıldı. Lütfen kısa bir süre bekleyip tekrar deneyin.',
      'RATE_LIMIT'
    );
  }
  return new ClientApiError(msg || fallbackMessage, 'UNKNOWN');
}

const COMMON_DOMAIN_TYPOS: Record<string, string> = {
  'gamil.com': 'gmail.com',
  'gmial.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmail.co': 'gmail.com',
  'hotmal.com': 'hotmail.com',
  'hotmial.com': 'hotmail.com',
  'outlok.com': 'outlook.com',
  'outllok.com': 'outlook.com',
  'yaho.com': 'yahoo.com',
  'yhoo.com': 'yahoo.com',
  'icloud.co': 'icloud.com',
};

const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com',
  'guerrillamail.com',
  'tempmail.com',
  '10minutemail.com',
  'yopmail.com',
  'trashmail.com',
]);

interface DnsGoogleAnswer {
  type?: number;
  data?: string;
}

interface DnsGoogleResponse {
  Status?: number;
  Answer?: DnsGoogleAnswer[];
}

async function resolveMxOverHttps(
  domain: string,
  timeoutMs = 2500
): Promise<Array<{ priority: number; exchange: string }>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(
      `https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=MX`,
      { signal: controller.signal }
    );
    if (!res.ok) {
      throw new Error('MX sorgusu yanıt vermedi');
    }
    const payload = (await res.json()) as DnsGoogleResponse;
    const answers = Array.isArray(payload.Answer) ? payload.Answer : [];
    const parsed: Array<{ priority: number; exchange: string }> = [];

    for (const ans of answers) {
      if (ans.type === 15 && typeof ans.data === 'string') {
        const parts = ans.data.trim().split(/\s+/);
        if (parts.length >= 2) {
          const priority = Number.parseInt(parts[0], 10);
          const exchange = parts[1].replace(/\.$/, '');
          if (exchange) {
            parsed.push({
              priority: Number.isNaN(priority) ? 10 : priority,
              exchange,
            });
          }
        }
      }
    }

    parsed.sort((a, b) => a.priority - b.priority);
    return parsed;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkEmailInBrowser(emailInput: string): Promise<EmailCheckResult> {
  const startedAt = performance.now();
  const rawEmail = emailInput.trim().toLowerCase();
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  const syntaxValid = emailRegex.test(rawEmail);

  const elapsed = () => Math.max(1, Math.round(performance.now() - startedAt));

  if (!syntaxValid) {
    return {
      email: rawEmail,
      valid: false,
      syntaxValid: false,
      mxValid: false,
      disposable: false,
      suggestion: null,
      mxHosts: [],
      message: 'Geçersiz e-posta biçimi. Örnek: ad@ornek.com',
      latencyMs: elapsed(),
    };
  }

  const [localPart, domain] = rawEmail.split('@');
  const typoSuggestion = COMMON_DOMAIN_TYPOS[domain]
    ? `${localPart}@${COMMON_DOMAIN_TYPOS[domain]}`
    : null;

  if (DISPOSABLE_DOMAINS.has(domain)) {
    return {
      email: rawEmail,
      valid: false,
      syntaxValid: true,
      mxValid: false,
      disposable: true,
      suggestion: typoSuggestion,
      mxHosts: [],
      message: 'Geçici (tek kullanımlık) e-posta alan adları desteklenmiyor.',
      latencyMs: elapsed(),
    };
  }

  try {
    const mxRecords = await resolveMxOverHttps(domain, 2500);
    const mxHosts = mxRecords.slice(0, 3).map((r) => r.exchange);
    const mxValid = mxHosts.length > 0;

    return {
      email: rawEmail,
      valid: mxValid && !typoSuggestion,
      syntaxValid: true,
      mxValid,
      disposable: false,
      suggestion: typoSuggestion,
      mxHosts,
      message: typoSuggestion
        ? `Alan adı yazım hatası olabilir. Bunu mu demek istediniz: ${typoSuggestion}?`
        : mxValid
        ? `E-posta biçimi ve ${domain} posta sunucusu (MX) doğrulandı.`
        : `${domain} için aktif posta sunucusu kaydı bulunamadı.`,
      latencyMs: elapsed(),
    };
  } catch {
    return {
      email: rawEmail,
      valid: false,
      syntaxValid: true,
      mxValid: false,
      disposable: false,
      suggestion: typoSuggestion,
      mxHosts: [],
      message: typoSuggestion
        ? `Alan adı yazım hatası olabilir: ${typoSuggestion}`
        : `${domain} alan adı için MX posta sunucusu doğrulanamadı.`,
      latencyMs: elapsed(),
    };
  }
}

export async function scanEmailWithGemini(
  params: {
    subject: string;
    body: string;
    goal: string;
    dateKey: string;
  },
  userApiKey?: string
): Promise<EmailScanResult> {
  const startedAt = performance.now();
  const subject = params.subject.trim();
  const body = params.body.trim();
  const goal = params.goal.trim() || 'Genel Çalışma Planı';
  const dateKey = params.dateKey.trim() || '2026-12-01';

  if (!body && !subject) {
    throw new ClientApiError(
      'Lütfen kontrol edilecek e-posta konusunu veya metnini girin.',
      'BAD_INPUT'
    );
  }

  try {
    const ai = getBrowserGeminiClient(userApiKey);
    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: `Tarih: ${dateKey}\nHedef: ${goal}\nE-posta Konusu: ${subject || '(Belirtilmedi)'}\nE-posta İçeriği:\n${body}`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'Sen hızlı bir e-posta ve görev çıkarım asistanısın. Verilen e-posta veya duyuruyu Türkçe analiz et, aciliyetini belirle ve doğrudan programa eklenebilir net görevler/kaynaklar/zaman blokları çıkar. Yanıt kısa ve aksiyon odaklı olsun.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: {
              type: Type.STRING,
              description: 'E-postanın 1-2 cümlelik Türkçe özeti.',
            },
            urgency: { type: Type.STRING, enum: ['Yüksek', 'Orta', 'Düşük'] },
            extractedTasks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  kind: { type: Type.STRING, enum: ['daily', 'weekly', 'resource', 'timeline'] },
                  timeLabel: { type: Type.STRING },
                  title: { type: Type.STRING },
                  duration: { type: Type.STRING },
                  durationMins: { type: Type.INTEGER },
                  tag: { type: Type.STRING },
                  resourceType: { type: Type.STRING },
                },
                required: [
                  'kind',
                  'timeLabel',
                  'title',
                  'duration',
                  'durationMins',
                  'tag',
                  'resourceType',
                ],
              },
            },
          },
          required: ['summary', 'urgency', 'extractedTasks'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as Omit<
      EmailScanResult,
      'durationMs'
    >;
    return {
      ...parsed,
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
    };
  } catch (err) {
    throw normalizeGeminiError(err, 'E-posta analizi sırasında hata oluştu.');
  }
}

export async function generateRoadmapWithGemini(
  params: {
    goal: string;
    hours: number;
    style: string;
    constraints: string;
  },
  userApiKey?: string
): Promise<{
  scenarios: Record<ScenarioKey, ScenarioPlan>;
  risks: RiskItem[];
  durationMs: number;
}> {
  const startedAt = performance.now();
  const goal = params.goal.trim();
  const hours = Number(params.hours) || 6;
  const style = params.style.trim() || 'Uygulama / Proje';
  const constraints = params.constraints.trim() || 'Özel kısıt yok.';

  if (!goal) {
    throw new ClientApiError('Lütfen bir hedef veya proje girin.', 'BAD_INPUT');
  }

  const scenarioSchema = {
    type: Type.OBJECT,
    properties: {
      title: { type: Type.STRING },
      duration: { type: Type.STRING },
      pace: { type: Type.STRING },
      desc: { type: Type.STRING },
      dailyTasks: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            time: { type: Type.STRING },
            title: { type: Type.STRING },
            duration: { type: Type.STRING },
            durationMins: { type: Type.INTEGER },
          },
          required: ['time', 'title', 'duration', 'durationMins'],
        },
      },
      weeklyTasks: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            week: { type: Type.STRING },
            title: { type: Type.STRING },
            duration: { type: Type.STRING },
            durationMins: { type: Type.INTEGER },
          },
          required: ['week', 'title', 'duration', 'durationMins'],
        },
      },
      resources: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            type: { type: Type.STRING },
            title: { type: Type.STRING },
            duration: { type: Type.STRING },
            durationMins: { type: Type.INTEGER },
            tag: { type: Type.STRING },
          },
          required: ['type', 'title', 'duration', 'durationMins', 'tag'],
        },
      },
    },
    required: ['title', 'duration', 'pace', 'desc', 'dailyTasks', 'weeklyTasks', 'resources'],
  };

  try {
    const ai = getBrowserGeminiClient(userApiKey);
    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: `Hedef: ${goal}\nHaftalık Süre: ${hours} saat\nÖğrenme Tarzı: ${style}\nKısıtlar: ${constraints}`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction: `Sen "Akıllı Yol Haritası ve Risk Analiz Asistanı"sın. Kullanıcının hedefi, haftalık saati (${hours} saat), tarzı (${style}) ve kısıtlarına göre Tree of Thoughts tekniğiyle 3 net strateji üret: A (Hızlı & Yoğun), B (Dengeli & Sürdürülebilir), C (Esnek & Düşük Riskli). Her senaryoya 2-3 günlük görev, 2-3 haftalık hedef ve 2-3 kaynak ekle. Ardından Self-Critique ile 2 gerçekçi risk ve çözüm önerisi yaz. Kısa, pratik ve doğal Türkçe üret.`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            scenarios: {
              type: Type.OBJECT,
              properties: {
                A: scenarioSchema,
                B: scenarioSchema,
                C: scenarioSchema,
              },
              required: ['A', 'B', 'C'],
            },
            risks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  detail: { type: Type.STRING },
                },
                required: ['title', 'detail'],
              },
            },
          },
          required: ['scenarios', 'risks'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      scenarios: Record<ScenarioKey, ScenarioPlan>;
      risks: RiskItem[];
    };
    return {
      ...parsed,
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
    };
  } catch (err) {
    throw normalizeGeminiError(err, 'Yol haritası üretilirken hata oluştu.');
  }
}

export interface RevisePlanResponse {
  reply: string;
  feedbackSummary: string;
  updatedDailyTasks: Array<{
    timeLabel: string;
    title: string;
    duration: string;
    durationMins: number;
    done: boolean;
    changeReason: string;
  }>;
  updatedTimelineBlocks: Array<{
    timeLabel: string;
    title: string;
    duration: string;
    durationMins: number;
    tag: string;
    changeReason: string;
  }>;
  addedResources: Array<{
    resourceType: string;
    title: string;
    duration: string;
    durationMins: number;
    tag: string;
    changeReason: string;
  }>;
  durationMs: number;
}

export async function revisePlanWithGemini(
  params: {
    feedback: string;
    goal: string;
    style: string;
    dateKey: string;
    currentTasks: RoadmapTask[];
    weeklyTasks: RoadmapTask[];
    resources: RoadmapTask[];
  },
  userApiKey?: string
): Promise<RevisePlanResponse> {
  const startedAt = performance.now();
  const feedback = params.feedback.trim();
  if (!feedback) {
    throw new ClientApiError('Lütfen AI asistanına bir geri bildirim yazın.', 'BAD_INPUT');
  }

  try {
    const ai = getBrowserGeminiClient(userApiKey);
    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: JSON.stringify({
        feedback,
        goal: params.goal || 'Çalışma Planı',
        style: params.style || 'Uygulama / Proje',
        dateKey: params.dateKey || '2026-12-01',
        currentDailyTasks: params.currentTasks.map((t) => ({
          timeLabel: t.timeLabel,
          title: t.title,
          duration: t.duration,
          durationMins: t.durationMins,
          done: Boolean(t.done),
        })),
        weeklyTasks: params.weeklyTasks.slice(0, 6).map((t) => ({
          timeLabel: t.timeLabel,
          title: t.title,
          duration: t.duration,
          done: Boolean(t.done),
        })),
        resources: params.resources.slice(0, 6).map((r) => ({
          resourceType: r.resourceType,
          title: r.title,
          tag: r.tag,
        })),
      }),
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'Sen "Akıllı Yol Haritası" canlı revizyon asistanısın. Kullanıcının geri bildirimine (feedback) göre tamamlanmış (done: true) görevleri KORU, kalan veya yeni eklenmesi gereken görevleri ve zaman bloklarını güncelle. Her değişen veya eklenen öğe için kısa bir "changeReason" alanı yaz ki programda kullanıcının verdiği geri bildirimin etkisi doğrudan görünsün. Türkçe ve net yanıt ver.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply: {
              type: Type.STRING,
              description: 'Kullanıcıya kısa, motive edici revizyon cevabı.',
            },
            feedbackSummary: {
              type: Type.STRING,
              description: 'Program üst bandında gösterilecek 1 cümlelik özet.',
            },
            updatedDailyTasks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  timeLabel: { type: Type.STRING },
                  title: { type: Type.STRING },
                  duration: { type: Type.STRING },
                  durationMins: { type: Type.INTEGER },
                  done: { type: Type.BOOLEAN },
                  changeReason: { type: Type.STRING },
                },
                required: [
                  'timeLabel',
                  'title',
                  'duration',
                  'durationMins',
                  'done',
                  'changeReason',
                ],
              },
            },
            updatedTimelineBlocks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  timeLabel: { type: Type.STRING },
                  title: { type: Type.STRING },
                  duration: { type: Type.STRING },
                  durationMins: { type: Type.INTEGER },
                  tag: { type: Type.STRING },
                  changeReason: { type: Type.STRING },
                },
                required: [
                  'timeLabel',
                  'title',
                  'duration',
                  'durationMins',
                  'tag',
                  'changeReason',
                ],
              },
            },
            addedResources: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  resourceType: { type: Type.STRING },
                  title: { type: Type.STRING },
                  duration: { type: Type.STRING },
                  durationMins: { type: Type.INTEGER },
                  tag: { type: Type.STRING },
                  changeReason: { type: Type.STRING },
                },
                required: [
                  'resourceType',
                  'title',
                  'duration',
                  'durationMins',
                  'tag',
                  'changeReason',
                ],
              },
            },
          },
          required: [
            'reply',
            'feedbackSummary',
            'updatedDailyTasks',
            'updatedTimelineBlocks',
            'addedResources',
          ],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as Omit<
      RevisePlanResponse,
      'durationMs'
    >;
    return {
      ...parsed,
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
    };
  } catch (err) {
    throw normalizeGeminiError(err, 'Canlı revizyon sırasında hata oluştu.');
  }
}
