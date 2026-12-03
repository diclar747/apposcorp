import { prisma } from './prisma.js';

// Al arrancar, crea en la base lo que falte para esta versión (programa de afiliados e imágenes).
// Producción se actualiza con cada push y la base no, así que el servidor se encarga.
//
// REGLAS: solo sentencias que AGREGAN y con "si no existe". Nunca DROP, DELETE, TRUNCATE ni cambios
// de tipo en columnas existentes. Correrlo muchas veces no cambia nada después de la primera.
// Cada sentencia va sola (sin transacción): ALTER TYPE ... ADD VALUE no puede ir dentro de una.

const addForeignKey = (name: string, table: string, sql: string) => `
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = '${name}') THEN
    ALTER TABLE "${table}" ADD CONSTRAINT "${name}" ${sql};
  END IF;
END $$;`;

const createEnum = (name: string, values: string[]) => `
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = '${name}') THEN
    CREATE TYPE "${name}" AS ENUM (${values.map((v) => `'${v}'`).join(', ')});
  END IF;
END $$;`;

const STATEMENTS: string[] = [
  // Tipos
  createEnum('AffiliateStatus', ['pending', 'active', 'suspended']),
  createEnum('AffiliateCommissionStatus', ['pending', 'approved', 'paid', 'cancelled', 'reversed']),
  `ALTER TYPE "TransactionType" ADD VALUE IF NOT EXISTS 'adjustment'`,
  `ALTER TYPE "TransactionType" ADD VALUE IF NOT EXISTS 'refund'`,
  `ALTER TYPE "TransactionType" ADD VALUE IF NOT EXISTS 'affiliate_commission'`,
  `ALTER TYPE "TransactionType" ADD VALUE IF NOT EXISTS 'affiliate_reversal'`,

  // Columnas nuevas en tablas existentes (opcionales o con valor por defecto)
  `ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "affiliateAmount" DOUBLE PRECISION NOT NULL DEFAULT 0`,
  `ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "checkoutGroup" TEXT`,
  // Cursos de Ingenio Millonario en el mismo motor de afiliados (solo columnas nuevas)
  // Aparte, a mano y con respaldo: database/afiliados_cursos.sql (vuelve opcional orderId/orderItemId)
  `ALTER TABLE "courses" ADD COLUMN IF NOT EXISTS "affiliateEnabled" BOOLEAN NOT NULL DEFAULT false`,
  `ALTER TABLE "courses" ADD COLUMN IF NOT EXISTS "affiliateRate" DOUBLE PRECISION`,
  // Encargados de tiendas
  `ALTER TABLE "affiliate_commissions" ADD COLUMN IF NOT EXISTS "refKey" TEXT`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "affiliate_commissions_refKey_key" ON "affiliate_commissions"("refKey")`,
  `CREATE TABLE IF NOT EXISTS "store_managers" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "rate" DOUBLE PRECISION NOT NULL DEFAULT 40,
    "maxStores" INTEGER NOT NULL DEFAULT 10,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "store_managers_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "store_managers_userId_key" ON "store_managers"("userId")`,
  `CREATE TABLE IF NOT EXISTS "store_manager_assignments" (
    "id" TEXT NOT NULL,
    "managerId" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "store_manager_assignments_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "store_manager_assignments_sellerId_key" ON "store_manager_assignments"("sellerId")`,
  `CREATE INDEX IF NOT EXISTS "store_manager_assignments_managerId_idx" ON "store_manager_assignments"("managerId")`,
  addForeignKey('store_manager_assignments_managerId_fkey', 'store_manager_assignments', `FOREIGN KEY ("managerId") REFERENCES "store_managers"("id") ON DELETE CASCADE ON UPDATE CASCADE`),
  `ALTER TABLE "courses" ADD COLUMN IF NOT EXISTS "tutorEnabled" BOOLEAN NOT NULL DEFAULT false`,
  `ALTER TABLE "courses" ADD COLUMN IF NOT EXISTS "tutorRate" DOUBLE PRECISION`,
  `CREATE TABLE IF NOT EXISTS "course_tutors" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "course_tutors_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "course_tutors_userId_courseId_key" ON "course_tutors"("userId", "courseId")`,
  `CREATE INDEX IF NOT EXISTS "course_tutors_courseId_status_idx" ON "course_tutors"("courseId", "status")`,
  `CREATE TABLE IF NOT EXISTS "affiliate_audit_logs" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "affiliate_audit_logs_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE INDEX IF NOT EXISTS "affiliate_audit_logs_createdAt_idx" ON "affiliate_audit_logs"("createdAt")`,
  `CREATE INDEX IF NOT EXISTS "affiliate_audit_logs_entity_entityId_idx" ON "affiliate_audit_logs"("entity", "entityId")`,
  `ALTER TABLE "affiliate_clicks" ADD COLUMN IF NOT EXISTS "courseId" TEXT`,
  `ALTER TABLE "affiliate_commissions" ADD COLUMN IF NOT EXISTS "courseId" TEXT`,
  `ALTER TABLE "affiliate_commissions" ADD COLUMN IF NOT EXISTS "userCourseId" TEXT`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "affiliate_commissions_userCourseId_key" ON "affiliate_commissions"("userCourseId")`,
  // Comentarios moderados y visitas de tiendas
  `CREATE TABLE IF NOT EXISTS "product_comments" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "moderatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "product_comments_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE INDEX IF NOT EXISTS "product_comments_productId_status_idx" ON "product_comments"("productId", "status")`,
  `CREATE INDEX IF NOT EXISTS "product_comments_status_createdAt_idx" ON "product_comments"("status", "createdAt")`,
  addForeignKey('product_comments_productId_fkey', 'product_comments', `FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE`),
  `CREATE TABLE IF NOT EXISTS "store_visits" (
    "id" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "visitorId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "store_visits_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "store_visits_sellerId_visitorId_day_key" ON "store_visits"("sellerId", "visitorId", "day")`,
  `CREATE INDEX IF NOT EXISTS "store_visits_sellerId_day_idx" ON "store_visits"("sellerId", "day")`,
  // Ofertas y favoritos
  `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "offerEndsAt" TIMESTAMP(3)`,
  `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "offerBlocked" BOOLEAN NOT NULL DEFAULT false`,
  `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "offerAlertSent" BOOLEAN NOT NULL DEFAULT false`,
  `CREATE TABLE IF NOT EXISTS "product_favorites" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "product_favorites_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "product_favorites_userId_productId_key" ON "product_favorites"("userId", "productId")`,
  `CREATE INDEX IF NOT EXISTS "product_favorites_productId_idx" ON "product_favorites"("productId")`,
  addForeignKey('product_favorites_productId_fkey', 'product_favorites', `FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE`),
  // Remates
  `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "auctionStatus" TEXT`,
  `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "auctionEndsAt" TIMESTAMP(3)`,
  `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "auctionStartPrice" DOUBLE PRECISION`,
  `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "auctionMinIncrement" DOUBLE PRECISION`,
  `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "auctionWinnerId" TEXT`,
  `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "auctionPayBy" TIMESTAMP(3)`,
  `CREATE TABLE IF NOT EXISTS "auction_bids" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "auction_bids_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE INDEX IF NOT EXISTS "auction_bids_productId_amount_idx" ON "auction_bids"("productId", "amount")`,
  `CREATE INDEX IF NOT EXISTS "auction_bids_userId_idx" ON "auction_bids"("userId")`,
  addForeignKey('auction_bids_productId_fkey', 'auction_bids', `FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE`),
  `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "affiliateBlocked" BOOLEAN NOT NULL DEFAULT false`,
  `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "affiliateEnabled" BOOLEAN`,
  `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "affiliateRate" DOUBLE PRECISION`,
  `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "slug" TEXT`,
  // Entrega de productos (rediseño de tienda)
  `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "deliveryMode" TEXT NOT NULL DEFAULT 'arrange'`,
  `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "deliveryFee" DOUBLE PRECISION NOT NULL DEFAULT 0`,
  `ALTER TABLE "seller_profiles" ADD COLUMN IF NOT EXISTS "affiliateAllProducts" BOOLEAN NOT NULL DEFAULT false`,
  `ALTER TABLE "seller_profiles" ADD COLUMN IF NOT EXISTS "affiliateBlocked" BOOLEAN NOT NULL DEFAULT false`,
  `ALTER TABLE "seller_profiles" ADD COLUMN IF NOT EXISTS "affiliateDefaultRate" DOUBLE PRECISION`,
  `ALTER TABLE "seller_profiles" ADD COLUMN IF NOT EXISTS "affiliateEnabled" BOOLEAN NOT NULL DEFAULT false`,
  // Prueba gratis de tiendas
  `ALTER TABLE "seller_profiles" ADD COLUMN IF NOT EXISTS "isTrial" BOOLEAN NOT NULL DEFAULT false`,
  `ALTER TABLE "seller_profiles" ADD COLUMN IF NOT EXISTS "trialEndsAt" TIMESTAMP(3)`,
  `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "googleId" TEXT`,

  // Tablas nuevas
  `CREATE TABLE IF NOT EXISTS "affiliate_profiles" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "status" "AffiliateStatus" NOT NULL DEFAULT 'active',
    "termsAcceptedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "affiliate_profiles_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE TABLE IF NOT EXISTS "affiliate_links" (
    "id" TEXT NOT NULL,
    "affiliateId" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "productId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "affiliate_links_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE TABLE IF NOT EXISTS "affiliate_clicks" (
    "id" TEXT NOT NULL,
    "affiliateId" TEXT NOT NULL,
    "linkId" TEXT,
    "sellerId" TEXT NOT NULL,
    "productId" TEXT,
    "visitorId" TEXT NOT NULL,
    "userId" TEXT,
    "ipHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "affiliate_clicks_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE TABLE IF NOT EXISTS "affiliate_commissions" (
    "id" TEXT NOT NULL,
    "affiliateId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "orderItemId" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "productId" TEXT,
    "productName" TEXT NOT NULL,
    "buyerId" TEXT NOT NULL,
    "clickId" TEXT,
    "source" TEXT NOT NULL,
    "baseAmount" DOUBLE PRECISION NOT NULL,
    "rate" DOUBLE PRECISION NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "status" "AffiliateCommissionStatus" NOT NULL DEFAULT 'pending',
    "funded" BOOLEAN NOT NULL DEFAULT false,
    "availableAt" TIMESTAMP(3),
    "walletTxId" TEXT,
    "note" TEXT,
    "approvedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "affiliate_commissions_pkey" PRIMARY KEY ("id")
  )`,

  // Ingenio: cuentas (efectivo, banco, billetera, tarjeta), transferencias y ajustes
  `CREATE TABLE IF NOT EXISTS "financial_accounts" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'savings',
    "bankName" TEXT,
    "accountNumber" TEXT,
    "openingBalance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "creditLimit" DOUBLE PRECISION,
    "color" TEXT,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "financial_accounts_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE TABLE IF NOT EXISTS "account_movements" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "fromAccountId" TEXT,
    "toAccountId" TEXT,
    "amount" DOUBLE PRECISION NOT NULL,
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "account_movements_pkey" PRIMARY KEY ("id")
  )`,
  `ALTER TABLE "financial_records" ADD COLUMN IF NOT EXISTS "accountId" TEXT`,

  `CREATE TABLE IF NOT EXISTS "media_files" (
    "id" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "media_files_pkey" PRIMARY KEY ("id")
  )`,

  // Índices
  `CREATE UNIQUE INDEX IF NOT EXISTS "affiliate_profiles_userId_key" ON "affiliate_profiles"("userId")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "affiliate_profiles_code_key" ON "affiliate_profiles"("code")`,
  `CREATE INDEX IF NOT EXISTS "affiliate_links_sellerId_idx" ON "affiliate_links"("sellerId")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "affiliate_links_affiliateId_sellerId_productId_key" ON "affiliate_links"("affiliateId", "sellerId", "productId")`,
  `CREATE INDEX IF NOT EXISTS "affiliate_clicks_visitorId_createdAt_idx" ON "affiliate_clicks"("visitorId", "createdAt")`,
  `CREATE INDEX IF NOT EXISTS "affiliate_clicks_userId_createdAt_idx" ON "affiliate_clicks"("userId", "createdAt")`,
  `CREATE INDEX IF NOT EXISTS "affiliate_clicks_affiliateId_createdAt_idx" ON "affiliate_clicks"("affiliateId", "createdAt")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "affiliate_commissions_orderItemId_key" ON "affiliate_commissions"("orderItemId")`,
  `CREATE INDEX IF NOT EXISTS "affiliate_commissions_affiliateId_status_idx" ON "affiliate_commissions"("affiliateId", "status")`,
  `CREATE INDEX IF NOT EXISTS "affiliate_commissions_sellerId_idx" ON "affiliate_commissions"("sellerId")`,
  `CREATE INDEX IF NOT EXISTS "affiliate_commissions_status_availableAt_idx" ON "affiliate_commissions"("status", "availableAt")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "products_slug_key" ON "products"("slug")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "users_googleId_key" ON "users"("googleId")`,
  `CREATE INDEX IF NOT EXISTS "financial_accounts_userId_idx" ON "financial_accounts"("userId")`,
  `CREATE INDEX IF NOT EXISTS "account_movements_userId_idx" ON "account_movements"("userId")`,
  `CREATE INDEX IF NOT EXISTS "account_movements_fromAccountId_idx" ON "account_movements"("fromAccountId")`,
  `CREATE INDEX IF NOT EXISTS "account_movements_toAccountId_idx" ON "account_movements"("toAccountId")`,
  `CREATE INDEX IF NOT EXISTS "financial_records_accountId_idx" ON "financial_records"("accountId")`,

  // Relaciones
  addForeignKey('affiliate_profiles_userId_fkey', 'affiliate_profiles', `FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE`),
  addForeignKey('affiliate_links_affiliateId_fkey', 'affiliate_links', `FOREIGN KEY ("affiliateId") REFERENCES "affiliate_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE`),
  addForeignKey('affiliate_clicks_affiliateId_fkey', 'affiliate_clicks', `FOREIGN KEY ("affiliateId") REFERENCES "affiliate_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE`),
  addForeignKey('affiliate_clicks_linkId_fkey', 'affiliate_clicks', `FOREIGN KEY ("linkId") REFERENCES "affiliate_links"("id") ON DELETE SET NULL ON UPDATE CASCADE`),
  addForeignKey('affiliate_commissions_affiliateId_fkey', 'affiliate_commissions', `FOREIGN KEY ("affiliateId") REFERENCES "affiliate_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE`),
  addForeignKey('affiliate_commissions_orderId_fkey', 'affiliate_commissions', `FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE`),
  addForeignKey('affiliate_commissions_buyerId_fkey', 'affiliate_commissions', `FOREIGN KEY ("buyerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE`),
  addForeignKey('financial_records_accountId_fkey', 'financial_records', `FOREIGN KEY ("accountId") REFERENCES "financial_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE`),
  addForeignKey('financial_accounts_userId_fkey', 'financial_accounts', `FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE`),
  addForeignKey('account_movements_userId_fkey', 'account_movements', `FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE`),
  addForeignKey('account_movements_fromAccountId_fkey', 'account_movements', `FOREIGN KEY ("fromAccountId") REFERENCES "financial_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE`),
  addForeignKey('account_movements_toAccountId_fkey', 'account_movements', `FOREIGN KEY ("toAccountId") REFERENCES "financial_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE`),
  // Academia Digital (Ingenio Millonario): roles, capacitadores, planes, membresías, aulas, clases, auditoría
  `ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'academic'`,
  `ALTER TABLE "ingenio_students" ADD COLUMN IF NOT EXISTS "graduatedAt" TIMESTAMP(3)`,
  `CREATE TABLE IF NOT EXISTS "academy_staff" (
      "id" TEXT NOT NULL,
      "userId" TEXT NOT NULL,
      "title" TEXT NOT NULL DEFAULT 'teacher',
      "permissions" TEXT[],
      "status" TEXT NOT NULL DEFAULT 'active',
      "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "expiresAt" TIMESTAMP(3),
      "specialty" TEXT,
      "bio" TEXT,
      "notes" TEXT,
      "createdById" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL,
  
      CONSTRAINT "academy_staff_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE TABLE IF NOT EXISTS "academy_plans" (
      "id" TEXT NOT NULL,
      "name" TEXT NOT NULL,
      "description" TEXT,
      "benefits" TEXT[],
      "price" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "period" TEXT NOT NULL DEFAULT 'monthly',
      "includesAllClassrooms" BOOLEAN NOT NULL DEFAULT false,
      "classroomIds" TEXT[],
      "eligibility" TEXT NOT NULL DEFAULT 'ingenio',
      "isActive" BOOLEAN NOT NULL DEFAULT true,
      "order" INTEGER NOT NULL DEFAULT 0,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL,
  
      CONSTRAINT "academy_plans_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE TABLE IF NOT EXISTS "academy_memberships" (
      "id" TEXT NOT NULL,
      "userId" TEXT NOT NULL,
      "planId" TEXT NOT NULL,
      "status" TEXT NOT NULL DEFAULT 'pending_approval',
      "amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "paidAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "paymentMethod" TEXT,
      "receipts" JSONB DEFAULT '[]',
      "startsAt" TIMESTAMP(3),
      "expiresAt" TIMESTAMP(3),
      "reminderSentAt" TIMESTAMP(3),
      "approvedAt" TIMESTAMP(3),
      "approvedById" TEXT,
      "notes" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL,
  
      CONSTRAINT "academy_memberships_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE TABLE IF NOT EXISTS "classrooms" (
      "id" TEXT NOT NULL,
      "name" TEXT NOT NULL,
      "slug" TEXT NOT NULL,
      "description" TEXT NOT NULL DEFAULT '',
      "coverImage" TEXT,
      "category" TEXT NOT NULL DEFAULT 'General',
      "objectives" TEXT[],
      "maxEnrolled" INTEGER NOT NULL DEFAULT 50,
      "maxLive" INTEGER NOT NULL DEFAULT 10,
      "staffCountsCapacity" BOOLEAN NOT NULL DEFAULT false,
      "modality" TEXT NOT NULL DEFAULT 'live',
      "access" TEXT NOT NULL DEFAULT 'membership',
      "eligibility" TEXT NOT NULL DEFAULT 'ingenio',
      "price" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "period" TEXT NOT NULL DEFAULT 'once',
      "startsAt" TIMESTAMP(3),
      "endsAt" TIMESTAMP(3),
      "timezone" TEXT NOT NULL DEFAULT 'America/Asuncion',
      "scheduleNote" TEXT,
      "status" TEXT NOT NULL DEFAULT 'draft',
      "waitlistEnabled" BOOLEAN NOT NULL DEFAULT true,
      "recordingsEnabled" BOOLEAN NOT NULL DEFAULT false,
      "createdById" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL,
  
      CONSTRAINT "classrooms_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE TABLE IF NOT EXISTS "classroom_enrollments" (
      "id" TEXT NOT NULL,
      "classroomId" TEXT NOT NULL,
      "userId" TEXT NOT NULL,
      "status" TEXT NOT NULL DEFAULT 'active',
      "source" TEXT NOT NULL DEFAULT 'admin',
      "amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "paymentMethod" TEXT,
      "receipts" JSONB DEFAULT '[]',
      "expiresAt" TIMESTAMP(3),
      "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL,
  
      CONSTRAINT "classroom_enrollments_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE TABLE IF NOT EXISTS "classroom_staff" (
      "id" TEXT NOT NULL,
      "classroomId" TEXT NOT NULL,
      "userId" TEXT NOT NULL,
      "role" TEXT NOT NULL DEFAULT 'teacher',
      "reservedSeat" BOOLEAN NOT NULL DEFAULT true,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  
      CONSTRAINT "classroom_staff_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE TABLE IF NOT EXISTS "class_sessions" (
      "id" TEXT NOT NULL,
      "classroomId" TEXT NOT NULL,
      "title" TEXT NOT NULL,
      "description" TEXT,
      "startsAt" TIMESTAMP(3) NOT NULL,
      "endsAt" TIMESTAMP(3) NOT NULL,
      "status" TEXT NOT NULL DEFAULT 'scheduled',
      "hostId" TEXT,
      "roomName" TEXT NOT NULL,
      "startedAt" TIMESTAMP(3),
      "endedAt" TIMESTAMP(3),
      "reminderSentAt" TIMESTAMP(3),
      "startReminderSentAt" TIMESTAMP(3),
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL,
  
      CONSTRAINT "class_sessions_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE TABLE IF NOT EXISTS "session_attendances" (
      "id" TEXT NOT NULL,
      "sessionId" TEXT NOT NULL,
      "userId" TEXT NOT NULL,
      "role" TEXT NOT NULL DEFAULT 'student',
      "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "lastJoinAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "leftAt" TIMESTAMP(3),
      "durationSec" INTEGER NOT NULL DEFAULT 0,
      "connections" INTEGER NOT NULL DEFAULT 1,
  
      CONSTRAINT "session_attendances_pkey" PRIMARY KEY ("id")
  )`,
  `ALTER TABLE "session_attendances" ADD COLUMN IF NOT EXISTS "lastJoinAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP`,
  `CREATE TABLE IF NOT EXISTS "academy_audit_logs" (
      "id" TEXT NOT NULL,
      "actorId" TEXT,
      "action" TEXT NOT NULL,
      "entity" TEXT NOT NULL,
      "entityId" TEXT,
      "details" JSONB,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  
      CONSTRAINT "academy_audit_logs_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "academy_staff_userId_key" ON "academy_staff"("userId")`,
  `CREATE INDEX IF NOT EXISTS "academy_memberships_userId_idx" ON "academy_memberships"("userId")`,
  `CREATE INDEX IF NOT EXISTS "academy_memberships_status_expiresAt_idx" ON "academy_memberships"("status", "expiresAt")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "classrooms_slug_key" ON "classrooms"("slug")`,
  `CREATE INDEX IF NOT EXISTS "classroom_enrollments_userId_idx" ON "classroom_enrollments"("userId")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "classroom_enrollments_classroomId_userId_key" ON "classroom_enrollments"("classroomId", "userId")`,
  `CREATE INDEX IF NOT EXISTS "classroom_staff_userId_idx" ON "classroom_staff"("userId")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "classroom_staff_classroomId_userId_key" ON "classroom_staff"("classroomId", "userId")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "class_sessions_roomName_key" ON "class_sessions"("roomName")`,
  `CREATE INDEX IF NOT EXISTS "class_sessions_classroomId_startsAt_idx" ON "class_sessions"("classroomId", "startsAt")`,
  `CREATE INDEX IF NOT EXISTS "class_sessions_status_startsAt_idx" ON "class_sessions"("status", "startsAt")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "session_attendances_sessionId_userId_key" ON "session_attendances"("sessionId", "userId")`,
  `CREATE INDEX IF NOT EXISTS "academy_audit_logs_entity_entityId_idx" ON "academy_audit_logs"("entity", "entityId")`,
  `CREATE INDEX IF NOT EXISTS "academy_audit_logs_createdAt_idx" ON "academy_audit_logs"("createdAt")`,
  addForeignKey('academy_staff_userId_fkey', 'academy_staff', `FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE`),
  addForeignKey('academy_memberships_userId_fkey', 'academy_memberships', `FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE`),
  addForeignKey('academy_memberships_planId_fkey', 'academy_memberships', `FOREIGN KEY ("planId") REFERENCES "academy_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE`),
  addForeignKey('classroom_enrollments_classroomId_fkey', 'classroom_enrollments', `FOREIGN KEY ("classroomId") REFERENCES "classrooms"("id") ON DELETE CASCADE ON UPDATE CASCADE`),
  addForeignKey('classroom_enrollments_userId_fkey', 'classroom_enrollments', `FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE`),
  addForeignKey('classroom_staff_classroomId_fkey', 'classroom_staff', `FOREIGN KEY ("classroomId") REFERENCES "classrooms"("id") ON DELETE CASCADE ON UPDATE CASCADE`),
  addForeignKey('classroom_staff_userId_fkey', 'classroom_staff', `FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE`),
  addForeignKey('class_sessions_classroomId_fkey', 'class_sessions', `FOREIGN KEY ("classroomId") REFERENCES "classrooms"("id") ON DELETE CASCADE ON UPDATE CASCADE`),
  addForeignKey('class_sessions_hostId_fkey', 'class_sessions', `FOREIGN KEY ("hostId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE`),
  addForeignKey('session_attendances_sessionId_fkey', 'session_attendances', `FOREIGN KEY ("sessionId") REFERENCES "class_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE`),
  addForeignKey('session_attendances_userId_fkey', 'session_attendances', `FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE`),
  addForeignKey('academy_audit_logs_actorId_fkey', 'academy_audit_logs', `FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE`),
  // Academia: chat del aula, reportes de mensajes y biblioteca (almacenamiento propio)
  `CREATE TABLE IF NOT EXISTS "classroom_messages" (
      "id" TEXT NOT NULL,
      "classroomId" TEXT NOT NULL,
      "userId" TEXT NOT NULL,
      "channel" TEXT NOT NULL DEFAULT 'general',
      "body" TEXT NOT NULL,
      "imageUrl" TEXT,
      "resourceId" TEXT,
      "replyToId" TEXT,
      "isPinned" BOOLEAN NOT NULL DEFAULT false,
      "isAnswered" BOOLEAN NOT NULL DEFAULT false,
      "editedAt" TIMESTAMP(3),
      "deletedAt" TIMESTAMP(3),
      "deletedById" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  
      CONSTRAINT "classroom_messages_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE TABLE IF NOT EXISTS "message_reports" (
      "id" TEXT NOT NULL,
      "messageId" TEXT NOT NULL,
      "reporterId" TEXT NOT NULL,
      "reason" TEXT NOT NULL,
      "status" TEXT NOT NULL DEFAULT 'open',
      "resolvedById" TEXT,
      "resolvedAt" TIMESTAMP(3),
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  
      CONSTRAINT "message_reports_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE TABLE IF NOT EXISTS "library_resources" (
      "id" TEXT NOT NULL,
      "classroomId" TEXT,
      "folder" TEXT NOT NULL DEFAULT 'General',
      "title" TEXT NOT NULL,
      "description" TEXT,
      "kind" TEXT NOT NULL DEFAULT 'document',
      "storageKey" TEXT,
      "url" TEXT,
      "mimeType" TEXT,
      "size" INTEGER NOT NULL DEFAULT 0,
      "version" INTEGER NOT NULL DEFAULT 1,
      "authorId" TEXT NOT NULL,
      "visibility" TEXT NOT NULL DEFAULT 'members',
      "downloadable" BOOLEAN NOT NULL DEFAULT true,
      "views" INTEGER NOT NULL DEFAULT 0,
      "downloads" INTEGER NOT NULL DEFAULT 0,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL,
      "deletedAt" TIMESTAMP(3),
  
      CONSTRAINT "library_resources_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE INDEX IF NOT EXISTS "classroom_messages_classroomId_channel_createdAt_idx" ON "classroom_messages"("classroomId", "channel", "createdAt")`,
  `CREATE INDEX IF NOT EXISTS "message_reports_status_idx" ON "message_reports"("status")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "message_reports_messageId_reporterId_key" ON "message_reports"("messageId", "reporterId")`,
  `CREATE INDEX IF NOT EXISTS "library_resources_classroomId_folder_idx" ON "library_resources"("classroomId", "folder")`,
  addForeignKey('classroom_messages_classroomId_fkey', 'classroom_messages', `FOREIGN KEY ("classroomId") REFERENCES "classrooms"("id") ON DELETE CASCADE ON UPDATE CASCADE`),
  addForeignKey('classroom_messages_userId_fkey', 'classroom_messages', `FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE`),
  addForeignKey('message_reports_messageId_fkey', 'message_reports', `FOREIGN KEY ("messageId") REFERENCES "classroom_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE`),
  addForeignKey('message_reports_reporterId_fkey', 'message_reports', `FOREIGN KEY ("reporterId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE`),
  addForeignKey('library_resources_classroomId_fkey', 'library_resources', `FOREIGN KEY ("classroomId") REFERENCES "classrooms"("id") ON DELETE CASCADE ON UPDATE CASCADE`),
  addForeignKey('library_resources_authorId_fkey', 'library_resources', `FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE`),
  // Academia: código de acceso del aula y aprobación de solicitudes (tipo "admitir" de Meet)
  `ALTER TABLE "classrooms" ADD COLUMN IF NOT EXISTS "accessCode" TEXT`,
  `ALTER TABLE "classrooms" ADD COLUMN IF NOT EXISTS "requireApproval" BOOLEAN NOT NULL DEFAULT true`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "classrooms_accessCode_key" ON "classrooms"("accessCode")`,
  // Academia: chat completo (adjuntos en el almacenamiento propio y reacciones con emoji)
  `ALTER TABLE "classroom_messages" ADD COLUMN IF NOT EXISTS "fileKey" TEXT`,
  `ALTER TABLE "classroom_messages" ADD COLUMN IF NOT EXISTS "fileName" TEXT`,
  `ALTER TABLE "classroom_messages" ADD COLUMN IF NOT EXISTS "fileMime" TEXT`,
  `ALTER TABLE "classroom_messages" ADD COLUMN IF NOT EXISTS "fileSize" INTEGER`,
  `ALTER TABLE "classroom_messages" ADD COLUMN IF NOT EXISTS "fileKind" TEXT`,
  `ALTER TABLE "classroom_messages" ADD COLUMN IF NOT EXISTS "fileDuration" INTEGER`,
  `CREATE TABLE IF NOT EXISTS "message_reactions" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "emoji" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "message_reactions_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE INDEX IF NOT EXISTS "message_reactions_messageId_idx" ON "message_reactions"("messageId")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "message_reactions_messageId_userId_emoji_key" ON "message_reactions"("messageId", "userId", "emoji")`,
  addForeignKey('message_reactions_messageId_fkey', 'message_reactions', `FOREIGN KEY ("messageId") REFERENCES "classroom_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE`),
  addForeignKey('message_reactions_userId_fkey', 'message_reactions', `FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE`),
  // Academia: pico de personas conectadas a la vez en cada clase en vivo (historial)
  `ALTER TABLE "class_sessions" ADD COLUMN IF NOT EXISTS "peakLive" INTEGER NOT NULL DEFAULT 0`,
];

// Red de seguridad: si alguien agrega acá una sentencia destructiva, no se ejecuta.
const FORBIDDEN = /\b(DROP|DELETE|TRUNCATE|RENAME|ALTER\s+COLUMN)\b/i;

export const ensureSchema = async () => {
  let failed = 0;
  for (const sql of STATEMENTS) {
    // "ON DELETE CASCADE/RESTRICT" en una relación nueva no borra nada: se ignora al revisar
    if (FORBIDDEN.test(sql.replace(/ON\s+DELETE\s+(CASCADE|RESTRICT|SET\s+NULL)/gi, ''))) {
      console.error('[esquema] sentencia destructiva bloqueada:', sql.slice(0, 80));
      failed++;
      continue;
    }
    try {
      await prisma.$executeRawUnsafe(sql);
    } catch (e: any) {
      failed++;
      console.error('[esquema] no se pudo aplicar:', sql.trim().split('\n')[0].slice(0, 100), '→', e?.message?.split('\n').pop());
    }
  }
  if (failed) console.error(`[esquema] ${failed} sentencia(s) fallaron; revisar el log de arriba`);
  else console.log('🗄️  Esquema verificado (afiliados, imágenes, prueba de tiendas, cuentas de Ingenio, academia)');
  return { total: STATEMENTS.length, failed };
};
