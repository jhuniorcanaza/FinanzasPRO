import { createClient } from "@/lib/supabase/client";

const RESALE_BUCKET = "resale-photos";
const AVATARS_BUCKET = "avatars";
const MAX_RESALE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_AVATAR_BYTES = 3 * 1024 * 1024; // 3 MB
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

async function uploadToBucket(
  bucket: string,
  file: File,
  maxBytes: number,
  maxLabel: string,
): Promise<string> {
  if (!ALLOWED_TYPES.includes(file.type)) {
    throw new Error("Solo se permiten imágenes JPG, PNG o WebP.");
  }
  if (file.size > maxBytes) {
    throw new Error(`La imagen supera el límite de ${maxLabel}.`);
  }

  const supabase = createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.user?.id) {
    throw new Error("Debes iniciar sesión para subir fotos.");
  }

  const ext =
    file.type === "image/png"
      ? "png"
      : file.type === "image/webp"
        ? "webp"
        : "jpg";

  const filePath = `${session.user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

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
