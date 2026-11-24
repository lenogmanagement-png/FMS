import { Router } from "express";
import { z } from "zod";
import { query, transaction } from "./db";
import { money, Decimal } from "./money";
export function operations({ access, writer, management, audit, fail }: any) {
  const router = Router();
  router.post("/budgets/:id/approve", async (req: any, res) => {
    if (!management(req.user))
      throw fail("Budget approval authority required", 403);
    const [cid] = await access(req);
    const b = (
      await query("SELECT * FROM budgets WHERE id=$1 AND company_id=$2", [
        req.params.id,
        cid,
      ])
    )[0];
    if (!b) throw fail("Budget not found", 404);
    if (b.created_by === req.user.id)
      throw fail("Independent budget approver required", 403);
    if (b.status !== "Draft") throw fail("Budget is not pending approval");
    await query(
      "UPDATE budgets SET status='Approved',approved_by=$1 WHERE id=$2",
      [req.user.id, b.id],
    );
    await audit(req, cid, "Approve", "budget", b.id);
    res.json({ ok: true });
  });
  router.get("/procurement", async (req: any, res) => {
    const ids = await access(req, true);
    res.json(
      await query(
        `SELECT d.*,c.name supplier,p.name project_name,COALESCE(r.received,0) received,COALESCE(i.invoiced,0) invoiced,GREATEST(d.amount-COALESCE(i.invoiced,0),0) committed,GREATEST(COALESCE(r.received,0)-COALESCE(i.invoiced,0),0) unbilled FROM documents d LEFT JOIN counterparties c ON c.id=d.party_id LEFT JOIN projects p ON p.id=d.project_id LEFT JOIN(SELECT purchase_order_id,SUM(amount) received FROM purchase_receipts GROUP BY purchase_order_id)r ON r.purchase_order_id=d.id LEFT JOIN(SELECT (metadata->>'purchase_order_id')::int po_id,SUM(amount) invoiced FROM documents WHERE kind='purchase' AND status='Posted' AND metadata ? 'purchase_order_id' GROUP BY 1)i ON i.po_id=d.id WHERE d.company_id=ANY($1) AND d.kind='purchase_order' ORDER BY d.date DESC`,
        [ids],
      ),
    );
  });
  router.post("/procurement/:id/receive", async (req: any, res) => {
    writer(req.user);
    const [cid] = await access(req);
    const d = z
      .object({
        reference: z.string().min(2),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        amount: z.string(),
      })
      .parse(req.body);
    const amount = money(d.amount);
    if (new Decimal(amount).lte(0))
      throw fail("Receipt value must be positive");
    await transaction(async (db) => {
      const po = (
        await db.query(
          "SELECT * FROM documents WHERE id=$1 AND company_id=$2 AND kind='purchase_order' AND status='Approved' FOR UPDATE",
          [req.params.id, cid],
        )
      ).rows[0];
      if (!po)
        throw fail("Only approved company purchase orders may be received");
      const prior = (
        await db.query(
          "SELECT COALESCE(SUM(amount),0) amount FROM purchase_receipts WHERE purchase_order_id=$1",
          [po.id],
        )
      ).rows[0].amount;
      if (new Decimal(prior).plus(amount).gt(po.amount))
        throw fail("Receipt exceeds remaining purchase order value");
      await db.query(
        "INSERT INTO purchase_receipts(company_id,purchase_order_id,reference,received_date,amount,created_by) VALUES($1,$2,$3,$4,$5,$6)",
        [cid, po.id, d.reference, d.date, amount, req.user.id],
      );
    });
    await audit(req, cid, "Receive", "purchase_order", req.params.id);
    res.json({ ok: true });
  });
  router.post("/assets/:id/:action", async (req: any, res) => {
    writer(req.user);
    const [cid] = await access(req);
    const month = z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
      .parse(req.body.month);
    const action = req.params.action;
    if (!["capitalize", "depreciation"].includes(action))
      throw fail("Invalid asset action");
    const result = await transaction(async (db) => {
      const asset = (
        await db.query(
          "SELECT * FROM resources WHERE id=$1 AND company_id=$2 AND module='assets' FOR UPDATE",
          [req.params.id, cid],
        )
      ).rows[0];
      if (!asset) throw fail("Asset not found", 404);
      const value = new Decimal(asset.amount);
      if (value.lte(0)) throw fail("Asset cost must be positive");
      const capref = "CAP-FA-" + asset.id;
      let amount = value,
        reference = capref,
        description = "Capitalisation: " + asset.name,
        lines = [
          { code: "1500", debit: money(value), credit: "0" },
          { code: "1000", debit: "0", credit: money(value) },
        ];
      if (action === "depreciation") {
        const cap = (
          await db.query(
            "SELECT id,date FROM documents WHERE company_id=$1 AND kind='journal' AND reference=$2 AND status='Posted'",
            [cid, capref],
          )
        ).rows[0];
        if (!cap)
          throw fail(
            "Post the independently approved capitalisation journal before depreciation",
          );
        if (month < cap.date.toISOString().slice(0, 7))
          throw fail("Depreciation month cannot precede capitalisation");
        const life = Number(asset.details.usefulLife ?? 36);
        if (!Number.isInteger(life) || life < 1 || life > 1200)
          throw fail("Set a valid useful life in months");
        if (asset.details.method && asset.details.method !== "Straight line")
          throw fail(
            "Only straight-line accounting depreciation is currently implemented",
          );
        const prior = (
          await db.query(
            "SELECT COALESCE(SUM(e.amount),0) amount FROM depreciation_entries e JOIN documents d ON d.id=e.document_id WHERE e.asset_resource_id=$1 AND d.status='Posted'",
            [asset.id],
          )
        ).rows[0].amount;
        amount = Decimal.min(
          value.div(life).toDecimalPlaces(2),
          value.minus(prior),
        );
        if (amount.lte(0)) throw fail("Asset is fully depreciated");
        reference = `DEP-FA-${asset.id}-${month}`;
        description = "Monthly depreciation: " + asset.name;
        lines = [
          { code: "6900", debit: money(amount), credit: "0" },
          { code: "1590", debit: "0", credit: money(amount) },
        ];
      }
      const date =
        month +
        "-" +
        new Date(
          Number(month.slice(0, 4)),
          Number(month.slice(5)),
          0,
        ).getDate();
      const doc = (
        await db.query(
          "INSERT INTO documents(company_id,kind,reference,date,due_date,description,amount,status,created_by,account_code,metadata,is_demo) VALUES($1,'journal',$2,$3,$3,$4,$5,'Draft',$6,$7,$8,$9) RETURNING *",
          [
            cid,
            reference,
            date,
            description,
            money(amount),
            req.user.id,
            lines[0].code,
            { lines, asset_id: asset.id },
            asset.is_demo,
          ],
        )
      ).rows[0];
      if (action === "depreciation")
        await db.query(
          "INSERT INTO depreciation_entries(company_id,asset_resource_id,month,document_id,amount) VALUES($1,$2,$3,$4,$5)",
          [cid, asset.id, month, doc.id, money(amount)],
        );
      return doc;
    });
    await audit(req, cid, "Generate " + action, "asset", req.params.id);
    res.json(result);
  });
  router.post("/demo/archive", async (req: any, res) => {
    if (!management(req.user))
      throw fail("Administrator authority required", 403);
    const ids = await access(req, true);
    const archived = await query(
      "UPDATE companies SET active=false WHERE is_demo=true AND active AND id=ANY($1) RETURNING id,code",
      [ids],
    );
    for (const c of archived)
      await audit(
        req,
        c.id,
        "Archive demonstration workspace",
        "company",
        c.id,
      );
    res.json({ archived });
  });
  router.post("/demo/restore", async (req: any, res) => {
    if (!management(req.user))
      throw fail("Administrator authority required", 403);
    const rows = await query(
      "UPDATE companies SET active=true WHERE is_demo=true AND id IN (SELECT company_id FROM user_company_access WHERE user_id=$1) RETURNING id,code",
      [req.user.id],
    );
    for (const c of rows)
      await audit(
        req,
        c.id,
        "Restore demonstration workspace",
        "company",
        c.id,
      );
    res.json({ restored: rows });
  });
  router.patch("/accounts/:id/category", async (req: any, res) => {
    writer(req.user);
    const [cid] = await access(req);
    const { category_id } = z.object({
      category_id: z.number().int().min(1).max(12).nullable(),
    }).parse(req.body);
    const rows = await query(
      "UPDATE accounts SET category_id=$1 WHERE id=$2 AND company_id=$3 RETURNING id,category_id",
      [category_id, req.params.id, cid],
    );
    if (!rows.length) throw fail("Account not found", 404);
    await audit(req, cid, "Update category", "account", req.params.id);
    res.json(rows[0]);
  });
  router.patch("/accounts/:id", async (req: any, res) => {
    writer(req.user);
    const [cid] = await access(req);
    const d = z
      .object({
        name: z.string().min(3),
        parent_code: z.string().nullable(),
        active: z.boolean(),
        category_id: z.number().int().min(1).max(12).nullable().optional(),
      })
      .parse(req.body);
    await transaction(async (db) => {
      const a = (
        await db.query(
          "SELECT * FROM accounts WHERE id=$1 AND company_id=$2 FOR UPDATE",
          [req.params.id, cid],
        )
      ).rows[0];
      if (!a) throw fail("Account not found", 404);
      if (d.parent_code) {
        const p = (
          await db.query(
            "SELECT * FROM accounts WHERE code=$1 AND company_id=$2",
            [d.parent_code, cid],
          )
        ).rows[0];
        if (!p || p.type !== a.type)
          throw fail(
            "Parent must be a company account in the same classification",
          );
        const ancestors = (
          await db.query(
            "WITH RECURSIVE parents AS (SELECT code,parent_code FROM accounts WHERE company_id=$1 AND code=$2 UNION SELECT a.code,a.parent_code FROM accounts a JOIN parents p ON a.code=p.parent_code WHERE a.company_id=$1) SELECT code FROM parents",
            [cid, d.parent_code],
          )
        ).rows;
        if (ancestors.some((r) => r.code === a.code))
          throw fail("Account hierarchy cannot contain a cycle");
      }
      await db.query(
        "UPDATE accounts SET name=$1,parent_code=$2,active=$3,category_id=$5 WHERE id=$4",
        [d.name, d.parent_code, d.active, a.id, d.category_id === undefined ? a.category_id : d.category_id],
      );
    });
    await audit(req, cid, "Update", "account", req.params.id);
    res.json({ ok: true });
  });
  router.patch("/counterparties/:id", async (req: any, res) => {
    writer(req.user);
    const [cid] = await access(req);
    const d = z
      .object({
        name: z.string().min(3),
        email: z.union([z.email(), z.literal("")]),
        ssm: z.string(),
        tin: z.string(),
        address: z.string(),
        terms: z.coerce.number().int().min(0).max(365),
        active: z.boolean(),
      })
      .parse(req.body);
    const r = await query(
      "UPDATE counterparties SET name=$1,email=$2,ssm=$3,tin=$4,address=$5,terms=$6,active=$7 WHERE id=$8 AND company_id=$9 RETURNING id",
      [
        d.name,
        d.email,
        d.ssm,
        d.tin,
        d.address,
        d.terms,
        d.active,
        req.params.id,
        cid,
      ],
    );
    if (!r.length) throw fail("Record not found", 404);
    await audit(req, cid, "Update", "counterparty", req.params.id);
    res.json({ ok: true });
  });
  router.patch("/projects/:id", async (req: any, res) => {
    writer(req.user);
    const [cid] = await access(req);
    const d = z
      .object({
        name: z.string().min(3),
        customer: z.string(),
        manager: z.string(),
        contract_value: z.string(),
        budget: z.string(),
        forecast_cost: z.string(),
        status: z.enum(["Active", "On hold", "Completed"]),
      })
      .parse(req.body);
    if (
      [d.contract_value, d.budget, d.forecast_cost].some((v) =>
        new Decimal(v).lt(0),
      )
    )
      throw fail("Financial amounts cannot be negative");
    const r = await query(
      "UPDATE projects SET name=$1,customer=$2,manager=$3,contract_value=$4,budget=$5,forecast_cost=$6,status=$7 WHERE id=$8 AND company_id=$9 RETURNING id",
      [
        d.name,
        d.customer,
        d.manager,
        money(d.contract_value),
        money(d.budget),
        money(d.forecast_cost),
        d.status,
        req.params.id,
        cid,
      ],
    );
    if (!r.length) throw fail("Project not found", 404);
    await audit(req, cid, "Update", "project", req.params.id);
    res.json({ ok: true });
  });
  router.post("/users", async (req: any, res) => {
    if (!management(req.user))
      throw fail("User administration permission required", 403);
    const [cid] = await access(req);
    const d = z
      .object({
        name: z.string().min(3),
        email: z.email(),
        role: z.enum(["director", "finance", "auditor"]),
        password: z.string().min(12),
      })
      .parse(req.body);
    const { default: bcrypt } = await import("bcryptjs");
    const hash = await bcrypt.hash(d.password, 12);
    const user = await transaction(async (db) => {
      const u = (
        await db.query(
          "INSERT INTO users(name,email,role,password_hash) VALUES($1,$2,$3,$4) RETURNING id,name,email,role",
          [d.name, d.email, d.role, hash],
        )
      ).rows[0];
      await db.query("INSERT INTO user_company_access VALUES($1,$2)", [
        u.id,
        cid,
      ]);
      return u;
    });
    await audit(req, cid, "Create", "user", user.id);
    res.json(user);
  });
  return router;
}
