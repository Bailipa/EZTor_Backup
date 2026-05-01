import OpenAI from 'openai';
import prisma from '@/lib/prisma';
import { connectionPool } from './connectionPool';
import { monitoringService } from './monitoring';

export const API_QUOTA_EXHAUSTED_MESSAGE = 'API额度用尽！请联系管理员填充。';

export type LlmProviderRow = {
  id: string;
  name: string;
  apiKey: string;
  baseUrl: string;
  model: string;
  priority: number;
  isActive: number; // tinyint boolean
  quotaRemaining: number | null;
  quotaUsed: number;
  lastUsedAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export function normalizeBaseUrl(url?: string): string {
  const raw = (url || '').trim();
  if (!raw) return 'https://api.openai.com/v1';
  const trimmed = raw.replace(/\/+$/, '');
  if (trimmed.endsWith('/chat/completions')) {
    return trimmed.replace(/\/chat\/completions$/, '');
  }
  return trimmed;
}

export function isQuotaError(err: any): boolean {
  const status = err?.status ?? err?.response?.status;
  const message = String(err?.message || '');
  return (
    status === 402 ||
    status === 429 ||
    /insufficient[_ ]quota/i.test(message) ||
    /quota/i.test(message) ||
    /配额不足|额度|配额|资源不足/.test(message)
  );
}

export function isRateLimitError(err: any): boolean {
  const status = err?.status ?? err?.response?.status;
  const message = String(err?.message || '');
  return (
    status === 429 ||
    /rate[_ ]limit/i.test(message) ||
    /too[_ ]many[_ ]requests/i.test(message)
  );
}

export function isConnectionError(err: any): boolean {
  const message = String(err?.message || '');
  const code = String(err?.code || '');
  return (
    /connection/i.test(message) ||
    /timeout/i.test(message) ||
    /network/i.test(message) ||
    /SELF_SIGNED_CERT/i.test(message) ||
    /certificate/i.test(message) ||
    /SSL/i.test(message) ||
    /ECONNREFUSED/i.test(message) ||
    /ENOTFOUND/i.test(message) ||
    /fetch failed/i.test(message) ||
    code === 'SELF_SIGNED_CERT_IN_CHAIN' ||
    code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
    code === 'DEPTH_ZERO_SELF_SIGNED_CERT'
  );
}

export async function markProviderError(providerId: string, reason: string): Promise<void> {
  await prisma.llmApiProvider.update({
    where: { id: providerId },
    data: {
      lastError: reason,
      lastErrorAt: new Date(),
      updatedAt: new Date(),
    },
  });
}

export async function checkQuotaThresholds(): Promise<void> {
  const providers = await getActiveLlmProviders();
  for (const provider of providers) {
    if (provider.quotaRemaining !== null && provider.quotaRemaining < 100) {
      // Send quota warning notification
      await sendQuotaWarning(provider.id, provider.name, provider.quotaRemaining);
    }
  }
}

async function sendQuotaWarning(providerId: string, providerName: string, remaining: number): Promise<void> {
  // Implement quota warning logic here
  console.warn(`Quota warning for ${providerName}: ${remaining} remaining`);
}

let didSeedDefaultProvider = false;

async function seedDefaultProviderFromLegacyConfigIfEmpty(): Promise<void> {
  if (didSeedDefaultProvider) return;
  didSeedDefaultProvider = true;

  try {
    const count = await prisma.llmApiProvider.count();
    if (count > 0) return;
  } catch {
    return;
  }

  const legacyDb = await prisma.apiConfig
    .findUnique({ where: { id: 'global' }, select: { apiKey: true, baseUrl: true, model: true } })
    .catch(() => null);

  const apiKey = String(legacyDb?.apiKey || process.env.LLM_API_KEY || '').trim();
  const baseUrl = String(legacyDb?.baseUrl || process.env.LLM_API_URL || '').trim();
  const model = String(legacyDb?.model || process.env.LLM_MODEL || '').trim();

  if (!apiKey || !baseUrl) return;

  const name = baseUrl.includes('volces.com') ? '火山方舟（默认）' : '默认 API';

  try {
    await prisma.llmApiProvider.create({
      data: {
        id: crypto.randomUUID(),
        name,
        apiKey,
        baseUrl,
        model: model || 'gpt-4o-mini',
        priority: 0,
        isActive: true,
        quotaRemaining: null,
        quotaUsed: 0,
        updatedAt: new Date(),
      },
    });
  } catch {
    // Ignore races/duplicates.
  }
}

export async function listLlmProviders(): Promise<LlmProviderRow[]> {
  await seedDefaultProviderFromLegacyConfigIfEmpty();
  const providers = await prisma.llmApiProvider.findMany({
    orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
  });
  return providers.map(p => ({
    ...p,
    isActive: p.isActive ? 1 : 0,
    lastUsedAt: p.lastUsedAt?.toISOString() || null,
    lastErrorAt: p.lastErrorAt?.toISOString() || null,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  }));
}

export async function getActiveLlmProviders(): Promise<LlmProviderRow[]> {
  await seedDefaultProviderFromLegacyConfigIfEmpty();
  const providers = await prisma.llmApiProvider.findMany({
    where: { isActive: true },
    orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
  });
  return providers.map(p => ({
    ...p,
    isActive: p.isActive ? 1 : 0,
    lastUsedAt: p.lastUsedAt?.toISOString() || null,
    lastErrorAt: p.lastErrorAt?.toISOString() || null,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  }));
}

export async function markProviderQuotaExhausted(providerId: string, reason: string): Promise<void> {
  await prisma.llmApiProvider.update({
    where: { id: providerId },
    data: {
      quotaRemaining: 0,
      lastError: reason,
      lastErrorAt: new Date(),
      updatedAt: new Date(),
    },
  });
}

export async function noteProviderUsed(providerId: string, decrementQuotaBy: number): Promise<void> {
  const provider = await prisma.llmApiProvider.findUnique({
    where: { id: providerId },
    select: { quotaRemaining: true, quotaUsed: true },
  });
  if (!provider) return;

  const newQuotaUsed = provider.quotaUsed + decrementQuotaBy;
  const newQuotaRemaining = provider.quotaRemaining === null
    ? null
    : Math.max(provider.quotaRemaining - decrementQuotaBy, 0);

  await prisma.llmApiProvider.update({
    where: { id: providerId },
    data: {
      quotaUsed: newQuotaUsed,
      quotaRemaining: newQuotaRemaining,
      lastUsedAt: new Date(),
      updatedAt: new Date(),
    },
  });
}

export type ProviderSelection =
  | { kind: 'db'; provider: LlmProviderRow }
  | {
      kind: 'legacy';
      provider: {
        id: 'legacy';
        name: 'Legacy';
        apiKey: string;
        baseUrl: string;
        model: string;
      };
    };

export async function getProviderCandidates(fallback?: {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
}): Promise<ProviderSelection[]> {
  const providers = await getActiveLlmProviders();
  const usable = providers.filter((p) => p.quotaRemaining === null || p.quotaRemaining > 0);

  if (usable.length > 0) return usable.map((provider) => ({ kind: 'db', provider }));

  const apiKey = (fallback?.apiKey || '').trim();
  if (apiKey) {
    return [
      {
        kind: 'legacy',
        provider: {
          id: 'legacy',
          name: 'Legacy',
          apiKey,
          baseUrl: normalizeBaseUrl(fallback?.baseUrl),
          model: (fallback?.model || 'gpt-4o-mini').trim() || 'gpt-4o-mini',
        },
      },
    ];
  }

  // No usable providers and no fallback configured.
  return [];
}

export async function createOpenAiClient(sel: ProviderSelection): Promise<{ client: OpenAI; model: string }> {
  const provider = sel.provider;
  const baseURL = normalizeBaseUrl(provider.baseUrl);
  const apiKey = provider.apiKey;
  const model = provider.model;
  const client = connectionPool.getClient(apiKey, baseURL);
  return { client, model };
}

export async function withLlmFailover<T>(
  candidates: ProviderSelection[],
  fn: (client: OpenAI, model: string, sel: ProviderSelection) => Promise<T>,
  quotaCost: number
): Promise<T> {
  if (candidates.length === 0) {
    throw new Error(API_QUOTA_EXHAUSTED_MESSAGE);
  }

  let lastErr: any = null;
  for (const sel of candidates) {
    if (sel.kind === 'db') {
      if (!(sel.provider.quotaRemaining === null || sel.provider.quotaRemaining > 0)) continue;
    }

    const startTime = Date.now();
    try {
      const { client, model } = await createOpenAiClient(sel);
      const result = await fn(client, model, sel);
      const duration = Date.now() - startTime;
      
      // Record monitoring data
      monitoringService.recordRequest(
        sel.kind === 'db' ? sel.provider.id : 'legacy',
        duration,
        true
      );
      
      if (sel.kind === 'db') {
        await noteProviderUsed(sel.provider.id, quotaCost);
      }
      return result;
    } catch (err: any) {
      const duration = Date.now() - startTime;
      lastErr = err;
      
      // Record monitoring data
      monitoringService.recordRequest(
        sel.kind === 'db' ? sel.provider.id : 'legacy',
        duration,
        false,
        err?.message
      );
      
      if (sel.kind === 'db') {
        if (isQuotaError(err)) {
          await markProviderQuotaExhausted(sel.provider.id, String(err?.message || 'quota exhausted'));
        } else if (isRateLimitError(err)) {
          await markProviderError(sel.provider.id, String(err?.message || 'rate limit exceeded'));
        } else if (isConnectionError(err)) {
          await markProviderError(sel.provider.id, String(err?.message || 'connection error'));
        } else {
          await markProviderError(sel.provider.id, String(err?.message || 'error'));
        }
      }
      continue;
    }
  }

  if (lastErr && isQuotaError(lastErr)) {
    throw new Error(API_QUOTA_EXHAUSTED_MESSAGE);
  }

  throw lastErr || new Error('LLM request failed');
}

export function maskApiKey(apiKey: string): string {
  if (!apiKey || apiKey.length <= 8) return '****';
  return apiKey.slice(0, 4) + '****' + apiKey.slice(-4);
}


