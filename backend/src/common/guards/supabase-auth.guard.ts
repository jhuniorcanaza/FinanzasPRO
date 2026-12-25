import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  createPublicKey,
  JsonWebKey as CryptoJsonWebKey,
  KeyObject,
  verify as cryptoVerify,
} from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { invalidateUserReadCache } from '../cache/user-cache.interceptor';
import { AuthenticatedUser } from '../decorators/current-user.decorator';
import { sanitizeTimeZone } from '../utils/timezone.util';

interface CachedAuthEntry {
  user: AuthenticatedUser;
  expiresAt: number;
}

interface VerifiedJwtClaims {
  sub: string;
  email: string;
  user_metadata?: Record<string, unknown>;
}

const AUTH_CACHE_TTL_MS = 300_000; // 5 min in-memory TTL cache (always capped by JWT exp)
const MAX_CACHE_SIZE = 500;
const JWKS_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const JWKS_MIN_REFETCH_INTERVAL_MS = 60_000; // Prevent JWKS flood on invalid kids

const authCache = new Map<string, CachedAuthEntry>();
const inFlightAuth = new Map<string, Promise<AuthenticatedUser>>();

export function invalidateAuthCacheForUser(userId: string) {
  for (const [token, entry] of authCache.entries()) {
    if (entry.user.id === userId) {
      authCache.delete(token);
    }
  }
  invalidateUserReadCache(userId);
}

function decodeBase64UrlJson<T = Record<string, unknown>>(
  segment: string,
): T | null {
  try {
    return JSON.parse(
      Buffer.from(segment, 'base64url').toString('utf8'),
    ) as T;
  } catch {
    return null;
  }
}

function getJwtExpirationMs(token: string): number | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const payload = decodeBase64UrlJson<{ exp?: number }>(parts[1]);
  return typeof payload?.exp === 'number' ? payload.exp * 1000 : null;
}

@Injectable()
export class SupabaseAuthGuard implements CanActivate {
  private supabase: SupabaseClient | null = null;
  private supabaseUrl: string | null = null;
  private jwksKeys = new Map<string, KeyObject>();
  private jwksLoadedAt = 0;
  private jwksInFlight: Promise<void> | null = null;

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    const rawUrl = this.configService.get<string>('SUPABASE_URL')?.trim();
    const key =
      this.configService.get<string>('SUPABASE_SERVICE_ROLE_KEY')?.trim() ||
      this.configService.get<string>('SUPABASE_ANON_KEY')?.trim();

    if (rawUrl) {
      this.supabaseUrl = rawUrl.replace(/\/$/, '');
    }

    if (this.supabaseUrl && key) {
      this.supabase = createClient(this.supabaseUrl, key, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
    }
  }

  private async ensureJwksLoaded(forceRefresh = false): Promise<void> {
    if (!this.supabaseUrl) return;
    const now = Date.now();

    if (
      !forceRefresh &&
      this.jwksKeys.size > 0 &&
      now - this.jwksLoadedAt < JWKS_TTL_MS
    ) {
      return;
    }

    if (forceRefresh && now - this.jwksLoadedAt < JWKS_MIN_REFETCH_INTERVAL_MS) {
      return;
    }

    if (!this.jwksInFlight) {
      this.jwksInFlight = (async () => {
        try {
          const res = await fetch(
            `${this.supabaseUrl}/auth/v1/.well-known/jwks.json`,
            {
              headers: { accept: 'application/json' },
              signal: AbortSignal.timeout(5_000),
            },
          );
          if (!res.ok) return;
          const body = (await res.json()) as {
            keys?: Array<Record<string, unknown>>;
          };
          if (!Array.isArray(body.keys)) return;

          const nextKeys = new Map<string, KeyObject>();
          for (const jwk of body.keys) {
            if (typeof jwk.kid !== 'string' || !jwk.kty) continue;
            try {
              const keyObj = createPublicKey({
                key: jwk as CryptoJsonWebKey,
                format: 'jwk',
              });
              nextKeys.set(jwk.kid, keyObj);
            } catch {
              // Skip unsupported JWK entries
            }
          }
          if (nextKeys.size > 0) {
            this.jwksKeys = nextKeys;
            this.jwksLoadedAt = Date.now();
          }
        } catch {
          // Network issue fetching JWKS — caller will fall back to Supabase getUser()
        } finally {
          this.jwksInFlight = null;
        }
      })();
    }

    await this.jwksInFlight;
  }

  /**
   * Verifies Supabase ES256 access tokens locally in <0.2ms using cached JWKS.
   * Returns:
   * - VerifiedJwtClaims if cryptographically valid
   * - 'FALLBACK' if the token uses another alg (e.g. HS256) or JWKS is unavailable
   * - Throws UnauthorizedException immediately if signature/exp/iss/aud is invalid
   */
  private async tryVerifyLocally(
    token: string,
  ): Promise<VerifiedJwtClaims | 'FALLBACK'> {
    if (!this.supabaseUrl) return 'FALLBACK';

    const parts = token.split('.');
    if (parts.length !== 3) {
      throw new UnauthorizedException('Sesión inválida o expirada.');
    }

    const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(parts[0]);
    if (!header || header.alg !== 'ES256' || !header.kid) {
      return 'FALLBACK';
    }

    await this.ensureJwksLoaded(false);
    let publicKey = this.jwksKeys.get(header.kid);
    if (!publicKey) {
      await this.ensureJwksLoaded(true);
      publicKey = this.jwksKeys.get(header.kid);
    }
    if (!publicKey) {
      return 'FALLBACK';
    }

    const signingInput = Buffer.from(`${parts[0]}.${parts[1]}`, 'utf8');
    const signature = Buffer.from(parts[2], 'base64url');
    const isValidSig = cryptoVerify(
      'sha256',
      signingInput,
      { key: publicKey, dsaEncoding: 'ieee-p1363' },
      signature,
    );

    if (!isValidSig) {
      throw new UnauthorizedException('Sesión inválida o expirada.');
    }

    const payload = decodeBase64UrlJson<{
      sub?: string;
      email?: string;
      iss?: string;
      aud?: string | string[];
      exp?: number;
      nbf?: number;
      user_metadata?: Record<string, unknown>;
    }>(parts[1]);

    const nowSec = Math.floor(Date.now() / 1000);
    const expectedIss = `${this.supabaseUrl}/auth/v1`;
    const audValid = Array.isArray(payload?.aud)
      ? payload.aud.includes('authenticated')
      : payload?.aud === 'authenticated';

    if (
      !payload?.sub ||
      !payload.email ||
      payload.iss !== expectedIss ||
      !audValid ||
      typeof payload.exp !== 'number' ||
      payload.exp <= nowSec ||
      (typeof payload.nbf === 'number' && payload.nbf > nowSec + 30)
    ) {
      throw new UnauthorizedException('Sesión inválida o expirada.');
    }

    return {
      sub: payload.sub,
      email: payload.email,
      user_metadata: payload.user_metadata,
    };
  }

  private async verifyAndLoadUser(
    token: string,
    headerTz?: string,
  ): Promise<AuthenticatedUser> {
    let userId: string;
    let email: string;
    let userMetadata: Record<string, unknown> | undefined;

    const localResult = await this.tryVerifyLocally(token);
    if (localResult !== 'FALLBACK') {
      userId = localResult.sub;
      email = localResult.email;
      userMetadata = localResult.user_metadata;
    } else {
      if (!this.supabase) {
        throw new UnauthorizedException('Sesión inválida o expirada.');
      }
      const { data, error } = await this.supabase.auth.getUser(token);
      if (error || !data.user || !data.user.email) {
        throw new UnauthorizedException('Sesión inválida o expirada.');
      }
      userId = data.user.id;
      email = data.user.email;
      userMetadata = data.user.user_metadata as
        | Record<string, unknown>
        | undefined;
    }

    const oauthAvatar =
      (userMetadata?.avatar_url as string | undefined) ||
      (userMetadata?.picture as string | undefined) ||
      null;
    const oauthFullName =
      (userMetadata?.full_name as string | undefined) ||
      (userMetadata?.name as string | undefined) ||
      email.split('@')[0];

    let profile = await this.prisma.userProfile.findUnique({
      where: { id: userId },
    });

    if (!profile) {
      profile = await this.prisma.userProfile.upsert({
        where: { id: userId },
        update: {},
        create: {
          id: userId,
          email,
          fullName: oauthFullName,
          avatarUrl: oauthAvatar,
        },
      });
    } else if (
      !profile.avatarUrl &&
      oauthAvatar &&
      Math.abs(profile.updatedAt.getTime() - profile.createdAt.getTime()) < 5000
    ) {
      profile = await this.prisma.userProfile.update({
        where: { id: profile.id },
        data: { avatarUrl: oauthAvatar },
      });
    }

    if (!profile.isActive) {
      throw new ForbiddenException(
        'Tu cuenta está suspendida. Contacta al administrador.',
      );
    }

    const authenticatedUser: AuthenticatedUser = {
      id: profile.id,
      email: profile.email,
      role: profile.role,
      timezone: sanitizeTimeZone(headerTz || profile.timezone),
      profile,
    };

    const now = Date.now();
    const jwtExpMs = getJwtExpirationMs(token);
    const cacheUntil = jwtExpMs
      ? Math.min(now + AUTH_CACHE_TTL_MS, jwtExpMs - 5_000)
      : now + AUTH_CACHE_TTL_MS;

    if (cacheUntil > now) {
      if (authCache.size >= MAX_CACHE_SIZE) {
        const oldestKey = authCache.keys().next().value;
        if (oldestKey) authCache.delete(oldestKey);
      }
      authCache.set(token, {
        user: authenticatedUser,
        expiresAt: cacheUntil,
      });
    }

    return authenticatedUser;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!this.supabase && !this.supabaseUrl) {
      throw new UnauthorizedException(
        'Supabase no está configurado en el backend (.env).',
      );
    }

    const request = context.switchToHttp().getRequest();
    const authHeader: string | undefined = request.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Token de autenticación requerido.');
    }

    const token = authHeader.slice(7).trim();
    const headerTz = request.headers['x-timezone'] as string | undefined;
    const now = Date.now();

    const cached = authCache.get(token);
    if (cached && cached.expiresAt > now) {
      request.user = {
        ...cached.user,
        timezone: sanitizeTimeZone(headerTz || cached.user.profile.timezone),
      };
      return true;
    }
    if (cached) {
      authCache.delete(token);
    }

    // Single-flight deduplication: 6 parallel requests on cold load share 1 verification
    let pending = inFlightAuth.get(token);
    if (!pending) {
      pending = this.verifyAndLoadUser(token, headerTz).finally(() => {
        inFlightAuth.delete(token);
      });
      inFlightAuth.set(token, pending);
    }

    const verifiedUser = await pending;
    request.user = {
      ...verifiedUser,
      timezone: sanitizeTimeZone(headerTz || verifiedUser.profile.timezone),
    };
    return true;
  }
}
