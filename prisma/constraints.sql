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

-- Продукт у списку покупок лише раз (міграція 20261215150000_shopping_one_active).
CREATE UNIQUE INDEX "ShoppingItem_one_active_per_product" ON "ShoppingItem" ("productId") WHERE "boughtAt" IS NULL;
