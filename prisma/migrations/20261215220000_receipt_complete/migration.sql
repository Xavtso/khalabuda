-- Чек, де сума рядків не зійшлась із підсумком, чесно каже, що прочитаний не повністю.
ALTER TABLE "Receipt" ADD COLUMN "complete" BOOLEAN NOT NULL DEFAULT true;
