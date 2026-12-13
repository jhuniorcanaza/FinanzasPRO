import { createClient } from "@/lib/supabase/client";

const RESALE_BUCKET = "resale-photos";
const AVATARS_BUCKET = "avatars";
const RECEIPTS_BUCKET = "receipts";
const MAX_RESALE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_AVATAR_BYTES = 3 * 1024 * 1024; // 3 MB
const MAX_RECEIPT_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

const signedReceiptCache = new Map<string, { url: string; expiresAt: number }>();

function buildValidatedUploadPath(userId: string, file: File): string {
  const ext =
    file.type === "image/png"
      ? "png"
      : file.type === "image/webp"
        ? "webp"
        : "jpg";
  return `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
}

function assertValidImage(file: File, maxBytes: number, maxLabel: string) {
  if (!ALLOWED_TYPES.includes(file.type)) {
    throw new Error("Solo se permiten imágenes JPG, PNG o WebP.");
  }
  if (file.size > maxBytes) {
    throw new Error(`La imagen supera el límite de ${maxLabel}.`);
  }
}

async function uploadToBucket(
  bucket: string,
  file: File,
  maxBytes: number,
  maxLabel: string,
): Promise<string> {
  assertValidImage(file, maxBytes, maxLabel);

  const supabase = createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.user?.id) {
    throw new Error("Debes iniciar sesión para subir fotos.");
  }

  const filePath = buildValidatedUploadPath(session.user.id, file);

  const { error } = await supabase.storage.from(bucket).upload(filePath, file, {
    cacheControl: "3600",
    upsert: false,
    contentType: file.type,
  });

  if (error) {
    throw new Error(`No se pudo subir la imagen: ${error.message}`);
  }

  const { data } = supabase.storage.from(bucket).getPublicUrl(filePath);
  return data.publicUrl;
}

async function deleteFromBucketByUrl(
  bucket: string,
  publicUrl?: string | null,
): Promise<void> {
  if (!publicUrl) return;
  const marker = `/object/public/${bucket}/`;
  const idx = publicUrl.indexOf(marker);
  if (idx === -1) return;

  const objectPath = decodeURIComponent(publicUrl.slice(idx + marker.length));
  if (!objectPath) return;

  try {
    const supabase = createClient();
    await supabase.storage.from(bucket).remove([objectPath]);
  } catch {
    // Limpieza best-effort
  }
}

export async function uploadResalePhoto(file: File): Promise<string> {
  return uploadToBucket(RESALE_BUCKET, file, MAX_RESALE_BYTES, "5 MB");
}

export async function deleteResalePhotoByUrl(
  publicUrl?: string | null,
): Promise<void> {
  return deleteFromBucketByUrl(RESALE_BUCKET, publicUrl);
}

export async function uploadAvatarPhoto(file: File): Promise<string> {
  return uploadToBucket(AVATARS_BUCKET, file, MAX_AVATAR_BYTES, "3 MB");
}

export async function deleteAvatarPhotoByUrl(
  publicUrl?: string | null,
): Promise<void> {
  return deleteFromBucketByUrl(AVATARS_BUCKET, publicUrl);
}

/**
 * Sube un comprobante / captura QR al bucket PRIVADO `receipts` (solo accesible
 * por el titular autenticado mediante URL firmada temporal).
 * Retorna la ruta interna `<userId>/<archivo>` para guardar en `receipt_url`.
 */
export async function uploadReceiptPhoto(file: File): Promise<string> {
  assertValidImage(file, MAX_RECEIPT_BYTES, "5 MB");

  const supabase = createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.user?.id) {
    throw new Error("Debes iniciar sesión para subir comprobantes.");
  }

  const filePath = buildValidatedUploadPath(session.user.id, file);
  const { error } = await supabase.storage
    .from(RECEIPTS_BUCKET)
    .upload(filePath, file, {
      cacheControl: "3600",
      upsert: false,
      contentType: file.type,
    });

  if (error) {
    throw new Error(`No se pudo subir el comprobante: ${error.message}`);
  }

  return filePath;
}

/**
 * Obtiene una URL firmada temporal (1 hora) para visualizar un comprobante privado.
 */
export async function getReceiptSignedUrl(
  receiptPath?: string | null,
): Promise<string | null> {
  if (!receiptPath) return null;
  if (receiptPath.startsWith("http://") || receiptPath.startsWith("https://")) {
    return receiptPath;
  }

  const cached = signedReceiptCache.get(receiptPath);
  if (cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.url;
  }

  const supabase = createClient();
  const { data, error } = await supabase.storage
    .from(RECEIPTS_BUCKET)
    .createSignedUrl(receiptPath, 3600);

  if (error || !data?.signedUrl) {
    return null;
  }

  signedReceiptCache.set(receiptPath, {
    url: data.signedUrl,
    expiresAt: Date.now() + 55 * 60_000,
  });
  return data.signedUrl;
}

export async function deleteReceiptPhoto(
  receiptPath?: string | null,
): Promise<void> {
  if (!receiptPath || receiptPath.startsWith("http")) return;
  signedReceiptCache.delete(receiptPath);
  try {
    const supabase = createClient();
    await supabase.storage.from(RECEIPTS_BUCKET).remove([receiptPath]);
  } catch {
    // Limpieza best-effort
  }
}
