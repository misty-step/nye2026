import { DurableObject } from "cloudflare:workers";
import { Effect } from "effect";
import { issueGuestToken, verifyGuestToken } from "@parlor/auth/server";
import type { Env } from "./index";

const KEY_ID = "corker-1";
const AUDIENCE = "nye2026";
/** Parlor allows a day at most. The client renews well before that. */
const LIFETIME_MS = 24 * 60 * 60_000;

/**
 * Holds the one HMAC key that signs guest passes. It makes the key on first use
 * and keeps it in its own storage, so a deploy needs no secret set by hand and
 * the key never appears in the repo, the dashboard or a log.
 */
export class KeyVault extends DurableObject<Env> {
  async key(): Promise<Uint8Array> {
    const saved = await this.ctx.storage.get<Uint8Array>("key");
    if (saved) return saved;
    const fresh = crypto.getRandomValues(new Uint8Array(32));
    await this.ctx.storage.put("key", fresh);
    return fresh;
  }
}

let cached: Promise<Uint8Array> | null = null;
function signingKey(env: Env): Promise<Uint8Array> {
  cached ??= env.VAULT.get(env.VAULT.idFromName("signing")).key().catch((error: unknown) => {
    cached = null;
    throw error;
  });
  return cached;
}

export async function verifyGuest(env: Env, token: unknown): Promise<string | null> {
  if (typeof token !== "string") return null;
  const key = await signingKey(env);
  try {
    return (await Effect.runPromise(verifyGuestToken(token, { keyRing: { keys: { [KEY_ID]: key } }, audience: AUDIENCE }))).guestId;
  } catch {
    return null;
  }
}

/** A new pass, or the same guest with a later expiry. */
export async function issueGuest(env: Env, current: unknown): Promise<{ token: string; expiresAt: number }> {
  const guestId = await verifyGuest(env, current);
  const { token, claims } = await Effect.runPromise(issueGuestToken({
    keyId: KEY_ID,
    secret: await signingKey(env),
    audience: AUDIENCE,
    lifetimeMs: LIFETIME_MS,
    ...(guestId ? { guestId } : {}),
  }));
  return { token, expiresAt: claims.expiresAt };
}
