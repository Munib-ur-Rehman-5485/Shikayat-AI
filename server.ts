/**
 * Express server for ShikayatAI.
 * Hosts server-side Gemini proxy routes (/api/ai/*) so the API key stays
 * strictly on the server via process.env.GEMINI_API_KEY, and mounts Vite
 * middleware in development (or serves dist/ in production).
 */

import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';

const PORT = Number(process.env.PORT || 3000);
const MODEL_NAME = 'gemini-helium';

const ALLOWED_CATEGORIES = [
  'Hostel',
  'Fees',
  'Exam',
  'Transport',
  'IT',
  'Harassment_Safety',
  'Faculty',
  'Library',
  'Cafeteria',
  'Infrastructure',
  'Other',
];

const ALLOWED_PRIORITIES = ['Low', 'Medium', 'High', 'Critical'];
const ALLOWED_LANGUAGES = ['english', 'urdu', 'roman_urdu'];
const ALLOWED_SENTIMENTS = ['Negative', 'Neutral', 'Positive'];

const COMPLAINT_SYSTEM_PROMPT = `You are a complaint analysis assistant for a university.
The complaint may be in English, Urdu or Roman Urdu.
Return ONLY valid JSON with these keys:
language, category, sub_category, priority, priority_reason, sentiment, emotion, summary, department, needs_human_review, draft_reply
Allowed languages: english, urdu, roman_urdu
Allowed categories: Hostel, Fees, Exam, Transport, IT, Harassment_Safety, Faculty, Library, Cafeteria, Infrastructure, Other
Allowed priority: Low, Medium, High, Critical
Allowed sentiment: Negative, Neutral, Positive
Rules:
- Safety, harassment or threats => priority Critical, needs_human_review true.
- Deadlines within 48 hours (exam tomorrow, fee due today, tonight's assignment deadline) or health risk (food poisoning, insects in food) => at least High.
- summary: max 15 words, in English.
- draft_reply: polite, 2-3 lines, in the SAME language as the complaint.
- Do not invent facts. If unsure, category = Other.
Complaint: """{complaint_text}"""`;

const COMPLAINT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    language: { type: 'string', enum: ALLOWED_LANGUAGES },
    category: { type: 'string', enum: ALLOWED_CATEGORIES },
    sub_category: { type: 'string' },
    priority: { type: 'string', enum: ALLOWED_PRIORITIES },
    priority_reason: { type: 'string' },
    sentiment: { type: 'string', enum: ALLOWED_SENTIMENTS },
    emotion: { type: 'string' },
    summary: { type: 'string' },
    department: { type: 'string' },
    needs_human_review: { type: 'boolean' },
    draft_reply: { type: 'string' },
  },
  required: [
    'language',
    'category',
    'sub_category',
    'priority',
    'priority_reason',
    'sentiment',
    'emotion',
    'summary',
    'department',
    'needs_human_review',
    'draft_reply',
  ],
};

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const hasKey = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    );
    res.json({ ok: true, aiConfigured: hasKey, model: MODEL_NAME });
  });

  /**
   * Analyze a single university complaint using Gemini Interactions API.
   * Returns raw JSON text in `rawText` so the client `aiEngine` can perform
   * strict validation, 1x retry, safety override, and keyword fallback.
   */
  app.post('/api/ai/analyze', async (req: Request, res: Response) => {
    const complaintText =
      typeof req.body?.complaintText === 'string' ? req.body.complaintText.trim() : '';

    if (complaintText.length < 10 || complaintText.length > 2000) {
      res.status(400).json({
        error: 'Complaint text must be between 10 and 2000 characters.',
      });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'AI service key is not configured on the server.',
        code: 'NO_API_KEY',
      });
      return;
    }

    const startMs = Date.now();
    try {
      const prompt = COMPLAINT_SYSTEM_PROMPT.replace('{complaint_text}', () => complaintText);
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input: prompt,
        generation_config: {
          thinking_level: 'minimal',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: COMPLAINT_JSON_SCHEMA,
        },
        store: false,
      });

      const rawText = interaction.output_text ?? '';
      res.json({
        rawText,
        model: MODEL_NAME,
        elapsedMs: Date.now() - startMs,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown Gemini API error';
      console.error('[ShikayatAI] /api/ai/analyze failed:', message);
      res.status(502).json({
        error: 'AI analysis is temporarily unavailable. Switching to offline rules.',
        code: 'AI_UPSTREAM_ERROR',
      });
    }
  });

  /**
   * Generate a 2-3 sentence weekly management insight from aggregated counts.
   */
  app.post('/api/ai/insight', async (req: Request, res: Response) => {
    const stats = req.body?.stats;
    if (!stats || typeof stats !== 'object') {
      res.status(400).json({ error: 'Aggregated stats object is required.' });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'AI service key is not configured on the server.',
        code: 'NO_API_KEY',
      });
      return;
    }

    const rawStats = stats as Record<string, unknown>;
    const toSafeCount = (val: unknown) => {
      const n = Number(val);
      return Number.isFinite(n) && n >= 0 ? Math.min(1000000, Math.round(n)) : 0;
    };
    const toSafeLabel = (val: unknown, fallback: string) =>
      typeof val === 'string' && val.trim() ? val.trim().slice(0, 80) : fallback;

    const safeStats = {
      totalLast7Days: toSafeCount(rawStats.totalLast7Days),
      topCategory: toSafeLabel(rawStats.topCategory, 'None'),
      topCategoryPct: Math.min(100, toSafeCount(rawStats.topCategoryPct)),
      topLocation: toSafeLabel(rawStats.topLocation, 'General Campus'),
      criticalOpenCount: toSafeCount(rawStats.criticalOpenCount),
      escalatedCount: toSafeCount(rawStats.escalatedCount),
      duplicateCount: toSafeCount(rawStats.duplicateCount),
    };

    try {
      const prompt = `You are an academic operations analyst for a university Dean.
Write a concise, factual 2-3 sentence executive summary of the last 7 days of campus complaints using ONLY the numbers below.
Highlight the biggest category/percentage, top hotspot location, any Critical safety count, and one actionable recommendation. Plain text only, no bullet points, no markdown.
Data: ${JSON.stringify(safeStats)}`;

      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input: prompt,
        generation_config: {
          thinking_level: 'minimal',
        },
        store: false,
      });

      res.json({
        text: (interaction.output_text ?? '').trim(),
        model: MODEL_NAME,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown Gemini API error';
      console.error('[ShikayatAI] /api/ai/insight failed:', message);
      res.status(502).json({
        error: 'AI summary is temporarily unavailable.',
        code: 'AI_UPSTREAM_ERROR',
      });
    }
  });

  // Return clean JSON 404 for unknown /api/* endpoints before SPA fallback
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  // Mount Vite in dev or serve built assets in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[ShikayatAI] Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[ShikayatAI] Fatal startup error:', err);
  process.exit(1);
});
