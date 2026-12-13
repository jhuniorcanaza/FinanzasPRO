# Guía Rápida: Activar "Continuar con Google (Gmail)" en FinanzasPro

El botón **Continuar con Google** ya está programado en `/login`, `/register` y `/auth/callback`. Solo necesitas vincular tu proyecto de Supabase con Google (costo: **0 USD**, toma ~3 minutos):

---

## Paso 1: Crear credenciales OAuth en Google Cloud
1. Entra a [Google Cloud Console — Credenciales](https://console.cloud.google.com/apis/credentials) e inicia sesión con tu Gmail.
2. Crea un proyecto nuevo llamado `FinanzasPro` (o elige uno existente).
3. Si te pide configurar la **Pantalla de consentimiento OAuth (OAuth consent screen)**:
   - Tipo de usuario: **External** (para que cualquier persona con Gmail pueda entrar).
   - Nombre de la app: `FinanzasPro`, correo de soporte: tu Gmail.
   - Guarda y continúa.
4. Ve a **Credenciales → + Crear credenciales → ID de cliente de OAuth**:
   - Tipo de aplicación: **Aplicación web**.
   - Nombre: `FinanzasPro Supabase`.
   - En **URI de redireccionamiento autorizados**, pega exactamente:
     ```text
     https://jvhpgzcihpmgymumjcax.supabase.co/auth/v1/callback
     ```
5. Haz clic en **Crear** y copia el **ID de cliente** (`Client ID`) y el **Secreto de cliente** (`Client Secret`).

---

## Paso 2: Activar Google en Supabase
1. Abre [Supabase Auth Providers → Google](https://supabase.com/dashboard/project/jvhpgzcihpmgymumjcax/auth/providers).
2. Activa el switch **Enable Sign in with Google**.
3. Pega el **Client ID** y el **Client Secret** que copiaste de Google Cloud.
4. Haz clic en **Save**.

---

## Paso 3: Verificar URLs permitidas en Supabase
1. Ve a [Supabase URL Configuration](https://supabase.com/dashboard/project/jvhpgzcihpmgymumjcax/auth/url-configuration).
2. En **Redirect URLs**, asegúrate de tener:
   - `http://localhost:3000/**` *(para desarrollo local)*
   - `https://TU-DOMINIO.vercel.app/**` *(cuando publiques en Vercel)*

¡Listo! Desde ese segundo cualquier usuario entra con su cuenta de Google en 1 clic y se le crea automáticamente su perfil, sus categorías y el Onboarding rápido.
