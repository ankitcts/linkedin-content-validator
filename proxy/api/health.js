// GET /api/health -> liveness + what this deployment can actually do (no secrets).
//
// This is the endpoint that answers "why is the extension only showing local
// verdicts?". It reports readiness per FEATURE, not just per key, because a
// deployment with keys configured can still be effectively down — free-tier
// budget exhausted, or an in-memory store that makes budgets unenforceable.
import { applyCors } from '../lib/http.js';
import { peekBudget } from '../lib/store.js';

export default async function handler(req, res) {
  applyCors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();

  const providers = {
    gemini: Boolean(process.env.GEMINI_API_KEY),
    huggingface: Boolean(process.env.HF_TOKEN),
    pangram: Boolean(process.env.PANGRAM_API_KEY),
  };

  const persistent = Boolean(
    (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL) &&
    (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN),
  );

  const limits = {
    detect: Number(process.env.DAILY_BUDGET_DETECT || 1000),
    credibility: Number(process.env.DAILY_BUDGET_CREDIBILITY || 200),
  };
  const [detectUsed, credibilityUsed] = await Promise.all([
    peekBudget('detect'),
    peekBudget('credibility'),
  ]);

  // Any detection provider enables Stage 2; credibility needs Gemini specifically.
  const detectReady = providers.pangram || providers.huggingface || providers.gemini;
  const credibilityReady = providers.gemini;

  const warnings = [];
  if (!detectReady) {
    warnings.push(
      'No detection provider configured — /api/detect returns "unavailable" and every ' +
        'extension card stays on the local Stage-1 heuristic. Set GEMINI_API_KEY or HF_TOKEN.',
    );
  }
  if (!credibilityReady) {
    warnings.push('GEMINI_API_KEY is not set — the "Check facts" button fails for every user.');
  }
  if (!persistent) {
    warnings.push(
      'No KV store configured — cache and daily budgets are per-instance and reset on ' +
        'cold start, so free-tier caps are not reliably enforced. Add Upstash Redis.',
    );
  }
  if (detectUsed >= limits.detect && limits.detect > 0) {
    warnings.push(
      'Daily detect budget exhausted; /api/detect is shedding load until UTC midnight.',
    );
  }
  if (credibilityUsed >= limits.credibility && limits.credibility > 0) {
    warnings.push('Daily credibility budget exhausted until UTC midnight.');
  }

  // Cache-Control: never let a CDN serve a stale readiness answer.
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({
    ok: true,
    service: 'authenticity-notes-proxy',
    ready: detectReady,
    features: {
      detect: detectReady,
      credibility: credibilityReady,
    },
    providers,
    cache: persistent ? 'upstash' : 'in-memory',
    budget: {
      detect: { used: detectUsed, limit: limits.detect },
      credibility: { used: credibilityUsed, limit: limits.credibility },
    },
    warnings,
  });
}
