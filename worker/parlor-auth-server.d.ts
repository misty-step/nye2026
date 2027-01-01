// Parlor's server module reads `globalThis.crypto`, which Cloudflare's types
// declare only as a bare `crypto`. Same signatures, without checking its source.
import type { Effect } from "effect";
import type { GuestTokenClaims, GuestTokenError, GuestTokenIssueInput, GuestTokenVerifyOptions, IssuedGuestToken } from "@parlor/auth";
export declare function issueGuestToken(input: GuestTokenIssueInput): Effect.Effect<IssuedGuestToken, GuestTokenError>;
export declare function verifyGuestToken(token: string, options: GuestTokenVerifyOptions): Effect.Effect<GuestTokenClaims, GuestTokenError>;
