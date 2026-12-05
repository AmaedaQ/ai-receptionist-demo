// Simple in-memory rate limiter (per client IP, fixed window).
// Good enough for a small clinic demo; for multi-instance production use a
// shared store (Upstash Redis) instead. Limits are deliberately generous so
// real patients never hit them, while bots get slowed down.
const buckets = new Map<string, number[]>();

export function rateLimited(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const hits = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  hits.push(now);
  buckets.set(key, hits);
  return hits.length > limit;
}

export function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "unknown";
}
