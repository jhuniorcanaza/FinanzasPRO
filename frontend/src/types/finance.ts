export type Currency = "BOB" | "USD";

export type UserRole = "USER" | "ADMIN";
export type SubscriptionPlan = "FREE" | "PRO";

export type AccountType =
  | "BANK"
  | "CASH"
  | "WALLET"
  | "CREDIT_CARD"
  | "SAVINGS";

export type CategoryType = "INCOME" | "EXPENSE";
export type BudgetStatus = "NONE" | "OK" | "WARNING" | "EXCEEDED";
export type PeriodFilter = "today" | "week" | "month" | "all" | "custom";
export type ResaleStatus = "IN_STOCK" | "IN_REPAIR" | "RESERVED" | "SOLD";
export type GoalStatus = "ACTIVE" | "COMPLETED" | "PAUSED";
export type ReminderRepeat = "ONCE" | "DAILY" | "WEEKLY" | "MONTHLY";
export type DebtType = "RECEIVABLE" | "PAYABLE";
export type DebtStatus = "OPEN" | "PAID";

export interface UserProfile {
  id: string;
  email: string;
  fullName: string | null;
  nickname: string | null;
  avatarUrl: string | null;
  role: UserRole;
  plan: SubscriptionPlan;
  defaultCurrency: Currency;
  timezone?: string;
  accountsCount?: number;
  resaleModuleEnabled: boolean;
  protectedReserve?: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AccountItem {
  id: string;
  name: string;
  type: AccountType;
  currency: Currency;
  initialBalance: number;
  currentBalance: number;
  isBusinessCapital: boolean;
  color: string;
  icon: string;
  isArchived: boolean;
  transactionCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AccountsSummary {
  activeCount: number;
  archivedCount: number;
  totalsByCurrency: Record<Currency, number>;
  personalLiquidityByCurrency: Record<Currency, number>;
  businessCapitalByCurrency: Record<Currency, number>;
}

export interface AccountsResponse {
  accounts: AccountItem[];
  summary: AccountsSummary;
}

export interface CategoryItem {
  id: string;
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
  isDefault: boolean;
  monthlyBudget: number | null;
  budgetCurrency: Currency;
  spentThisMonth: number;
  remainingBudget: number | null;
  budgetUsagePercent: number | null;
  budgetStatus: BudgetStatus;
  transactionCount: number;
  createdAt?: string;
}

export interface BudgetAlertInfo {
  categoryId: string;
  categoryName: string;
  currency: Currency;
  monthlyBudget: number;
  spentThisMonth: number;
  remainingBudget: number;
  usagePercent: number;
  status: "WARNING" | "EXCEEDED";
}

export interface AccountTransactionItem {
  id: string;
  type:
    | "INCOME"
    | "EXPENSE"
    | "TRANSFER"
    | "RESALE_PURCHASE"
    | "RESALE_EXTRA_COST"
    | "RESALE_SALE"
    | "GOAL_CONTRIBUTION"
    | "GOAL_WITHDRAWAL";
  scope: "PERSONAL" | "RESALE" | "TRANSFER" | "ADJUSTMENT";
  amount: number;
  destinationAmount: number | null;
  currency: Currency;
  description: string;
  notes: string | null;
  receiptUrl?: string | null;
  date: string;
  direction: "IN" | "OUT";
  account: { id: string; name: string; currency: Currency; color: string };
  destinationAccount: {
    id: string;
    name: string;
    currency: Currency;
    color: string;
  } | null;
  category: { id: string; name: string; color: string; icon: string } | null;
}

export interface TransactionItem {
  id: string;
  type:
    | "INCOME"
    | "EXPENSE"
    | "TRANSFER"
    | "RESALE_PURCHASE"
    | "RESALE_EXTRA_COST"
    | "RESALE_SALE"
    | "GOAL_CONTRIBUTION"
    | "GOAL_WITHDRAWAL";
  scope: "PERSONAL" | "RESALE" | "TRANSFER" | "ADJUSTMENT";
  amount: number;
  destinationAmount: number | null;
  currency: Currency;
  description: string;
  notes: string | null;
  receiptUrl?: string | null;
  date: string;
  accountId: string;
  destinationAccountId: string | null;
  categoryId: string | null;
  resaleItemId: string | null;
  goalId?: string | null;
  account: {
    id: string;
    name: string;
    currency: Currency;
    color: string;
    type?: AccountType;
  };
  destinationAccount: {
    id: string;
    name: string;
    currency: Currency;
    color: string;
    type?: AccountType;
  } | null;
  category: {
    id: string;
    name: string;
    color: string;
    icon: string;
    type?: CategoryType;
  } | null;
}

export interface TransactionsResponse {
  items: TransactionItem[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
  summary: {
    count: number;
    incomeByCurrency: Record<Currency, number>;
    expenseByCurrency: Record<Currency, number>;
    netByCurrency: Record<Currency, number>;
  };
}

export interface TransactionsAnalyticsResponse {
  period: PeriodFilter;
  currency: Currency;
  scope: "PERSONAL" | "ALL";
  totals: {
    income: number;
    expense: number;
    net: number;
    savingsRate: number;
    transactionCount: number;
  };
  byCategory: Array<{
    categoryId: string | null;
    name: string;
    color: string;
    icon: string;
    total: number;
    count: number;
    percentage: number;
  }>;
  incomeByCategory: Array<{
    categoryId: string | null;
    name: string;
    color: string;
    icon: string;
    total: number;
    count: number;
    percentage: number;
  }>;
  byAccount: Array<{
    accountId: string;
    name: string;
    color: string;
    income: number;
    expense: number;
    net: number;
    count: number;
  }>;
  dailyTrend: Array<{
    date: string;
    income: number;
    expense: number;
  }>;
}

export interface AccountDetailResponse {
  account: AccountItem;
  recentTransactions: AccountTransactionItem[];
}

export interface TransferRecord {
  id: string;
  amount: number;
  destinationAmount: number;
  currency: Currency;
  destinationCurrency: Currency;
  description: string;
  notes: string | null;
  date: string;
  fromAccount: {
    id: string;
    name: string;
    currency: Currency;
    color: string;
    type?: AccountType;
  };
  toAccount: {
    id: string;
    name: string;
    currency: Currency;
    color: string;
    type?: AccountType;
  } | null;
}

export interface ResaleTransactionItem {
  id: string;
  type: "RESALE_PURCHASE" | "RESALE_EXTRA_COST" | "RESALE_SALE" | string;
  amount: number;
  currency: Currency;
  description: string;
  notes: string | null;
  date: string;
  isSaleDeliveryCost?: boolean;
  account: {
    id: string;
    name: string;
    currency: Currency;
    color: string;
  };
}

export interface ResalePaymentSplitItem {
  accountId: string;
  accountName: string;
  color: string;
  amount: number;
}

export interface ResaleSaleItem {
  id: string;
  quantity: number;
  salePrice: number;
  unitSalePrice: number;
  deliveryCost: number;
  allocatedCost: number;
  netProfit: number;
  tradeInValue?: number;
  cashPaidExtra?: number;
  cashReceived?: number;
  isTradeIn?: boolean;
  tradeInItem?: {
    id: string;
    name: string;
    status: ResaleStatus;
    value: number;
  } | null;
  roiPercent: number;
  currency: Currency;
  saleDate: string;
  buyerName: string | null;
  notes: string | null;
  saleAccount: {
    id: string;
    name: string;
    currency: Currency;
    color: string;
  } | null;
  paymentSplits?: ResalePaymentSplitItem[];
  saleTransactionId: string | null;
  deliveryTransactionId: string | null;
}

export interface ResaleItem {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  source: string | null;
  status: ResaleStatus;
  currency: Currency;
  quantity: number;
  soldQuantity: number;
  remainingQuantity: number;
  unitPurchasePrice: number;
  unitCost: number;
  purchasePrice: number;
  purchaseDate: string;
  extraCostsTotal: number;
  lotExtraCostsTotal: number;
  lotBaseCost: number;
  totalInvested: number;
  remainingCapitalInStock: number;
  salePrice: number | null;
  saleDate: string | null;
  netProfit: number | null;
  roiPercent: number | null;
  daysInStock: number;
  buyerName: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  sales: ResaleSaleItem[];
  transactions: ResaleTransactionItem[];
}

export interface ResaleSummary {
  currency: Currency;
  activeItemsCount: number;
  totalUnitsInStock: number;
  soldItemsCount: number;
  totalUnitsSold: number;
  capitalInStock: number;
  profitToday: number;
  profitThisWeek: number;
  profitThisMonth: number;
  profitAllTime: number;
  revenueThisMonth: number;
  averageRoiPercent: number;
}

export interface ResaleResponse {
  items: ResaleItem[];
  summary: ResaleSummary;
}

export interface GoalContributionItem {
  id: string;
  amount: number;
  currency: Currency;
  description: string;
  notes: string | null;
  date: string;
  account: { id: string; name: string; currency: Currency; color: string };
}

export interface GoalSourceBreakdownItem {
  accountId: string;
  accountName: string;
  color: string;
  amount: number;
}

export interface GoalItem {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  spentAmount?: number | null;
  purchasedAt?: string | null;
  isPurchased?: boolean;
  remainingAmount: number;
  progressPercent: number;
  currency: Currency;
  targetDate: string;
  status: GoalStatus;
  priority: number;
  icon: string;
  color: string;
  daysRemaining: number;
  isOverdue: boolean;
  requiredPerDay: number;
  requiredPerWeek: number;
  requiredPerMonth: number;
  sourceBreakdown?: GoalSourceBreakdownItem[];
  externalSavedAmount?: number;
  primaryAccountId?: string | null;
  contributionsCount: number;
  recentContributions: GoalContributionItem[];
  createdAt: string;
  updatedAt: string;
}

export interface ServiceDetailItem {
  label: string;
  value: string;
  secret?: boolean;
}

export interface RecurringExpenseItem {
  id: string;
  name: string;
  amount: number;
  billingType: "FIXED" | "VARIABLE";
  currency: Currency;
  dayOfMonth: number;
  nextDueDate: string;
  lastPaidAt: string | null;
  lastPaidAmount: number | null;
  paymentUrl?: string | null;
  isAutoDebit?: boolean;
  serviceDetails?: ServiceDetailItem[];
  accountId?: string | null;
  notes: string | null;
  isActive: boolean;
  isPendingThisMonth: boolean;
  daysUntilDue: number;
  unpaidMonthsCount: number;
  billStatus: "PAID_AHEAD" | "UPCOMING" | "DUE_SOON" | "OVERDUE";
  estimatedDueTotal: number;
}

export interface DailyBudgetSummary {
  currency: Currency;
  status: "GREEN" | "YELLOW" | "RED";
  dailySpendingLimit: number;
  spentToday: number;
  remainingToday: number;
  spentThisMonth: number;
  personalLiquidity: number;
  personalLiquidityAtStartOfDay?: number;
  protectedReserve?: number;
  daysRemainingInMonth: number;
  fixedExpensesMonthly: number;
  fixedExpensesRemaining: number;
  goalsRequiredPerDay: number;
  goalsRequiredPerWeek: number;
  goalsRequiredPerMonth: number;
  goalsRequiredRemainingInMonth: number;
  spendableThisMonth: number;
  totalSavedInGoals: number;
  totalTargetInActiveGoals: number;
  activeGoalsCount: number;
  primaryGoalName: string | null;
}

export interface SavingSuggestion {
  categoryName: string;
  color: string;
  icon: string;
  spentLast30Days: number;
  potentialMonthlySavings: number;
  potentialDailySavings: number;
  daysFasterForPrimaryGoal: number;
}

export interface GoalsOverviewResponse {
  currency: Currency;
  goals: GoalItem[];
  recurringExpenses: RecurringExpenseItem[];
  dailyBudget: DailyBudgetSummary;
  savingSuggestions: SavingSuggestion[];
}

export interface AdminOverviewResponse {
  users: {
    total: number;
    active: number;
    suspended: number;
    pro: number;
    free: number;
    admins: number;
    newLast7Days: number;
    newLast30Days: number;
    conversionRatePercent: number;
    inventoryModuleEnabledCount: number;
  };
  platformUsage: {
    accounts: number;
    transactions: number;
    inventoryItems: number;
    goals: number;
  };
}

export interface AdminUserItem {
  id: string;
  email: string;
  fullName: string | null;
  nickname?: string | null;
  avatarUrl?: string | null;
  role: UserRole;
  plan: SubscriptionPlan;
  defaultCurrency: Currency;
  timezone?: string;
  accountsCount?: number;
  resaleModuleEnabled: boolean;
  protectedReserve?: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  stats: {
    accounts: number;
    transactions: number;
    inventoryItems: number;
    goals: number;
  };
}

export interface ReminderItem {
  id: string;
  title: string;
  notes: string | null;
  remindAt: string;
  repeat: ReminderRepeat;
  isEnabled: boolean;
  isDue: boolean;
  lastAcknowledgedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AutoReminderAlert {
  id: string;
  kind:
    | "BILL"
    | "DEBT_PAYABLE"
    | "DEBT_RECEIVABLE"
    | "BUDGET_EXCEEDED"
    | "BUDGET_WARNING"
    | "GOAL_DUE";
  title: string;
  subtitle: string;
  dueDate: string;
  daysUntilDue: number;
  isOverdue: boolean;
  amount: number;
  currency: Currency;
  href: "/bills" | "/debts" | "/categories" | "/goals";
  actionLabel?: string;
}

export interface RemindersResponse {
  items: ReminderItem[];
  autoAlerts?: AutoReminderAlert[];
  manualDueCount?: number;
  autoDueCount?: number;
  dueCount: number;
}

export interface DebtItem {
  id: string;
  personName: string;
  type: DebtType;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  progressPercent: number;
  currency: Currency;
  dueDate: string | null;
  daysUntilDue?: number | null;
  isOverdue?: boolean;
  overdueDays?: number;
  status: DebtStatus;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DebtsResponse {
  items: DebtItem[];
  summary: {
    currency: Currency;
    totalReceivableOpen: number;
    totalPayableOpen: number;
    netPosition: number;
    openCount: number;
    overdueCount?: number;
  };
}

export type ProposedAiActionKind =
  | "CREATE_TRANSACTION"
  | "CREATE_TRANSFER"
  | "CREATE_DEBT"
  | "CREATE_REMINDER";

export interface ProposedAiAction {
  kind: ProposedAiActionKind;
  txType?: "EXPENSE" | "INCOME";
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
  debtType?: "RECEIVABLE" | "PAYABLE";
  personName?: string;
  reminderTitle?: string;
  reminderRepeat?: ReminderRepeat;
  remindAtIso?: string;
}

export interface AiUsageInfo {
  used: number;
  limit: number;
  remaining: number;
}

export interface AiStatusResponse {
  enabled: boolean;
  provider: "gemini" | "groq" | "none";
  usage: AiUsageInfo;
}

export interface AiChatResponse {
  reply: string;
  transcript?: string;
  inScope: boolean;
  proposedAction: ProposedAiAction | null;
  usage: AiUsageInfo;
  provider: "gemini" | "groq" | "guardrail";
}
