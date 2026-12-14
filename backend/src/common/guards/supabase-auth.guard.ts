import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { PrismaService } from '../../prisma/prisma.service';
import { invalidateUserReadCache } from '../cache/user-cache.interceptor';
import { AuthenticatedUser } from '../decorators/current-user.decorator';
import { sanitizeTimeZone } from '../utils/timezone.util';

interface CachedAuthEntry {
  user: AuthenticatedUser;
  expiresAt: number;
}

const AUTH_CACHE_TTL_MS = 300_000; // 5 min in-memory TTL cache (always capped by JWT exp)
const MAX_CACHE_SIZE = 500;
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

function getJwtExpirationMs(token: string): number | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const payload = JSON.parse(
      Buffer.from(parts[1], 'base64url').toString('utf8'),
    );
    return typeof payload.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

@Injectable()
export class SupabaseAuthGuard implements CanActivate {
  private supabase: SupabaseClient | null = null;

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    const url = this.configService.get<string>('SUPABASE_URL');
    const key =
      this.configService.get<string>('SUPABASE_SERVICE_ROLE_KEY') ||
      this.configService.get<string>('SUPABASE_ANON_KEY');

    if (url && key) {
      this.supabase = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
    }
  }

  private async verifyAndLoadUser(
    token: string,
    headerTz?: string,
  ): Promise<AuthenticatedUser> {
    const { data, error } = await this.supabase!.auth.getUser(token);
    const email = data.user?.email;

    if (error || !data.user || !email) {
      throw new UnauthorizedException('Sesión inválida o expirada.');
    }

    const supabaseUser = data.user;
    const oauthAvatar =
      (supabaseUser.user_metadata?.avatar_url as string | undefined) ||
      (supabaseUser.user_metadata?.picture as string | undefined) ||
      null;
    const oauthFullName =
      (supabaseUser.user_metadata?.full_name as string | undefined) ||
      (supabaseUser.user_metadata?.name as string | undefined) ||
      email.split('@')[0];

    let profile = await this.prisma.userProfile.findUnique({
      where: { id: supabaseUser.id },
    });

    if (!profile) {
      profile = await this.prisma.userProfile.create({
        data: {
          id: supabaseUser.id,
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
    if (!this.supabase) {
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

    // Single-flight deduplication: 6 parallel requests on cold load share 1 Supabase call!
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
