import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  numeric,
  date,
  timestamp,
  jsonb,
  primaryKey,
  unique,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
// The versioned SQL migrations are authoritative for composite FKs, deferred balance
// checks, immutable posting triggers and the complete operational schema.
export const companies = pgTable("companies", {
  id: serial("id").primaryKey(),
  code: text("code").notNull(),
  name: text("name").notNull(),
  shortName: text("short_name").notNull(),
  active: boolean("active").default(true),
  isDemo: boolean("is_demo").default(false),
});
export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  email: text("email").notNull(),
  name: text("name").notNull(),
  role: text("role").notNull(),
  isDemo: boolean("is_demo").default(false),
});
export const userCompanyAccess = pgTable(
  "user_company_access",
  {
    userId: integer("user_id").references(() => users.id),
    companyId: integer("company_id").references(() => companies.id),
  },
  (t) => [primaryKey({ columns: [t.userId, t.companyId] })],
);
export const accountCategories = pgTable("account_categories", {
  id: integer("id").primaryKey(),
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull(),
});
export const accounts = pgTable(
  "accounts",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id),
    code: text("code").notNull(),
    name: text("name").notNull(),
    type: text("type").notNull(),
    categoryId: integer("category_id").references(() => accountCategories.id),
    currency: text("currency").notNull().default("MYR"),
    parentCode: text("parent_code"),
    active: boolean("active").default(true),
  },
  (t) => [unique().on(t.companyId, t.code)],
);
export const projects = pgTable("projects", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id")
    .notNull()
    .references(() => companies.id),
  code: text("code").notNull(),
  name: text("name").notNull(),
  contractValue: numeric("contract_value", {
    precision: 20,
    scale: 2,
  }).notNull(),
  budget: numeric("budget", { precision: 20, scale: 2 }).notNull(),
});
export const documents = pgTable("documents", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id")
    .notNull()
    .references(() => companies.id),
  kind: text("kind").notNull(),
  reference: text("reference").notNull(),
  date: date("date").notNull(),
  amount: numeric("amount", { precision: 20, scale: 2 }).notNull(),
  status: text("status").notNull(),
  createdBy: integer("created_by")
    .notNull()
    .references(() => users.id),
  metadata: jsonb("metadata"),
});
export const journalEntries = pgTable("journal_entries", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id")
    .notNull()
    .references(() => companies.id),
  reference: text("reference").notNull(),
  date: date("date").notNull(),
  description: text("description").notNull(),
  sourceDocumentId: integer("source_document_id").references(
    () => documents.id,
  ),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});
export const journalLines = pgTable("journal_lines", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id")
    .notNull()
    .references(() => companies.id),
  journalId: integer("journal_id")
    .notNull()
    .references(() => journalEntries.id),
  accountId: integer("account_id")
    .notNull()
    .references(() => accounts.id),
  debit: numeric("debit", { precision: 20, scale: 2 }).notNull(),
  credit: numeric("credit", { precision: 20, scale: 2 }).notNull(),
  projectId: integer("project_id").references(() => projects.id),
  department: text("department"),
});
export const companyRelations = relations(companies, ({ many }) => ({
  accounts: many(accounts),
  documents: many(documents),
  journals: many(journalEntries),
  access: many(userCompanyAccess),
}));
export const entryRelations = relations(journalEntries, ({ one, many }) => ({
  company: one(companies, {
    fields: [journalEntries.companyId],
    references: [companies.id],
  }),
  source: one(documents, {
    fields: [journalEntries.sourceDocumentId],
    references: [documents.id],
  }),
  lines: many(journalLines),
}));
export const lineRelations = relations(journalLines, ({ one }) => ({
  entry: one(journalEntries, {
    fields: [journalLines.journalId],
    references: [journalEntries.id],
  }),
  account: one(accounts, {
    fields: [journalLines.accountId],
    references: [accounts.id],
  }),
}));
