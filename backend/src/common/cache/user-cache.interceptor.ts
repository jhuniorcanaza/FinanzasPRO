import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, of, tap } from 'rxjs';
import type { AuthenticatedUser } from '../decorators/current-user.decorator';

interface CacheEntry {
  data: unknown;
  expiresAt: number;
}

const READ_CACHE_TTL_MS = 30_000; // 30s hot read cache per user
const MAX_CACHE_ENTRIES = 600;
const SKIP_CACHE_PREFIXES = ['/api/health', '/api/admin', '/api/ai'];

const userResponseCache = new Map<string, CacheEntry>();

export function invalidateUserReadCache(userId?: string) {
  if (!userId) return;
  const prefix = `${userId}::`;
  for (const key of userResponseCache.keys()) {
    if (key.startsWith(prefix)) {
      userResponseCache.delete(key);
    }
  }
}

@Injectable()
export class UserReadCacheInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const request = context.switchToHttp().getRequest<{
      method: string;
      originalUrl?: string;
      url?: string;
      user?: AuthenticatedUser;
    }>();

    const user = request.user;
    if (!user?.id) {
      return next.handle();
    }

    const method = (request.method || 'GET').toUpperCase();
    const url = request.originalUrl || request.url || '';

    // Any write mutation immediately invalidates this user's read cache
    if (method !== 'GET' && method !== 'HEAD') {
      return next.handle().pipe(
        tap(() => {
          invalidateUserReadCache(user.id);
        }),
      );
    }

    if (SKIP_CACHE_PREFIXES.some((prefix) => url.startsWith(prefix))) {
      return next.handle();
    }

    const cacheKey = `${user.id}::${user.timezone || 'America/La_Paz'}::${url}`;
    const now = Date.now();
    const cached = userResponseCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return of(cached.data);
    }
    if (cached) {
      userResponseCache.delete(cacheKey);
    }

    return next.handle().pipe(
      tap((data) => {
        if (userResponseCache.size >= MAX_CACHE_ENTRIES) {
          const oldestKey = userResponseCache.keys().next().value;
          if (oldestKey) userResponseCache.delete(oldestKey);
        }
        userResponseCache.set(cacheKey, {
          data,
          expiresAt: Date.now() + READ_CACHE_TTL_MS,
        });
      }),
    );
  }
}
