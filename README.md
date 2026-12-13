# FinanzasPro — Plataforma SaaS de Finanzas Personales e Inventario

Plataforma web multi-usuario instalable como **PWA** en celular y escritorio para controlar **cuentas bancarias y efectivo**, **ingresos y egresos**, **inventario y ganancias de ventas**, **objetivos de ahorro con límite de gasto diario**, **deudas**, **recordatorios** y **administración SaaS**.

## Stack Tecnológico

- **Frontend (`frontend/`):** Next.js 15 (App Router) + React 19 + TypeScript + Tailwind CSS v4 + Recharts + Supabase SSR + PWA.
- **Backend (`backend/`):** NestJS 11 + TypeScript + Prisma ORM + Swagger (`/api/docs`) + validación estricta con `class-validator`.
- **Base de Datos, Auth y Storage:** Supabase (PostgreSQL 17 con Row Level Security en todas las tablas, Supabase Auth con correo y Google OAuth, y Storage para fotos de productos).

## Módulos Principales

1. **Autenticación y Onboarding rápido (`/login`, `/register`, `/forgot-password`, `/onboarding`):** Acceso con Google (Gmail) o correo/contraseña, detección automática de zona horaria por país y asistente inicial en 3 pasos con bancos y billeteras de Bolivia.
2. **Cuentas, Bancos y Traspasos (`/accounts`):** Separación de *Dinero Personal* vs. *Capital de Negocio*, traspasos atómicos ACID (incluyendo cambio `Bs ↔ USD`), reversión en 1 clic y ajuste de saldo auditado.
3. **Movimientos y Categorías (`/transactions`, `/categories`):** Registro rápido (con botón flotante `+`), exportación a Excel (CSV), vista visual de categorías en círculos y gráficos por categoría y por banco.
4. **Inventario y Ventas (`/resale`):** Compra multi-cuenta, fotos reales en Supabase Storage, costos extra (o vincular un gasto personal sin duplicar), cierre de venta con ganancia neta y ROI automático, y reporte de ganancias por día/semana/mes.
5. **Objetivos, Gastos Fijos y Límite Diario (`/goals`):** Metas con cuota diaria/semanal/mensual, aportes/retiros conectados a cuentas, semáforo de gasto diario y sugerencias de ahorro.
6. **Deudas y Recordatorios (`/debts`, `/reminders`):** Control de *Me deben / Debo* con cobros/pagos ACID, recordatorios repetitivos con campana en vivo y notificaciones del navegador.
7. **Panel Administrador SaaS (`/admin`):** Gestión de usuarios, métricas globales, activación de plan PRO y suspensión inmediata de cuentas.

## Documentación y Guías

- [Configurar Supabase](docs/GUIA_SUPABASE.md)
- [Activar inicio de sesión con Google (Gmail)](docs/GUIA_GOOGLE_AUTH.md)
- [Desplegar en Render + Vercel (0 USD)](docs/GUIA_DESPLIEGUE.md)

## Ejecución en local

### Backend
```powershell
cd backend
copy .env.example .env
npm.cmd install
npm.cmd run prisma:generate
npm.cmd run start:dev
```
- API: `http://localhost:4000/api`
- Swagger: `http://localhost:4000/api/docs`

### Frontend
```powershell
cd frontend
copy .env.example .env.local
npm.cmd install
npm.cmd run dev
```
- Web App: `http://localhost:3000`
