import 'dotenv/config';
import dns from 'node:dns/promises';
import http from 'node:http';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MODEL_NAME = 'gemini-4-hydrogen';

class MissingUserApiKeyError extends Error {
  constructor() {
    super('AI özellikleri için kendi Gemini API anahtarınızı girmelisiniz.');
    this.name = 'MissingUserApiKeyError';
  }
}

function getGeminiClient(rawHeader?: string): GoogleGenAI {
  const apiKey = typeof rawHeader === 'string' ? rawHeader.trim() : '';
  if (!apiKey || apiKey.length > 256 || /\s/.test(apiKey)) {
    throw new MissingUserApiKeyError();
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function handleAiRouteError(err: unknown, fallbackMessage: string) {
  if (err instanceof MissingUserApiKeyError) {
    return { status: 401, body: { error: err.message, code: 'API_KEY_REQUIRED' } };
  }
  const msg = err instanceof Error ? err.message : fallbackMessage;
  if (/API_KEY_INVALID|API key not valid|PERMISSION_DENIED|UNAUTHENTICATED/i.test(msg)) {
    return {
      status: 401,
      body: {
        error: 'Girdiğiniz Gemini API anahtarı geçersiz veya yetkisiz görünüyor. Lütfen anahtarınızı kontrol edin.',
        code: 'API_KEY_INVALID',
      },
    };
  }
  return { status: 500, body: { error: msg } };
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

async function resolveMxWithTimeout(domain: string, timeoutMs = 2500) {
  return Promise.race([
    dns.resolveMx(domain),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('MX sorgusu zaman aşımına uğradı')), timeoutMs)
    ),
  ]);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // 1. E-posta Doğrulama & Alan Adı MX Kontrolü
  app.post('/api/email/check', async (req, res) => {
    const startedAt = Date.now();
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';

    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    const syntaxValid = emailRegex.test(rawEmail);

    if (!syntaxValid) {
      return res.json({
        email: rawEmail,
        valid: false,
        syntaxValid: false,
        mxValid: false,
        disposable: false,
        suggestion: null,
        mxHosts: [],
        message: 'Geçersiz e-posta biçimi. Örnek: ad@ornek.com',
        latencyMs: Date.now() - startedAt,
      });
    }

    const [localPart, domain] = rawEmail.split('@');
    const typoSuggestion = COMMON_DOMAIN_TYPOS[domain]
      ? `${localPart}@${COMMON_DOMAIN_TYPOS[domain]}`
      : null;

    if (DISPOSABLE_DOMAINS.has(domain)) {
      return res.json({
        email: rawEmail,
        valid: false,
        syntaxValid: true,
        mxValid: false,
        disposable: true,
        suggestion: typoSuggestion,
        mxHosts: [],
        message: 'Geçici (tek kullanımlık) e-posta alan adları desteklenmiyor.',
        latencyMs: Date.now() - startedAt,
      });
    }

    try {
      const mxRecords = await resolveMxWithTimeout(domain, 2500);
      const sorted = [...mxRecords].sort((a, b) => a.priority - b.priority);
      const mxHosts = sorted.slice(0, 3).map((r) => r.exchange);
      const mxValid = mxHosts.length > 0;

      return res.json({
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
        latencyMs: Date.now() - startedAt,
      });
    } catch {
      return res.json({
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
        latencyMs: Date.now() - startedAt,
      });
    }
  });

  // 2. Hızlı AI E-posta / Duyuru Kontrolü (ThinkingLevel.LOW)
  app.post('/api/ai/email-scan', async (req, res) => {
    const startedAt = Date.now();
    try {
      const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : '';
      const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
      const goal = typeof req.body?.goal === 'string' ? req.body.goal.trim() : 'Genel Çalışma Planı';
      const dateKey = typeof req.body?.dateKey === 'string' ? req.body.dateKey.trim() : '2026-12-01';

      if (!body && !subject) {
        return res.status(400).json({ error: 'Lütfen kontrol edilecek e-posta konusunu veya metnini girin.' });
      }

      const ai = getGeminiClient(req.header('x-gemini-api-key'));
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
              summary: { type: Type.STRING, description: 'E-postanın 1-2 cümlelik Türkçe özeti.' },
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
                  required: ['kind', 'timeLabel', 'title', 'duration', 'durationMins', 'tag', 'resourceType'],
                },
              },
            },
            required: ['summary', 'urgency', 'extractedTasks'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);
      return res.json({
        ...parsed,
        durationMs: Date.now() - startedAt,
      });
    } catch (err) {
      const handled = handleAiRouteError(err, 'E-posta analizi sırasında hata oluştu.');
      return res.status(handled.status).json(handled.body);
    }
  });

  // 3. Hızlı Tree of Thoughts + Self-Critique Yol Haritası Üretimi (ThinkingLevel.LOW)
  app.post('/api/ai/roadmap', async (req, res) => {
    const startedAt = Date.now();
    try {
      const goal = typeof req.body?.goal === 'string' ? req.body.goal.trim() : '';
      const hours = Number(req.body?.hours) || 6;
      const style = typeof req.body?.style === 'string' ? req.body.style.trim() : 'Uygulama / Proje';
      const constraints = typeof req.body?.constraints === 'string' ? req.body.constraints.trim() : 'Özel kısıt yok.';

      if (!goal) {
        return res.status(400).json({ error: 'Lütfen bir hedef veya proje girin.' });
      }

      const ai = getGeminiClient(req.header('x-gemini-api-key'));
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

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Hedef: ${goal}\nHaftalık Süre: ${hours} saat\nÖğrenme Tarzı: ${style}\nKısıtlar: ${constraints}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            `Sen "Akıllı Yol Haritası ve Risk Analiz Asistanı"sın. Kullanıcının hedefi, haftalık saati (${hours} saat), tarzı (${style}) ve kısıtlarına göre Tree of Thoughts tekniğiyle 3 net strateji üret: A (Hızlı & Yoğun), B (Dengeli & Sürdürülebilir), C (Esnek & Düşük Riskli). Her senaryoya 2-3 günlük görev, 2-3 haftalık hedef ve 2-3 kaynak ekle. Ardından Self-Critique ile 2 gerçekçi risk ve çözüm önerisi yaz. Kısa, pratik ve doğal Türkçe üret.`,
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

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);
      return res.json({
        ...parsed,
        durationMs: Date.now() - startedAt,
      });
    } catch (err) {
      const handled = handleAiRouteError(err, 'Yol haritası üretilirken hata oluştu.');
      return res.status(handled.status).json(handled.body);
    }
  });

  // 4. Görünür Geri Bildirimli Canlı AI Revizyonu (ThinkingLevel.LOW)
  app.post('/api/ai/revise', async (req, res) => {
    const startedAt = Date.now();
    try {
      const feedback = typeof req.body?.feedback === 'string' ? req.body.feedback.trim() : '';
      const goal = typeof req.body?.goal === 'string' ? req.body.goal.trim() : 'Çalışma Planı';
      const style = typeof req.body?.style === 'string' ? req.body.style.trim() : 'Uygulama / Proje';
      const dateKey = typeof req.body?.dateKey === 'string' ? req.body.dateKey.trim() : '2026-12-01';
      const currentTasks = Array.isArray(req.body?.currentTasks) ? req.body.currentTasks : [];
      const weeklyTasks = Array.isArray(req.body?.weeklyTasks) ? req.body.weeklyTasks : [];
      const resources = Array.isArray(req.body?.resources) ? req.body.resources : [];

      if (!feedback) {
        return res.status(400).json({ error: 'Lütfen AI asistanına bir geri bildirim yazın.' });
      }

      const ai = getGeminiClient(req.header('x-gemini-api-key'));
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: JSON.stringify({
          feedback,
          goal,
          style,
          dateKey,
          currentDailyTasks: currentTasks.map((t: Record<string, unknown>) => ({
            timeLabel: t.timeLabel,
            title: t.title,
            duration: t.duration,
            durationMins: t.durationMins,
            done: Boolean(t.done),
          })),
          weeklyTasks: weeklyTasks.slice(0, 6).map((t: Record<string, unknown>) => ({
            timeLabel: t.timeLabel,
            title: t.title,
            duration: t.duration,
            done: Boolean(t.done),
          })),
          resources: resources.slice(0, 6).map((r: Record<string, unknown>) => ({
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
              reply: { type: Type.STRING, description: 'Kullanıcıya kısa, motive edici revizyon cevabı.' },
              feedbackSummary: { type: Type.STRING, description: 'Program üst bandında gösterilecek 1 cümlelik özet.' },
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
                  required: ['timeLabel', 'title', 'duration', 'durationMins', 'done', 'changeReason'],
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
                  required: ['timeLabel', 'title', 'duration', 'durationMins', 'tag', 'changeReason'],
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
                  required: ['resourceType', 'title', 'duration', 'durationMins', 'tag', 'changeReason'],
                },
              },
            },
            required: ['reply', 'feedbackSummary', 'updatedDailyTasks', 'updatedTimelineBlocks', 'addedResources'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);
      return res.json({
        ...parsed,
        durationMs: Date.now() - startedAt,
      });
    } catch (err) {
      const handled = handleAiRouteError(err, 'Canlı revizyon sırasında hata oluştu.');
      return res.status(handled.status).json(handled.body);
    }
  });

  const httpServer = http.createServer(app);

  // Vite dev middleware or static dist serving
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
