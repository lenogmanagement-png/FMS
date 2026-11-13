import { Router } from "express";
import ExcelJS from "exceljs";
import fs from "node:fs/promises";
import { z } from "zod";
import { query, transaction } from "./db";
import { money, Decimal } from "./money";
export function imports({
  access,
  writer,
  audit,
  fail,
  upload,
  uploadGuard,
}: any) {
  const router = Router();
  router.get("/imports", async (req: any, res) =>
    res.json(
      await query(
        "SELECT * FROM import_batches WHERE company_id=ANY($1) ORDER BY created_at DESC",
        [await access(req)],
      ),
    ),
  );
  router.post(
    "/imports/:module",
    uploadGuard,
    upload.single("file"),
    async (req: any, res) => {
      writer(req.user);
      const [cid] = await access(req);
      const module = z
        .enum(["customers", "suppliers", "accounts", "projects", "payroll"])
        .parse(req.params.module);
      if (!req.file) throw fail("Choose a CSV or .xlsx file");
      try {
        const wb = new ExcelJS.Workbook();
        let sheet: ExcelJS.Worksheet;
        if (req.file.originalname.toLowerCase().endsWith(".csv"))
          sheet = await wb.csv.readFile(req.file.path);
        else if (req.file.originalname.toLowerCase().endsWith(".xlsx")) {
          await wb.xlsx.readFile(req.file.path);
          sheet = wb.worksheets[0];
        } else throw fail("Use a CSV or .xlsx file");
        if (!sheet) throw fail("No worksheet found");
        const headers: string[] = [];
        sheet
          .getRow(1)
          .eachCell((c, i) => (headers[i] = String(c.value).trim()));
        const mapping: Record<string, string> = req.body.mapping
          ? JSON.parse(req.body.mapping)
          : {};
        const raw: any[] = [];
        sheet.eachRow((row, index) => {
          if (index === 1) return;
          const value: any = { _row: index };
          row.eachCell((cell, i) => {
            const source = headers[i],
              target =
                Object.entries(mapping).find(([, v]) => v === source)?.[0] ??
                source.toLowerCase().trim().replaceAll(" ", "_");
            value[target] =
              cell.value instanceof Date
                ? cell.value.toISOString().slice(0, 10)
                : cell.value;
          });
          raw.push(value);
        });
        if (raw.length > 5000) throw fail("Maximum 5,000 rows per batch");
        const pos = z
          .union([z.string(), z.number()])
          .transform((v) => money(String(v)))
          .refine((v) => new Decimal(v).gt(0), "Must be positive");
        const base = { code: z.string().min(2), name: z.string().min(3) };
        const schema =
          module === "payroll"
            ? z.object({
                category: z.enum(["HM", "FTE", "ICS"]),
                department: z.string().min(2),
                period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
                amount: pos,
              })
            : module === "accounts"
              ? z.object({
                  ...base,
                  type: z.enum([
                    "asset",
                    "liability",
                    "equity",
                    "revenue",
                    "cost",
                    "expense",
                  ]),
                })
              : module === "projects"
                ? z.object({
                    ...base,
                    contract_value: pos,
                    budget: pos,
                    customer: z.string().default(""),
                    manager: z.string().default(""),
                  })
                : z.object({
                    ...base,
                    email: z.union([z.email(), z.literal("")]).default(""),
                    tin: z.string().default(""),
                    ssm: z.string().default(""),
                    terms: z.coerce.number().int().min(0).max(365).default(30),
                  });
        const valid: any[] = [],
          errors: any[] = [];
        for (const row of raw) {
          const p = schema.safeParse(row);
          if (p.success) valid.push(p.data);
          else
            errors.push({
              row: row._row,
              error: p.error.issues
                .map((i) => i.path.join(".") + ": " + i.message)
                .join("; "),
            });
        }
        if (errors.length) {
          res
            .status(400)
            .json({
              error: `${errors.length} invalid rows. Correct the import before continuing.`,
              errors,
            });
          return;
        }
        let rows = valid;
        if (module === "payroll") {
          const grouped = new Map<string, any>();
          for (const row of valid) {
            const key = [row.category, row.department, row.period].join("|"),
              prior = grouped.get(key);
            grouped.set(key, {
              ...row,
              amount: money(new Decimal(prior?.amount ?? 0).plus(row.amount)),
            });
          }
          rows = [...grouped.values()];
        }
        if (req.body.confirm !== "true") {
          res.json({
            preview: rows,
            count: rows.length,
            module,
            headers,
            errors: [],
          });
          return;
        }
        let inserted = 0,
          duplicates = 0;
        const batch = await transaction(async (db) => {
          const batch = (
            await db.query(
              "INSERT INTO import_batches(company_id,module,filename,created_by,record_count) VALUES($1,$2,$3,$4,$5) RETURNING *",
              [
                cid,
                module,
                req.file.originalname.slice(0, 180),
                req.user.id,
                rows.length,
              ],
            )
          ).rows[0];
          const isDemo = (
            await db.query("SELECT is_demo FROM companies WHERE id=$1", [cid])
          ).rows[0].is_demo;
          for (const row of rows) {
            let result,
              entity = "";
            if (module === "payroll") {
              const date =
                row.period +
                "-" +
                new Date(
                  Number(row.period.slice(0, 4)),
                  Number(row.period.slice(5)),
                  0,
                ).getDate();
              result = await db.query(
                "INSERT INTO documents(company_id,kind,reference,date,due_date,description,amount,account_code,created_by,department,metadata,is_demo) VALUES($1,'expense',$2,$3,$3,$4,$5,'6000',$6,$7,$8,$9) RETURNING id",
                [
                  cid,
                  `PAYROLL-${batch.id}-${inserted + 1}`,
                  date,
                  `Payroll summary — ${row.category} — ${row.period}`,
                  row.amount,
                  req.user.id,
                  row.department,
                  { import_batch_id: batch.id, payroll_category: row.category },
                  isDemo,
                ],
              );
              await db.query(
                "INSERT INTO payroll_summaries(company_id,import_batch_id,category,department,period,amount,document_id) VALUES($1,$2,$3,$4,$5,$6,$7)",
                [
                  cid,
                  batch.id,
                  row.category,
                  row.department,
                  row.period,
                  row.amount,
                  result.rows[0].id,
                ],
              );
              entity = "documents";
            } else if (module === "accounts") {
              result = await db.query(
                "INSERT INTO accounts(company_id,code,name,type) VALUES($1,$2,$3,$4) ON CONFLICT(company_id,code) DO NOTHING RETURNING id",
                [cid, row.code, row.name, row.type],
              );
              entity = "accounts";
            } else if (module === "projects") {
              result = await db.query(
                "INSERT INTO projects(company_id,code,name,contract_value,budget,customer,manager,is_demo) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(company_id,code) DO NOTHING RETURNING id",
                [
                  cid,
                  row.code,
                  row.name,
                  row.contract_value,
                  row.budget,
                  row.customer,
                  row.manager,
                  isDemo,
                ],
              );
              entity = "projects";
            } else {
              result = await db.query(
                "INSERT INTO counterparties(company_id,kind,code,name,email,tin,ssm,terms,is_demo) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(company_id,kind,code) DO NOTHING RETURNING id",
                [
                  cid,
                  module === "customers" ? "customer" : "supplier",
                  row.code,
                  row.name,
                  row.email,
                  row.tin,
                  row.ssm,
                  row.terms,
                  isDemo,
                ],
              );
              entity = "counterparties";
            }
            if (result.rows[0]) {
              inserted++;
              await db.query(
                "INSERT INTO import_record_references(batch_id,company_id,entity,record_id) VALUES($1,$2,$3,$4)",
                [batch.id, cid, entity, result.rows[0].id],
              );
            } else duplicates++;
          }
          return batch;
        });
        await audit(req, cid, "Import " + module, "import_batch", batch.id);
        res.json({ batch, inserted, duplicates });
      } finally {
        await fs.unlink(req.file.path).catch(() => {});
      }
    },
  );
  router.post("/imports/:id/rollback", async (req: any, res) => {
    writer(req.user);
    const [cid] = await access(req);
    await transaction(async (db) => {
      const batch = (
        await db.query(
          "SELECT * FROM import_batches WHERE id=$1 AND company_id=$2 FOR UPDATE",
          [req.params.id, cid],
        )
      ).rows[0];
      if (!batch || batch.status !== "Imported")
        throw fail("Imported batch not found");
      const refs = (
        await db.query(
          "SELECT * FROM import_record_references WHERE batch_id=$1",
          [batch.id],
        )
      ).rows;
      for (const r of refs) {
        if (
          !["counterparties", "projects", "accounts", "documents"].includes(
            r.entity,
          )
        )
          throw fail("Invalid import entity");
        if (r.entity === "documents") {
          const d = (
            await db.query(
              "SELECT status FROM documents WHERE id=$1 FOR UPDATE",
              [r.record_id],
            )
          ).rows[0];
          if (d && !["Draft", "Rejected"].includes(d.status))
            throw fail(
              "Only unsubmitted, unposted imported documents can be rolled back",
            );
          await db.query("DELETE FROM payroll_summaries WHERE document_id=$1", [
            r.record_id,
          ]);
        }
        await db.query(
          `DELETE FROM ${r.entity} WHERE id=$1 AND company_id=$2`,
          [r.record_id, cid],
        );
      }
      await db.query(
        "UPDATE import_batches SET status='Rolled back' WHERE id=$1",
        [batch.id],
      );
    });
    await audit(req, cid, "Rollback", "import_batch", req.params.id);
    res.json({ ok: true });
  });
  return router;
}
