# ShikayatAI — AI Grievance Intelligence System

A hackathon MVP web app that helps universities intake, understand, prioritize, deduplicate, route, and analyze student complaints written in **English, Urdu, or Roman Urdu**.

## Key Features
- **Multilingual Complaint Intake**: Submit complaints anonymously or with masked contact info (`03XX-XXX1234`), returning a sequential `SH-YYYY-NNNN` ID.
- **Gemini AI Triage + Deterministic Safety Guard**: Classifies into 11 fixed university categories, scores priority (`Low`, `Medium`, `High`, `Critical`) with a clear explanation, detects sentiment/emotion, generates a 1-line English summary, and drafts a polite reply in the same language.
- **Offline Fallback Rules**: Automatically retries once on invalid JSON or API error, then falls back to English/Urdu/Roman Urdu keyword rules so the app never crashes.
- **Zero-Miss Harassment Alerts**: Keyword safety override forces `Harassment_Safety`, `Critical`, and `needs_human_review = true`.
- **TF-IDF Duplicate Detection**: Pure JavaScript cosine similarity links similar open complaints in the same category and tracks the affected student count.
- **Admin Inbox & Detail**: Search, filter (category, priority, status, date), Critical pinning, inline status updates with `status_log`, editable draft replies, manual admin overrides, CSV bulk import, and CSV export.
- **Analytics & SLA Escalation**: 4 Recharts visualizations (Category Pie, Priority Bar, 7-Day Trend Line, Department Load Bar), hotspots, AI Weekly Insight summary, and 4h Critical / 24h High `ESCALATE` flags.
- **Built-in Self-Test & Evaluation**: Runs 7 unit checks and a 40-complaint accuracy benchmark inside an isolated in-memory store.

## Project Structure
- `server.ts` — Express server with server-side Gemini proxy routes (`/api/ai/analyze`, `/api/ai/insight`)
- `src/config.ts` — Categories, priorities, SLA hours, duplicate threshold, departments, `category_map`, system prompt
- `src/lib/db.ts` — Browser storage wrapper (IndexedDB with `localStorage` fallback + isolated in-memory store)
- `src/lib/aiEngine.ts` — Single AI module (validation, 1x retry, fallback trigger, safety guard)
- `src/lib/fallbackRules.ts` — Offline multilingual keyword rules + deterministic safety override
- `src/lib/duplicates.ts` — Pure JS TF-IDF cosine similarity matcher
- `src/lib/pipeline.ts` — End-to-end complaint intake, status logging, overrides, and demo loader
- `src/lib/analytics.ts` — Chart aggregations, SLA timers, hotspots, CSV import/export
- `src/lib/selfTest.ts` — Built-in unit checks & 40-complaint evaluation runner
- `src/data/sampleData.ts` — 40 fake university complaints with precomputed AI results
- `src/components/` — Submit, Track, Admin Inbox, Complaint Detail, Analytics, Self-Test, About, Layout

## Future Roadmap
- PostgreSQL backend replacing the browser `db` module
- WhatsApp and university email intake channels
- Real university SSO login and role permissions
- Voice complaint transcription and image attachments
- Mobile companion app
