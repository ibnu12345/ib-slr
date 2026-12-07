import crypto from "crypto";
import type { DatabaseSchema } from "./index";

const SUPABASE_URL =
  process.env.SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  "https://jvywlixkdazuingkbcgu.supabase.co";
const SUPABASE_KEY =
  process.env.SUPABASE_SECRET_KEY ||
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  process.env.SUPABASE_KEY ||
  process.env.SUPABASE_API_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  "sb_publishable_A3gpsLNTmVzAqLWdHaaEag_coAB0b3X";

const CACHE_TTL_MS = 15000;
const SLICE_CORE_KEY = "slice_core";
const SLICE_AUDIT_LOGS_KEY = "slice_audit_logs";
const LEGACY_MAIN_DB_KEY = "main_db";

type ShardedField =
  | "articles"
  | "screeningDecisions"
  | "appraisalRecords"
  | "extractedDataRecords"
  | "aiScreeningSuggestions"
  | "prismaEvents";

const SHARD_PREFIXES: Array<{ prefix: string; field: ShardedField }> = [
  { prefix: "articles_", field: "articles" },
  { prefix: "decisions_", field: "screeningDecisions" },
  { prefix: "appraisals_", field: "appraisalRecords" },
  { prefix: "extractions_", field: "extractedDataRecords" },
  { prefix: "ai_suggestions_", field: "aiScreeningSuggestions" },
  { prefix: "prisma_events_", field: "prismaEvents" },
];

// Track content hashes and server timestamps to avoid redundant Disk IO on Supabase
const lastSyncedHashes: Record<string, string> = {};
const lastLoadedUpdatedAt: Record<string, string> = {};

const sliceReadCache: Record<string, { data: any[]; timestamp: number }> = {};

function getBaseEndpoint(): string {
  return `${SUPABASE_URL.replace(/\/$/, "")}/rest/v1/app_state`;
}

function getHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    Accept: "application/json",
    ...extra,
  };
}

function hashPayload(payload: unknown): string {
  return crypto.createHash("sha1").update(JSON.stringify(payload)).digest("hex");
}

function groupByProject(
  items: any[] | undefined,
  projectIds: Set<string>,
  articleProjectMap?: Map<string, string>
): Record<string, any[]> {
  const grouped: Record<string, any[]> = {};
  for (const pid of projectIds) {
    grouped[pid] = [];
  }
  if (!Array.isArray(items)) return grouped;

  for (const item of items) {
    const pid =
      item?.projectId ||
      (item?.articleId && articleProjectMap?.get(item.articleId)) ||
      "_unassigned";
    if (!grouped[pid]) grouped[pid] = [];
    grouped[pid].push(item);
  }
  return grouped;
}

function buildSlices(data: DatabaseSchema): Record<string, unknown> {
  const corePayload = {
    siteSettings: data.siteSettings,
    navigationItems: data.navigationItems,
    pages: data.pages,
    faqs: data.faqs,
    pricingPlans: data.pricingPlans,
    testimonials: data.testimonials,
    users: data.users,
    verificationTokens: data.verificationTokens,
    passwordResetTokens: data.passwordResetTokens,
    workspaces: data.workspaces,
    projects: data.projects,
    protocols: data.protocols,
    eligibilityCriteria: data.eligibilityCriteria,
    searchRuns: data.searchRuns,
    duplicateCandidates: data.duplicateCandidates,
    exclusionReasons: data.exclusionReasons,
    extractionTemplates: data.extractionTemplates,
    thematicCodes: data.thematicCodes,
    thematicExcerpts: data.thematicExcerpts,
    manuscripts: data.manuscripts,
    tableDefinitions: data.tableDefinitions,
    paymentOrders: data.paymentOrders,
    screeningConflicts: data.screeningConflicts,
  };

  const slices: Record<string, unknown> = {
    [SLICE_CORE_KEY]: corePayload,
    [SLICE_AUDIT_LOGS_KEY]: Array.isArray(data.auditLogs) ? data.auditLogs : [],
  };

  const projectIds = new Set<string>(
    Array.isArray(data.projects) ? data.projects.map((p) => p.id).filter(Boolean) : []
  );

  const articleProjectMap = new Map<string, string>();
  if (Array.isArray(data.articles)) {
    for (const art of data.articles) {
      if (art?.id && art?.projectId) {
        articleProjectMap.set(art.id, art.projectId);
      }
    }
  }

  for (const { prefix, field } of SHARD_PREFIXES) {
    const grouped = groupByProject(data[field] as any[], projectIds, articleProjectMap);
    for (const [pid, items] of Object.entries(grouped)) {
      slices[`${prefix}${pid}`] = items;
    }
  }

  return slices;
}

/**
 * Check if Supabase cloud persistence is configured
 */
export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_KEY);
}

/**
 * Fetch database state from Supabase REST endpoint using incremental sharded reads.
 * Returns null if nothing has changed since the last load (zero TOAST Disk IO).
 */
export async function loadStateFromSupabase(
  currentLocalData?: DatabaseSchema | null
): Promise<DatabaseSchema | null> {
  if (!isSupabaseConfigured()) return null;

  try {
    // Step 1: Lightweight metadata check (keys + updated_at only, avoids reading TOASTed JSONB)
    const metaRes = await fetch(`${getBaseEndpoint()}?select=key,updated_at`, {
      headers: getHeaders(),
      cache: "no-store",
    });

    if (!metaRes.ok) {
      console.warn(`Supabase metadata check returned status: ${metaRes.status}`);
      return null;
    }

    const metaRows = (await metaRes.json()) as Array<{ key: string; updated_at: string }>;
    if (!Array.isArray(metaRows) || metaRows.length === 0) return null;

    const hasShardedState = metaRows.some((r) => r.key === SLICE_CORE_KEY);

    // Legacy fallback: load single main_db row if sharded slices haven't been created yet
    if (!hasShardedState) {
      const legacyRes = await fetch(
        `${getBaseEndpoint()}?key=eq.${LEGACY_MAIN_DB_KEY}&select=*`,
        { headers: getHeaders(), cache: "no-store" }
      );
      if (!legacyRes.ok) return null;
      const legacyRows = await legacyRes.json();
      if (Array.isArray(legacyRows) && legacyRows.length > 0 && legacyRows[0].payload) {
        return legacyRows[0].payload as DatabaseSchema;
      }
      return null;
    }

    // Step 2: Determine which sharded keys actually changed on the server
    const shardedMeta = metaRows.filter((r) => r.key !== LEGACY_MAIN_DB_KEY);
    const keysToFetch = currentLocalData
      ? shardedMeta.filter((r) => lastLoadedUpdatedAt[r.key] !== r.updated_at).map((r) => r.key)
      : shardedMeta.map((r) => r.key);

    if (keysToFetch.length === 0) {
      return null;
    }

    // Step 3: Fetch only changed slices in safe URL chunks
    const fetchedRows: Array<{ key: string; payload: any; updated_at: string }> = [];
    const CHUNK_SIZE = 25;
    for (let i = 0; i < keysToFetch.length; i += CHUNK_SIZE) {
      const chunk = keysToFetch.slice(i, i + CHUNK_SIZE);
      const inClause = chunk.map((k) => encodeURIComponent(k)).join(",");
      const res = await fetch(
        `${getBaseEndpoint()}?key=in.(${inClause})&select=key,payload,updated_at`,
        { headers: getHeaders(), cache: "no-store" }
      );
      if (!res.ok) {
        console.warn(`Supabase sharded load returned status: ${res.status}`);
        return null;
      }
      const rows = await res.json();
      if (Array.isArray(rows)) {
        fetchedRows.push(...rows);
      }
    }

    if (fetchedRows.length === 0) return null;

    // Step 4: Merge fetched slices onto currentLocalData (or fresh object)
    const merged: Record<string, any> = currentLocalData
      ? { ...currentLocalData }
      : {
          articles: [],
          screeningDecisions: [],
          appraisalRecords: [],
          extractedDataRecords: [],
          aiScreeningSuggestions: [],
          prismaEvents: [],
          auditLogs: [],
        };

    // Build articleId -> projectId map from existing + fetched articles so legacy AI suggestions map cleanly
    const articleProjectMap = new Map<string, string>();
    const addArticlesToMap = (arr: any[]) => {
      for (const art of arr) {
        if (art?.id && art?.projectId) articleProjectMap.set(art.id, art.projectId);
      }
    };
    if (Array.isArray(merged.articles)) addArticlesToMap(merged.articles);
    for (const row of fetchedRows) {
      if (row.key.startsWith("articles_") && Array.isArray(row.payload)) {
        addArticlesToMap(row.payload);
      }
    }

    for (const row of fetchedRows) {
      lastLoadedUpdatedAt[row.key] = row.updated_at;
      lastSyncedHashes[row.key] = hashPayload(row.payload);

      if (row.key === SLICE_CORE_KEY && row.payload && typeof row.payload === "object") {
        Object.assign(merged, row.payload);
        continue;
      }

      if (row.key === SLICE_AUDIT_LOGS_KEY && Array.isArray(row.payload)) {
        merged.auditLogs = row.payload;
        continue;
      }

      const shardDef = SHARD_PREFIXES.find((s) => row.key.startsWith(s.prefix));
      if (shardDef && Array.isArray(row.payload)) {
        const pid = row.key.slice(shardDef.prefix.length);
        const existing: any[] = Array.isArray(merged[shardDef.field]) ? merged[shardDef.field] : [];
        const withoutProject = existing.filter(
          (item) =>
            (item?.projectId ||
              (item?.articleId && articleProjectMap.get(item.articleId)) ||
              "_unassigned") !== pid
        );
        const normalizedPayload =
          pid !== "_unassigned"
            ? row.payload.map((item) => (item?.projectId ? item : { ...item, projectId: pid }))
            : row.payload;
        merged[shardDef.field] = [...withoutProject, ...normalizedPayload];
      }
    }

    return merged as DatabaseSchema;
  } catch (err) {
    console.warn("Failed to load state from Supabase, falling back to local file:", err);
  }

  return null;
}

/**
 * Save database state to Supabase REST endpoint.
 * Only upserts slices whose content hash changed since the last sync.
 */
export async function saveStateToSupabase(data: DatabaseSchema): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;

  try {
    const slices = buildSlices(data);
    const nowIso = new Date().toISOString();
    const dirtyRows: Array<{ key: string; payload: unknown; updated_at: string }> = [];
    const pendingHashes: Record<string, string> = {};

    for (const [key, payload] of Object.entries(slices)) {
      const hash = hashPayload(payload);
      if (lastSyncedHashes[key] !== hash) {
        dirtyRows.push({ key, payload, updated_at: nowIso });
        pendingHashes[key] = hash;
      }
    }

    if (dirtyRows.length === 0) {
      return true;
    }

    const CHUNK_SIZE = 10;
    for (let i = 0; i < dirtyRows.length; i += CHUNK_SIZE) {
      const chunk = dirtyRows.slice(i, i + CHUNK_SIZE);
      const res = await fetch(getBaseEndpoint(), {
        method: "POST",
        headers: getHeaders({
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates,return=minimal",
        }),
        body: JSON.stringify(chunk),
      });

      if (!res.ok) {
        console.warn(`Supabase batch upsert failed with status: ${res.status}`);
        return false;
      }
    }

    for (const [key, hash] of Object.entries(pendingHashes)) {
      lastSyncedHashes[key] = hash;
    }

    return true;
  } catch (err) {
    console.warn("Failed to save state to Supabase:", err);
    return false;
  }
}

async function saveProjectSlice(key: string, items: any[]): Promise<boolean> {
  if (!isSupabaseConfigured() || !key) return false;

  sliceReadCache[key] = { data: items, timestamp: Date.now() };
  const hash = hashPayload(items);
  if (lastSyncedHashes[key] === hash) {
    return true;
  }

  try {
    const res = await fetch(getBaseEndpoint(), {
      method: "POST",
      headers: getHeaders({
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal",
      }),
      body: JSON.stringify({
        key,
        payload: items,
        updated_at: new Date().toISOString(),
      }),
    });

    if (res.ok) {
      lastSyncedHashes[key] = hash;
    }
    return res.ok;
  } catch (err) {
    console.warn(`Failed to save ${key} to Supabase:`, err);
    return false;
  }
}

async function loadProjectSlice(key: string): Promise<any[] | null> {
  if (!isSupabaseConfigured() || !key) return null;

  const now = Date.now();
  if (sliceReadCache[key] && now - sliceReadCache[key].timestamp < CACHE_TTL_MS) {
    return sliceReadCache[key].data;
  }

  try {
    const res = await fetch(`${getBaseEndpoint()}?key=eq.${encodeURIComponent(key)}&select=*`, {
      headers: getHeaders(),
      cache: "no-store",
    });

    if (!res.ok) return null;
    const rows = await res.json();
    if (Array.isArray(rows) && rows.length > 0 && Array.isArray(rows[0].payload)) {
      sliceReadCache[key] = { data: rows[0].payload, timestamp: now };
      if (rows[0].updated_at) {
        lastLoadedUpdatedAt[key] = rows[0].updated_at;
      }
      lastSyncedHashes[key] = hashPayload(rows[0].payload);
      return rows[0].payload;
    }
  } catch (err) {
    console.warn(`Failed to load ${key} from Supabase:`, err);
  }

  return null;
}

/**
 * Save project screening decisions to Supabase (fast, isolated row upsert <250ms)
 */
export async function saveProjectDecisionsToSupabase(
  projectId: string,
  decisions: any[]
): Promise<boolean> {
  return projectId ? saveProjectSlice(`decisions_${projectId}`, decisions) : false;
}

/**
 * Load project screening decisions from Supabase
 */
export async function loadProjectDecisionsFromSupabase(
  projectId: string
): Promise<any[] | null> {
  return projectId ? loadProjectSlice(`decisions_${projectId}`) : null;
}

/**
 * Save project quality appraisal records to Supabase (fast row upsert <250ms)
 */
export async function saveProjectAppraisalsToSupabase(
  projectId: string,
  appraisals: any[]
): Promise<boolean> {
  return projectId ? saveProjectSlice(`appraisals_${projectId}`, appraisals) : false;
}

/**
 * Load project quality appraisal records from Supabase
 */
export async function loadProjectAppraisalsFromSupabase(
  projectId: string
): Promise<any[] | null> {
  return projectId ? loadProjectSlice(`appraisals_${projectId}`) : null;
}

/**
 * Save project data extraction records to Supabase (fast row upsert <250ms)
 */
export async function saveProjectExtractionsToSupabase(
  projectId: string,
  extractions: any[]
): Promise<boolean> {
  return projectId ? saveProjectSlice(`extractions_${projectId}`, extractions) : false;
}

/**
 * Load project data extraction records from Supabase
 */
export async function loadProjectExtractionsFromSupabase(
  projectId: string
): Promise<any[] | null> {
  return projectId ? loadProjectSlice(`extractions_${projectId}`) : null;
}
