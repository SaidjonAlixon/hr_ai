/**
 * Markaziy Gemini API kaliti va model boshqaruvi (DB + .env fallback).
 * Admin paneldan kalitni almashtirish va holatini tekshirish uchun.
 */
import { pool } from "@workspace/db";
import { logger } from "./logger";

export const DEFAULT_GEMINI_MODEL = "gemini-flash-latest";

export type GeminiCheckResult = {
  ok: boolean;
  status: "ok" | "invalid_key" | "quota" | "network" | "missing" | "error";
  message: string;
  latencyMs: number;
  model: string;
  modelsCount?: number;
  checkedAt: string;
};

export type AiFeatureFlags = {
  faceIdAiEnabled: boolean;
  davomatAiEnabled: boolean;
  platformChatEnabled: boolean;
  telegramChatEnabled: boolean;
};

export const DEFAULT_AI_FEATURES: AiFeatureFlags = {
  faceIdAiEnabled: true,
  davomatAiEnabled: true,
  platformChatEnabled: true,
  telegramChatEnabled: true,
};

export type GeminiSettingsPublic = {
  configured: boolean;
  source: "db" | "env" | "none";
  maskedKey: string | null;
  model: string;
  updatedBy: string | null;
  updatedAt: string | null;
  lastCheck: GeminiCheckResult | null;
  features: AiFeatureFlags;
};

type CachedRow = {
  apiKey: string | null;
  model: string | null;
  updatedBy: string | null;
  updatedAt: string | null;
  lastCheck: GeminiCheckResult | null;
  features: AiFeatureFlags;
};

let tableReady: Promise<void> | null = null;
let cacheLoaded = false;
let cache: CachedRow = {
  apiKey: null,
  model: null,
  updatedBy: null,
  updatedAt: null,
  lastCheck: null,
  features: { ...DEFAULT_AI_FEATURES },
};

export function maskGeminiKey(key?: string | null): string | null {
  const k = (key ?? "").trim();
  if (!k) return null;
  if (k.length <= 10) return `${k.slice(0, 2)}••••${k.slice(-2)}`;
  return `${k.slice(0, 7)}••••••••••${k.slice(-4)}`;
}

function ensureTable(): Promise<void> {
  tableReady ??= pool
    .query(
      `CREATE TABLE IF NOT EXISTS app_gemini_settings (
         id INT PRIMARY KEY DEFAULT 1,
         api_key TEXT,
         model TEXT,
         updated_by TEXT,
         updated_at TIMESTAMPTZ,
         last_check_ok BOOLEAN,
         last_check_status TEXT,
         last_check_message TEXT,
         last_check_latency_ms INT,
         last_check_model TEXT,
         last_check_at TIMESTAMPTZ,
         face_id_ai_enabled BOOLEAN NOT NULL DEFAULT true,
         davomat_ai_enabled BOOLEAN NOT NULL DEFAULT true,
         platform_chat_enabled BOOLEAN NOT NULL DEFAULT true,
         telegram_chat_enabled BOOLEAN NOT NULL DEFAULT true
       );
       ALTER TABLE app_gemini_settings ADD COLUMN IF NOT EXISTS face_id_ai_enabled BOOLEAN NOT NULL DEFAULT true;
       ALTER TABLE app_gemini_settings ADD COLUMN IF NOT EXISTS davomat_ai_enabled BOOLEAN NOT NULL DEFAULT true;
       ALTER TABLE app_gemini_settings ADD COLUMN IF NOT EXISTS platform_chat_enabled BOOLEAN NOT NULL DEFAULT true;
       ALTER TABLE app_gemini_settings ADD COLUMN IF NOT EXISTS telegram_chat_enabled BOOLEAN NOT NULL DEFAULT true;`,
    )
    .then(() => undefined)
    .catch((err) => {
      tableReady = null;
      throw err;
    });
  return tableReady;
}

export async function initGeminiConfig(): Promise<void> {
  try {
    await ensureTable();
    const { rows } = await pool.query<{
      api_key: string | null;
      model: string | null;
      updated_by: string | null;
      updated_at: Date | null;
      last_check_ok: boolean | null;
      last_check_status: string | null;
      last_check_message: string | null;
      last_check_latency_ms: number | null;
      last_check_model: string | null;
      last_check_at: Date | null;
      face_id_ai_enabled: boolean | null;
      davomat_ai_enabled: boolean | null;
      platform_chat_enabled: boolean | null;
      telegram_chat_enabled: boolean | null;
    }>(`SELECT * FROM app_gemini_settings WHERE id = 1 LIMIT 1`);
    const r = rows[0];
    if (r) {
      cache = {
        apiKey: r.api_key?.trim() || null,
        model: r.model?.trim() || null,
        updatedBy: r.updated_by || null,
        updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : null,
        lastCheck:
          r.last_check_at && r.last_check_status
            ? {
                ok: Boolean(r.last_check_ok),
                status: r.last_check_status as GeminiCheckResult["status"],
                message: r.last_check_message || "",
                latencyMs: r.last_check_latency_ms ?? 0,
                model: r.last_check_model || DEFAULT_GEMINI_MODEL,
                checkedAt: new Date(r.last_check_at).toISOString(),
              }
            : null,
        features: {
          faceIdAiEnabled: r.face_id_ai_enabled ?? true,
          davomatAiEnabled: r.davomat_ai_enabled ?? true,
          platformChatEnabled: r.platform_chat_enabled ?? true,
          telegramChatEnabled: r.telegram_chat_enabled ?? true,
        },
      };
      if (cache.apiKey) {
        process.env.GEMINI_API_KEY = cache.apiKey;
      }
      if (cache.model) {
        process.env.GEMINI_MODEL = cache.model;
      }
    }
    cacheLoaded = true;
  } catch (err) {
    logger.warn({ err }, "initGeminiConfig: DB o‘qilmadi, .env ishlatiladi");
  }
}

/** Sinxron getter — barcha AI modullar shundan oladi */
export function getGeminiApiKey(): string | null {
  if (cache.apiKey) return cache.apiKey;
  return process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_AI_API_KEY?.trim() || null;
}

export function getGeminiModel(fallback = DEFAULT_GEMINI_MODEL): string {
  if (cache.model) return cache.model;
  return process.env.GEMINI_MODEL?.trim() || fallback;
}

export function getAiFeatureFlags(): AiFeatureFlags {
  return { ...cache.features };
}

export function isFaceIdAiEnabled(): boolean {
  return cache.features.faceIdAiEnabled;
}

export function isDavomatAiEnabled(): boolean {
  return cache.features.davomatAiEnabled;
}

export function isPlatformChatEnabled(): boolean {
  return cache.features.platformChatEnabled;
}

export function isTelegramChatEnabled(): boolean {
  return cache.features.telegramChatEnabled;
}

export async function getGeminiSettingsPublic(): Promise<GeminiSettingsPublic> {
  if (!cacheLoaded) await initGeminiConfig();
  const dbKey = cache.apiKey;
  const envKey = process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_AI_API_KEY?.trim() || null;
  const activeKey = dbKey || envKey;
  return {
    configured: Boolean(activeKey),
    source: dbKey ? "db" : envKey ? "env" : "none",
    maskedKey: maskGeminiKey(activeKey),
    model: getGeminiModel(),
    updatedBy: cache.updatedBy,
    updatedAt: cache.updatedAt,
    lastCheck: cache.lastCheck,
    features: { ...cache.features },
  };
}

export async function saveAiFeatureFlags(
  patch: Partial<AiFeatureFlags>,
  updatedBy?: string | null,
): Promise<GeminiSettingsPublic> {
  if (!cacheLoaded) await initGeminiConfig();
  await ensureTable();
  const next: AiFeatureFlags = {
    faceIdAiEnabled: patch.faceIdAiEnabled ?? cache.features.faceIdAiEnabled,
    davomatAiEnabled: patch.davomatAiEnabled ?? cache.features.davomatAiEnabled,
    platformChatEnabled: patch.platformChatEnabled ?? cache.features.platformChatEnabled,
    telegramChatEnabled: patch.telegramChatEnabled ?? cache.features.telegramChatEnabled,
  };
  const now = new Date();
  await pool.query(
    `INSERT INTO app_gemini_settings (
       id, face_id_ai_enabled, davomat_ai_enabled, platform_chat_enabled, telegram_chat_enabled,
       updated_by, updated_at
     ) VALUES (1, $1, $2, $3, $4, $5, $6)
     ON CONFLICT (id) DO UPDATE SET
       face_id_ai_enabled = EXCLUDED.face_id_ai_enabled,
       davomat_ai_enabled = EXCLUDED.davomat_ai_enabled,
       platform_chat_enabled = EXCLUDED.platform_chat_enabled,
       telegram_chat_enabled = EXCLUDED.telegram_chat_enabled,
       updated_by = EXCLUDED.updated_by,
       updated_at = EXCLUDED.updated_at`,
    [
      next.faceIdAiEnabled,
      next.davomatAiEnabled,
      next.platformChatEnabled,
      next.telegramChatEnabled,
      updatedBy || null,
      now,
    ],
  );
  cache = {
    ...cache,
    features: next,
    updatedBy: updatedBy || cache.updatedBy,
    updatedAt: now.toISOString(),
  };
  cacheLoaded = true;
  return getGeminiSettingsPublic();
}

export async function testGeminiApiKey(
  keyOverride?: string | null,
  modelOverride?: string | null,
  persistResult = true,
): Promise<GeminiCheckResult> {
  if (!cacheLoaded) await initGeminiConfig();
  const key = (keyOverride ?? getGeminiApiKey() ?? "").trim();
  const model = (modelOverride ?? getGeminiModel()).trim() || DEFAULT_GEMINI_MODEL;
  const started = Date.now();
  const checkedAt = new Date().toISOString();

  if (!key) {
    const res: GeminiCheckResult = {
      ok: false,
      status: "missing",
      message: "Gemini API kaliti kiritilmagan",
      latencyMs: 0,
      model,
      checkedAt,
    };
    return res;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  let result: GeminiCheckResult;
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`;
    const r = await fetch(url, { signal: controller.signal });
    const latencyMs = Date.now() - started;
    if (r.ok) {
      const body = (await r.json().catch(() => ({}))) as { models?: unknown[] };
      const modelsCount = Array.isArray(body.models) ? body.models.length : undefined;
      result = {
        ok: true,
        status: "ok",
        message: `Kalit faol va ishlayapti${modelsCount ? ` (${modelsCount} ta model mavjud)` : ""}`,
        latencyMs,
        model,
        modelsCount,
        checkedAt,
      };
    } else {
      const errText = await r.text().catch(() => "");
      if (r.status === 400 || r.status === 401 || r.status === 403) {
        result = {
          ok: false,
          status: "invalid_key",
          message: `Kalit noto‘g‘ri yoki ruxsat yo‘q (HTTP ${r.status})`,
          latencyMs,
          model,
          checkedAt,
        };
      } else if (r.status === 429) {
        result = {
          ok: false,
          status: "quota",
          message: "Limit (quota) tugagan — HTTP 429",
          latencyMs,
          model,
          checkedAt,
        };
      } else {
        result = {
          ok: false,
          status: "error",
          message: `Google API xatosi (HTTP ${r.status}): ${errText.slice(0, 120)}`,
          latencyMs,
          model,
          checkedAt,
        };
      }
    }
  } catch (err) {
    const latencyMs = Date.now() - started;
    result = {
      ok: false,
      status: "network",
      message: err instanceof Error && err.name === "AbortError" ? "Javob vaqti tugadi (timeout)" : "Tarmoq xatosi",
      latencyMs,
      model,
      checkedAt,
    };
  } finally {
    clearTimeout(timer);
  }

  if (persistResult && !keyOverride) {
    try {
      await ensureTable();
      await pool.query(
        `INSERT INTO app_gemini_settings (
           id, last_check_ok, last_check_status, last_check_message,
           last_check_latency_ms, last_check_model, last_check_at
         ) VALUES (1, $1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO UPDATE SET
           last_check_ok = EXCLUDED.last_check_ok,
           last_check_status = EXCLUDED.last_check_status,
           last_check_message = EXCLUDED.last_check_message,
           last_check_latency_ms = EXCLUDED.last_check_latency_ms,
           last_check_model = EXCLUDED.last_check_model,
           last_check_at = EXCLUDED.last_check_at`,
        [result.ok, result.status, result.message, result.latencyMs, result.model, new Date(result.checkedAt)],
      );
      cache.lastCheck = result;
    } catch {
      /* ignore */
    }
  }

  return result;
}

export async function saveGeminiSettings(params: {
  apiKey?: string | null;
  model?: string | null;
  updatedBy?: string | null;
}): Promise<{ settings: GeminiSettingsPublic; check: GeminiCheckResult }> {
  await ensureTable();
  const nextKey = params.apiKey !== undefined ? (params.apiKey?.trim() || null) : cache.apiKey;
  const nextModel = params.model !== undefined ? (params.model?.trim() || DEFAULT_GEMINI_MODEL) : (cache.model || DEFAULT_GEMINI_MODEL);
  const now = new Date();

  await pool.query(
    `INSERT INTO app_gemini_settings (id, api_key, model, updated_by, updated_at)
     VALUES (1, $1, $2, $3, $4)
     ON CONFLICT (id) DO UPDATE SET
       api_key = EXCLUDED.api_key,
       model = EXCLUDED.model,
       updated_by = EXCLUDED.updated_by,
       updated_at = EXCLUDED.updated_at`,
    [nextKey, nextModel, params.updatedBy || null, now],
  );

  cache = {
    ...cache,
    apiKey: nextKey,
    model: nextModel,
    updatedBy: params.updatedBy || null,
    updatedAt: now.toISOString(),
  };
  cacheLoaded = true;

  if (nextKey) {
    process.env.GEMINI_API_KEY = nextKey;
  }
  if (nextModel) {
    process.env.GEMINI_MODEL = nextModel;
  }

  const check = await testGeminiApiKey(null, nextModel, true);
  const settings = await getGeminiSettingsPublic();
  return { settings, check };
}
