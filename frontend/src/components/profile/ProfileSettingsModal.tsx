"use client";

import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import {
  Camera,
  Check,
  KeyRound,
  Loader2,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { apiFetch, getBrowserTimeZone } from "@/lib/api";
import { formatFriendlyTimeZone } from "@/lib/format";
import { deleteAvatarPhotoByUrl, uploadAvatarPhoto } from "@/lib/storage";
import { createClient } from "@/lib/supabase/client";
import type { Currency, UserProfile } from "@/types/finance";
import { AVATAR_PRESETS, UserAvatar } from "./UserAvatar";

interface ProfileSettingsModalProps {
  open: boolean;
  profile: UserProfile | null;
  onClose: () => void;
  onUpdated: (updated: UserProfile, toastMessage: string) => void;
}

export function ProfileSettingsModal({
  open,
  profile,
  onClose,
  onUpdated,
}: ProfileSettingsModalProps) {
  const [nickname, setNickname] = useState("");
  const [fullName, setFullName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [googleAvatarUrl, setGoogleAvatarUrl] = useState<string | null>(null);
  const [currency, setCurrency] = useState<Currency>("BOB");
  const [resaleEnabled, setResaleEnabled] = useState(true);

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Optional inline password change
  const [showPasswordBox, setShowPasswordBox] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPass, setSavingPass] = useState(false);
  const [passMsg, setPassMsg] = useState<string | null>(null);
  const [passErr, setPassErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !profile) return;
    setNickname(profile.nickname || "");
    setFullName(profile.fullName || "");
    setAvatarUrl(profile.avatarUrl || null);
    setCurrency(profile.defaultCurrency);
    setResaleEnabled(profile.resaleModuleEnabled);
    setError(null);
    setShowPasswordBox(false);
    setNewPassword("");
    setConfirmPassword("");
    setPassMsg(null);
    setPassErr(null);

    // Detect if user has a Google OAuth picture available in session metadata
    const supabase = createClient();
    supabase.auth
      .getUser()
      .then(({ data }) => {
        const meta = data.user?.user_metadata;
        const gPic =
          (meta?.avatar_url as string | undefined) ||
          (meta?.picture as string | undefined) ||
          null;
        setGoogleAvatarUrl(gPic && gPic.startsWith("https://") ? gPic : null);
      })
      .catch(() => {});
  }, [open, profile]);

  if (!open || !profile) return null;

  const previewName =
    nickname.trim() || fullName.trim() || profile.email.split("@")[0];

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const uploadedUrl = await uploadAvatarPhoto(file);
      // Clean up previous uploaded photo from our avatars bucket if different
      if (avatarUrl && avatarUrl !== profile?.avatarUrl) {
        deleteAvatarPhotoByUrl(avatarUrl).catch(() => {});
      }
      setAvatarUrl(uploadedUrl);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo subir tu foto.",
      );
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    const oldAvatarUrl = profile?.avatarUrl;

    try {
      const updated = await apiFetch<UserProfile>("/auth/preferences", {
        method: "PATCH",
        body: JSON.stringify({
          fullName: fullName.trim() || undefined,
          nickname: nickname.trim() ? nickname.trim() : null,
          avatarUrl: avatarUrl || null,
          defaultCurrency: currency,
          resaleModuleEnabled: resaleEnabled,
          timezone: getBrowserTimeZone(),
        }),
      });

      // Best-effort cleanup of replaced uploaded avatar
      if (oldAvatarUrl && oldAvatarUrl !== avatarUrl) {
        deleteAvatarPhotoByUrl(oldAvatarUrl).catch(() => {});
      }

      onUpdated(updated, "Perfil y preferencias actualizados.");
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo guardar tu perfil.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleChangePassword() {
    setPassErr(null);
    setPassMsg(null);
    if (newPassword.length < 6) {
      setPassErr("La nueva contraseña debe tener al menos 6 caracteres.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPassErr("Las contraseñas no coinciden.");
      return;
    }
    setSavingPass(true);
    try {
      const supabase = createClient();
      const { error: updateErr } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (updateErr) {
        setPassErr(updateErr.message);
        return;
      }
      setPassMsg("¡Contraseña actualizada correctamente!");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      setPassErr(
        err instanceof Error
          ? err.message
          : "No se pudo actualizar la contraseña.",
      );
    } finally {
      setSavingPass(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-xs sm:p-4">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-800 bg-[#121826] p-4 shadow-2xl sm:p-6">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-white">Mi Perfil y Ajustes</h2>
            <p className="text-xs text-slate-400">
              Personaliza tu avatar, apodo y preferencias en Finly.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Cerrar perfil"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Avatar Studio */}
          <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
            <div className="flex flex-col items-center gap-4 sm:flex-row">
              <div className="relative">
                <UserAvatar
                  avatarUrl={avatarUrl}
                  name={previewName}
                  size="xl"
                />
                <label
                  className="absolute -right-1 -bottom-1 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-slate-900 bg-emerald-500 text-slate-950 shadow-md transition hover:bg-emerald-400"
                  title="Subir foto propia"
                >
                  {uploading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Camera className="h-4 w-4" />
                  )}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={uploading}
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="flex-1 text-center sm:text-left">
                <p className="text-sm font-bold text-white">{previewName}</p>
                <p className="text-xs text-slate-400">{profile.email}</p>

                <div className="mt-2.5 flex flex-wrap justify-center gap-1.5 sm:justify-start">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/60 hover:text-white">
                    <Camera className="h-3.5 w-3.5 text-emerald-400" />
                    {uploading ? "Subiendo..." : "Subir foto"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={uploading}
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </label>

                  {googleAvatarUrl && avatarUrl !== googleAvatarUrl && (
                    <button
                      type="button"
                      onClick={() => setAvatarUrl(googleAvatarUrl)}
                      className="inline-flex items-center gap-1 rounded-lg border border-sky-500/35 bg-sky-500/10 px-2.5 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-500/20"
                    >
                      <Sparkles className="h-3 w-3" />
                      Foto de Google
                    </button>
                  )}

                  {avatarUrl && (
                    <button
                      type="button"
                      onClick={() => setAvatarUrl(null)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-800 px-2.5 py-1.5 text-xs text-slate-400 hover:bg-rose-500/10 hover:text-rose-300"
                    >
                      <Trash2 className="h-3 w-3" />
                      Quitar
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Preset Avatar Gallery */}
            <div className="mt-4 border-t border-slate-800/80 pt-3.5">
              <p className="mb-2 text-[11px] font-medium text-slate-400">
                O elige un avatar rápido:
              </p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {AVATAR_PRESETS.map((preset) => {
                  const selected = avatarUrl === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setAvatarUrl(preset.id)}
                      className={`group relative flex flex-col items-center gap-1 rounded-xl border p-2 transition ${
                        selected
                          ? "border-emerald-400 bg-emerald-500/15"
                          : "border-slate-800 bg-slate-900/60 hover:border-slate-600"
                      }`}
                      title={preset.label}
                    >
                      <UserAvatar avatarUrl={preset.id} size="sm" />
                      <span className="truncate text-[10px] text-slate-400 group-hover:text-slate-200">
                        {preset.label}
                      </span>
                      {selected && (
                        <span className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-400 text-slate-950">
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Nickname & Full Name */}
          <div className="grid items-start gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Apodo (opcional)
              </label>
              <input
                type="text"
                maxLength={40}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="Ej. Jhunior, Dani, TecnoStore"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-500"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Cómo quieres que te llame Finly en tu panel.
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Nombre completo
              </label>
              <input
                type="text"
                maxLength={80}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Tu nombre"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {/* Currency & Timezone */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Moneda principal
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as Currency)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
              >
                <option value="BOB">Bolivianos (Bs)</option>
                <option value="USD">Dólares (USD)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Zona horaria detectada
              </label>
              <input
                type="text"
                disabled
                value={formatFriendlyTimeZone(getBrowserTimeZone())}
                className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-400"
              />
            </div>
          </div>

          {/* Compra y Venta toggle */}
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <input
              type="checkbox"
              checked={resaleEnabled}
              onChange={(e) => setResaleEnabled(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-emerald-500"
            />
            <div>
              <span className="block text-sm font-medium text-white">
                Activar módulo de Compra y Venta
              </span>
              <span className="block text-xs text-slate-400">
                Ideal si compras productos o equipos (Marketplace, TikTok, ferias o lotes) para venderlos, dividir pagos y calcular tu ganancia neta real. Desactívalo si solo usarás finanzas personales.
              </span>
            </div>
          </label>

          {/* Optional Password Section */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-3">
            <button
              type="button"
              onClick={() => setShowPasswordBox((prev) => !prev)}
              className="flex w-full items-center justify-between text-xs font-medium text-slate-300 hover:text-white"
            >
              <span className="inline-flex items-center gap-2">
                <KeyRound className="h-3.5 w-3.5 text-amber-400" />
                Cambiar o crear contraseña de acceso
              </span>
              <span className="text-[11px] text-slate-500">
                {showPasswordBox ? "Ocultar" : "Abrir"}
              </span>
            </button>

            {showPasswordBox && (
              <div className="mt-3 space-y-2.5 border-t border-slate-800 pt-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    type="password"
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Nueva contraseña (mín. 6)"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white outline-none focus:border-emerald-500"
                  />
                  <input
                    type="password"
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirmar contraseña"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white outline-none focus:border-emerald-500"
                  />
                </div>
                {passErr && (
                  <p className="text-[11px] text-rose-300">{passErr}</p>
                )}
                {passMsg && (
                  <p className="text-[11px] text-emerald-300">{passMsg}</p>
                )}
                <button
                  type="button"
                  disabled={savingPass}
                  onClick={handleChangePassword}
                  className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                >
                  {savingPass ? "Actualizando..." : "Actualizar contraseña"}
                </button>
              </div>
            )}
          </div>

          {error && (
            <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || uploading}
              className="rounded-lg bg-emerald-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
            >
              {saving ? "Guardando..." : "Guardar perfil"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
