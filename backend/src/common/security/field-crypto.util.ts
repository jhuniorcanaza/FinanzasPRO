import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'crypto';

const PREFIX = 'enc:v1:';
const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const APP_SALT = 'finly:field-crypto:v1:service-details';

function deriveKeyFromSecret(secret: string): Buffer {
  return createHash('sha256').update(`${APP_SALT}:${secret}`).digest();
}

function getCandidateKeys(): Buffer[] {
  const keys: Buffer[] = [];
  const seen = new Set<string>();

  const explicit = process.env.FIELD_ENCRYPTION_KEY?.trim();
  if (explicit) {
    seen.add(explicit);
    keys.push(deriveKeyFromSecret(explicit));
  }

  // Stable per-deployment fallback derived from immutable Supabase project URL
  const supabaseUrl = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ''
  ).trim();
  if (supabaseUrl && !seen.has(supabaseUrl)) {
    seen.add(supabaseUrl);
    keys.push(deriveKeyFromSecret(supabaseUrl));
  }

  // Final deterministic fallback for isolated tests without env vars
  if (keys.length === 0) {
    keys.push(deriveKeyFromSecret('finly-local-dev-key'));
  }

  return keys;
}

export function isEncryptedFieldValue(value: string): boolean {
  return value.startsWith(PREFIX);
}

/**
 * Encrypts sensitive user fields (such as utility NUS, account numbers,
 * instance IDs, and portal passwords) with authenticated AES-256-GCM.
 */
export function encryptFieldValue(plaintext: string): string {
  if (!plaintext) return plaintext;
  if (isEncryptedFieldValue(plaintext)) return plaintext;

  const key = getCandidateKeys()[0];
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return `${PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

/**
 * Decrypts AES-256-GCM payloads. Transparently returns legacy plaintext values
 * that predate encryption so zero existing user records break.
 */
export function decryptFieldValue(stored: string): string {
  if (!stored || !isEncryptedFieldValue(stored)) return stored;

  const payload = stored.slice(PREFIX.length);
  const parts = payload.split(':');
  if (parts.length !== 3) return stored;

  const [ivB64, tagB64, dataB64] = parts;
  let iv: Buffer;
  let tag: Buffer;
  let ciphertext: Buffer;
  try {
    iv = Buffer.from(ivB64, 'base64url');
    tag = Buffer.from(tagB64, 'base64url');
    ciphertext = Buffer.from(dataB64, 'base64url');
  } catch {
    return stored;
  }

  for (const key of getCandidateKeys()) {
    try {
      const decipher = createDecipheriv(ALGORITHM, key, iv);
      decipher.setAuthTag(tag);
      const decrypted = Buffer.concat([
        decipher.update(ciphertext),
        decipher.final(),
      ]);
      return decrypted.toString('utf8');
    } catch {
      // Try next fallback key (e.g. after rotating FIELD_ENCRYPTION_KEY)
    }
  }

  return '';
}
