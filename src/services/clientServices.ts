import { GoogleGenAI, Type } from '@google/genai';
import {
  EmailCheckResult,
  EmailScanResult,
  RiskItem,
  RoadmapTask,
  ScenarioKey,
  ScenarioPlan,
} from '../types';
import { getTodayDateKey, WEEK_DAY_NAMES } from '../data/defaultRoadmap';

const MODEL_NAME = 'gemini-3.5-flash-lite';
const SECONDARY_FALLBACK_MODEL = 'gemini-3.8-flash';

export const MISSING_API_KEY_MESSAGE =
  'AI özelliklerini kullanmak için kendi Gemini API anahtarınızı girin, buradan ücretsiz alabilirsiniz: https://aistudio.google.com/apikey';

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

export function hasUserApiKey(userApiKey?: string): boolean {
  return typeof userApiKey === 'string' && userApiKey.trim().length > 0;
}

function getBrowserGeminiClient(userApiKey?: string): GoogleGenAI {
  const apiKey = typeof userApiKey === 'string' ? userApiKey.trim() : '';
  if (!apiKey || apiKey.length > 256 || /\s/.test(apiKey)) {
    throw new ClientApiError(MISSING_API_KEY_MESSAGE, 'API_KEY_REQUIRED');
  }
  return new GoogleGenAI({ apiKey });
}

function extractRawErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

function isAuthOrKeyError(err: unknown): boolean {
  const status = typeof err === 'object' && err && 'status' in err ? Number((err as { status: unknown }).status) : 0;
  const msg = extractRawErrorMessage(err);
  return (
    status === 401 ||
    status === 403 ||
    /API_KEY_INVALID|API key not valid|PERMISSION_DENIED|UNAUTHENTICATED/i.test(msg)
  );
}

function normalizeGeminiError(err: unknown, fallbackMessage: string): ClientApiError {
  if (err instanceof ClientApiError) return err;
  const msg = extractRawErrorMessage(err);
  if (isAuthOrKeyError(err)) {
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
  if (/503|UNAVAILABLE|high demand|overloaded/i.test(msg)) {
    return new ClientApiError(
      'AI sunucuları şu anda yoğun. Kısa süre sonra tekrar deneyebilirsiniz.',
      'UNKNOWN'
    );
  }
  // Ham JSON hata gövdesini doğrudan kullanıcıya gösterme
  if (msg.trim().startsWith('{')) {
    return new ClientApiError(fallbackMessage, 'UNKNOWN');
  }
  return new ClientApiError(msg || fallbackMessage, 'UNKNOWN');
}

interface GenerateConfigBase {
  systemInstruction: string;
  responseMimeType: string;
  responseSchema: unknown;
}

function parseModelJson<T>(rawText?: string): T {
  const trimmed = (rawText ?? '').trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fencedMatch ? fencedMatch[1] : trimmed)
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(candidate || '{}') as T;
}

async function callGeminiWithFallback<T>(
  ai: GoogleGenAI,
  contents: string,
  config: GenerateConfigBase,
  validate: (parsed: T) => boolean
): Promise<T> {
  const invokeAndParse = async (model: string): Promise<T> => {
    const response = await ai.models.generateContent({
      model,
      contents,
      config: config as Parameters<typeof ai.models.generateContent>[0]['config'],
    });
    const parsed = parseModelJson<T>(response.text);
    if (!validate(parsed)) {
      throw new Error(`Eksik veya geçersiz model çıktısı (${model})`);
    }
    return parsed;
  };

  try {
    return await invokeAndParse(MODEL_NAME);
  } catch (primaryErr) {
    if (isAuthOrKeyError(primaryErr)) {
      throw primaryErr;
    }
    // Birincil gemini-3.5-flash-lite başarısız olursa hemen yerel şablona düşme; ikinci gerçek API isteğini gemini-3.8-flash'a at
    return await invokeAndParse(SECONDARY_FALLBACK_MODEL);
  }
}

function buildLocalFallbackRoadmap(params: {
  goal: string;
  hours: number;
  style: string;
  constraints: string;
}): {
  scenarios: Record<ScenarioKey, ScenarioPlan>;
  risks: RiskItem[];
} {
  const { goal, hours, style, constraints } = params;
  const hasVideo = style.includes('Video');
  const hasDoc = style.includes('Doküman');
  const hasPractice = style.includes('Uygulama') || (!hasVideo && !hasDoc);
  const hasEveningConstraint = /akşam|gece|işten|okul|hafta içi/i.test(constraints);
  const slotMorning = hasEveningConstraint ? '19:00' : '09:30';
  const slotMid = hasEveningConstraint ? '20:15' : '14:00';
  const slotEvening = hasEveningConstraint ? '21:15' : '19:30';

  const sprintWeeklyHours = Math.min(25, Math.max(hours + 2, Math.round(hours * 1.35)));
  const balancedDailyMins = Math.min(120, Math.max(35, Math.round((hours * 60) / 5)));
  const flexWeeklyHours = Math.max(2, Math.round(hours * 0.75));
  const hasCustomConstraints =
    constraints && constraints !== 'Özel kısıt yok.';

  const buildStyleResources = (prefix: string) => {
    const list: Array<{ type: string; title: string; duration: string; durationMins: number; tag: string }> = [];
    if (hasVideo) {
      list.push({
        type: 'Video',
        title: `${goal}: ${prefix} Video Anlatım Serisi`,
        duration: '40 dk',
        durationMins: 40,
        tag: 'İzleme',
      });
    }
    if (hasDoc) {
      list.push({
        type: 'Doküman',
        title: `${goal}: ${prefix} Özet Rehber ve Kavram Notları`,
        duration: '30 dk',
        durationMins: 30,
        tag: 'Okuma',
      });
    }
    if (hasPractice || list.length < 2) {
      list.push({
        type: 'Uygulama',
        title: `${goal}: ${prefix} Uygulama Alıştırma Seti`,
        duration: '50 dk',
        durationMins: 50,
        tag: 'Pratik',
      });
    }
    if (list.length < 2) {
      list.push({
        type: 'Doküman',
        title: `${goal}: Hızlı Başvuru Kontrol Listesi`,
        duration: '20 dk',
        durationMins: 20,
        tag: 'Okuma',
      });
    }
    return list;
  };

  const sprintDailyMins = Math.min(150, Math.max(45, Math.round((sprintWeeklyHours * 60) / 7)));
  const flexDailyMins = Math.min(90, Math.max(20, Math.round((flexWeeklyHours * 60) / 7)));

  const buildSevenDayPlan = (
    dailyMins: number,
    tasksByDay: string[]
  ): Array<{ week: string; title: string; duration: string; durationMins: number }> =>
    WEEK_DAY_NAMES.map((dayName, idx) => ({
      week: dayName,
      title: tasksByDay[idx],
      duration: `${dailyMins} dk`,
      durationMins: dailyMins,
    }));

  const scenarios: Record<ScenarioKey, ScenarioPlan> = {
    A: {
      title: `${goal} · Hızlı & Yoğun 7 Gün`,
      duration: '1 Hafta · 7 Gün',
      pace: `Yüksek Tempo · Haftalık ~${sprintWeeklyHours} saat`,
      desc: `${goal} hedefini 7 gün içinde somut çıktıya dönüştürmek için yoğun odak bloklarıyla kurgulanan hızlandırılmış 1 haftalık rota.${
        hasCustomConstraints ? ` (${constraints})` : ''
      }`,
      dailyTasks: [
        {
          time: slotMorning,
          title: `${goal}: Çekirdek kavramları hızlıca tara ve ana notları çıkar`,
          duration: '45 dk',
          durationMins: 45,
        },
        {
          time: slotMid,
          title: `${goal}: Odaklı uygulama ve örnek çözüm turu`,
          duration: '50 dk',
          durationMins: 50,
        },
        {
          time: slotEvening,
          title: `${goal}: Mini sprint çıktısı ve hata kontrolü`,
          duration: '35 dk',
          durationMins: 35,
        },
      ],
      weeklyTasks: buildSevenDayPlan(sprintDailyMins, [
        `${goal}: Hedef belirleme ve çekirdek kavramlara hızlı giriş`,
        `${goal}: Temel yapıtaşları ve ilk odaklı uygulama`,
        `${goal}: Orta seviye konular ve problem çözme sprinti`,
        `${goal}: Gerçek örnek üzerinde yoğun pratik geliştirme`,
        `${goal}: İleri seviye alıştırmalar ve hata kontrolü`,
        `${goal}: Ana çıktı/proje tamamlama ve test`,
        `${goal}: Haftalık genel tekrar ve final teslimi`,
      ]),
      resources: buildStyleResources('Yoğun'),
    },
    B: {
      title: `${goal} · Dengeli 7 Günlük Plan`,
      duration: '1 Hafta · 7 Gün',
      pace: `Dengeli Tempo · Haftalık ${hours} saat (${balancedDailyMins} dk/gün)`,
      desc: `Haftalık ${hours} saatlik bütçeni aşmadan ${style} tercihine göre 7 güne dengeli yayılan 1 haftalık yol haritası.${
        hasCustomConstraints ? ` Kısıt notu: ${constraints}` : ''
      }`,
      dailyTasks: [
        {
          time: slotMorning,
          title: `${goal}: Konu temeli ve yapılandırılmış öğrenme bloğu`,
          duration: `${balancedDailyMins} dk`,
          durationMins: balancedDailyMins,
        },
        {
          time: slotMid,
          title: `${goal}: Pekiştirme soruları ve rehberli pratik`,
          duration: '35 dk',
          durationMins: 35,
        },
        {
          time: slotEvening,
          title: `${goal}: Gün sonu kısa tekrar ve sonraki gün hazırlığı`,
          duration: '25 dk',
          durationMins: 25,
        },
      ],
      weeklyTasks: buildSevenDayPlan(balancedDailyMins, [
        `${goal}: Temel kavramlar ve çalışma ortamı hazırlığı`,
        `${goal}: Ana başlıkların öğrenilmesi ve özet notlar`,
        `${goal}: Rehberli alıştırmalar ve kavram pekiştirme`,
        `${goal}: Orta düzey uygulama ve örnek çözümleri`,
        `${goal}: Modüler proje/pratik geliştirme`,
        `${goal}: Eksik kapama ve tamamlanmamış adımları bitirme`,
        `${goal}: Genel tekrar ve haftalık değerlendirme`,
      ]),
      resources: buildStyleResources('Dengeli'),
    },
    C: {
      title: `${goal} · Esnek 7 Günlük Plan`,
      duration: '1 Hafta · 7 Gün',
      pace: `Esnek Tempo · Haftalık ${flexWeeklyHours} saat · Tampon Günlü`,
      desc: `Yoğun günler için esnek tampon bırakan, stresi düşük sürdürülebilir 1 haftalık 7 günlük plan.${
        hasCustomConstraints ? ` (${constraints})` : ''
      }`,
      dailyTasks: [
        {
          time: slotMorning,
          title: `${goal}: Tek bir ana başlığı kısa ve net biçimde öğren`,
          duration: '30 dk',
          durationMins: 30,
        },
        {
          time: slotEvening,
          title: `${goal}: 20 dakikalık düşük baskılı uygulama kontrolü`,
          duration: '20 dk',
          durationMins: 20,
        },
      ],
      weeklyTasks: buildSevenDayPlan(flexDailyMins, [
        `${goal}: Hafif başlangıç ve ilk temel okuma`,
        `${goal}: Tek ana kavram üzerinde kısa pratik`,
        `${goal}: Kavram pekiştirme ve örnek incelemesi`,
        `${goal}: Tampon gün · Yarım kalan adımları tamamlama`,
        `${goal}: Kısa uygulama alıştırması ve kontrol`,
        `${goal}: Esnek hafta sonu toparlama bloğu`,
        `${goal}: Sakin genel tekrar ve haftayı kapatma`,
      ]),
      resources: buildStyleResources('Esnek'),
    },
  };

  const risks: RiskItem[] = [
    {
      title: `${goal} Çalışmalarında Süreklilik Kaybı Riski`,
      detail: hasCustomConstraints
        ? `Belirttiğin kısıt (${constraints}) nedeniyle uzun bloklar aksayabilir; günleri 25-45 dakikalık küçük parçalara bölmek devamlılığı korur.`
        : `Haftalık ${hours} saatlik hedefi tek güne yığmak yerine haftaya yaymak odak yorgunluğunu önler.`,
    },
    {
      title: 'Teori ile Pratik Dengesinin Bozulması',
      detail: `${style} tercihine uygun olarak her öğrenme oturumunun sonuna kısa bir uygulama veya kontrol adımı eklendi; takıldığın yerde AI asistanına geri bildirim vererek planı daraltabilirsin.`,
    },
  ];

  return { scenarios, risks };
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

function buildLocalFallbackEmailScan(params: {
  subject: string;
  body: string;
  goal: string;
}): Omit<EmailScanResult, 'durationMs'> {
  const { subject, body, goal } = params;
  const combined = `${subject} ${body}`.trim();
  const isHighUrgency = /acil|son gün|yarın|bugün|hemen|teslim|sınav|vize|final|deadline/i.test(
    combined
  );
  const urgency: 'Yüksek' | 'Orta' | 'Düşük' = isHighUrgency ? 'Yüksek' : 'Orta';
  const mainTitle = (subject || body.split(/[\n.!?]/)[0] || `${goal} e-posta görevi`)
    .trim()
    .slice(0, 120);

  return {
    summary: `"${mainTitle}" içeriği ${goal} hedefinize göre hızlıca aksiyon görevine dönüştürüldü.`,
    urgency,
    extractedTasks: [
      {
        kind: 'daily',
        timeLabel: isHighUrgency ? '18:30' : '19:30',
        title: `${mainTitle} — kontrol ve tamamlama`,
        duration: '35 dk',
        durationMins: 35,
        tag: isHighUrgency ? 'Acil' : 'E-posta',
        resourceType: 'Görev',
      },
      {
        kind: 'timeline',
        timeLabel: isHighUrgency ? '18:30' : '19:30',
        title: `${goal}: ${mainTitle}`,
        duration: '35 dk',
        durationMins: 35,
        tag: 'Odak',
        resourceType: 'Blok',
      },
    ],
  };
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
  const dateKey = params.dateKey.trim() || getTodayDateKey();

  if (!body && !subject) {
    throw new ClientApiError(
      'Lütfen kontrol edilecek e-posta konusunu veya metnini girin.',
      'BAD_INPUT'
    );
  }

  try {
    const ai = getBrowserGeminiClient(userApiKey);
    const parsed = await callGeminiWithFallback<Partial<Omit<EmailScanResult, 'durationMs'>>>(
      ai,
      `Tarih: ${dateKey}\nHedef: ${goal}\nE-posta Konusu: ${subject || '(Belirtilmedi)'}\nE-posta İçeriği:\n${body}`,
      {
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
      (data) => Boolean(data?.summary && Array.isArray(data?.extractedTasks))
    );

    return {
      summary: parsed.summary!,
      urgency: parsed.urgency || 'Orta',
      extractedTasks: parsed.extractedTasks!,
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
    };
  } catch (err) {
    if (err instanceof ClientApiError && err.code === 'API_KEY_REQUIRED') {
      throw err;
    }
    if (isAuthOrKeyError(err)) {
      throw normalizeGeminiError(err, 'Gemini API anahtarı geçersiz.');
    }
    const fallback = buildLocalFallbackEmailScan({ subject, body, goal });
    return {
      ...fallback,
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
    };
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
  usedLocalFallback?: boolean;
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
        description:
          'Tam 7 günlük (1 haftalık) plan maddeleri: Pazartesi, Salı, Çarşamba, Perşembe, Cuma, Cumartesi, Pazar.',
        items: {
          type: Type.OBJECT,
          properties: {
            week: {
              type: Type.STRING,
              description: 'Sadece haftanın günü: Pazartesi, Salı, Çarşamba, Perşembe, Cuma, Cumartesi veya Pazar',
            },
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
    const parsed = await callGeminiWithFallback<{
      scenarios?: Record<ScenarioKey, ScenarioPlan>;
      risks?: RiskItem[];
    }>(
      ai,
      `Hedef: ${goal}\nHaftalık Süre: ${hours} saat\nÖğrenme Tarzı: ${style}\nKısıtlar: ${constraints}`,
      {
        systemInstruction: `Sen "Akıllı Yol Haritası ve Risk Analiz Asistanı"sın. Kullanıcının hedefi, haftalık saati (${hours} saat), tarzı (${style}) ve kısıtlarına göre Tree of Thoughts tekniğiyle 3 net strateji üret: A (Hızlı & Yoğun), B (Dengeli & Sürdürülebilir), C (Esnek & Düşük Riskli). ÖNEMLİ: Her senaryo SADECE 1 haftalık (7 günlük) plan olmalıdır ("2 Hafta", "4 Hafta", "1. Hafta", "2. Hafta" YAZMA). Her senaryoya 2-3 günlük görev, weeklyTasks dizisine tam 7 günlük plan (week alanı sırasıyla Pazartesi, Salı, Çarşamba, Perşembe, Cuma, Cumartesi, Pazar olacak şekilde) ve 2-3 kaynak ekle. Ardından Self-Critique ile 2 gerçekçi risk ve çözüm önerisi yaz. Kısa, pratik ve doğal Türkçe üret.`,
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
      (data) => Boolean(data?.scenarios?.A && data?.scenarios?.B && data?.scenarios?.C)
    );

    const normalizeScenarioSevenDays = (sc: ScenarioPlan): ScenarioPlan => {
      const rawWeekly = Array.isArray(sc.weeklyTasks) ? sc.weeklyTasks : [];
      const sevenDays = WEEK_DAY_NAMES.map((dayName, idx) => {
        const src = rawWeekly[idx] || rawWeekly[rawWeekly.length - 1];
        const mins = Math.min(600, Math.max(15, Number(src?.durationMins) || 45));
        const rawWeek = String(src?.week ?? '').trim();
        const useDayName =
          !rawWeek || /^\d+(\s*-\s*\d+)?\.?\s*hafta/i.test(rawWeek) ? dayName : rawWeek;
        return {
          week: useDayName,
          title:
            String(src?.title ?? '').trim() ||
            `${goal}: ${dayName} çalışma ve pekiştirme bloğu`,
          duration: String(src?.duration ?? '').trim() || `${mins} dk`,
          durationMins: mins,
        };
      });
      return {
        ...sc,
        duration: '1 Hafta · 7 Gün',
        weeklyTasks: sevenDays,
      };
    };

    const normalizedScenarios: Record<ScenarioKey, ScenarioPlan> = {
      A: normalizeScenarioSevenDays(parsed.scenarios!.A),
      B: normalizeScenarioSevenDays(parsed.scenarios!.B),
      C: normalizeScenarioSevenDays(parsed.scenarios!.C),
    };

    return {
      scenarios: normalizedScenarios,
      risks: Array.isArray(parsed.risks) ? parsed.risks : [],
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
      usedLocalFallback: false,
    };
  } catch (err) {
    // Eksik veya geçersiz API anahtarında kullanıcıyı anahtar ekranına yönlendir
    if (err instanceof ClientApiError && err.code === 'API_KEY_REQUIRED') {
      throw err;
    }
    if (isAuthOrKeyError(err)) {
      throw normalizeGeminiError(err, 'Gemini API anahtarı geçersiz.');
    }

    // Birincil ve yedek Flash modelleri yoğunluktan (503/429) yanıt vermezse yerel şablon planla UI'ı koru
    const fallback = buildLocalFallbackRoadmap({ goal, hours, style, constraints });
    return {
      ...fallback,
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
      usedLocalFallback: true,
    };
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
  usedLocalFallback?: boolean;
}

function buildLocalFallbackRevision(params: {
  feedback: string;
  goal: string;
  style: string;
  currentTasks: RoadmapTask[];
}): Omit<RevisePlanResponse, 'durationMs' | 'usedLocalFallback'> {
  const { feedback, goal, style, currentTasks } = params;
  const cleanGoal = goal || 'Çalışma Planı';
  const lower = feedback.toLowerCase();

  const wantsLighter =
    /yor|yoğun|azalt|zor|yetiş|kısalt|sınav|vize|yavaş|hafif|dinlen|mola/.test(lower);
  const wantsEvening = /akşam|gece|işten|okuldan|19|20|21|sonra/.test(lower);
  const wantsMorning = /sabah|erken|08|09|10/.test(lower);
  const wantsMorePractice =
    /pratik|proje|kod|uygulama|örnek|soru|ekle|hızlan|derin|ekstra/.test(lower);
  const wantsVideo = /video|izle|ders/.test(lower);

  const doneTasks = currentTasks.filter((t) => t.done);
  const pendingTasks = currentTasks.filter((t) => !t.done);
  const baseTasks =
    pendingTasks.length > 0
      ? pendingTasks
      : [
          {
            id: 'fallback-base-1',
            kind: 'daily' as const,
            dateKey: getTodayDateKey(),
            timeLabel: '19:00',
            title: `${cleanGoal}: Odaklı çalışma ve kısa tekrar`,
            duration: '30 dk',
            durationMins: 30,
            tag: 'Odak',
            resourceType: 'Görev',
            done: false,
            source: 'ai-feedback' as const,
            feedbackNote: '',
          },
        ];

  const eveningSlots = ['19:00', '20:00', '21:00'];
  const morningSlots = ['09:00', '10:30', '12:00'];

  const updatedPending = baseTasks.slice(0, wantsLighter ? 2 : 3).map((task, idx) => {
    const timeLabel = wantsEvening
      ? eveningSlots[idx % eveningSlots.length]
      : wantsMorning
      ? morningSlots[idx % morningSlots.length]
      : task.timeLabel || '19:00';

    const adjustedMins = wantsLighter
      ? Math.max(15, Math.round((task.durationMins || 30) * 0.65 / 5) * 5)
      : wantsMorePractice
      ? Math.min(90, (task.durationMins || 30) + 10)
      : task.durationMins || 30;

    let changeReason = `Geri bildiriminize göre güncellendi`;
    if (wantsLighter) {
      changeReason = 'Yoğunluğu azaltmak için süre kısaltıldı';
    } else if (wantsEvening || wantsMorning) {
      changeReason = `${wantsEvening ? 'Akşam' : 'Sabah'} saat tercihine taşındı`;
    } else if (wantsMorePractice) {
      changeReason = 'Pratik ve pekiştirme odağı artırıldı';
    }

    return {
      timeLabel,
      title: wantsLighter && !task.title.includes('(Kısa)')
        ? `${task.title} (Kısa Odak)`
        : task.title,
      duration: `${adjustedMins} dk`,
      durationMins: adjustedMins,
      done: false,
      changeReason,
    };
  });

  if (wantsMorePractice) {
    updatedPending.push({
      timeLabel: wantsMorning ? '11:30' : '20:30',
      title: `${cleanGoal}: Ekstra mini uygulama ve pekiştirme alıştırması`,
      duration: '30 dk',
      durationMins: 30,
      done: false,
      changeReason: 'Ekstra pratik talebinize göre eklendi',
    });
  }

  const updatedDailyTasks = [
    ...doneTasks.map((t) => ({
      timeLabel: t.timeLabel || '09:30',
      title: t.title,
      duration: t.duration || `${t.durationMins || 30} dk`,
      durationMins: t.durationMins || 30,
      done: true,
      changeReason: 'Tamamlandığı için korundu',
    })),
    ...updatedPending,
  ];

  const updatedTimelineBlocks = updatedPending.map((t) => ({
    timeLabel: t.timeLabel,
    title: t.title,
    duration: t.duration,
    durationMins: t.durationMins,
    tag: wantsLighter ? 'Hafif Tempo' : wantsMorePractice ? 'Pratik' : 'Revize',
    changeReason: t.changeReason,
  }));

  const addedResources =
    wantsMorePractice || wantsVideo
      ? [
          {
            resourceType: wantsVideo ? 'Video' : 'Uygulama',
            title: wantsVideo
              ? `${cleanGoal}: Kısa ve Özet Video Anlatımı`
              : `${cleanGoal}: Adım Adım Pratik Alıştırma Paketi`,
            duration: '25 dk',
            durationMins: 25,
            tag: wantsVideo ? 'İzleme' : 'Pratik',
            changeReason: 'Geri bildiriminiz doğrultusunda önerildi',
          },
        ]
      : [];

  let reply = `Harika bir geri bildirim! ${cleanGoal} hedefindeki mevcut ilerlemeni koruyarak günün planını notuna göre düzenledim. Küçük ve net adımlarla ritmini koruman bugün için en büyük kazanç olacak.`;
  let feedbackSummary = `${cleanGoal} planı geri bildiriminize göre yeniden dengelendi.`;

  if (wantsLighter) {
    reply = `Seni çok iyi anlıyorum; bazen temponu düşürmek ilerlemeni korumanın en akıllı yoludur. ${cleanGoal} hedefinde tamamladığın adımları sabit tutup kalan blokları daha kısa ve nefes alabileceğin parçalara böldüm.`;
    feedbackSummary = 'Tempo hafifletildi ve kalan görev süreleri kısaltıldı.';
  } else if (wantsEvening || wantsMorning) {
    const periodLabel = wantsEvening ? 'akşam' : 'sabah';
    reply = `Tamamdır! ${cleanGoal} çalışma bloklarını belirttiğin ${periodLabel} saatlerine taşıdım. Enerjinin en uygun olduğu saatte tek bir bloğu tamamlaman bile bugün için harika bir momentum yaratır.`;
    feedbackSummary = `Çalışma saatleri ${periodLabel} düzenine göre güncellendi.`;
  } else if (wantsMorePractice) {
    reply = `Süper enerji! ${cleanGoal} hedefin için (${style}) odak bloklarına ekstra uygulama pratiği ve destekleyici kaynak ekledim. Teoriyi hemen pratiğe dökmek kalıcılığı hızla artıracaktır.`;
    feedbackSummary = 'Programa ekstra uygulama bloğu ve destekleyici kaynak eklendi.';
  }

  return {
    reply,
    feedbackSummary,
    updatedDailyTasks,
    updatedTimelineBlocks,
    addedResources,
  };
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
    const parsed = await callGeminiWithFallback<
      Partial<Omit<RevisePlanResponse, 'durationMs' | 'usedLocalFallback'>>
    >(
      ai,
      JSON.stringify({
        feedback,
        goal: params.goal || 'Çalışma Planı',
        style: params.style || 'Uygulama / Proje',
        dateKey: params.dateKey || getTodayDateKey(),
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
      {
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
      (data) =>
        Boolean(
          typeof data?.reply === 'string' &&
            data.reply.trim().length > 0 &&
            Array.isArray(data?.updatedDailyTasks)
        )
    );

    const safeReply = String(parsed.reply || '').trim() || 'Planınız güncellendi.';
    const safeSummary =
      String(parsed.feedbackSummary || '').trim() || safeReply;

    return {
      reply: safeReply,
      feedbackSummary: safeSummary,
      updatedDailyTasks: (parsed.updatedDailyTasks || []).filter(
        (t) => t && typeof t.title === 'string' && t.title.trim().length > 0
      ),
      updatedTimelineBlocks: Array.isArray(parsed.updatedTimelineBlocks)
        ? parsed.updatedTimelineBlocks.filter(
            (b) => b && typeof b.title === 'string' && b.title.trim().length > 0
          )
        : [],
      addedResources: Array.isArray(parsed.addedResources)
        ? parsed.addedResources.filter(
            (r) => r && typeof r.title === 'string' && r.title.trim().length > 0
          )
        : [],
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
      usedLocalFallback: false,
    };
  } catch (err) {
    if (err instanceof ClientApiError && err.code === 'API_KEY_REQUIRED') {
      throw err;
    }
    if (isAuthOrKeyError(err)) {
      throw normalizeGeminiError(err, 'Gemini API anahtarı geçersiz.');
    }

    // Birincil ve yedek Flash modelleri yoğunluktan (503/429) yanıt vermezse yerel koçluk yanıtı üret
    const fallback = buildLocalFallbackRevision({
      feedback,
      goal: params.goal,
      style: params.style,
      currentTasks: params.currentTasks,
    });
    return {
      ...fallback,
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
      usedLocalFallback: true,
    };
  }
}

export interface GeneratedDailyTaskItem {
  timeLabel: string;
  title: string;
  duration: string;
  durationMins: number;
  tag: string;
}

export function buildLocalDailyTasksForDate(params: {
  goal: string;
  hours: number;
  style: string;
  constraints: string;
  weekdayLabel: string;
  weeklyFocusTitle?: string;
}): GeneratedDailyTaskItem[] {
  const goal = params.goal.trim() || 'Çalışma Planı';
  const dailyMins = Math.min(90, Math.max(25, Math.round(((Number(params.hours) || 6) * 60) / 7)));
  const hasEveningConstraint = /akşam|gece|işten|okul|hafta içi/i.test(params.constraints || '');
  const t1 = hasEveningConstraint ? '19:00' : '09:30';
  const t2 = hasEveningConstraint ? '20:00' : '14:00';
  const t3 = hasEveningConstraint ? '21:00' : '19:00';
  const focusNote = params.weeklyFocusTitle
    ? params.weeklyFocusTitle.replace(`${goal}:`, '').trim()
    : `${params.weekdayLabel} odak konusu`;

  return [
    {
      timeLabel: t1,
      title: `${goal}: ${focusNote} için temel çalışma bloğu`,
      duration: `${dailyMins} dk`,
      durationMins: dailyMins,
      tag: 'Odak',
    },
    {
      timeLabel: t2,
      title: `${goal}: Öğrenilen kavramları küçük örneklerle pekiştir`,
      duration: '30 dk',
      durationMins: 30,
      tag: params.style.includes('Video') ? 'İzleme' : 'Pratik',
    },
    {
      timeLabel: t3,
      title: `${goal}: Gün sonu hızlı tekrar ve kısa kontrol listesi`,
      duration: '20 dk',
      durationMins: 20,
      tag: 'Tekrar',
    },
  ];
}

export async function generateDailyTasksWithGemini(
  params: {
    goal: string;
    hours: number;
    style: string;
    constraints: string;
    dateKey: string;
    weekdayLabel: string;
    weeklyFocusTitle?: string;
    existingDailyTitles?: string[];
  },
  userApiKey?: string
): Promise<{
  tasks: GeneratedDailyTaskItem[];
  durationMs: number;
  usedLocalFallback: boolean;
}> {
  const startedAt = performance.now();
  const goal = params.goal.trim() || 'Çalışma Planı';
  const dateKey = params.dateKey.trim() || getTodayDateKey();

  try {
    const ai = getBrowserGeminiClient(userApiKey);
    const parsed = await callGeminiWithFallback<{
      tasks?: GeneratedDailyTaskItem[];
    }>(
      ai,
      JSON.stringify({
        goal,
        weeklyHours: Number(params.hours) || 6,
        style: params.style || 'Uygulama / Proje',
        constraints: params.constraints || 'Özel kısıt yok.',
        dateKey,
        weekday: params.weekdayLabel,
        weeklyFocus: params.weeklyFocusTitle || '',
        avoidDuplicates: (params.existingDailyTitles || []).slice(0, 8),
      }),
      {
        systemInstruction:
          'Sen "Akıllı Yol Haritası" günlük görev planlayıcısısın. Verilen tarih (dateKey), haftanın günü (weekday), haftalık odak (weeklyFocus), hedef, öğrenme tarzı ve kısıtlara göre SADECE o güne özel 3 net, uygulanabilir Türkçe günlük görev üret. Saatleri (timeLabel, örn. 09:30 / 19:30) gerçekçi belirle ve avoidDuplicates listesindeki görevleri tekrar etme.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            tasks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  timeLabel: { type: Type.STRING },
                  title: { type: Type.STRING },
                  duration: { type: Type.STRING },
                  durationMins: { type: Type.INTEGER },
                  tag: { type: Type.STRING },
                },
                required: ['timeLabel', 'title', 'duration', 'durationMins', 'tag'],
              },
            },
          },
          required: ['tasks'],
        },
      },
      (data) =>
        Boolean(
          Array.isArray(data?.tasks) &&
            data.tasks.some((t) => t && typeof t.title === 'string' && t.title.trim().length > 0)
        )
    );

    const cleaned = (parsed.tasks || [])
      .map((t) => {
        const mins = Math.min(240, Math.max(10, Number(t?.durationMins) || 30));
        const title = String(t?.title ?? '').trim().slice(0, 240);
        if (!title) return null;
        return {
          timeLabel: String(t?.timeLabel ?? '').trim().slice(0, 40) || '18:00',
          title,
          duration: String(t?.duration ?? '').trim().slice(0, 40) || `${mins} dk`,
          durationMins: mins,
          tag: String(t?.tag ?? '').trim().slice(0, 40) || 'Odak',
        };
      })
      .filter((t): t is GeneratedDailyTaskItem => t !== null)
      .slice(0, 4);

    if (cleaned.length === 0) {
      throw new Error('Boş günlük görev çıktısı');
    }

    return {
      tasks: cleaned,
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
      usedLocalFallback: false,
    };
  } catch (err) {
    if (err instanceof ClientApiError && err.code === 'API_KEY_REQUIRED') {
      throw err;
    }
    if (isAuthOrKeyError(err)) {
      throw normalizeGeminiError(err, 'Gemini API anahtarı geçersiz.');
    }
    return {
      tasks: buildLocalDailyTasksForDate({
        goal,
        hours: params.hours,
        style: params.style,
        constraints: params.constraints,
        weekdayLabel: params.weekdayLabel,
        weeklyFocusTitle: params.weeklyFocusTitle,
      }),
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
      usedLocalFallback: true,
    };
  }
}

