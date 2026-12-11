import express from "express";
import { createServer as createHttpServer } from "node:http";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import path from "node:path";
import fs from "node:fs/promises";
import multer from "multer";
import PDFDocument from "pdfkit";
import ExcelJS from "exceljs";
import { z } from "zod";
import { pool, query, transaction } from "./db";
import { migrate } from "./migrate";
import { seed } from "./seed";
import { initCompany, journal, postDocument, payDocument } from "./accounting";
import { Decimal, money } from "./money";
import { financialReport } from "./reports";
import { operations } from "./operations";
import { pdfReport, spreadsheetReport } from "./exports";
import { imports } from "./imports";
import { accountImports } from "./account-imports";
import { accountReset } from "./account-reset";
import { requireChartManager, lockSharedChart, syncSharedAccounts, validateSharedParent } from "./shared-accounts";
import { profitLossMonthly } from "./profit-loss-monthly";
import { balanceSheetMonthly } from "./balance-sheet-monthly";
import { profitLossImports } from "./profit-loss-imports";
import { financialYearEndSchema } from "./fiscal-year";
import { tutorialProgress, tutorialWriteGuard } from "./tutorial";
const uploadRoot = process.env.UPLOAD_DIR ?? path.resolve("uploads");
await fs.mkdir(uploadRoot, { recursive: true });
const app = express();
const httpServer = createHttpServer(app);
app.set("trust proxy", 1);
app.use(helmet({
  contentSecurityPolicy: false,
  referrerPolicy: { policy: "strict-origin-when-cross-origin" },
}));
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: false, limit: "8kb" }));
app.use(cookieParser());
app.use(
  "/api",
  rateLimit({
    windowMs: 60_000,
    limit: process.env.NODE_ENV === "production" ? 600 : 3000,
  }),
);
const prod = process.env.NODE_ENV === "production";
const demo =
  process.env.DEMO_MODE === "true" ||
  (!prod && process.env.DEMO_MODE !== "false");
const fail = (message: string, status = 400) =>
  Object.assign(new Error(message), { status });
app.use("/api", (req, _res, next) => {
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && req.headers.origin) {
    try {
      if (new URL(req.headers.origin).host !== req.headers.host)
        return next(fail("Cross-origin mutation rejected", 403));
    } catch {
      return next(fail("Cross-origin mutation rejected", 403));
    }
  }
  next();
});
// Refuses writes from a browser that is running the tutorial, before any
// route can act on them. See server/tutorial.ts.
app.use(tutorialWriteGuard);
function sessionCookieOptions(req: express.Request): express.CookieOptions {
  const secure = req.secure || prod;
  return {
    httpOnly: true,
    secure,
    sameSite: secure ? "none" : "lax",
    partitioned: secure,
    path: "/",
  };
}
const dateString = z.iso.date();
const amount = z.union([z.string(), z.number()]).transform((v) => {
  try {
    const d = new Decimal(v);
    if (!d.isFinite() || d.lte(0) || d.gt("999999999999")) throw Error();
    return money(d);
  } catch {
    throw fail("Enter a valid positive amount");
  }
});
async function session(res: express.Response, uid: number) {
  const token = crypto.randomBytes(32).toString("hex");
  await query(
    "INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '12 hours')",
    [crypto.createHash("sha256").update(token).digest("hex"), uid],
  );
  res.cookie("lfms_session", token, {
    ...sessionCookieOptions(res.req),
    maxAge: 43200000,
  });
}
app.get("/api/config", (_req, res) =>
  res.json({ demo, timezone: "Asia/Kuala_Lumpur" }),
);
app.post(
  "/api/auth/login",
  rateLimit({ windowMs: 900000, limit: demo ? 300 : 30 }),
  async (req, res) => {
    const form = req.is("application/x-www-form-urlencoded");
    try {
    if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host)
      throw fail("Cross-origin mutation rejected", 403);
    const { email, password } = z
      .object({ email: z.string().trim().pipe(z.email()), password: z.string().min(1) })
      .parse(req.body);
    const u = (await query("SELECT * FROM users WHERE email=$1", [email]))[0];
    if (
      !u ||
      (!demo && u.is_demo) ||
      !(await bcrypt.compare(password, u.password_hash))
    )
      throw fail("Email or password is incorrect", 401);
    await session(res, u.id);
    if (form) {
      res.redirect(303, "/api/auth/confirm");
      return;
    }
    res.json({ ok: true });
    } catch (error: any) {
      if (!form) throw error;
      const code = error instanceof z.ZodError ? "fields" :
        error.status === 401 ? "credentials" : "unavailable";
      res.redirect(303, `/?loginError=${code}`);
    }
  },
);
app.post("/api/auth/demo", async (req, res) => {
  if (!demo) throw fail("Demo login is disabled", 403);
  const u = (
    await query("SELECT id FROM users WHERE email='director@lenog.demo'")
  )[0];
  if (!u) throw fail("Demo account unavailable", 404);
  await session(res, u.id);
  res.json({ ok: true });
});
app.get("/api/auth/confirm", async (req, res) => {
  const token = req.cookies.lfms_session;
  const sessions = token ? await query(
    "SELECT s.user_id FROM sessions s JOIN users u ON u.id=s.user_id WHERE token_hash=$1 AND expires_at>now() AND ($2 OR NOT u.is_demo)",
    [crypto.createHash("sha256").update(token).digest("hex"), demo],
  ) : [];
  res.setHeader("Cache-Control", "no-store");
  res.redirect(303, sessions.length ? "/" : "/?loginError=cookies");
});
app.use("/api", async (req: any, res, next) => {
  try {
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      req.headers.origin &&
      new URL(req.headers.origin).host !== req.headers.host
    )
      throw fail("Cross-origin mutation rejected", 403);
    const token = req.cookies.lfms_session;
    const u = token
      ? (
          await query(
            "SELECT u.id,u.name,u.email,u.role,u.is_demo FROM sessions s JOIN users u ON u.id=s.user_id WHERE token_hash=$1 AND expires_at>now()",
            [crypto.createHash("sha256").update(token).digest("hex")],
          )
        )[0]
      : null;
    if (!u || (!demo && u.is_demo)) throw fail("Please sign in", 401);
    req.user = u;
    next();
  } catch (e) {
    next(e);
  }
});
app.get("/api/me", async (req: any, res) =>
  res.json({ user: req.user, demo, timezone: "Asia/Kuala_Lumpur" }),
);
// Every signed in user's own tutorial progress; no role check, since the
// tutorial is open to everyone, auditors included.
app.use("/api", tutorialProgress());
app.post("/api/auth/logout", async (req, res) => {
  const t = req.cookies.lfms_session;
  if (t)
    await query("DELETE FROM sessions WHERE token_hash=$1", [
      crypto.createHash("sha256").update(t).digest("hex"),
    ]);
  res.clearCookie("lfms_session", sessionCookieOptions(req));
  res.json({ ok: true });
});
const management = (u: any) => ["director", "admin"].includes(u.role);
const writer = (u: any) => {
  if (u.role === "auditor")
    throw fail("Read-only users cannot change financial records", 403);
};
async function access(req: any, group = false, includeDisabled = false) {
  const cid = String(req.query.company ?? req.body?.company_id ?? "1");
  const allowed = await query(
    "SELECT c.* FROM companies c JOIN user_company_access a ON a.company_id=c.id WHERE a.user_id=$1 AND (c.active OR $3) AND (c.is_demo=false OR $2) ORDER BY c.id",
    [req.user.id, demo, includeDisabled],
  );
  if (cid === "all") {
    if (!group || !management(req.user))
      throw fail("Group access requires management permission", 403);
    return allowed.map((c) => c.id) as number[];
  }
  if (!/^\d+$/.test(cid) || !allowed.some((c) => c.id === Number(cid)))
    throw fail("Company access denied", 403);
  return [Number(cid)];
}
async function audit(
  req: any,
  cid: number,
  action: string,
  entity: string,
  id: any,
) {
  await query(
    "INSERT INTO audit_logs(company_id,user_id,action,entity,entity_id) VALUES($1,$2,$3,$4,$5)",
    [cid, req.user.id, action, entity, String(id)],
  );
}
app.get("/api/companies", async (req: any, res) =>
  res.json(
    await query(
      "SELECT c.* FROM companies c JOIN user_company_access a ON a.company_id=c.id WHERE a.user_id=$1 AND (c.active OR $3) AND (c.is_demo=false OR $2) ORDER BY c.id",
      [req.user.id, demo, req.query.includeDisabled === "true"],
    ),
  ),
);
app.post("/api/companies", async (req: any, res) => {
  if (!management(req.user))
    throw fail("Administrator permission required", 403);
  const d = z
    .object({
      code: z.string().min(2).max(10),
      name: z.string().min(3),
      short_name: z.string().min(2),
    })
    .parse(req.body);
  const c = await transaction(async (db) => {
    const c = (
      await db.query(
        "INSERT INTO companies(code,name,short_name,is_demo) VALUES($1,$2,$3,false) RETURNING *",
        [d.code.toUpperCase(), d.name, d.short_name],
      )
    ).rows[0];
    await initCompany(db, c.id);
    await db.query("INSERT INTO user_company_access VALUES($1,$2)", [
      req.user.id,
      c.id,
    ]);
    return c;
  });
  await audit(req, c.id, "Create", "company", c.id);
  res.status(201).json(c);
});
app.patch("/api/companies/:id/status", async (req: any, res) => {
  if (!management(req.user)) throw fail("Management permission required", 403);
  const [cid] = await access({ ...req, query: { company: req.params.id } }, false, true);
  const { active } = z.object({ active: z.boolean() }).parse(req.body);
  const company = await transaction(async db => {
    const row = (await db.query("UPDATE companies SET active=$1 WHERE id=$2 RETURNING *", [active, cid])).rows[0];
    await db.query("INSERT INTO audit_logs(company_id,user_id,action,entity,entity_id) VALUES($1,$2,$3,'company',$4)",
      [cid, req.user.id, active ? "Enable company" : "Disable company", String(cid)]);
    return row;
  });
  res.json(company);
});
app.patch("/api/companies/:id", async (req: any, res) => {
  if (!management(req.user)) throw fail("Management permission required", 403);
  const [cid] = await access({ ...req, query: { company: req.params.id } }, false, true);
  const d = z
    .object({
      name: z.string().min(3),
      short_name: z.string().min(2),
      code: z.string().min(2),
      ssm: z.string(),
      tin: z.string(),
      sst_number: z.string(),
      sst_status: z.string(),
      address: z.string(),
      contact: z.string(),
      year_end: financialYearEndSchema,
      year_end_year: z.number().int().min(2000).max(2100).nullable().optional(),
      active: z.boolean().optional(),
    })
    .parse(req.body);
  await query(
    "UPDATE companies SET name=$1,short_name=$2,code=$3,ssm=$4,tin=$5,sst_number=$6,sst_status=$7,address=$8,contact=$9,year_end=$10,active=COALESCE($11,active),year_end_year=CASE WHEN $13 THEN $14::int ELSE year_end_year END WHERE id=$12",
    [
      d.name,
      d.short_name,
      d.code,
      d.ssm,
      d.tin,
      d.sst_number,
      d.sst_status,
      d.address,
      d.contact,
      d.year_end,
      d.active ?? null,
      cid,
      d.year_end_year !== undefined,
      d.year_end_year ?? null,
    ],
  );
  await audit(req, cid, "Update", "company", cid);
  res.json({ ok: true });
});
app.get("/api/account-categories", async (_req, res) =>
  res.json(await query("SELECT id,name,sort_order FROM account_categories ORDER BY sort_order")),
);
app.get("/api/accounts", async (req: any, res) =>
  res.json(await query(
    "SELECT a.* FROM accounts a JOIN shared_accounts s ON s.code=a.code WHERE a.company_id=ANY($1) ORDER BY a.code",
    [await access(req)],
  )),
);
app.post("/api/accounts", async (req: any, res) => {
  requireChartManager(req.user);
  const [cid] = await access(req);
  const d = z
    .object({
      code: z.string().regex(/^\d{3,8}(?:-\d{1,8})?$/),
      name: z.string().min(3),
      category_id: z.number().int().min(1).max(13).nullable().optional(),
      parent_code: z.string().nullable().optional(),
      type: z.enum([
        "asset",
        "liability",
        "equity",
        "revenue",
        "cost",
        "expense",
      ]),
    })
    .parse(req.body);
  const account = await transaction(async db => {
    await lockSharedChart(db);
    await validateSharedParent(db, d.code, d.type, d.parent_code ?? null);
    await db.query("INSERT INTO shared_accounts(code,name,type,category_id,parent_code) VALUES($1,$2,$3,$4,$5)",
      [d.code, d.name, d.type, d.category_id ?? null, d.parent_code ?? null]);
    await syncSharedAccounts(db);
    await db.query("INSERT INTO audit_logs(company_id,user_id,action,entity,entity_id) VALUES($1,$2,'Create shared account for all companies','accounts',$3)",
      [cid, req.user.id, d.code]);
    return (await db.query("SELECT * FROM accounts WHERE company_id=$1 AND code=$2", [cid, d.code])).rows[0];
  });
  res.json(account);
});
app.get("/api/counterparties", async (req: any, res) =>
  res.json(
    await query(
      "SELECT * FROM counterparties WHERE company_id=ANY($1) AND ($2::text IS NULL OR kind=$2) ORDER BY name",
      [await access(req), req.query.kind ?? null],
    ),
  ),
);
app.post("/api/counterparties", async (req: any, res) => {
  writer(req.user);
  const [cid] = await access(req);
  const d = z
    .object({
      kind: z.enum(["customer", "supplier"]),
      name: z.string().min(3),
      code: z.string().min(2),
      email: z.union([z.email(), z.literal("")]).default(""),
      tin: z.string().default(""),
      ssm: z.string().default(""),
      address: z.string().default(""),
      terms: z.coerce.number().int().min(0).max(365).default(30),
    })
    .parse(req.body);
  const c = (
    await query(
      "INSERT INTO counterparties(company_id,kind,name,code,email,tin,ssm,address,terms) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *",
      [cid, d.kind, d.name, d.code, d.email, d.tin, d.ssm, d.address, d.terms],
    )
  )[0];
  await audit(req, cid, "Create", d.kind, c.id);
  res.json(c);
});
app.get("/api/documents", async (req: any, res) => {
  const ids = await access(req, true);
  res.json(
    await query(
      `SELECT d.*,c.name party_name,p.name project_name,co.code company_code,COALESCE(x.paid,0) paid,d.amount+d.tax_amount-COALESCE(x.paid,0) balance,u.name prepared_by FROM documents d LEFT JOIN counterparties c ON c.id=d.party_id LEFT JOIN projects p ON p.id=d.project_id JOIN companies co ON co.id=d.company_id JOIN users u ON u.id=d.created_by LEFT JOIN (SELECT document_id,SUM(amount) paid FROM payments GROUP BY document_id) x ON x.document_id=d.id WHERE d.company_id=ANY($1) AND ($2::text IS NULL OR d.kind=$2) AND d.date BETWEEN COALESCE($3::date,'1900-01-01') AND COALESCE($4::date,'9999-12-31') ORDER BY d.date DESC,d.id DESC`,
      [
        ids,
        req.query.kind ?? null,
        req.query.from ?? null,
        req.query.to ?? null,
      ],
    ),
  );
});
app.post("/api/documents", async (req: any, res) => {
  writer(req.user);
  const [cid] = await access(req);
  const d = z
    .object({
      kind: z.enum([
        "sales",
        "purchase",
        "expense",
        "journal",
        "purchase_order",
      ]),
      reference: z.string().min(2).max(80),
      party_id: z.coerce.number().int().positive().nullable().optional(),
      project_id: z.coerce.number().int().positive().nullable().optional(),
      date: dateString,
      due_date: dateString,
      description: z.string().min(3),
      amount,
      account_code: z.string(),
      department: z.string().default("Corporate"),
      category: z.string().default(""),
      tax_code_id: z.coerce.number().int().positive().nullable().optional(),
      tax_confirmed: z.boolean().default(false),
      purchase_order_id: z.coerce
        .number()
        .int()
        .positive()
        .nullable()
        .optional(),
      lines: z
        .array(
          z.object({ code: z.string(), debit: z.string(), credit: z.string() }),
        )
        .optional(),
    })
    .parse(req.body);
  if (["sales", "purchase"].includes(d.kind) && !d.party_id)
    throw fail("A customer or supplier is required");
  if (d.due_date < d.date) throw fail("Due date cannot precede document date");
  const doc = await transaction(async (db) => {
    const a = (
      await db.query(
        "SELECT type FROM accounts WHERE company_id=$1 AND code=$2 AND active",
        [cid, d.account_code],
      )
    ).rows[0];
    if (
      !a ||
      (d.kind === "sales" && a.type !== "revenue") ||
      (["purchase", "expense", "purchase_order"].includes(d.kind) &&
        !["cost", "expense", "asset"].includes(a.type))
    )
      throw fail("Invalid GL classification for this transaction");
    let tax = "0.00";
    if (d.tax_code_id) {
      const t = (
        await db.query(
          "SELECT * FROM tax_codes WHERE id=$1 AND company_id=$2 AND effective_from<=$3 AND (effective_to IS NULL OR effective_to>=$3)",
          [d.tax_code_id, cid, d.date],
        )
      ).rows[0];
      if (!t || !d.tax_confirmed)
        throw fail(
          "Select an effective tax classification and confirm its treatment",
        );
      tax = money(new Decimal(d.amount).times(t.rate).div(100));
    } else if (
      !["journal", "purchase_order"].includes(d.kind) &&
      !d.tax_confirmed
    )
      throw fail("Confirm the tax treatment before saving");
    if (d.kind === "journal" && (!d.lines || d.lines.length < 2))
      throw fail("Journal requires at least two lines");
    if (d.party_id) {
      const p = (
        await db.query(
          "SELECT kind FROM counterparties WHERE company_id=$1 AND id=$2",
          [cid, d.party_id],
        )
      ).rows[0];
      if (!p || p.kind !== (d.kind === "sales" ? "customer" : "supplier"))
        throw fail("Invalid counterparty for this company and transaction");
    }
    return (
      await db.query(
        "INSERT INTO documents(company_id,kind,reference,party_id,project_id,date,due_date,description,amount,tax_amount,tax_code_id,created_by,account_code,department,category,metadata,is_demo) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,(SELECT is_demo FROM companies WHERE id=$1)) RETURNING *",
        [
          cid,
          d.kind,
          d.reference,
          d.party_id ?? null,
          d.project_id ?? null,
          d.date,
          d.due_date,
          d.description,
          d.amount,
          tax,
          d.tax_code_id ?? null,
          req.user.id,
          d.account_code,
          d.department,
          d.category,
          {
            lines: d.lines ?? [],
            ...(d.purchase_order_id
              ? { purchase_order_id: d.purchase_order_id }
              : {}),
          },
        ],
      )
    ).rows[0];
  });
  await audit(req, cid, "Create", d.kind, doc.id);
  res.status(201).json(doc);
});
app.post("/api/documents/:id/:action", async (req: any, res, next) => {
  if (req.params.action === "attachments") {
    next();
    return;
  }
  writer(req.user);
  const [cid] = await access(req);
  const id = Number(req.params.id),
    action = req.params.action;
  const result = await transaction(async (db) => {
    const d = (
      await db.query(
        "SELECT * FROM documents WHERE id=$1 AND company_id=$2 FOR UPDATE",
        [id, cid],
      )
    ).rows[0];
    if (!d) throw fail("Document not found", 404);
    if (action === "submit") {
      if (d.status !== "Draft")
        throw fail("Only draft documents can be submitted");
      await db.query(
        "UPDATE documents SET status='Pending approval' WHERE id=$1",
        [id],
      );
    } else if (action === "approve") {
      if (!management(req.user)) throw fail("Approval authority required", 403);
      if (d.created_by === req.user.id)
        throw fail(
          "Maker-checker control: you cannot approve your own transaction",
          403,
        );
      if (d.status !== "Pending approval")
        throw fail("Document is not pending approval");
      await db.query(
        "UPDATE documents SET status='Approved',approved_by=$1 WHERE id=$2",
        [req.user.id, id],
      );
    } else if (action === "reject") {
      if (!management(req.user) || d.created_by === req.user.id)
        throw fail("Independent approver required", 403);
      if (d.status !== "Pending approval")
        throw fail("Document is not pending approval");
      await db.query(
        "UPDATE documents SET status='Rejected',approved_by=$1 WHERE id=$2",
        [req.user.id, id],
      );
    } else if (action === "post") {
      return await postDocument(db, cid, id, req.user.id);
    } else if (action === "pay") {
      const p = z
        .object({ amount, date: dateString, reference: z.string().min(2) })
        .parse(req.body);
      return await payDocument(
        db,
        cid,
        id,
        p.amount,
        p.date,
        req.user.id,
        p.reference,
      );
    } else throw fail("Unknown action");
    return { ok: true };
  });
  await audit(req, cid, action, "document", id);
  res.json(result);
});
app.get("/api/ledger", async (req: any, res) =>
  res.json(
    await query(
      "SELECT j.id,j.reference,j.date,j.description,a.code,a.name,a.type,l.debit,l.credit,l.department,p.name project_name,c.code company_code FROM journal_entries j JOIN journal_lines l ON l.journal_id=j.id JOIN accounts a ON a.id=l.account_id JOIN companies c ON c.id=j.company_id LEFT JOIN projects p ON p.id=l.project_id WHERE j.company_id=ANY($1) AND j.date BETWEEN COALESCE($2::date,'1900-01-01') AND COALESCE($3::date,'9999-12-31') ORDER BY j.date DESC,j.id DESC,l.id",
      [await access(req, true), req.query.from ?? null, req.query.to ?? null],
    ),
  ),
);
app.post("/api/journals/:id/reverse", async (req: any, res) => {
  if (!management(req.user))
    throw fail("Reversal requires management authority", 403);
  const [cid] = await access(req);
  const date = dateString.parse(req.body.date);
  const j = await transaction(async (db) => {
    const original = (
      await db.query(
        "SELECT * FROM journal_entries WHERE id=$1 AND company_id=$2",
        [req.params.id, cid],
      )
    ).rows[0];
    if (!original) throw fail("Journal not found", 404);
    if (
      (
        await db.query("SELECT id FROM payments WHERE journal_id=$1", [
          original.id,
        ])
      ).rowCount
    )
      throw fail(
        "Payment journals require a settlement adjustment; direct reversal would break invoice allocations",
      );
    if (
      (
        await db.query(
          "SELECT id FROM intercompany_transactions WHERE from_journal=$1 OR to_journal=$1",
          [original.id],
        )
      ).rowCount
    )
      throw fail("Intercompany journals require a paired correction");
    if (
      original.source_document_id &&
      (
        await db.query("SELECT id FROM payments WHERE document_id=$1", [
          original.source_document_id,
        ])
      ).rowCount
    )
      throw fail(
        "Settle allocated payments through controlled adjustments before reversing this document",
      );
    const l = (
      await db.query(
        "SELECT a.code,l.credit debit,l.debit credit,l.project_id project,l.department FROM journal_lines l JOIN accounts a ON a.id=l.account_id WHERE l.journal_id=$1",
        [original.id],
      )
    ).rows;
    const reversal = await journal(
      db,
      cid,
      "REV-" + original.reference,
      date,
      "Reversal: " + original.description,
      l,
      req.user.id,
      { reversal: original.id, demo: original.is_demo },
    );
    if (original.source_document_id)
      await db.query("UPDATE documents SET status='Reversed' WHERE id=$1", [
        original.source_document_id,
      ]);
    return reversal;
  });
  await audit(req, cid, "Reverse", "journal", req.params.id);
  res.json(j);
});
app.get("/api/projects", async (req: any, res) =>
  res.json(
    await query(
      `SELECT p.*,COALESCE(x.revenue,0) revenue,COALESCE(x.cost,0) cost,COALESCE(d.invoiced,0) invoiced,COALESCE(d.committed,0) committed,COALESCE(y.collected,0) collected FROM projects p LEFT JOIN (SELECT l.project_id,SUM(CASE WHEN a.type='revenue' THEN l.credit-l.debit ELSE 0 END) revenue,SUM(CASE WHEN a.type='cost' THEN l.debit-l.credit ELSE 0 END) cost FROM journal_lines l JOIN accounts a ON a.id=l.account_id GROUP BY l.project_id) x ON x.project_id=p.id LEFT JOIN(SELECT project_id,SUM(CASE WHEN kind='sales' AND status='Posted' THEN amount ELSE 0 END) invoiced,SUM(CASE WHEN pd.kind='purchase_order' AND pd.status='Approved' THEN GREATEST(pd.amount-COALESCE((SELECT SUM(v.amount) FROM documents v WHERE v.company_id=pd.company_id AND v.kind='purchase' AND v.status='Posted' AND v.metadata->>'purchase_order_id'=pd.id::text),0),0) ELSE 0 END) committed FROM documents pd GROUP BY project_id)d ON d.project_id=p.id LEFT JOIN(SELECT d.project_id,SUM(p.amount) collected FROM payments p JOIN documents d ON d.id=p.document_id WHERE d.kind='sales' GROUP BY d.project_id)y ON y.project_id=p.id WHERE p.company_id=ANY($1) ORDER BY p.code`,
      [await access(req, true)],
    ),
  ),
);
app.post("/api/projects", async (req: any, res) => {
  writer(req.user);
  const [cid] = await access(req);
  const d = z
    .object({
      code: z.string().min(2),
      name: z.string().min(3),
      customer: z.string().default(""),
      contract_value: amount,
      budget: amount,
      manager: z.string().default(""),
    })
    .parse(req.body);
  res.json(
    (
      await query(
        "INSERT INTO projects(company_id,code,name,customer,contract_value,budget,manager) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *",
        [
          cid,
          d.code,
          d.name,
          d.customer,
          d.contract_value,
          d.budget,
          d.manager,
        ],
      )
    )[0],
  );
});
app.get("/api/budgets", async (req: any, res) =>
  res.json(
    await query(
      `SELECT b.*,COALESCE(x.actual,0) actual,COALESCE(c.committed,0) committed,b.amount-COALESCE(x.actual,0)-COALESCE(c.committed,0) remaining FROM budgets b LEFT JOIN (SELECT l.company_id,a.code,extract(year FROM j.date) AS year,SUM(l.debit-l.credit) actual FROM journal_lines l JOIN journal_entries j ON j.id=l.journal_id JOIN accounts a ON a.id=l.account_id WHERE a.type IN ('expense','cost') AND j.date<=COALESCE($2::date,'9999-12-31') GROUP BY l.company_id,a.code,extract(year FROM j.date))x ON x.company_id=b.company_id AND x.code=b.account_code AND x.year=b.year LEFT JOIN(SELECT po.company_id,po.account_code,extract(year FROM po.date) AS year,SUM(GREATEST(po.amount-COALESCE(v.invoiced,0),0)) committed FROM documents po LEFT JOIN(SELECT company_id,(metadata->>'purchase_order_id')::int po_id,SUM(amount) invoiced FROM documents WHERE kind='purchase' AND status='Posted' AND metadata ? 'purchase_order_id' AND date<=COALESCE($2::date,'9999-12-31') GROUP BY company_id,2)v ON v.company_id=po.company_id AND v.po_id=po.id WHERE po.kind='purchase_order' AND po.status='Approved' AND po.date<=COALESCE($2::date,'9999-12-31') GROUP BY po.company_id,po.account_code,extract(year FROM po.date))c ON c.company_id=b.company_id AND c.account_code=b.account_code AND c.year=b.year WHERE b.company_id=ANY($1) AND ($3::int IS NULL OR b.year=$3) ORDER BY b.id`,
      [await access(req, true), req.query.to ?? null, req.query.year ?? null],
    ),
  ),
);
app.post("/api/budgets", async (req: any, res) => {
  writer(req.user);
  const [cid] = await access(req);
  const d = z
    .object({
      name: z.string().min(3),
      year: z.coerce.number().int().min(2020).max(2100),
      account_code: z.string(),
      amount,
      department: z.string().default("Corporate"),
    })
    .parse(req.body);
  res.json(
    (
      await query(
        "INSERT INTO budgets(company_id,name,year,account_code,amount,department,status,created_by) VALUES($1,$2,$3,$4,$5,$6,'Draft',$7) RETURNING *",
        [
          cid,
          d.name,
          d.year,
          d.account_code,
          d.amount,
          d.department,
          req.user.id,
        ],
      )
    )[0],
  );
});
app.get("/api/dashboard", async (req: any, res) => {
  const ids = await access(req, true);
  const year = Number(req.query.year ?? 2026);
  const month = Number(req.query.month ?? 11);
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12
  )
    throw fail("Invalid reporting period");
  const from = `${year}-01-01`,
    until = `${year}-${String(month).padStart(2, "0")}-${new Date(year, month, 0).getDate()}`;
  const totals = await query(
    `SELECT a.type,a.code,a.name,COALESCE(SUM(l.debit),0) debit,COALESCE(SUM(l.credit),0) credit FROM accounts a LEFT JOIN journal_lines l ON l.account_id=a.id LEFT JOIN journal_entries j ON j.id=l.journal_id WHERE a.company_id=ANY($1) AND (j.date<=$2 OR j.id IS NULL) GROUP BY a.type,a.code,a.name ORDER BY a.code`,
    [ids, until],
  );
  const performance = await query(
    `SELECT a.type,COALESCE(SUM(l.credit-l.debit),0) amount FROM journal_lines l JOIN journal_entries j ON j.id=l.journal_id JOIN accounts a ON a.id=l.account_id WHERE j.company_id=ANY($1) AND j.date BETWEEN $2 AND $3 AND a.type IN ('revenue','cost','expense') GROUP BY a.type`,
    [ids, from, until],
  );
  const val = (type: string) =>
    new Decimal(performance.find((x) => x.type === type)?.amount ?? 0);
  const revenue = val("revenue"),
    cost = val("cost").neg(),
    recordedExpenses = val("expense").neg();
  const adjustments = await query(
    `SELECT a.code,SUM(l.debit-l.credit) amount FROM journal_lines l JOIN journal_entries j ON j.id=l.journal_id JOIN accounts a ON a.id=l.account_id WHERE l.company_id=ANY($1) AND j.date BETWEEN $2 AND $3 AND a.code IN ('6700','6900','7000') GROUP BY a.code`,
    [ids, from, until],
  );
  const adjustment = (code: string) =>
    new Decimal(adjustments.find((a) => a.code === code)?.amount ?? 0);
  const taxExpense = adjustment("7000"),
    opex = recordedExpenses.minus(taxExpense);
  const cashReport = await financialReport(
    ids,
    "Cash Flow Statement",
    year,
    month,
  );
  const operatingCashFlow =
    cashReport.rows.find((r) => r.name === "Operating activities")?.amount ??
    "0.00";
  const account = (code: string) => {
    const a = totals.find((a) => a.code === code);
    return new Decimal(a?.debit ?? 0).minus(a?.credit ?? 0);
  };
  const ar = account("1100"),
    ap = account("2000").neg(),
    cash = account("1000");
  const months = await query(
    `SELECT extract(month FROM j.date)::int AS month,COALESCE(SUM(CASE WHEN a.type='revenue' THEN l.credit-l.debit ELSE 0 END),0) revenue,COALESCE(SUM(CASE WHEN a.type IN ('expense','cost') THEN l.debit-l.credit ELSE 0 END),0) expenditure,COALESCE(SUM(CASE WHEN a.type='cost' THEN l.debit-l.credit ELSE 0 END),0) cost,COALESCE(SUM(CASE WHEN a.code='1000' THEN l.debit-l.credit ELSE 0 END),0) cash_flow FROM journal_lines l JOIN journal_entries j ON j.id=l.journal_id JOIN accounts a ON a.id=l.account_id WHERE j.company_id=ANY($1) AND j.date BETWEEN $2 AND $3 GROUP BY extract(month FROM j.date) ORDER BY month`,
    [ids, from, until],
  );
  const distribution = await query(
    `SELECT a.name name,a.code, SUM(l.debit-l.credit) amount FROM journal_lines l JOIN accounts a ON a.id=l.account_id JOIN journal_entries j ON j.id=l.journal_id WHERE l.company_id=ANY($1) AND a.type='expense' AND a.code<>'7000' AND j.date BETWEEN $2 AND $3 GROUP BY a.name,a.code ORDER BY amount DESC`,
    [ids, from, until],
  );
  const companies = await query(
    `SELECT c.code,c.short_name name,SUM(CASE WHEN a.type='revenue' THEN l.credit-l.debit ELSE 0 END) revenue,SUM(CASE WHEN a.type IN ('cost','expense') THEN l.debit-l.credit ELSE 0 END) expenditure FROM journal_lines l JOIN accounts a ON a.id=l.account_id JOIN journal_entries j ON j.id=l.journal_id JOIN companies c ON c.id=l.company_id WHERE l.company_id=ANY($1) AND j.date BETWEEN $2 AND $3 GROUP BY c.code,c.short_name`,
    [ids, from, until],
  );
  const aging = await query(
    `SELECT d.kind,CASE WHEN $2::date-d.due_date<=0 THEN 'Current' WHEN $2::date-d.due_date<=30 THEN '1–30 days' WHEN $2::date-d.due_date<=60 THEN '31–60 days' WHEN $2::date-d.due_date<=90 THEN '61–90 days' ELSE '90+ days' END bucket,SUM(d.amount+d.tax_amount-COALESCE(p.paid,0)) amount FROM documents d LEFT JOIN(SELECT document_id,SUM(amount) paid FROM payments WHERE date<=$2 GROUP BY document_id)p ON p.document_id=d.id WHERE d.company_id=ANY($1) AND d.status='Posted' AND d.kind IN ('sales','purchase','expense') AND d.date<=$2 GROUP BY d.kind,bucket`,
    [ids, until],
  );
  const pending = (
    await query(
      "SELECT COUNT(*) count FROM documents WHERE company_id=ANY($1) AND status='Pending approval'",
      [ids],
    )
  )[0].count;
  const unmatched = (
    await query(
      "SELECT COUNT(*) count FROM bank_transactions WHERE company_id=ANY($1) AND status='Unmatched'",
      [ids],
    )
  )[0].count;
  const budget = (
    await query(
      "SELECT COALESCE(SUM(amount),0) amount FROM budgets WHERE company_id=ANY($1) AND year=$2 AND status='Approved'",
      [ids, year],
    )
  )[0].amount;
  res.json({
    period: { year, month, from, until },
    kpis: {
      revenue: money(revenue),
      cost: money(cost),
      grossProfit: money(revenue.minus(cost)),
      grossMargin: revenue.isZero()
        ? "0"
        : revenue.minus(cost).div(revenue).times(100).toFixed(1),
      opex: money(opex),
      ebitda: money(
        revenue
          .minus(cost)
          .minus(opex)
          .plus(adjustment("6900"))
          .plus(adjustment("6700")),
      ),
      operatingCashFlow: money(operatingCashFlow),
      netAfterTax: money(revenue.minus(cost).minus(recordedExpenses)),
      recordedTaxExpense: money(taxExpense),
      totalExpenses: money(cost.plus(recordedExpenses)),
      netProfit: money(revenue.minus(cost).minus(opex)),
      ar: money(ar),
      ap: money(ap),
      cash: money(cash),
      workingCapital: money(
        totals
          .filter(
            (a) =>
              (a.type === "asset" && Number(a.code) < 1500) ||
              (a.type === "liability" && Number(a.code) < 2400),
          )
          .reduce((s, a) => s.plus(a.debit).minus(a.credit), new Decimal(0)),
      ),
      budget: money(budget),
      budgetUtilization: new Decimal(budget).isZero()
        ? "0"
        : opex.div(budget).times(100).toFixed(1),
      pending: Number(pending),
      unmatched: Number(unmatched),
    },
    monthly: months,
    distribution,
    companies,
    aging,
    trialBalance: totals,
  });
});
app.get("/api/payments", async (req: any, res) =>
  res.json(
    await query(
      "SELECT p.*,d.reference invoice_reference,d.kind FROM payments p JOIN documents d ON d.id=p.document_id WHERE p.company_id=ANY($1) ORDER BY p.date DESC",
      [await access(req, true)],
    ),
  ),
);
app.get("/api/banking", async (req: any, res) => {
  const ids = await access(req, true);
  const banks = await query(
    `SELECT b.*,COALESCE(x.balance,0) balance FROM bank_accounts b LEFT JOIN(SELECT l.company_id,a.code,SUM(l.debit-l.credit) balance FROM journal_lines l JOIN accounts a ON a.id=l.account_id GROUP BY l.company_id,a.code)x ON x.company_id=b.company_id AND x.code=b.account_code WHERE b.company_id=ANY($1)`,
    [ids],
  );
  const transactions = await query(
    "SELECT b.*,p.reference payment_reference FROM bank_transactions b LEFT JOIN payments p ON p.id=b.payment_id WHERE b.company_id=ANY($1) ORDER BY b.date DESC,b.id DESC",
    [ids],
  );
  res.json({ banks, transactions });
});
app.post("/api/banking/:id/match", async (req: any, res) => {
  writer(req.user);
  const [cid] = await access(req);
  const pid = z.coerce.number().int().positive().parse(req.body.payment_id);
  await transaction(async (db) => {
    const b = (
      await db.query(
        "SELECT * FROM bank_transactions WHERE id=$1 AND company_id=$2 FOR UPDATE",
        [req.params.id, cid],
      )
    ).rows[0];
    const p = (
      await db.query(
        "SELECT p.*,d.kind FROM payments p JOIN documents d ON d.id=p.document_id WHERE p.id=$1 AND p.company_id=$2",
        [pid, cid],
      )
    ).rows[0];
    if (!b || !p || b.status !== "Unmatched")
      throw fail("Select an unmatched bank item and a valid company payment");
    const expected = new Decimal(p.amount).times(p.kind === "sales" ? 1 : -1);
    if (!expected.eq(b.amount))
      throw fail("Statement amount and payment amount must match exactly");
    await db.query(
      "UPDATE bank_transactions SET status='Matched',payment_id=$1 WHERE id=$2",
      [pid, b.id],
    );
  });
  await audit(req, cid, "Match", "bank_transaction", req.params.id);
  res.json({ ok: true });
});
app.post("/api/banking/lock", async (req: any, res) => {
  if (!management(req.user)) throw fail("Management approval is required", 403);
  const [cid] = await access(req);
  const unmatched = await query(
    "SELECT id FROM bank_transactions WHERE company_id=$1 AND status='Unmatched'",
    [cid],
  );
  if (unmatched.length)
    throw fail(
      "Resolve all unmatched statement items before locking reconciliation",
    );
  await query(
    "UPDATE bank_transactions SET status='Locked' WHERE company_id=$1 AND status='Matched'",
    [cid],
  );
  await audit(req, cid, "Lock", "bank_reconciliation", cid);
  res.json({ ok: true });
});
const uploadGuard = async (req: any, _res: any, next: any) => {
  try {
    writer(req.user);
    await access(req);
    next();
  } catch (e) {
    next(e);
  }
};
const upload = multer({
  dest: uploadRoot,
  limits: { fileSize: 10 * 1024 * 1024 },
});
app.post(
  "/api/banking/import",
  uploadGuard,
  upload.single("file"),
  async (req: any, res) => {
    writer(req.user);
    const [cid] = await access(req);
    if (!req.file) throw fail("A CSV or Excel statement is required");
    try {
      const wb = new ExcelJS.Workbook();
      let sheet: ExcelJS.Worksheet;
      if (req.file.originalname.toLowerCase().endsWith(".csv")) {
        sheet = await wb.csv.readFile(req.file.path);
      } else {
        await wb.xlsx.readFile(req.file.path);
        sheet = wb.worksheets[0];
      }
      if (!sheet) throw fail("The statement has no worksheet");
      const headers: string[] = [];
      sheet.getRow(1).eachCell((c, i) => {
        headers[i] = String(c.value).toLowerCase().trim();
      });
      const rows: any[] = [];
      sheet.eachRow((row, i) => {
        if (i === 1) return;
        const obj: any = {};
        row.eachCell((c, j) => {
          obj[headers[j]] =
            c.value instanceof Date
              ? c.value.toISOString().slice(0, 10)
              : c.value;
        });
        rows.push(obj);
      });
      const bank = (
        await query(
          "SELECT id FROM bank_accounts WHERE company_id=$1 ORDER BY id LIMIT 1",
          [cid],
        )
      )[0];
      if (!bank) throw fail("Configure a bank account first");
      const preview = rows.map((r, i) => {
        const date = String(r.date ?? r.Date ?? "");
        const description = String(r.description ?? r.Description ?? "");
        const raw = String(r.amount ?? r.Amount ?? "");
        if (
          !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
          !description ||
          !new Decimal(raw).isFinite()
        )
          throw fail(
            `Row ${i + 2}: use date (YYYY-MM-DD), description, amount columns`,
          );
        return { date, description, amount: money(raw) };
      });
      // The tutorial's practice statement must never reach a real bank account.
      if (preview.some(r => r.description.toUpperCase().startsWith("TUTORIAL PRACTICE")))
        throw fail("This is the LFMS tutorial practice statement with dummy figures. It can only be used inside a tutorial lesson.");
      if (req.body.confirm !== "true") {
        res.json({ preview, count: preview.length });
        return;
      }
      let inserted = 0;
      await transaction(async (db) => {
        for (const r of preview) {
          const hash = crypto
            .createHash("sha256")
            .update([bank.id, r.date, r.description, r.amount].join("|"))
            .digest("hex");
          const result = await db.query(
            "INSERT INTO bank_transactions(company_id,bank_account_id,date,description,amount,fingerprint) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING",
            [cid, bank.id, r.date, r.description, r.amount, hash],
          );
          inserted += result.rowCount ?? 0;
        }
      });
      await audit(req, cid, "Import", "bank_statement", inserted);
      res.json({ inserted, duplicates: rows.length - inserted });
    } finally {
      await fs.unlink(req.file.path);
    }
  },
);
app.get("/api/resources/:module", async (req: any, res) =>
  res.json(
    await query(
      `SELECT r.*,COALESCE(d.accumulated,0) accumulated,CASE WHEN c.id IS NOT NULL THEN r.amount-COALESCE(d.accumulated,0) ELSE 0 END net_book_value,CASE WHEN c.id IS NOT NULL THEN 'Posted' ELSE 'Not capitalised' END capitalization_status FROM resources r LEFT JOIN(SELECT e.asset_resource_id,SUM(e.amount) accumulated FROM depreciation_entries e JOIN documents x ON x.id=e.document_id WHERE x.status='Posted' GROUP BY e.asset_resource_id)d ON d.asset_resource_id=r.id LEFT JOIN documents c ON c.company_id=r.company_id AND c.reference='CAP-FA-'||r.id::text AND c.kind='journal' AND c.status='Posted' WHERE r.company_id=ANY($1) AND r.module=$2 ORDER BY r.created_at DESC`,
      [await access(req, true), req.params.module],
    ),
  ),
);
app.post("/api/resources/:module", async (req: any, res) => {
  writer(req.user);
  const [cid] = await access(req);
  const d = z
    .object({
      name: z.string().min(3),
      reference: z.string().min(2),
      amount: z.union([z.string(), z.number()]).default("0"),
      details: z.record(z.string(), z.any()).default({}),
    })
    .parse(req.body);
  const a = money(d.amount);
  if (new Decimal(a).lt(0)) throw fail("Amount must be non-negative");
  res.json(
    (
      await query(
        "INSERT INTO resources(company_id,module,name,reference,amount,details,created_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *",
        [
          cid,
          req.params.module,
          d.name,
          d.reference,
          a,
          d.details,
          req.user.id,
        ],
      )
    )[0],
  );
});
app.post("/api/resources/:id/transition", async (req: any, res) => {
  writer(req.user);
  const [cid] = await access(req);
  const status = z
    .enum([
      "Under review",
      "Adjustment required",
      "Verified",
      "Approved",
      "Locked",
      "Active",
      "Retired",
    ])
    .parse(req.body.status);
  const r = (
    await query("SELECT * FROM resources WHERE id=$1 AND company_id=$2", [
      req.params.id,
      cid,
    ])
  )[0];
  if (!r) throw fail("Record not found", 404);
  const transitions: Record<string, string[]> = {
    Draft: ["Under review"],
    Prepared: ["Under review"],
    "Under review": ["Adjustment required", "Verified"],
    "Adjustment required": ["Under review"],
    Verified: ["Approved"],
    Approved: ["Locked", "Active"],
    Active: ["Retired"],
    "In service": ["Retired"],
  };
  if (!(transitions[r.status] ?? []).includes(status))
    throw fail(
      "Invalid workflow transition from " + r.status + " to " + status,
    );
  if (
    ["Approved", "Locked"].includes(status) &&
    (!management(req.user) || req.user.id === r.created_by)
  )
    throw fail("An independent management approver is required", 403);
  await query("UPDATE resources SET status=$1 WHERE id=$2", [status, r.id]);
  await audit(req, cid, status, r.module, r.id);
  res.json({ ok: true });
});
app.get("/api/tax", async (req: any, res) =>
  res.json({
    codes: await query(
      "SELECT * FROM tax_codes WHERE company_id=ANY($1) ORDER BY code,effective_from",
      [await access(req, true)],
    ),
    integration: {
      status: "Not Connected",
      environment: "Sandbox",
      liveEnabled: false,
      source: "https://sdk.myinvois.hasil.gov.my/einvoicingapi/",
    },
  }),
);
app.post("/api/tax", async (req: any, res) => {
  if (!management(req.user))
    throw fail("Tax configuration requires management", 403);
  const [cid] = await access(req);
  const d = z
    .object({
      code: z.string().min(2),
      name: z.string().min(3),
      rate: z.coerce.number().min(0).max(100),
      effective_from: dateString,
      classification: z.string().min(3),
    })
    .parse(req.body);
  res.json(
    (
      await query(
        "INSERT INTO tax_codes(company_id,code,name,rate,effective_from,classification) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",
        [
          cid,
          d.code,
          d.name,
          money(d.rate),
          d.effective_from,
          d.classification,
        ],
      )
    )[0],
  );
});
app.get("/api/periods", async (req: any, res) =>
  res.json(
    await query(
      "SELECT * FROM accounting_periods WHERE company_id=ANY($1) ORDER BY month DESC",
      [await access(req)],
    ),
  ),
);
app.post("/api/periods", async (req: any, res) => {
  if (!management(req.user)) throw fail("Closing authority required", 403);
  const [cid] = await access(req);
  const d = z
    .object({ month: z.string().regex(/^\d{4}-\d{2}$/), locked: z.boolean() })
    .parse(req.body);
  await transaction(async (db) => {
    await db.query("SELECT id FROM companies WHERE id=$1 FOR UPDATE", [cid]);
    await db.query(
      "INSERT INTO accounting_periods(company_id,month,locked,locked_by) VALUES($1,$2,$3,$4) ON CONFLICT(company_id,month) DO UPDATE SET locked=EXCLUDED.locked,locked_by=EXCLUDED.locked_by",
      [cid, d.month, d.locked, req.user.id],
    );
  });
  await audit(
    req,
    cid,
    d.locked ? "Lock" : "Reopen",
    "accounting_period",
    d.month,
  );
  res.json({ ok: true });
});
app.get("/api/audit", async (req: any, res) =>
  res.json(
    await query(
      "SELECT a.*,u.name user_name FROM audit_logs a LEFT JOIN users u ON u.id=a.user_id WHERE a.company_id=ANY($1) ORDER BY a.created_at DESC LIMIT 200",
      [await access(req, true)],
    ),
  ),
);
app.get("/api/users", async (req: any, res) => {
  if (!management(req.user)) throw fail("Management access required", 403);
  res.json(
    await query(
      "SELECT u.id,u.name,u.email,u.role,array_agg(a.company_id) companies FROM users u LEFT JOIN user_company_access a ON a.user_id=u.id GROUP BY u.id ORDER BY u.id",
    ),
  );
});
app.post("/api/users/:id/access", async (req: any, res) => {
  if (!management(req.user)) throw fail("Management access required", 403);
  const [cid] = await access(req);
  const uid = Number(req.params.id);
  if (req.body.allowed === false) {
    await query(
      "DELETE FROM user_company_access WHERE user_id=$1 AND company_id=$2",
      [uid, cid],
    );
  } else
    await query(
      "INSERT INTO user_company_access VALUES($1,$2) ON CONFLICT DO NOTHING",
      [uid, cid],
    );
  await audit(req, cid, "Change permission", "user", uid);
  res.json({ ok: true });
});
app.get("/api/intercompany", async (req: any, res) => {
  const ids = await access(req, true);
  res.json(
    await query(
      "SELECT i.*,a.code from_code,b.code to_code FROM intercompany_transactions i JOIN companies a ON a.id=i.from_company JOIN companies b ON b.id=i.to_company WHERE i.from_company=ANY($1) OR i.to_company=ANY($1) ORDER BY i.id DESC",
      [ids],
    ),
  );
});
app.post("/api/intercompany", async (req: any, res) => {
  writer(req.user);
  const [cid] = await access(req);
  const d = z
    .object({
      to_company: z.coerce.number().int().positive(),
      reference: z.string().min(2),
      amount,
      date: dateString,
      description: z.string().min(3),
    })
    .parse(req.body);
  await access({ ...req, query: { company: String(d.to_company) } });
  res.json(
    (
      await query(
        "INSERT INTO intercompany_transactions(from_company,to_company,reference,amount,date,description,created_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *",
        [
          cid,
          d.to_company,
          d.reference,
          d.amount,
          d.date,
          d.description,
          req.user.id,
        ],
      )
    )[0],
  );
});
app.post("/api/intercompany/:id/approve", async (req: any, res) => {
  if (!management(req.user)) throw fail("Approval authority required", 403);
  const [cid] = await access(req);
  const i = await transaction(async (db) => {
    const i = (
      await db.query(
        "SELECT * FROM intercompany_transactions WHERE id=$1 FOR UPDATE",
        [req.params.id],
      )
    ).rows[0];
    if (!i || ![i.from_company, i.to_company].includes(cid))
      throw fail("Intercompany record not found", 404);
    if (i.created_by === req.user.id)
      throw fail("Independent approver required", 403);
    if (i.status === "Posted") throw fail("Already posted");
    const field =
      cid === i.from_company ? "from_approved_by" : "to_approved_by";
    i[field] = req.user.id;
    await db.query(
      `UPDATE intercompany_transactions SET ${field}=$1 WHERE id=$2`,
      [req.user.id, i.id],
    );
    if (i.from_approved_by && i.to_approved_by) {
      await access({ ...req, query: { company: String(i.from_company) } });
      await access({ ...req, query: { company: String(i.to_company) } });
      const date = i.date.toISOString().slice(0, 10);
      const a = await journal(
        db,
        i.from_company,
        "IC-" + i.reference,
        date,
        i.description,
        [
          { code: "1150", debit: i.amount, credit: "0" },
          { code: "1000", debit: "0", credit: i.amount },
        ],
        req.user.id,
      );
      const b = await journal(
        db,
        i.to_company,
        "IC-" + i.reference,
        date,
        i.description,
        [
          { code: "6800", debit: i.amount, credit: "0" },
          { code: "2150", debit: "0", credit: i.amount },
        ],
        req.user.id,
      );
      await db.query(
        "UPDATE intercompany_transactions SET status='Posted',from_journal=$1,to_journal=$2 WHERE id=$3",
        [a.id, b.id, i.id],
      );
    }
    return i;
  });
  await audit(req, cid, "Approve", "intercompany", i.id);
  res.json({ ok: true });
});
app.post(
  "/api/documents/:id/attachments",
  uploadGuard,
  upload.single("file"),
  async (req: any, res) => {
    writer(req.user);
    const [cid] = await access(req);
    if (!req.file) throw fail("File is required");
    const d = (
      await query("SELECT id FROM documents WHERE company_id=$1 AND id=$2", [
        cid,
        req.params.id,
      ])
    )[0];
    if (!d) {
      await fs.unlink(req.file.path);
      throw fail("Document not found", 404);
    }
    const a = (
      await query(
        "INSERT INTO attachments(company_id,document_id,name,path,mime,size,created_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,name,size",
        [
          cid,
          d.id,
          path.basename(req.file.originalname),
          req.file.path,
          req.file.mimetype,
          req.file.size,
          req.user.id,
        ],
      )
    )[0];
    await audit(req, cid, "Upload attachment", "document", req.params.id);
    res.json(a);
  },
);
app.get("/api/documents/:id/attachments", async (req: any, res) =>
  res.json(
    await query(
      "SELECT id,name,size,created_at FROM attachments WHERE company_id=ANY($1) AND document_id=$2",
      [await access(req), req.params.id],
    ),
  ),
);
app.get("/api/attachments/:id", async (req: any, res) => {
  const a = (
    await query(
      "SELECT * FROM attachments WHERE company_id=ANY($1) AND id=$2",
      [await access(req), req.params.id],
    )
  )[0];
  if (!a) throw fail("Attachment not found", 404);
  res.download(path.resolve(a.path), a.name);
});
app.get("/api/reports", async (req: any, res) => {
  const ids = await access(req, true);
  const year = Number(req.query.year ?? 2026),
    month = Number(req.query.month ?? 12);
  if (
    !Number.isInteger(year) ||
    year < 2000 ||
    year > 2100 ||
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12
  )
    throw fail("Invalid reporting period");
  res.json(
    await financialReport(
      ids,
      String(req.query.report ?? "Trial Balance"),
      year,
      month,
    ),
  );
});
app.get("/api/export", async (req: any, res) => {
  const ids = await access(req, true);
  const format = String(req.query.format ?? "xlsx"),
    report = String(req.query.report ?? "Trial Balance");
  const company =
    ids.length === 1
      ? (await query("SELECT name FROM companies WHERE id=$1", [ids[0]]))[0]
          .name
      : "LENOG GROUP — Management aggregation";
  const year = Number(req.query.year ?? 2026),
    month = Number(req.query.month ?? 12);
  if (
    !Number.isInteger(year) ||
    year < 2000 ||
    year > 2100 ||
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12
  )
    throw fail("Invalid reporting period");
  const result = await financialReport(ids, report, year, month);
  if (format === "pdf") pdfReport(res, result, company, demo);
  else await spreadsheetReport(res, result, company, demo, format);
});
app.get("/api/documents/:id/pdf", async (req: any, res) => {
  const [cid] = await access(req);
  const d = (
    await query(
      "SELECT d.*,c.name party_name FROM documents d LEFT JOIN counterparties c ON c.id=d.party_id WHERE d.id=$1 AND d.company_id=$2",
      [req.params.id, cid],
    )
  )[0];
  if (!d) throw fail("Invoice not found", 404);
  const co = (await query("SELECT * FROM companies WHERE id=$1", [cid]))[0];
  res.attachment(d.reference + ".pdf");
  res.type("application/pdf");
  const p = new PDFDocument({ margin: 55 });
  p.pipe(res);
  p.fillColor("#175b45")
    .fontSize(30)
    .text("LENOG")
    .fontSize(13)
    .text(co.name)
    .moveDown(2);
  p.fillColor("#182d25")
    .fontSize(24)
    .text(d.kind === "sales" ? "INVOICE" : "FINANCIAL DOCUMENT");
  p.fontSize(11)
    .text(d.reference)
    .text("Status: " + d.status)
    .text("LHDN validation: Not submitted")
    .moveDown()
    .text("Bill to: " + (d.party_name ?? "Internal"))
    .text("Date: " + d.date.toLocaleDateString("en-GB"))
    .text("Due: " + d.due_date.toLocaleDateString("en-GB"))
    .moveDown(2)
    .text(d.description)
    .moveDown()
    .text("Subtotal: RM " + money(d.amount))
    .text("Tax: RM " + money(d.tax_amount))
    .fontSize(16)
    .text("Total: RM " + money(new Decimal(d.amount).plus(d.tax_amount)))
    .moveDown(3)
    .fontSize(9)
    .fillColor("#777777")
    .text(
      d.is_demo
        ? "FICTIONAL DEMONSTRATION DOCUMENT — NOT FOR BUSINESS USE"
        : "Generated by LENOG Finance Management System",
    );
  p.end();
});
app.use("/api", operations({ access, writer, management, audit, fail }));
app.use("/api", accountImports({ access, writer, fail, upload, uploadGuard }));
app.use("/api", accountReset({ access, writer, fail }));
const reportDeps = {
  access, fail,
  accessibleCompanies: async (req: any) => (await query(
    "SELECT c.id FROM companies c JOIN user_company_access a ON a.company_id=c.id WHERE a.user_id=$1 AND c.active AND (c.is_demo=false OR $2) ORDER BY c.id",
    [req.user.id, demo])).map((c: any) => c.id as number),
};
app.use("/api", profitLossMonthly(reportDeps));
app.use("/api", balanceSheetMonthly(reportDeps));
app.use("/api", profitLossImports({ access, writer, fail, upload, uploadGuard }));
app.use("/api", imports({ access, writer, audit, fail, upload, uploadGuard }));
app.use("/api", (_req, res) =>
  res.status(404).json({ error: "API route not found" }),
);
app.use((err: any, _req: any, res: any, _next: any) => {
  if (err instanceof z.ZodError)
    return res.status(400).json({
      error: err.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; "),
    });
  const pgErrors: Record<string, string> = {
    "23505":
      "This reference already exists or this item has already been posted or matched.",
    "23503":
      "The selected reference does not belong to this company or no longer exists.",
    "23514": "The financial record failed a database validation rule.",
  };
  res.status(Number(err.status ?? 400)).json({
    error:
      pgErrors[err.code] ?? err.message ?? "Request could not be completed",
  });
});
await migrate();
if (demo) await seed();
if (prod)
  app
    .use(express.static(path.resolve("dist")))
    .get("/{*path}", (_req, res) =>
      res.sendFile(path.resolve("dist/index.html")),
    );
else {
  const { createServer } = await import("vite");
  const vite = await createServer({
    server: {
      middlewareMode: true,
      hmr: { server: httpServer },
    },
  });
  app.use(vite.middlewares);
}
const port = Number(process.env.PORT ?? 5000);
httpServer.listen(port, "0.0.0.0", () =>
  console.log(`LFMS listening on ${port}. Demo mode: ${demo}`),
);
// Recover preview tabs that retained the internal port in their public URL.
// Keep the normal app and its WebSocket on the existing primary port.
if (!prod) {
  createHttpServer((req, res) => {
    const host = (req.headers.host ?? "").split(":")[0];
    if (!host.endsWith(".replit.dev")) {
      res.writeHead(400);
      res.end("Open the application's public preview address.");
      return;
    }
    const target = new URL(`https://${host}/`);
    const requested = new URL(req.url ?? "/", target);
    target.pathname = requested.pathname;
    target.search = requested.search;
    res.writeHead(302, {
      Location: target.href,
      "Cache-Control": "no-store",
    });
    res.end();
  }).listen(3001, "0.0.0.0", () =>
    console.log("Preview address recovery listening on 3001"),
  );
}
