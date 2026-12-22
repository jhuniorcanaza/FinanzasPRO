import { createClient } from "@/lib/supabase/client";

const RESALE_BUCKET = "resale-photos";
const AVATARS_BUCKET = "avatars";
const RECEIPTS_BUCKET = "receipts";
const MAX_RESALE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_AVATAR_BYTES = 3 * 1024 * 1024; // 3 MB
const MAX_RECEIPT_BYTES = 10 * 1024 * 1024; // 10 MB (PDF + high-res QR screenshots)
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const ALLOWED_RECEIPT_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
];

const signedReceiptCache = new Map<string, { url: string; expiresAt: number }>();

export function isPdfReceiptPath(path?: string | null): boolean {
  if (!path) return false;
  return path.split("?")[0].trim().toLowerCase().endsWith(".pdf");
}

export function parseReceiptPaths(raw?: string | null): string[] {
  if (!raw) return [];
  return raw
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function joinReceiptPaths(paths: string[]): string | null {
  const cleaned = Array.from(
    new Set(paths.map((p) => p.trim()).filter(Boolean)),
  ).slice(0, 3);
  return cleaned.length > 0 ? cleaned.join("|") : null;
}

function buildValidatedUploadPath(userId: string, file: File): string {
  const isPdf =
    file.type === "application/pdf" ||
    file.name.toLowerCase().endsWith(".pdf");
  const ext = isPdf
    ? "pdf"
    : file.type === "image/png"
      ? "png"
      : file.type === "image/webp"
        ? "webp"
        : "jpg";
  return `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
}

function assertValidImage(file: File, maxBytes: number, maxLabel: string) {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    throw new Error("Solo se permiten imágenes JPG, PNG o WebP.");
  }
  if (file.size > maxBytes) {
    throw new Error(`La imagen supera el límite de ${maxLabel}.`);
  }
}

function assertValidReceipt(file: File) {
  const isPdfByName = file.name.toLowerCase().endsWith(".pdf");
  const isValidType =
    ALLOWED_RECEIPT_TYPES.includes(file.type) ||
    (isPdfByName && (!file.type || file.type === "application/octet-stream"));
  if (!isValidType) {
    throw new Error(
      "Formato no permitido. Adjunta una imagen (JPG, PNG, WebP) o factura en PDF.",
    );
  }
  if (file.size > MAX_RECEIPT_BYTES) {
    throw new Error("El archivo supera el límite de 10 MB.");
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
 * Sube un comprobante (imagen QR o factura PDF) al bucket PRIVADO `receipts`
 * (solo accesible por el titular autenticado mediante URL firmada temporal).
 * Retorna la ruta interna `<userId>/<archivo>` para guardar en `receipt_url`.
 */
export async function uploadReceiptPhoto(file: File): Promise<string> {
  assertValidReceipt(file);

  const supabase = createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.user?.id) {
    throw new Error("Debes iniciar sesión para subir comprobantes.");
  }

  const filePath = buildValidatedUploadPath(session.user.id, file);
  const contentType =
    file.type && ALLOWED_RECEIPT_TYPES.includes(file.type)
      ? file.type
      : file.name.toLowerCase().endsWith(".pdf")
        ? "application/pdf"
        : "image/jpeg";

  const { error } = await supabase.storage
    .from(RECEIPTS_BUCKET)
    .upload(filePath, file, {
      cacheControl: "3600",
      upsert: false,
      contentType,
    });

  if (error) {
    throw new Error(`No se pudo subir el comprobante: ${error.message}`);
  }

  return filePath;
}

export const uploadReceiptFile = uploadReceiptPhoto;

/**
 * Obtiene una URL firmada temporal (1 hora) para visualizar un comprobante privado.
 */
export async function getReceiptSignedUrl(
  receiptPath?: string | null,
): Promise<string | null> {
  if (!receiptPath) return null;
  const singlePath = parseReceiptPaths(receiptPath)[0];
  if (!singlePath) return null;
  if (singlePath.startsWith("http://") || singlePath.startsWith("https://")) {
    return singlePath;
  }

  const cached = signedReceiptCache.get(singlePath);
  if (cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.url;
  }

  const supabase = createClient();
  const { data, error } = await supabase.storage
    .from(RECEIPTS_BUCKET)
    .createSignedUrl(singlePath, 3600);

  if (error || !data?.signedUrl) {
    return null;
  }

  signedReceiptCache.set(singlePath, {
    url: data.signedUrl,
    expiresAt: Date.now() + 55 * 60_000,
  });
  return data.signedUrl;
}

export async function deleteReceiptPhoto(
  receiptPath?: string | null,
): Promise<void> {
  const paths = parseReceiptPaths(receiptPath).filter(
    (p) => !p.startsWith("http"),
  );
  if (paths.length === 0) return;
  for (const p of paths) {
    signedReceiptCache.delete(p);
  }
  try {
    const supabase = createClient();
    await supabase.storage.from(RECEIPTS_BUCKET).remove(paths);
  } catch {
    // Limpieza best-effort
  }
}
