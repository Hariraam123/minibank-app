// NOTE: This describes the original PostgreSQL-backed design only. It is not
// used for the Azure SQL deployment target — see database/azure-sql/schema.sql,
// which is authoritative there (Drizzle has no SQL Server dialect).
import { pgTable, serial, integer, text, numeric, timestamp, pgEnum } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";

export const accountTypeEnum = pgEnum("account_type", ["checking", "savings"]);
export const accountStatusEnum = pgEnum("account_status", ["active", "frozen", "closed"]);

export const accountsTable = pgTable("accounts", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id),
  accountNumber: text("account_number").notNull().unique(),
  accountType: accountTypeEnum("account_type").notNull(),
  balance: numeric("balance", { precision: 15, scale: 2 }).notNull().default("0.00"),
  status: accountStatusEnum("status").notNull().default("active"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertAccountSchema = createInsertSchema(accountsTable).omit({ id: true, createdAt: true, accountNumber: true });
export type InsertAccount = z.infer<typeof insertAccountSchema>;
export type Account = typeof accountsTable.$inferSelect;
