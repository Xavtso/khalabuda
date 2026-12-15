-- CreateEnum
CREATE TYPE "Theme" AS ENUM ('TELEGRAM', 'LIGHT', 'DARK');

-- CreateEnum
CREATE TYPE "AuthProvider" AS ENUM ('TELEGRAM', 'APPLE', 'GOOGLE', 'EMAIL');

-- CreateEnum
CREATE TYPE "Plaid" AS ENUM ('RED', 'BLUE', 'GREEN', 'AMBER', 'TEAL', 'PLUM');

-- CreateEnum
CREATE TYPE "MemberRole" AS ENUM ('OWNER', 'ADULT', 'CHILD');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('OPEN', 'REQUESTED', 'COUNTERED', 'ACCEPTED', 'DECLINED', 'SUBMITTED', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RepeatFreq" AS ENUM ('DAILY', 'WEEKLY', 'MONTHLY');

-- CreateEnum
CREATE TYPE "Place" AS ENUM ('FRIDGE', 'SHELF', 'FREEZER');

-- CreateEnum
CREATE TYPE "ProductKind" AS ENUM ('MEAT', 'FISH', 'COOKED', 'BREAD', 'DAIRY', 'PRODUCE', 'HARD_CHEESE', 'EGGS', 'STABLE', 'OTHER', 'NOT_FOOD');

-- CreateEnum
CREATE TYPE "ItemPriority" AS ENUM ('NEED', 'WANT');

-- CreateEnum
CREATE TYPE "EventVisibility" AS ENUM ('FULL', 'BUSY');

-- CreateEnum
CREATE TYPE "StockLevel" AS ENUM ('HAVE', 'LOW', 'OUT');

-- CreateEnum
CREATE TYPE "Meal" AS ENUM ('BREAKFAST', 'LUNCH', 'DINNER');

-- CreateEnum
CREATE TYPE "PlanKind" AS ENUM ('RECIPE', 'TEXT', 'ORDER', 'LEFTOVERS', 'ASK');

-- CreateEnum
CREATE TYPE "CookChoice" AS ENUM ('VOLUNTEER', 'REQUEST', 'WHEEL');

-- CreateEnum
CREATE TYPE "ReceiptSource" AS ENUM ('PDF', 'PHOTO');

-- CreateEnum
CREATE TYPE "ReceiptStatus" AS ENUM ('READING', 'REVIEW', 'APPLIED', 'FAILED');

-- CreateEnum
CREATE TYPE "CalendarSource" AS ENUM ('GOOGLE', 'ICS');

-- CreateEnum
CREATE TYPE "ShareMode" AS ENUM ('TITLES', 'BUSY');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "displayName" TEXT NOT NULL,
    "theme" "Theme" NOT NULL DEFAULT 'TELEGRAM',
    "botBlockedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuthIdentity" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "provider" "AuthProvider" NOT NULL,
    "providerUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthIdentity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Space" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Europe/Kyiv',
    "statsEnabled" BOOLEAN NOT NULL DEFAULT true,
    "deletedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Space_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Membership" (
    "id" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "role" "MemberRole" NOT NULL DEFAULT 'ADULT',
    "plaid" "Plaid",
    "joinedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leftAt" TIMESTAMPTZ(3),
    "digestAt" TEXT DEFAULT '20:30',
    "askMeals" BOOLEAN NOT NULL DEFAULT true,
    "notifyRequests" BOOLEAN NOT NULL DEFAULT true,
    "quietFrom" TEXT DEFAULT '22:00',
    "quietTo" TEXT DEFAULT '08:00',

    CONSTRAINT "Membership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invite" (
    "id" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "role" "MemberRole" NOT NULL DEFAULT 'ADULT',
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "usedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Invite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Task" (
    "id" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "assigneeId" UUID,
    "title" TEXT NOT NULL,
    "note" TEXT,
    "status" "TaskStatus" NOT NULL DEFAULT 'OPEN',
    "reward" TEXT,
    "rewardGivenAt" TIMESTAMPTZ(3),
    "counterReward" TEXT,
    "counterDue" DATE,
    "dueAt" TIMESTAMPTZ(3),
    "remindAt" TIMESTAMPTZ(3),
    "completedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "recipeId" UUID,
    "seriesId" UUID,
    "dueDate" DATE,
    "swapToId" UUID,

    CONSTRAINT "Task_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskSeries" (
    "id" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "note" TEXT,
    "reward" TEXT,
    "freq" "RepeatFreq" NOT NULL,
    "weekdays" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "monthDay" INTEGER,
    "startDate" DATE NOT NULL,
    "cursor" INTEGER NOT NULL DEFAULT 0,
    "swapGiverId" UUID,
    "swapTakerId" UUID,
    "archivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaskSeries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskSeriesMember" (
    "seriesId" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "membershipId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "acceptedAt" TIMESTAMPTZ(3),

    CONSTRAINT "TaskSeriesMember_pkey" PRIMARY KEY ("seriesId","membershipId")
);

-- CreateTable
CREATE TABLE "ShelfLife" (
    "spaceId" UUID NOT NULL,
    "kind" "ProductKind" NOT NULL,
    "days" INTEGER NOT NULL,

    CONSTRAINT "ShelfLife_pkey" PRIMARY KEY ("spaceId","kind")
);

-- CreateTable
CREATE TABLE "Product" (
    "id" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "isStaple" BOOLEAN NOT NULL DEFAULT false,
    "kind" "ProductKind" NOT NULL DEFAULT 'OTHER',
    "place" "Place",
    "picture" TEXT,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShoppingItem" (
    "id" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "addedById" UUID NOT NULL,
    "boughtById" UUID,
    "amount" DECIMAL(10,2),
    "unit" TEXT,
    "details" TEXT,
    "brand" TEXT,
    "recipeId" UUID,
    "priority" "ItemPriority" NOT NULL DEFAULT 'NEED',
    "boughtAt" TIMESTAMPTZ(3),
    "pantryBefore" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShoppingItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Wish" (
    "id" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "url" TEXT,
    "imageKey" TEXT,
    "priceNote" TEXT,
    "note" TEXT,
    "receivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Wish_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WishReservation" (
    "wishId" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "reservedById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WishReservation_pkey" PRIMARY KEY ("wishId")
);

-- CreateTable
CREATE TABLE "Event" (
    "id" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "place" TEXT,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "allDay" BOOLEAN NOT NULL DEFAULT false,
    "timezone" TEXT NOT NULL DEFAULT 'Europe/Kyiv',
    "rrule" TEXT,
    "repeatUntil" TIMESTAMPTZ(3),
    "visibility" "EventVisibility" NOT NULL DEFAULT 'FULL',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventMember" (
    "eventId" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "membershipId" UUID NOT NULL,
    "attends" BOOLEAN NOT NULL DEFAULT true,
    "remind" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "EventMember_pkey" PRIMARY KEY ("eventId","membershipId")
);

-- CreateTable
CREATE TABLE "EventException" (
    "eventId" UUID NOT NULL,
    "originalStart" TIMESTAMPTZ(3) NOT NULL,
    "cancelled" BOOLEAN NOT NULL DEFAULT false,
    "newStartsAt" TIMESTAMPTZ(3),
    "newEndsAt" TIMESTAMPTZ(3),

    CONSTRAINT "EventException_pkey" PRIMARY KEY ("eventId","originalStart")
);

-- CreateTable
CREATE TABLE "PantryItem" (
    "productId" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "level" "StockLevel" NOT NULL DEFAULT 'HAVE',
    "place" "Place" NOT NULL,
    "acquiredAt" DATE NOT NULL,
    "eatDays" INTEGER,
    "note" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PantryItem_pkey" PRIMARY KEY ("productId")
);

-- CreateTable
CREATE TABLE "Recipe" (
    "id" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "steps" TEXT,
    "sourceUrl" TEXT,
    "minutes" INTEGER,
    "servings" INTEGER,
    "archivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "origin" TEXT,
    "coverKey" TEXT,
    "photoKeys" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "Recipe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecipeIngredient" (
    "recipeId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "amount" DECIMAL(10,2),
    "unit" TEXT,
    "optional" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "RecipeIngredient_pkey" PRIMARY KEY ("recipeId","productId")
);

-- CreateTable
CREATE TABLE "MealWish" (
    "id" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "membershipId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "meal" "Meal" NOT NULL,
    "recipeId" UUID,
    "text" TEXT,

    CONSTRAINT "MealWish_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MealPlan" (
    "id" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "meal" "Meal" NOT NULL,
    "recipeId" UUID,
    "kind" "PlanKind" NOT NULL DEFAULT 'RECIPE',
    "text" TEXT,
    "servings" INTEGER,
    "cookedAt" TIMESTAMPTZ(3),
    "cookId" UUID,
    "chosenBy" "CookChoice",

    CONSTRAINT "MealPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WheelSpin" (
    "id" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "meal" "Meal" NOT NULL,
    "attempt" INTEGER NOT NULL DEFAULT 1,
    "spunById" UUID NOT NULL,
    "participantIds" UUID[],
    "includeOrderIn" BOOLEAN NOT NULL DEFAULT false,
    "winnerId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WheelSpin_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Receipt" (
    "id" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "uploadedById" UUID NOT NULL,
    "status" "ReceiptStatus" NOT NULL DEFAULT 'READING',
    "fiscalKey" TEXT,
    "purchasedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "source" "ReceiptSource" NOT NULL,
    "sellerId" TEXT,

    CONSTRAINT "Receipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReceiptLine" (
    "id" UUID NOT NULL,
    "receiptId" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "rawText" TEXT NOT NULL,
    "quantity" TEXT,
    "productId" UUID,
    "skipped" BOOLEAN NOT NULL DEFAULT false,
    "barcode" TEXT,

    CONSTRAINT "ReceiptLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductAlias" (
    "spaceId" UUID NOT NULL,
    "normalizedRaw" TEXT NOT NULL,
    "productId" UUID NOT NULL,

    CONSTRAINT "ProductAlias_pkey" PRIMARY KEY ("spaceId","normalizedRaw")
);

-- CreateTable
CREATE TABLE "ProductBarcode" (
    "spaceId" UUID NOT NULL,
    "barcode" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL DEFAULT '',
    "productId" UUID NOT NULL,

    CONSTRAINT "ProductBarcode_pkey" PRIMARY KEY ("spaceId","barcode","sellerId")
);

-- CreateTable
CREATE TABLE "BotMessage" (
    "id" UUID NOT NULL,
    "membershipId" UUID NOT NULL,
    "chatId" TEXT NOT NULL,
    "messageId" INTEGER NOT NULL,
    "resultType" TEXT,
    "resultIds" UUID[] DEFAULT ARRAY[]::UUID[],
    "undoneAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BotMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CalendarLink" (
    "id" UUID NOT NULL,
    "membershipId" UUID NOT NULL,
    "source" "CalendarSource" NOT NULL,
    "label" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "calendarId" TEXT,
    "shareMode" "ShareMode" NOT NULL DEFAULT 'BUSY',
    "syncToken" TEXT,
    "syncedAt" TIMESTAMPTZ(3),
    "brokenAt" TIMESTAMPTZ(3),

    CONSTRAINT "CalendarLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExternalEvent" (
    "linkId" UUID NOT NULL,
    "uid" TEXT NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "allDay" BOOLEAN NOT NULL DEFAULT false,
    "title" TEXT,

    CONSTRAINT "ExternalEvent_pkey" PRIMARY KEY ("linkId","uid","startsAt")
);

-- CreateTable
CREATE TABLE "CalendarFeed" (
    "id" UUID NOT NULL,
    "membershipId" UUID NOT NULL,
    "target" "CalendarSource" NOT NULL,
    "onlyMine" BOOLEAN NOT NULL DEFAULT false,
    "tokenHash" TEXT,
    "secret" TEXT,
    "googleCalendarId" TEXT,
    "brokenAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CalendarFeed_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL,
    "membershipId" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "sendAt" TIMESTAMPTZ(3) NOT NULL,
    "sentAt" TIMESTAMPTZ(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "AuthIdentity_userId_idx" ON "AuthIdentity"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "AuthIdentity_provider_providerUserId_key" ON "AuthIdentity"("provider", "providerUserId");

-- CreateIndex
CREATE INDEX "Membership_userId_idx" ON "Membership"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Membership_spaceId_userId_key" ON "Membership"("spaceId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "Membership_spaceId_plaid_key" ON "Membership"("spaceId", "plaid");

-- CreateIndex
CREATE UNIQUE INDEX "Membership_id_spaceId_key" ON "Membership"("id", "spaceId");

-- CreateIndex
CREATE UNIQUE INDEX "Invite_tokenHash_key" ON "Invite"("tokenHash");

-- CreateIndex
CREATE INDEX "Invite_spaceId_idx" ON "Invite"("spaceId");

-- CreateIndex
CREATE INDEX "Task_spaceId_status_idx" ON "Task"("spaceId", "status");

-- CreateIndex
CREATE INDEX "Task_assigneeId_status_idx" ON "Task"("assigneeId", "status");

-- CreateIndex
CREATE INDEX "Task_seriesId_completedAt_idx" ON "Task"("seriesId", "completedAt");

-- CreateIndex
CREATE INDEX "TaskSeries_spaceId_archivedAt_idx" ON "TaskSeries"("spaceId", "archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "TaskSeries_id_spaceId_key" ON "TaskSeries"("id", "spaceId");

-- CreateIndex
CREATE UNIQUE INDEX "TaskSeriesMember_seriesId_position_key" ON "TaskSeriesMember"("seriesId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "Product_spaceId_normalizedName_key" ON "Product"("spaceId", "normalizedName");

-- CreateIndex
CREATE UNIQUE INDEX "Product_id_spaceId_key" ON "Product"("id", "spaceId");

-- CreateIndex
CREATE INDEX "ShoppingItem_spaceId_boughtAt_idx" ON "ShoppingItem"("spaceId", "boughtAt");

-- CreateIndex
CREATE INDEX "Wish_spaceId_ownerId_idx" ON "Wish"("spaceId", "ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "Wish_id_spaceId_key" ON "Wish"("id", "spaceId");

-- CreateIndex
CREATE UNIQUE INDEX "WishReservation_wishId_spaceId_key" ON "WishReservation"("wishId", "spaceId");

-- CreateIndex
CREATE INDEX "Event_spaceId_startsAt_idx" ON "Event"("spaceId", "startsAt");

-- CreateIndex
CREATE UNIQUE INDEX "Event_id_spaceId_key" ON "Event"("id", "spaceId");

-- CreateIndex
CREATE INDEX "EventMember_membershipId_idx" ON "EventMember"("membershipId");

-- CreateIndex
CREATE INDEX "PantryItem_spaceId_level_idx" ON "PantryItem"("spaceId", "level");

-- CreateIndex
CREATE UNIQUE INDEX "PantryItem_productId_spaceId_key" ON "PantryItem"("productId", "spaceId");

-- CreateIndex
CREATE INDEX "Recipe_spaceId_idx" ON "Recipe"("spaceId");

-- CreateIndex
CREATE UNIQUE INDEX "Recipe_id_spaceId_key" ON "Recipe"("id", "spaceId");

-- CreateIndex
CREATE INDEX "RecipeIngredient_productId_idx" ON "RecipeIngredient"("productId");

-- CreateIndex
CREATE INDEX "MealWish_spaceId_date_idx" ON "MealWish"("spaceId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "MealWish_membershipId_date_meal_key" ON "MealWish"("membershipId", "date", "meal");

-- CreateIndex
CREATE UNIQUE INDEX "MealPlan_spaceId_date_meal_key" ON "MealPlan"("spaceId", "date", "meal");

-- CreateIndex
CREATE UNIQUE INDEX "WheelSpin_spaceId_date_meal_attempt_key" ON "WheelSpin"("spaceId", "date", "meal", "attempt");

-- CreateIndex
CREATE UNIQUE INDEX "Receipt_id_spaceId_key" ON "Receipt"("id", "spaceId");

-- CreateIndex
CREATE UNIQUE INDEX "Receipt_spaceId_fiscalKey_key" ON "Receipt"("spaceId", "fiscalKey");

-- CreateIndex
CREATE UNIQUE INDEX "ReceiptLine_receiptId_position_key" ON "ReceiptLine"("receiptId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "BotMessage_chatId_messageId_key" ON "BotMessage"("chatId", "messageId");

-- CreateIndex
CREATE INDEX "CalendarLink_membershipId_idx" ON "CalendarLink"("membershipId");

-- CreateIndex
CREATE INDEX "ExternalEvent_linkId_startsAt_idx" ON "ExternalEvent"("linkId", "startsAt");

-- CreateIndex
CREATE UNIQUE INDEX "CalendarFeed_tokenHash_key" ON "CalendarFeed"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "CalendarFeed_membershipId_target_key" ON "CalendarFeed"("membershipId", "target");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_dedupeKey_key" ON "Notification"("dedupeKey");

-- CreateIndex
CREATE INDEX "Notification_sentAt_sendAt_idx" ON "Notification"("sentAt", "sendAt");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuthIdentity" ADD CONSTRAINT "AuthIdentity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "Space"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invite" ADD CONSTRAINT "Invite_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "Space"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invite" ADD CONSTRAINT "Invite_createdById_spaceId_fkey" FOREIGN KEY ("createdById", "spaceId") REFERENCES "Membership"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "Space"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_createdById_spaceId_fkey" FOREIGN KEY ("createdById", "spaceId") REFERENCES "Membership"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_assigneeId_spaceId_fkey" FOREIGN KEY ("assigneeId", "spaceId") REFERENCES "Membership"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_recipeId_spaceId_fkey" FOREIGN KEY ("recipeId", "spaceId") REFERENCES "Recipe"("id", "spaceId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_seriesId_spaceId_fkey" FOREIGN KEY ("seriesId", "spaceId") REFERENCES "TaskSeries"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_swapToId_spaceId_fkey" FOREIGN KEY ("swapToId", "spaceId") REFERENCES "Membership"("id", "spaceId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskSeries" ADD CONSTRAINT "TaskSeries_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "Space"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskSeries" ADD CONSTRAINT "TaskSeries_createdById_spaceId_fkey" FOREIGN KEY ("createdById", "spaceId") REFERENCES "Membership"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskSeriesMember" ADD CONSTRAINT "TaskSeriesMember_seriesId_spaceId_fkey" FOREIGN KEY ("seriesId", "spaceId") REFERENCES "TaskSeries"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskSeriesMember" ADD CONSTRAINT "TaskSeriesMember_membershipId_spaceId_fkey" FOREIGN KEY ("membershipId", "spaceId") REFERENCES "Membership"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShelfLife" ADD CONSTRAINT "ShelfLife_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "Space"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "Space"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingItem" ADD CONSTRAINT "ShoppingItem_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "Space"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingItem" ADD CONSTRAINT "ShoppingItem_productId_spaceId_fkey" FOREIGN KEY ("productId", "spaceId") REFERENCES "Product"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingItem" ADD CONSTRAINT "ShoppingItem_addedById_spaceId_fkey" FOREIGN KEY ("addedById", "spaceId") REFERENCES "Membership"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingItem" ADD CONSTRAINT "ShoppingItem_boughtById_spaceId_fkey" FOREIGN KEY ("boughtById", "spaceId") REFERENCES "Membership"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShoppingItem" ADD CONSTRAINT "ShoppingItem_recipeId_spaceId_fkey" FOREIGN KEY ("recipeId", "spaceId") REFERENCES "Recipe"("id", "spaceId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Wish" ADD CONSTRAINT "Wish_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "Space"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Wish" ADD CONSTRAINT "Wish_ownerId_spaceId_fkey" FOREIGN KEY ("ownerId", "spaceId") REFERENCES "Membership"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WishReservation" ADD CONSTRAINT "WishReservation_wishId_spaceId_fkey" FOREIGN KEY ("wishId", "spaceId") REFERENCES "Wish"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WishReservation" ADD CONSTRAINT "WishReservation_reservedById_spaceId_fkey" FOREIGN KEY ("reservedById", "spaceId") REFERENCES "Membership"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "Space"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_createdById_spaceId_fkey" FOREIGN KEY ("createdById", "spaceId") REFERENCES "Membership"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventMember" ADD CONSTRAINT "EventMember_eventId_spaceId_fkey" FOREIGN KEY ("eventId", "spaceId") REFERENCES "Event"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventMember" ADD CONSTRAINT "EventMember_membershipId_spaceId_fkey" FOREIGN KEY ("membershipId", "spaceId") REFERENCES "Membership"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventException" ADD CONSTRAINT "EventException_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PantryItem" ADD CONSTRAINT "PantryItem_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "Space"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PantryItem" ADD CONSTRAINT "PantryItem_productId_spaceId_fkey" FOREIGN KEY ("productId", "spaceId") REFERENCES "Product"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Recipe" ADD CONSTRAINT "Recipe_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "Space"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeIngredient" ADD CONSTRAINT "RecipeIngredient_recipeId_spaceId_fkey" FOREIGN KEY ("recipeId", "spaceId") REFERENCES "Recipe"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeIngredient" ADD CONSTRAINT "RecipeIngredient_productId_spaceId_fkey" FOREIGN KEY ("productId", "spaceId") REFERENCES "Product"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealWish" ADD CONSTRAINT "MealWish_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "Space"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealWish" ADD CONSTRAINT "MealWish_membershipId_spaceId_fkey" FOREIGN KEY ("membershipId", "spaceId") REFERENCES "Membership"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealWish" ADD CONSTRAINT "MealWish_recipeId_spaceId_fkey" FOREIGN KEY ("recipeId", "spaceId") REFERENCES "Recipe"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealPlan" ADD CONSTRAINT "MealPlan_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "Space"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealPlan" ADD CONSTRAINT "MealPlan_recipeId_spaceId_fkey" FOREIGN KEY ("recipeId", "spaceId") REFERENCES "Recipe"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealPlan" ADD CONSTRAINT "MealPlan_cookId_spaceId_fkey" FOREIGN KEY ("cookId", "spaceId") REFERENCES "Membership"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WheelSpin" ADD CONSTRAINT "WheelSpin_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "Space"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WheelSpin" ADD CONSTRAINT "WheelSpin_spunById_spaceId_fkey" FOREIGN KEY ("spunById", "spaceId") REFERENCES "Membership"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WheelSpin" ADD CONSTRAINT "WheelSpin_winnerId_spaceId_fkey" FOREIGN KEY ("winnerId", "spaceId") REFERENCES "Membership"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "Space"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_uploadedById_spaceId_fkey" FOREIGN KEY ("uploadedById", "spaceId") REFERENCES "Membership"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceiptLine" ADD CONSTRAINT "ReceiptLine_receiptId_spaceId_fkey" FOREIGN KEY ("receiptId", "spaceId") REFERENCES "Receipt"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceiptLine" ADD CONSTRAINT "ReceiptLine_productId_spaceId_fkey" FOREIGN KEY ("productId", "spaceId") REFERENCES "Product"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductAlias" ADD CONSTRAINT "ProductAlias_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "Space"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductAlias" ADD CONSTRAINT "ProductAlias_productId_spaceId_fkey" FOREIGN KEY ("productId", "spaceId") REFERENCES "Product"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductBarcode" ADD CONSTRAINT "ProductBarcode_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "Space"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductBarcode" ADD CONSTRAINT "ProductBarcode_productId_spaceId_fkey" FOREIGN KEY ("productId", "spaceId") REFERENCES "Product"("id", "spaceId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BotMessage" ADD CONSTRAINT "BotMessage_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarLink" ADD CONSTRAINT "CalendarLink_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalEvent" ADD CONSTRAINT "ExternalEvent_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "CalendarLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarFeed" ADD CONSTRAINT "CalendarFeed_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- prisma/constraints.sql
-- Правила, яких Prisma не вміє описати. Додати в першу міграцію.

-- У серії не більше однієї відкритої справи: подвійне натискання «Зроблено»
-- не створить двох наступних.
CREATE UNIQUE INDEX "Task_one_open_per_series" ON "Task" ("seriesId")
  WHERE "seriesId" IS NOT NULL AND "status" IN ('OPEN', 'REQUESTED', 'COUNTERED', 'ACCEPTED', 'SUBMITTED');

-- Хто вийшов, той без клітинки; хто живе, той із клітинкою.
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_plaid_while_active"
  CHECK (("leftAt" IS NULL) = ("plaid" IS NOT NULL));

ALTER TABLE "Event" ADD CONSTRAINT "Event_ends_after_start" CHECK ("endsAt" >= "startsAt");

ALTER TABLE "TaskSeries" ADD CONSTRAINT "TaskSeries_rule" CHECK (
  ("freq" = 'WEEKLY' AND cardinality("weekdays") > 0 AND "weekdays" <@ ARRAY[1, 2, 3, 4, 5, 6, 7])
  OR ("freq" = 'MONTHLY' AND "monthDay" BETWEEN 1 AND 31)
  OR "freq" = 'DAILY'
);

-- Черга сповіщень: worker читає лише ненадіслані.
CREATE INDEX "Notification_pending" ON "Notification" ("sendAt") WHERE "sentAt" IS NULL;
