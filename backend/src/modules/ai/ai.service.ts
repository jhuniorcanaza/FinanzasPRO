import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AccountType,
  CategoryType,
  Currency,
  DebtStatus,
  DebtType,
  Prisma,
  ReminderRepeat,
  SubscriptionPlan,
  TransactionScope,
  TransactionType,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import {
  formatLocalDateKey,
  getTimeZoneBoundaries,
  getWallClockParts,
} from '../../common/utils/timezone.util';
import { PrismaService } from '../../prisma/prisma.service';
import { GoalsService } from '../goals/goals.service';
import { ResaleService } from '../resale/resale.service';
import { AiChatDto } from './dto/ai-chat.dto';

export type ProposedActionKind =
  | 'CREATE_TRANSACTION'
  | 'CREATE_TRANSFER'
  | 'CREATE_DEBT'
  | 'CREATE_REMINDER';

export interface ProposedAiAction {
  kind: ProposedActionKind;
  txType?: 'EXPENSE' | 'INCOME';
  amount?: number;
  currency?: Currency;
  accountId?: string;
  accountName?: string;
  destinationAccountId?: string;
  destinationAccountName?: string;
  destinationAmount?: number;
  categoryId?: string;
  categoryName?: string;
  description?: string;
  notes?: string;
  dateIso?: string;
  debtType?: 'RECEIVABLE' | 'PAYABLE';
  personName?: string;
  reminderTitle?: string;
  reminderRepeat?: 'ONCE' | 'DAILY' | 'WEEKLY' | 'MONTHLY';
  remindAtIso?: string;
}

export interface AiUsageInfo {
  used: number;
  limit: number;
  remaining: number;
}

export interface AiChatResponse {
  reply: string;
  transcript?: string;
  inScope: boolean;
  proposedAction: ProposedAiAction | null;
  usage: AiUsageInfo;
  provider: 'gemini' | 'groq' | 'guardrail';
}

interface RawModelResponse {
  transcript?: string;
  inScope?: boolean;
  reply?: string;
  proposedAction?: {
    kind?: string;
    txType?: string;
    amount?: number;
    currency?: string;
    accountId?: string;
    destinationAccountId?: string;
    destinationAmount?: number;
    categoryId?: string;
    description?: string;
    notes?: string;
    dateIso?: string;
    debtType?: string;
    personName?: string;
    reminderTitle?: string;
    reminderRepeat?: string;
    remindAtIso?: string;
  };
}

const OFF_TOPIC_REFUSAL =
  'Solo puedo ayudarte con tus finanzas personales, cuentas, gastos, deudas, inventario, simulaciones de ganancia, objetivos y recordatorios en Finly.';

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/aac',
  'audio/x-m4a',
]);

const FINANCE_KEYWORDS_REGEX =
  /\b(bs|bob|usd|dolar|dólar|bolivian|gast|ingres|pag|compr|vend|venta|gananc|margen|roi|deud|prest|deb|cuent|banc|bcp|uni[oó]n|bnb|mercantil|ganadero|fiero|fie|yape|tigo|efectivo|qr|traspas|transfer|retir|meta|objetiv|ahorr|presupuest|l[ií]mite|recordatori|pasaj|micro|trufi|taxi|comida|almuerz|cena|desayun|caf[eé]|internet|luz|agua|gas|alquiler|servici|factur|vencid|atrasad|inventario|stock|equipo|celular|parlante|alexa|plata|dinero|saldo|capital|cuot|fijo|finly|ganar|cuesta|precio|cobrar|abono|sueldo|salario|propina)\b/i;

const OBVIOUS_OFF_TOPIC_REGEX =
  /\b(presidente|alcalde|diputad|elecciones|pol[ií]tica|chiste|adivinanza|poema|canci[oó]n|cuento|hor[oó]scopo|receta de|mundial|f[uú]tbol|partido de|clima en|temperatura en|qui[eé]n gan[oó]|qui[eé]n descubri[oó]|capital de |traduce al ingl|c[oó]digo en python|c[oó]digo en javascript|programa en|actriz|actor|pel[ií]cula|novela|anime|videojuego)\b/i;

function toNumber(value: Prisma.Decimal | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return Number(Number(value).toFixed(2));
}

function normalizeMime(raw?: string): string {
  if (!raw) return 'audio/webm';
  const base = raw.split(';')[0].trim().toLowerCase();
  return ALLOWED_AUDIO_MIMES.has(base) ? base : 'audio/webm';
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const GEMINI_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    transcript: {
      type: 'STRING',
      description:
        'Transcripción fiel en español solo si el usuario envió audio; vacío si escribió texto.',
    },
    inScope: {
      type: 'BOOLEAN',
      description:
        'true si la consulta tiene relación con finanzas, gastos, ingresos, cuentas, traspasos, deudas, inventario/ventas, cálculos de ganancia/ROI, metas, ahorro o recordatorios en Finly; false para cualquier tema ajeno.',
    },
    reply: {
      type: 'STRING',
      description:
        'Respuesta directa, amigable y concisa en español (máximo 4-5 líneas).',
    },
    proposedAction: {
      type: 'OBJECT',
      properties: {
        kind: {
          type: 'STRING',
          enum: [
            'NONE',
            'CREATE_TRANSACTION',
            'CREATE_TRANSFER',
            'CREATE_DEBT',
            'CREATE_REMINDER',
          ],
        },
        txType: { type: 'STRING', enum: ['EXPENSE', 'INCOME'] },
        amount: { type: 'NUMBER' },
        currency: { type: 'STRING', enum: ['BOB', 'USD'] },
        accountId: { type: 'STRING' },
        destinationAccountId: { type: 'STRING' },
        destinationAmount: { type: 'NUMBER' },
        categoryId: { type: 'STRING' },
        description: { type: 'STRING' },
        notes: { type: 'STRING' },
        dateIso: { type: 'STRING' },
        debtType: { type: 'STRING', enum: ['RECEIVABLE', 'PAYABLE'] },
        personName: { type: 'STRING' },
        reminderTitle: { type: 'STRING' },
        reminderRepeat: {
          type: 'STRING',
          enum: ['ONCE', 'DAILY', 'WEEKLY', 'MONTHLY'],
        },
        remindAtIso: { type: 'STRING' },
      },
      required: ['kind'],
    },
  },
  required: ['inScope', 'reply', 'proposedAction'],
};

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly dailyQuotaMap = new Map<string, number>();

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly goalsService: GoalsService,
    private readonly resaleService: ResaleService,
  ) {}

  private getDailyLimit(user: AuthenticatedUser): number {
    if (user.role === UserRole.ADMIN) return 200;
    if (user.profile.plan === SubscriptionPlan.PRO) {
      return Number(this.configService.get<string>('AI_DAILY_LIMIT_PRO') || 100);
    }
    return Number(this.configService.get<string>('AI_DAILY_LIMIT_FREE') || 25);
  }

  private getQuotaKey(user: AuthenticatedUser): string {
    const todayKey = formatLocalDateKey(new Date(), user.timezone);
    return `${user.id}:${todayKey}`;
  }

  private pruneOldQuotaEntries(todaySuffix: string) {
    if (this.dailyQuotaMap.size < 400) return;
    for (const key of this.dailyQuotaMap.keys()) {
      if (!key.endsWith(`:${todaySuffix}`)) {
        this.dailyQuotaMap.delete(key);
      }
    }
  }

  getStatus(user: AuthenticatedUser) {
    const geminiKey = this.configService.get<string>('GEMINI_API_KEY')?.trim();
    const groqKey = this.configService.get<string>('GROQ_API_KEY')?.trim();
    const key = this.getQuotaKey(user);
    const used = this.dailyQuotaMap.get(key) ?? 0;
    const limit = this.getDailyLimit(user);

    return {
      enabled: Boolean(geminiKey || groqKey),
      provider: geminiKey ? 'gemini' : groqKey ? 'groq' : 'none',
      usage: {
        used,
        limit,
        remaining: Math.max(0, limit - used),
      },
    };
  }

  private isClearlyOffTopic(text: string): boolean {
    const trimmed = text.trim();
    if (!trimmed) return false;
    if (FINANCE_KEYWORDS_REGEX.test(trimmed)) return false;
    return OBVIOUS_OFF_TOPIC_REGEX.test(trimmed);
  }

  private async buildFinancialContext(user: AuthenticatedUser) {
    const now = new Date();
    const tz = user.timezone;
    const defaultCurrency = user.profile.defaultCurrency || Currency.BOB;
    const bounds = getTimeZoneBoundaries(tz, now);
    const wall = getWallClockParts(now, tz);

    const [
      accounts,
      categories,
      monthPersonalTxs,
      openDebts,
      goalsOverview,
      resaleOverview,
      activeReminders,
    ] = await Promise.all([
      this.prisma.account.findMany({
        where: { userId: user.id, isArchived: false },
        orderBy: [{ isBusinessCapital: 'asc' }, { createdAt: 'asc' }],
        select: {
          id: true,
          name: true,
          type: true,
          currency: true,
          currentBalance: true,
          isBusinessCapital: true,
        },
      }),
      this.prisma.category.findMany({
        where: { userId: user.id },
        orderBy: [{ type: 'asc' }, { name: 'asc' }],
        select: {
          id: true,
          name: true,
          type: true,
          monthlyBudget: true,
          budgetCurrency: true,
        },
      }),
      this.prisma.transaction.findMany({
        where: {
          userId: user.id,
          scope: TransactionScope.PERSONAL,
          type: { in: [TransactionType.EXPENSE, TransactionType.INCOME] },
          date: { gte: bounds.startOfMonth, lte: bounds.endOfToday },
        },
        include: { category: { select: { name: true } } },
      }),
      this.prisma.debt.findMany({
        where: { userId: user.id, status: DebtStatus.OPEN },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
      this.goalsService
        .getOverview(user.id, defaultCurrency, tz)
        .catch(() => null),
      user.profile.resaleModuleEnabled
        ? this.resaleService
            .findAll(user.id, { status: 'ALL', currency: defaultCurrency }, tz)
            .catch(() => null)
        : Promise.resolve(null),
      this.prisma.reminder.findMany({
        where: { userId: user.id, isEnabled: true },
        orderBy: { remindAt: 'asc' },
        take: 8,
        select: { title: true, remindAt: true, repeat: true, notes: true },
      }),
    ]);

    let spentToday = 0;
    let spentWeek = 0;
    let spentMonth = 0;
    let incomeMonth = 0;
    const categorySpend = new Map<string, number>();

    for (const tx of monthPersonalTxs) {
      if (tx.currency !== defaultCurrency) continue;
      const amt = toNumber(tx.amount);
      if (tx.type === TransactionType.INCOME) {
        incomeMonth += amt;
      } else if (tx.type === TransactionType.EXPENSE) {
        spentMonth += amt;
        if (tx.date >= bounds.startOfWeek) spentWeek += amt;
        if (tx.date >= bounds.startOfToday) spentToday += amt;
        const catName = tx.category?.name ?? 'Sin categoría';
        categorySpend.set(catName, Number(((categorySpend.get(catName) ?? 0) + amt).toFixed(2)));
      }
    }

    const topCategoriesMonth = Array.from(categorySpend.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([name, total]) => ({ name, total }));

    const categoryBudgets = categories
      .filter((c) => c.monthlyBudget !== null)
      .map((c) => {
        const limit = toNumber(c.monthlyBudget);
        const spent = categorySpend.get(c.name) ?? 0;
        const pct = limit > 0 ? Number(((spent / limit) * 100).toFixed(1)) : 0;
        return {
          name: c.name,
          monthlyBudget: limit,
          spentThisMonth: spent,
          remaining: Number((limit - spent).toFixed(2)),
          usagePercent: pct,
          status: pct >= 100 ? 'EXCEEDED' : pct >= 80 ? 'WARNING' : 'OK',
          currency: c.budgetCurrency,
        };
      });

    const debtsSummary = openDebts.map((d) => ({
      personName: d.personName,
      type: d.type === DebtType.RECEIVABLE ? 'ME_DEBEN' : 'DEBO',
      remaining: Number((toNumber(d.totalAmount) - toNumber(d.paidAmount)).toFixed(2)),
      total: toNumber(d.totalAmount),
      currency: d.currency,
      dueDate: d.dueDate ? formatLocalDateKey(d.dueDate, tz) : null,
      notes: d.notes ?? null,
    }));

    const inventoryInStock = (resaleOverview?.items ?? [])
      .filter((it) => it.remainingQuantity > 0)
      .slice(0, 20)
      .map((it) => ({
        name: it.name,
        quantity: it.quantity,
        soldQuantity: it.soldQuantity,
        remainingQuantity: it.remainingQuantity,
        unitCost: it.unitCost,
        purchasePrice: it.purchasePrice,
        extraCosts: it.lotExtraCostsTotal,
        remainingCapitalInStock: it.remainingCapitalInStock,
        currency: it.currency,
      }));

    const localNowStr = `${wall.year}-${String(wall.month).padStart(2, '0')}-${String(wall.day).padStart(2, '0')} ${String(wall.hour).padStart(2, '0')}:${String(wall.minute).padStart(2, '0')}`;

    return {
      accounts,
      categories,
      defaultCurrency,
      now,
      snapshot: {
        userName:
          user.profile.nickname ||
          user.profile.fullName ||
          user.email.split('@')[0],
        defaultCurrency,
        timezone: tz,
        localNow: localNowStr,
        nowIsoUtc: now.toISOString(),
        accounts: accounts.map((a) => ({
          id: a.id,
          name: a.name,
          type: a.type,
          currency: a.currency,
          balance: toNumber(a.currentBalance),
          isBusinessCapital: a.isBusinessCapital,
        })),
        categories: categories.map((c) => ({
          id: c.id,
          name: c.name,
          type: c.type,
        })),
        personalSummary: {
          currency: defaultCurrency,
          spentToday: Number(spentToday.toFixed(2)),
          spentThisWeek: Number(spentWeek.toFixed(2)),
          spentThisMonth: Number(spentMonth.toFixed(2)),
          incomeThisMonth: Number(incomeMonth.toFixed(2)),
          topCategoriesMonth,
          categoryBudgets,
        },
        openDebts: debtsSummary,
        goalsAndDailyLimit: goalsOverview
          ? {
              safeDailyLimit: goalsOverview.dailyBudget.dailySpendingLimit,
              remainingToday: goalsOverview.dailyBudget.remainingToday,
              trafficLight: goalsOverview.dailyBudget.status,
              fixedExpensesRemaining:
                goalsOverview.dailyBudget.fixedExpensesRemaining,
              goalsRequiredPerDay: goalsOverview.dailyBudget.goalsRequiredPerDay,
              activeGoals: goalsOverview.goals
                .filter((g) => g.status === 'ACTIVE')
                .slice(0, 8)
                .map((g) => ({
                  name: g.name,
                  current: g.currentAmount,
                  target: g.targetAmount,
                  remaining: g.remainingAmount,
                  requiredPerDay: g.requiredPerDay,
                  daysRemaining: g.daysRemaining,
                })),
              purchasedGoals: goalsOverview.goals
                .filter((g) => g.isPurchased)
                .slice(0, 6)
                .map((g) => ({
                  name: g.name,
                  spentAmount: g.spentAmount ?? g.targetAmount,
                  purchasedAt: g.purchasedAt
                    ? formatLocalDateKey(g.purchasedAt, tz)
                    : null,
                })),
              recurringServices: goalsOverview.recurringExpenses
                .filter((s) => s.isActive)
                .slice(0, 15)
                .map((s) => ({
                  name: s.name,
                  billingType: s.billingType,
                  monthlyEstimate: s.amount,
                  billStatus: s.billStatus,
                  unpaidMonthsCount: s.unpaidMonthsCount,
                  estimatedDueTotal: s.estimatedDueTotal,
                  nextDueDate: formatLocalDateKey(s.nextDueDate, tz),
                  daysUntilDue: s.daysUntilDue,
                })),
            }
          : null,
        inventory: resaleOverview
          ? {
              currency: defaultCurrency,
              activeItemsCount: resaleOverview.summary.activeItemsCount,
              capitalInStock: resaleOverview.summary.capitalInStock,
              profitToday: resaleOverview.summary.profitToday,
              profitThisWeek: resaleOverview.summary.profitThisWeek,
              profitThisMonth: resaleOverview.summary.profitThisMonth,
              profitAllTime: resaleOverview.summary.profitAllTime,
              inStockItems: inventoryInStock,
            }
          : null,
        upcomingReminders: activeReminders.map((r) => ({
          title: r.title,
          remindAt: r.remindAt.toISOString(),
          repeat: r.repeat,
        })),
      },
    };
  }

  private buildSystemPrompt(snapshotJson: string): string {
    return [
      'Eres Finly IA, el asistente financiero privado integrado dentro de la aplicación Finly.',
      '',
      'REGLAS ESTRICTAS DE DOMINIO (OBLIGATORIAS):',
      '1. SOLO respondes consultas y acciones relacionadas con Finly y finanzas: gastos, ingresos, cuentas/bancos, traspasos, deudas (me deben / debo), inventario y ventas, simulaciones de compra/venta/ganancia neta/ROI, metas de ahorro, límite diario, recordatorios y consejos prácticos de finanzas personales o negocio.',
      '2. Si el usuario pregunta cualquier tema ajeno (política, presidentes, chistes, clima, deportes, tareas escolares no financieras, código/programación, farándula, recetas, etc.), debes responder OBLIGATORIAMENTE con inScope=false, proposedAction.kind="NONE" y reply exactamente: "' +
        OFF_TOPIC_REFUSAL +
        '"',
      '3. Responde siempre en español natural, directo, cálido y muy breve (máximo 4-5 líneas). Usa "Bs" para BOB y "USD" para dólares.',
      '4. Nunca inventes saldos, deudas ni productos fuera del contexto JSON del usuario.',
      '5. Cuando el usuario simule precios o ganancias (ej. "si compro en X, gasto Y en pasaje y vendo en Z" o "si vendo mi producto del inventario en Z"), haz el cálculo matemático exacto: Ganancia Neta = Precio Venta - Costo Total, ROI % = (Ganancia Neta / Costo Total) * 100.',
      '',
      'REGLAS PARA ACCIONES PROPUESTAS (proposedAction):',
      '- Si el usuario reporta un GASTO o INGRESO (por ejemplo: "hoy gasté 4bs en pasaje al ir a recoger a mi pareja", "pagué 35bs de almuerzo con QR del BCP", "me pagaron 500bs en Banco Unión"): usa kind="CREATE_TRANSACTION", txType="EXPENSE" o "INCOME", amount numérico positivo, elige el accountId exacto de accounts (si no menciona banco, prefiere la cuenta CASH/Efectivo o la primera cuenta personal en esa moneda), elige el categoryId exacto de categories que coincida con txType y contexto, escribe una description clara y corta (máx 120 chars), y en reply confirma brevemente lo detectado indicando que puede pulsar Confirmar para guardarlo.',
      '- Si el usuario reporta un TRASPASO entre cuentas ("pasé 200bs del BCP a efectivo"): usa kind="CREATE_TRANSFER" con accountId (origen) y destinationAccountId (destino) distintos.',
      '- Si el usuario reporta una DEUDA nueva ("le presté 50bs a Carlos" -> debtType="RECEIVABLE"; "me prestó María 80bs" o "le debo 100bs a Juan" -> debtType="PAYABLE"): usa kind="CREATE_DEBT", personName, amount y notes.',
      '- Si el usuario pide crear un RECORDATORIO ("recuérdame mañana a las 8pm pagar el internet"): usa kind="CREATE_REMINDER", reminderTitle, reminderRepeat ("ONCE"|"DAILY"|"WEEKLY"|"MONTHLY") y remindAtIso en formato ISO-8601 calculado desde localNow y timezone.',
      '- Si el usuario solo hace una consulta o simulación (o falta el monto), usa kind="NONE".',
      '- Si el usuario envía audio, escribe en transcript exactamente lo que dijo en español.',
      '',
      'CONTEXTO FINANCIERO ACTUAL DEL USUARIO (JSON):',
      snapshotJson,
    ].join('\n');
  }

  private async callGemini(params: {
    apiKey: string;
    systemPrompt: string;
    message?: string;
    audioBase64?: string;
    audioMimeType?: string;
    history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  }): Promise<RawModelResponse> {
    const model =
      this.configService.get<string>('GEMINI_MODEL')?.trim() ||
      'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    const contents: Array<{
      role: 'user' | 'model';
      parts: Array<
        | { text: string }
        | { inline_data: { mime_type: string; data: string } }
      >;
    }> = [];

    if (params.history?.length) {
      for (const h of params.history.slice(-4)) {
        const clean = h.text?.trim();
        if (!clean) continue;
        contents.push({
          role: h.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: clean }],
        });
      }
    }

    const userParts: Array<
      | { text: string }
      | { inline_data: { mime_type: string; data: string } }
    > = [];

    if (params.audioBase64) {
      userParts.push({
        inline_data: {
          mime_type: normalizeMime(params.audioMimeType),
          data: params.audioBase64,
        },
      });
      userParts.push({
        text:
          params.message?.trim() ||
          'Escucha esta nota de voz del usuario en español, transcríbela en transcript y procésala según las instrucciones de Finly IA.',
      });
    } else if (params.message?.trim()) {
      userParts.push({ text: params.message.trim() });
    }

    contents.push({ role: 'user', parts: userParts });

    const body = {
      system_instruction: { parts: [{ text: params.systemPrompt }] },
      contents,
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 550,
        responseMimeType: 'application/json',
        responseSchema: GEMINI_RESPONSE_SCHEMA,
        thinkingConfig: { thinkingBudget: 0 },
      },
    };

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': params.apiKey,
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      this.logger.warn(`Gemini HTTP ${res.status}: ${errText.slice(0, 300)}`);
      throw new HttpException(
        res.status === 429
          ? 'Finly IA está recibiendo muchas consultas ahora mismo. Intenta en unos segundos.'
          : 'No se pudo conectar con el servicio de IA. Intenta nuevamente.',
        res.status === 429
          ? HttpStatus.TOO_MANY_REQUESTS
          : HttpStatus.BAD_GATEWAY,
      );
    }

    const data = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };

    const rawText = data.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? '')
      .join('')
      .trim();

    if (!rawText) {
      throw new ServiceUnavailableException(
        'La IA no devolvió una respuesta legible. Intenta reformular tu mensaje.',
      );
    }

    try {
      return JSON.parse(rawText) as RawModelResponse;
    } catch {
      const stripped = rawText
        .replace(/^```json\s*/i, '')
        .replace(/```$/i, '')
        .trim();
      return JSON.parse(stripped) as RawModelResponse;
    }
  }

  private async callGroqFallback(params: {
    apiKey: string;
    systemPrompt: string;
    message?: string;
    audioBase64?: string;
    audioMimeType?: string;
    history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  }): Promise<RawModelResponse> {
    let userText = params.message?.trim() || '';
    let transcript = '';

    if (params.audioBase64) {
      const mime = normalizeMime(params.audioMimeType);
      const ext = mime.includes('mp4')
        ? 'm4a'
        : mime.includes('ogg')
          ? 'ogg'
          : mime.includes('wav')
            ? 'wav'
            : 'webm';
      const buffer = Buffer.from(params.audioBase64, 'base64');
      const form = new FormData();
      form.append('file', new Blob([buffer], { type: mime }), `voice.${ext}`);
      form.append('model', 'whisper-large-v3-turbo');
      form.append('language', 'es');

      const sttRes = await fetch(
        'https://api.groq.com/openai/v1/audio/transcriptions',
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${params.apiKey}` },
          body: form,
        },
      );
      if (!sttRes.ok) {
        throw new ServiceUnavailableException(
          'No se pudo transcribir el audio en este momento.',
        );
      }
      const sttJson = (await sttRes.json()) as { text?: string };
      transcript = sttJson.text?.trim() || '';
      userText = transcript || userText;
    }

    if (!userText) {
      return {
        inScope: true,
        reply: 'No logré escuchar bien el audio. Intenta hablar un poco más cerca del micrófono.',
        proposedAction: { kind: 'NONE' },
      };
    }

    const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
      {
        role: 'system',
        content:
          params.systemPrompt +
          '\nDevuelve ÚNICAMENTE un objeto JSON válido con las claves: inScope (boolean), reply (string), transcript (string), proposedAction ({ kind, txType, amount, currency, accountId, destinationAccountId, destinationAmount, categoryId, description, notes, dateIso, debtType, personName, reminderTitle, reminderRepeat, remindAtIso }).',
      },
      ...(params.history?.slice(-4).map((h) => ({
        role: h.role,
        content: h.text,
      })) ?? []),
      { role: 'user', content: userText },
    ];

    const chatRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        temperature: 0.2,
        max_tokens: 550,
        response_format: { type: 'json_object' },
        messages,
      }),
    });

    if (!chatRes.ok) {
      throw new ServiceUnavailableException(
        'No se pudo procesar tu solicitud con el respaldo de IA.',
      );
    }

    const chatJson = (await chatRes.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = chatJson.choices?.[0]?.message?.content?.trim() || '{}';
    const parsed = JSON.parse(content) as RawModelResponse;
    if (transcript && !parsed.transcript) {
      parsed.transcript = transcript;
    }
    return parsed;
  }

  private sanitizeProposedAction(
    raw: RawModelResponse['proposedAction'] | undefined,
    ctx: {
      accounts: Array<{
        id: string;
        name: string;
        type: AccountType;
        currency: Currency;
        isBusinessCapital: boolean;
      }>;
      categories: Array<{ id: string; name: string; type: CategoryType }>;
      defaultCurrency: Currency;
      now: Date;
    },
  ): ProposedAiAction | null {
    if (!raw || !raw.kind || raw.kind === 'NONE') return null;

    const findAccount = (idOrName?: string, preferredCurrency?: Currency) => {
      if (idOrName) {
        const byId = ctx.accounts.find((a) => a.id === idOrName);
        if (byId) return byId;
        const norm = normalizeText(idOrName);
        const byName = ctx.accounts.find((a) =>
          normalizeText(a.name).includes(norm),
        );
        if (byName) return byName;
      }
      const pool = preferredCurrency
        ? ctx.accounts.filter((a) => a.currency === preferredCurrency)
        : ctx.accounts;
      const candidatePool = pool.length > 0 ? pool : ctx.accounts;
      return (
        candidatePool.find((a) => a.type === AccountType.CASH && !a.isBusinessCapital) ||
        candidatePool.find((a) => !a.isBusinessCapital) ||
        candidatePool[0]
      );
    };

    const parsedAmount =
      typeof raw.amount === 'number' && Number.isFinite(raw.amount)
        ? Number(raw.amount.toFixed(2))
        : 0;

    const parsedDateIso = (() => {
      if (raw.dateIso) {
        const d = new Date(raw.dateIso);
        if (!Number.isNaN(d.getTime())) return d.toISOString();
      }
      return ctx.now.toISOString();
    })();

    if (raw.kind === 'CREATE_TRANSACTION') {
      if (parsedAmount <= 0 || ctx.accounts.length === 0) return null;
      const txType: 'EXPENSE' | 'INCOME' =
        raw.txType === 'INCOME' ? 'INCOME' : 'EXPENSE';
      const preferredCurrency: Currency =
        raw.currency === 'USD' ? Currency.USD : ctx.defaultCurrency;
      const account = findAccount(raw.accountId, preferredCurrency);
      if (!account) return null;

      const expectedCatType =
        txType === 'INCOME' ? CategoryType.INCOME : CategoryType.EXPENSE;
      let category = raw.categoryId
        ? ctx.categories.find(
            (c) => c.id === raw.categoryId && c.type === expectedCatType,
          )
        : undefined;
      if (!category && raw.description) {
        const normDesc = normalizeText(raw.description);
        category = ctx.categories.find(
          (c) =>
            c.type === expectedCatType &&
            normDesc.includes(normalizeText(c.name)),
        );
      }
      if (!category) {
        category = ctx.categories.find((c) => c.type === expectedCatType);
      }

      return {
        kind: 'CREATE_TRANSACTION',
        txType,
        amount: parsedAmount,
        currency: account.currency,
        accountId: account.id,
        accountName: account.name,
        categoryId: category?.id,
        categoryName: category?.name,
        description: (raw.description || (txType === 'INCOME' ? 'Ingreso' : 'Gasto'))
          .trim()
          .slice(0, 140),
        notes: raw.notes?.trim().slice(0, 300) || undefined,
        dateIso: parsedDateIso,
      };
    }

    if (raw.kind === 'CREATE_TRANSFER') {
      if (parsedAmount <= 0 || ctx.accounts.length < 2) return null;
      const fromAcc = findAccount(raw.accountId);
      const toAcc = raw.destinationAccountId
        ? findAccount(raw.destinationAccountId)
        : ctx.accounts.find((a) => a.id !== fromAcc?.id);
      if (!fromAcc || !toAcc || fromAcc.id === toAcc.id) return null;

      const destAmt =
        typeof raw.destinationAmount === 'number' &&
        Number.isFinite(raw.destinationAmount) &&
        raw.destinationAmount > 0
          ? Number(raw.destinationAmount.toFixed(2))
          : undefined;

      return {
        kind: 'CREATE_TRANSFER',
        amount: parsedAmount,
        currency: fromAcc.currency,
        accountId: fromAcc.id,
        accountName: fromAcc.name,
        destinationAccountId: toAcc.id,
        destinationAccountName: toAcc.name,
        destinationAmount:
          fromAcc.currency !== toAcc.currency ? destAmt : undefined,
        description: (
          raw.description || `Traspaso de ${fromAcc.name} a ${toAcc.name}`
        )
          .trim()
          .slice(0, 140),
        dateIso: parsedDateIso,
      };
    }

    if (raw.kind === 'CREATE_DEBT') {
      const person = raw.personName?.trim();
      if (parsedAmount <= 0 || !person || person.length < 2) return null;
      const debtType: 'RECEIVABLE' | 'PAYABLE' =
        raw.debtType === 'PAYABLE' ? 'PAYABLE' : 'RECEIVABLE';
      const currency: Currency =
        raw.currency === 'USD' ? Currency.USD : ctx.defaultCurrency;

      return {
        kind: 'CREATE_DEBT',
        debtType,
        personName: person.slice(0, 80),
        amount: parsedAmount,
        currency,
        notes: (raw.notes || raw.description || '').trim().slice(0, 300) || undefined,
      };
    }

    if (raw.kind === 'CREATE_REMINDER') {
      const title = (raw.reminderTitle || raw.description || '').trim();
      if (title.length < 2) return null;
      const remindDate = raw.remindAtIso ? new Date(raw.remindAtIso) : null;
      const safeRemind =
        remindDate && !Number.isNaN(remindDate.getTime())
          ? remindDate
          : new Date(ctx.now.getTime() + 60 * 60 * 1000);
      const allowedRepeat = new Set<string>(Object.values(ReminderRepeat));
      const repeat = (
        raw.reminderRepeat && allowedRepeat.has(raw.reminderRepeat)
          ? raw.reminderRepeat
          : 'ONCE'
      ) as 'ONCE' | 'DAILY' | 'WEEKLY' | 'MONTHLY';

      return {
        kind: 'CREATE_REMINDER',
        reminderTitle: title.slice(0, 100),
        reminderRepeat: repeat,
        remindAtIso: safeRemind.toISOString(),
        notes: raw.notes?.trim().slice(0, 300) || undefined,
      };
    }

    return null;
  }

  async chat(user: AuthenticatedUser, dto: AiChatDto): Promise<AiChatResponse> {
    const text = dto.message?.trim() || '';
    const audioBase64 = dto.audioBase64?.trim() || '';

    if (!text && !audioBase64) {
      throw new BadRequestException(
        'Escribe un mensaje o graba una nota de voz para Finly IA.',
      );
    }

    const todayKey = formatLocalDateKey(new Date(), user.timezone);
    this.pruneOldQuotaEntries(todayKey);

    const quotaKey = `${user.id}:${todayKey}`;
    const limit = this.getDailyLimit(user);
    const currentUsed = this.dailyQuotaMap.get(quotaKey) ?? 0;

    if (currentUsed >= limit) {
      throw new HttpException(
        `Llegaste a tu límite diario de ${limit} consultas en Finly IA. Mañana se renueva automáticamente.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Zero-token fast guardrail for blatant off-topic text queries
    if (text && !audioBase64 && this.isClearlyOffTopic(text)) {
      const nextUsed = currentUsed + 1;
      this.dailyQuotaMap.set(quotaKey, nextUsed);
      return {
        reply: OFF_TOPIC_REFUSAL,
        inScope: false,
        proposedAction: null,
        usage: {
          used: nextUsed,
          limit,
          remaining: Math.max(0, limit - nextUsed),
        },
        provider: 'guardrail',
      };
    }

    const geminiKey = this.configService.get<string>('GEMINI_API_KEY')?.trim();
    const groqKey = this.configService.get<string>('GROQ_API_KEY')?.trim();

    if (!geminiKey && !groqKey) {
      throw new ServiceUnavailableException(
        'Finly IA aún no está configurada en el servidor (falta GEMINI_API_KEY).',
      );
    }

    const ctx = await this.buildFinancialContext(user);
    const systemPrompt = this.buildSystemPrompt(JSON.stringify(ctx.snapshot));

    let rawResult: RawModelResponse;
    let provider: 'gemini' | 'groq' = 'gemini';

    if (geminiKey) {
      try {
        rawResult = await this.callGemini({
          apiKey: geminiKey,
          systemPrompt,
          message: text || undefined,
          audioBase64: audioBase64 || undefined,
          audioMimeType: dto.audioMimeType,
          history: dto.history,
        });
      } catch (err) {
        if (groqKey) {
          this.logger.warn('Gemini falló, usando Groq como respaldo automático.');
          provider = 'groq';
          rawResult = await this.callGroqFallback({
            apiKey: groqKey,
            systemPrompt,
            message: text || undefined,
            audioBase64: audioBase64 || undefined,
            audioMimeType: dto.audioMimeType,
            history: dto.history,
          });
        } else {
          throw err;
        }
      }
    } else {
      provider = 'groq';
      rawResult = await this.callGroqFallback({
        apiKey: groqKey!,
        systemPrompt,
        message: text || undefined,
        audioBase64: audioBase64 || undefined,
        audioMimeType: dto.audioMimeType,
        history: dto.history,
      });
    }

    const nextUsed = currentUsed + 1;
    this.dailyQuotaMap.set(quotaKey, nextUsed);

    const inScope = rawResult.inScope !== false;
    const reply = inScope
      ? rawResult.reply?.trim() || 'Listo, revisa los detalles abajo.'
      : OFF_TOPIC_REFUSAL;

    const proposedAction = inScope
      ? this.sanitizeProposedAction(rawResult.proposedAction, ctx)
      : null;

    return {
      reply,
      transcript: rawResult.transcript?.trim() || undefined,
      inScope,
      proposedAction,
      usage: {
        used: nextUsed,
        limit,
        remaining: Math.max(0, limit - nextUsed),
      },
      provider,
    };
  }
}
