-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "user_role" AS ENUM ('USER', 'ADMIN');

-- CreateEnum
CREATE TYPE "subscription_plan" AS ENUM ('FREE', 'PRO');

-- CreateEnum
CREATE TYPE "currency" AS ENUM ('BOB', 'USD');

-- CreateEnum
CREATE TYPE "account_type" AS ENUM ('BANK', 'CASH', 'WALLET', 'CREDIT_CARD', 'SAVINGS');

-- CreateEnum
CREATE TYPE "category_type" AS ENUM ('INCOME', 'EXPENSE');

-- CreateEnum
CREATE TYPE "transaction_type" AS ENUM ('INCOME', 'EXPENSE', 'TRANSFER', 'RESALE_PURCHASE', 'RESALE_EXTRA_COST', 'RESALE_SALE', 'GOAL_CONTRIBUTION');

-- CreateEnum
CREATE TYPE "transaction_scope" AS ENUM ('PERSONAL', 'RESALE', 'TRANSFER', 'ADJUSTMENT');

-- CreateEnum
CREATE TYPE "resale_status" AS ENUM ('IN_STOCK', 'IN_REPAIR', 'RESERVED', 'SOLD');

-- CreateEnum
CREATE TYPE "goal_status" AS ENUM ('ACTIVE', 'COMPLETED', 'PAUSED');

-- CreateEnum
CREATE TYPE "debt_type" AS ENUM ('RECEIVABLE', 'PAYABLE');

-- CreateEnum
CREATE TYPE "debt_status" AS ENUM ('OPEN', 'PAID');

-- CreateEnum
CREATE TYPE "reminder_repeat" AS ENUM ('ONCE', 'DAILY', 'WEEKLY', 'MONTHLY');

-- CreateTable
CREATE TABLE "user_profiles" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "full_name" TEXT,
    "nickname" TEXT,
    "avatar_url" TEXT,
    "role" "user_role" NOT NULL DEFAULT 'USER',
    "plan" "subscription_plan" NOT NULL DEFAULT 'FREE',
    "default_currency" "currency" NOT NULL DEFAULT 'BOB',
    "timezone" TEXT NOT NULL DEFAULT 'America/La_Paz',
    "resale_module_enabled" BOOLEAN NOT NULL DEFAULT true,
    "protected_reserve" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "user_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" "account_type" NOT NULL DEFAULT 'BANK',
    "currency" "currency" NOT NULL DEFAULT 'BOB',
    "initial_balance" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "current_balance" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "is_business_capital" BOOLEAN NOT NULL DEFAULT false,
    "color" TEXT NOT NULL DEFAULT '#10b981',
    "icon" TEXT NOT NULL DEFAULT 'wallet',
    "is_archived" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" "category_type" NOT NULL,
    "icon" TEXT NOT NULL DEFAULT 'tag',
    "color" TEXT NOT NULL DEFAULT '#6366f1',
    "monthly_budget" DECIMAL(12,2),
    "budget_currency" "currency" NOT NULL DEFAULT 'BOB',
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transactions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "type" "transaction_type" NOT NULL,
    "scope" "transaction_scope" NOT NULL DEFAULT 'PERSONAL',
    "amount" DECIMAL(12,2) NOT NULL,
    "destination_amount" DECIMAL(12,2),
    "currency" "currency" NOT NULL DEFAULT 'BOB',
    "account_id" UUID NOT NULL,
    "destination_account_id" UUID,
    "category_id" UUID,
    "resale_item_id" UUID,
    "resale_sale_id" UUID,
    "goal_id" UUID,
    "description" TEXT NOT NULL,
    "notes" TEXT,
    "receipt_url" TEXT,
    "date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resale_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "image_url" TEXT,
    "source" TEXT DEFAULT 'Facebook Marketplace',
    "status" "resale_status" NOT NULL DEFAULT 'IN_STOCK',
    "currency" "currency" NOT NULL DEFAULT 'BOB',
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "sold_quantity" INTEGER NOT NULL DEFAULT 0,
    "purchase_price" DECIMAL(12,2) NOT NULL,
    "purchase_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "extra_costs_total" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "sale_price" DECIMAL(12,2),
    "sale_date" TIMESTAMPTZ(6),
    "net_profit" DECIMAL(12,2),
    "buyer_name" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "resale_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resale_sales" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "resale_item_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "sale_price" DECIMAL(12,2) NOT NULL,
    "delivery_cost" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "allocated_cost" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "net_profit" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "trade_in_value" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "cash_paid_extra" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "trade_in_item_id" UUID,
    "currency" "currency" NOT NULL DEFAULT 'BOB',
    "sale_account_id" UUID,
    "sale_transaction_id" UUID,
    "delivery_transaction_id" UUID,
    "buyer_name" TEXT,
    "notes" TEXT,
    "sale_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "resale_sales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "goals" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "target_amount" DECIMAL(12,2) NOT NULL,
    "current_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "spent_amount" DECIMAL(12,2),
    "purchased_at" TIMESTAMPTZ(6),
    "currency" "currency" NOT NULL DEFAULT 'BOB',
    "target_date" TIMESTAMPTZ(6) NOT NULL,
    "status" "goal_status" NOT NULL DEFAULT 'ACTIVE',
    "priority" INTEGER NOT NULL DEFAULT 1,
    "icon" TEXT NOT NULL DEFAULT 'target',
    "color" TEXT NOT NULL DEFAULT '#3b82f6',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "goals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recurring_expenses" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" "currency" NOT NULL DEFAULT 'BOB',
    "day_of_month" INTEGER NOT NULL DEFAULT 1,
    "billing_type" TEXT NOT NULL DEFAULT 'FIXED',
    "next_due_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_paid_at" TIMESTAMPTZ(6),
    "last_paid_amount" DECIMAL(12,2),
    "payment_url" TEXT,
    "is_auto_debit" BOOLEAN NOT NULL DEFAULT false,
    "service_details" JSONB NOT NULL DEFAULT '[]',
    "notes" TEXT,
    "category_id" UUID,
    "account_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "recurring_expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "debts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "person_name" TEXT NOT NULL,
    "type" "debt_type" NOT NULL,
    "total_amount" DECIMAL(12,2) NOT NULL,
    "paid_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "currency" "currency" NOT NULL DEFAULT 'BOB',
    "due_date" TIMESTAMPTZ(6),
    "resale_item_id" UUID,
    "status" "debt_status" NOT NULL DEFAULT 'OPEN',
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "debts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reminders" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "notes" TEXT,
    "remind_at" TIMESTAMPTZ(6) NOT NULL,
    "repeat" "reminder_repeat" NOT NULL DEFAULT 'ONCE',
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "last_acknowledged_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "reminders_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_profiles_email_key" ON "user_profiles"("email");

-- CreateIndex
CREATE INDEX "accounts_user_id_idx" ON "accounts"("user_id");

-- CreateIndex
CREATE INDEX "categories_user_id_idx" ON "categories"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "categories_user_id_name_type_key" ON "categories"("user_id", "name", "type");

-- CreateIndex
CREATE INDEX "transactions_user_id_date_idx" ON "transactions"("user_id", "date" DESC);

-- CreateIndex
CREATE INDEX "transactions_user_id_scope_idx" ON "transactions"("user_id", "scope");

-- CreateIndex
CREATE INDEX "transactions_account_id_idx" ON "transactions"("account_id");

-- CreateIndex
CREATE INDEX "transactions_destination_account_id_idx" ON "transactions"("destination_account_id");

-- CreateIndex
CREATE INDEX "transactions_category_id_idx" ON "transactions"("category_id");

-- CreateIndex
CREATE INDEX "transactions_resale_item_id_idx" ON "transactions"("resale_item_id");

-- CreateIndex
CREATE INDEX "transactions_resale_sale_id_idx" ON "transactions"("resale_sale_id");

-- CreateIndex
CREATE INDEX "transactions_goal_id_idx" ON "transactions"("goal_id");

-- CreateIndex
CREATE INDEX "resale_items_user_id_status_idx" ON "resale_items"("user_id", "status");

-- CreateIndex
CREATE INDEX "resale_sales_user_id_sale_date_idx" ON "resale_sales"("user_id", "sale_date" DESC);

-- CreateIndex
CREATE INDEX "resale_sales_resale_item_id_idx" ON "resale_sales"("resale_item_id");

-- CreateIndex
CREATE INDEX "resale_sales_trade_in_item_id_idx" ON "resale_sales"("trade_in_item_id");

-- CreateIndex
CREATE INDEX "resale_sales_sale_account_id_idx" ON "resale_sales"("sale_account_id");

-- CreateIndex
CREATE INDEX "resale_sales_sale_transaction_id_idx" ON "resale_sales"("sale_transaction_id");

-- CreateIndex
CREATE INDEX "resale_sales_delivery_transaction_id_idx" ON "resale_sales"("delivery_transaction_id");

-- CreateIndex
CREATE INDEX "goals_user_id_status_idx" ON "goals"("user_id", "status");

-- CreateIndex
CREATE INDEX "recurring_expenses_user_id_idx" ON "recurring_expenses"("user_id");

-- CreateIndex
CREATE INDEX "recurring_expenses_user_id_is_active_next_due_date_idx" ON "recurring_expenses"("user_id", "is_active", "next_due_date");

-- CreateIndex
CREATE INDEX "recurring_expenses_category_id_idx" ON "recurring_expenses"("category_id");

-- CreateIndex
CREATE INDEX "recurring_expenses_account_id_idx" ON "recurring_expenses"("account_id");

-- CreateIndex
CREATE INDEX "debts_user_id_status_idx" ON "debts"("user_id", "status");

-- CreateIndex
CREATE INDEX "debts_resale_item_id_idx" ON "debts"("resale_item_id");

-- CreateIndex
CREATE INDEX "reminders_user_id_is_enabled_remind_at_idx" ON "reminders"("user_id", "is_enabled", "remind_at");

-- AddForeignKey
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_destination_account_id_fkey" FOREIGN KEY ("destination_account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_resale_item_id_fkey" FOREIGN KEY ("resale_item_id") REFERENCES "resale_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_resale_sale_id_fkey" FOREIGN KEY ("resale_sale_id") REFERENCES "resale_sales"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "goals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resale_items" ADD CONSTRAINT "resale_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resale_sales" ADD CONSTRAINT "resale_sales_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resale_sales" ADD CONSTRAINT "resale_sales_resale_item_id_fkey" FOREIGN KEY ("resale_item_id") REFERENCES "resale_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resale_sales" ADD CONSTRAINT "resale_sales_trade_in_item_id_fkey" FOREIGN KEY ("trade_in_item_id") REFERENCES "resale_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resale_sales" ADD CONSTRAINT "resale_sales_sale_account_id_fkey" FOREIGN KEY ("sale_account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resale_sales" ADD CONSTRAINT "resale_sales_sale_transaction_id_fkey" FOREIGN KEY ("sale_transaction_id") REFERENCES "transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resale_sales" ADD CONSTRAINT "resale_sales_delivery_transaction_id_fkey" FOREIGN KEY ("delivery_transaction_id") REFERENCES "transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goals" ADD CONSTRAINT "goals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "debts" ADD CONSTRAINT "debts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "debts" ADD CONSTRAINT "debts_resale_item_id_fkey" FOREIGN KEY ("resale_item_id") REFERENCES "resale_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

