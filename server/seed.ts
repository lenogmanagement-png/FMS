import { query, transaction } from "./db";
import bcrypt from "bcryptjs";
import { coa, initCompany, journal, postDocument, payDocument } from "./accounting";
import { money, Decimal } from "./money";
export async function seed() {
  if ((await query("SELECT id FROM users LIMIT 1")).length) return;
  await transaction(async (db) => {
    for (const [code, name, type] of coa)
      await db.query("INSERT INTO shared_accounts(code,name,type) VALUES($1,$2,$3) ON CONFLICT(code) DO NOTHING", [code, name, type]);
    const password = await bcrypt.hash("LenogDemo2026!", 12);
    for (const [email, name, role] of [
      ["director@lenog.demo", "Amir Hakim", "director"],
      ["finance@lenog.demo", "Sarah Tan", "finance"],
      ["auditor@lenog.demo", "Daniel Lee", "auditor"],
    ])
      await db.query(
        "INSERT INTO users(email,name,role,password_hash) VALUES($1,$2,$3,$4)",
        [email, name, role, password],
      );
    const names = [
      ["LSB", "LENOG SDN BHD", "LENOG Sdn Bhd"],
      ["LPS", "LENOG PLANT SERVICES SDN BHD", "LENOG Plant Services"],
      ["LSK", "LENOG SARAWAK", "LENOG Sarawak"],
      ["SP", "SP PENGERANG", "SP Pengerang"],
    ];
    for (let ci = 0; ci < 4; ci++) {
      const [code, name, short] = names[ci];
      const cid = (
        await db.query(
          "INSERT INTO companies(code,name,short_name,address) VALUES($1,$2,$3,$4) RETURNING id",
          [
            code,
            name,
            short,
            "Demonstration company — legal particulars unverified",
          ],
        )
      ).rows[0].id;
      await initCompany(db, cid);
      for (const uid of [1, 2])
        await db.query("INSERT INTO user_company_access VALUES($1,$2)", [
          uid,
          cid,
        ]);
      if (ci === 0)
        await db.query("INSERT INTO user_company_access VALUES(3,$1)", [cid]);
      const customers = [];
      const suppliers = [];
      for (let i = 0; i < 5; i++) {
        customers.push(
          (
            await db.query(
              "INSERT INTO counterparties(company_id,kind,code,name,is_demo) VALUES($1,'customer',$2,$3,true) RETURNING id",
              [
                cid,
                "CUS-00" + (i + 1),
                [
                  "Petroline Energy Sdn Bhd",
                  "Meridian Engineering Sdn Bhd",
                  "Straits Industrial Sdn Bhd",
                  "East Coast Resources Sdn Bhd",
                  "Pengerang Utilities Sdn Bhd",
                ][i],
              ],
            )
          ).rows[0].id,
        );
        suppliers.push(
          (
            await db.query(
              "INSERT INTO counterparties(company_id,kind,code,name,is_demo) VALUES($1,'supplier',$2,$3,true) RETURNING id",
              [
                cid,
                "SUP-00" + (i + 1),
                [
                  "Apex Industrial Supply",
                  "Borneo Technical Services",
                  "Proserve Equipment Sdn Bhd",
                  "Southern Logistics Sdn Bhd",
                  "Summit Office Solutions",
                ][i],
              ],
            )
          ).rows[0].id,
        );
      }
      const projects = [];
      for (let i = 0; i < 3; i++)
        projects.push(
          (
            await db.query(
              "INSERT INTO projects(company_id,code,name,customer,contract_value,budget,forecast_cost,manager,is_demo) VALUES($1,$2,$3,$4,$5,$6,$7,$8,true) RETURNING id",
              [
                cid,
                ["PRJ-001", "PRJ-002", "PRJ-003"][i],
                [
                  "Pengerang Plant Maintenance",
                  "Offshore Platform Upgrade",
                  "Industrial Manpower Supply",
                ][i],
                [
                  "Petroline Energy",
                  "Meridian Engineering",
                  "Straits Industrial",
                ][i],
                ["4500000", "2800000", "1800000"][i],
                ["2800000", "1900000", "1200000"][i],
                ["250000", "180000", "120000"][i],
                ["Ahmad Rizal", "Wong Jia Wei", "Nur Aisyah"][i],
              ],
            )
          ).rows[0].id,
        );
      const factor = 1 - ci * 0.19;
      await journal(
        db,
        cid,
        "OB-2026",
        "2026-01-01",
        "Opening balances — fictional demonstration",
        [
          { code: "1000", debit: money(1250000 * factor), credit: "0" },
          { code: "3000", debit: "0", credit: money(1250000 * factor) },
        ],
        1,
        { demo: true },
      );
      for (let month = 1; month <= 11; month++) {
        for (let k = 0; k < 3; k++) {
          const m = String(month).padStart(2, "0");
          const amt = money(
            (105000 + month * 5100 + k * 13500 + (month % 3) * 17000) * factor,
          );
          const date = `2026-${m}-${String(4 + k * 6).padStart(2, "0")}`;
          const due = `2026-${month === 12 ? "12" : String(month + 1).padStart(2, "0")}-20`;
          const d = (
            await db.query(
              "INSERT INTO documents(company_id,kind,reference,party_id,project_id,date,due_date,description,amount,status,created_by,approved_by,account_code,is_demo,department) VALUES($1,'sales',$2,$3,$4,$5,$6,$7,$8,'Approved',2,1,$9,true,$10) RETURNING id",
              [
                cid,
                `${code}-INV-${m}${k + 1}`,
                customers[k],
                projects[k],
                date,
                due,
                [
                  "Plant maintenance services",
                  "Engineering progress billing",
                  "Manpower supply services",
                ][k],
                amt,
                ["4100", "4000", "4200"][k],
                ["Operations", "Engineering", "Human Resources"][k],
              ],
            )
          ).rows[0];
          await postDocument(db, cid, d.id, 1);
          if (month < 10 || (month === 10 && k === 0))
            await payDocument(
              db,
              cid,
              d.id,
              amt,
              `2026-${m}-25`,
              1,
              `${code}-REC-${m}${k + 1}`,
            );
          else if (month === 10 && k === 1)
            await payDocument(
              db,
              cid,
              d.id,
              money(new Decimal(amt).div(2)),
              "2026-10-28",
              1,
              `${code}-REC-${m}${k + 1}`,
            );
          const purchase = money(new Decimal(amt).times("0.58"));
          const p = (
            await db.query(
              "INSERT INTO documents(company_id,kind,reference,party_id,project_id,date,due_date,description,amount,status,created_by,approved_by,account_code,is_demo,department) VALUES($1,'purchase',$2,$3,$4,$5,$6,$7,$8,'Approved',2,1,$9,true,$10) RETURNING id",
              [
                cid,
                `${code}-BILL-${m}${k + 1}`,
                suppliers[k],
                projects[k],
                date,
                due,
                [
                  "Maintenance equipment & materials",
                  "Subcontractor engineering services",
                  "Project manpower costs",
                ][k],
                purchase,
                ["5100", "5200", "5000"][k],
                ["Operations", "Engineering", "Human Resources"][k],
              ],
            )
          ).rows[0];
          await postDocument(db, cid, p.id, 1);
          if (month < 10)
            await payDocument(
              db,
              cid,
              p.id,
              purchase,
              `2026-${m}-26`,
              1,
              `${code}-PAY-${m}${k + 1}`,
            );
        }
        const date = `2026-${String(month).padStart(2, "0")}-22`;
        for (const [i, ac] of [
          "6000",
          "6100",
          "6500",
          "6300",
          "6200",
          "6800",
        ].entries()) {
          const amt = money(
            [38000, 12500, 4500, 6200, 3900, 5800][i] *
              factor *
              (1 + month * 0.013),
          );
          const e = (
            await db.query(
              "INSERT INTO documents(company_id,kind,reference,date,due_date,description,amount,status,created_by,approved_by,account_code,is_demo,category) VALUES($1,'expense',$2,$3,$3,$4,$5,'Approved',2,1,$6,true,$4) RETURNING id",
              [
                cid,
                `${code}-EXP-${month}-${i}`,
                date,
                [
                  "Corporate payroll",
                  "Office rental",
                  "Software subscriptions",
                  "Transportation",
                  "Utilities",
                  "Administration",
                ][i],
                amt,
                ac,
              ],
            )
          ).rows[0];
          await postDocument(db, cid, e.id, 1);
          if (month < 11)
            await payDocument(
              db,
              cid,
              e.id,
              amt,
              date,
              1,
              `${code}-PV-${month}-${i}`,
            );
        }
      }
      for (const [i, name] of [
        "Corporate payroll",
        "Office rental",
        "IT & software",
        "Transportation",
        "Utilities",
        "Administration",
      ].entries())
        await db.query(
          "INSERT INTO budgets(company_id,name,year,account_code,amount,is_demo) VALUES($1,$2,2026,$3,$4,true)",
          [
            cid,
            name,
            ["6000", "6100", "6500", "6300", "6200", "6800"][i],
            money([530000, 175000, 65000, 85000, 55000, 80000][i] * factor),
          ],
        );
      for (let i = 0; i < 3; i++)
        await db.query(
          "INSERT INTO documents(company_id,kind,reference,party_id,project_id,date,due_date,description,amount,created_by,account_code,status,is_demo) VALUES($1,'purchase_order',$2,$3,$4,'2026-11-01','2026-11-30',$5,$6,2,'5100','Approved',true)",
          [
            cid,
            `${code}-PO-00${i + 1}`,
            suppliers[i],
            projects[i],
            [
              "Industrial valve procurement",
              "Technical service mobilization",
              "Safety equipment supply",
            ][i],
            money((85000 + i * 12000) * factor),
          ],
        );
      for (let i = 0; i < 4; i++)
        await db.query(
          "INSERT INTO documents(company_id,kind,reference,party_id,date,due_date,description,amount,created_by,account_code,status,is_demo) VALUES($1,$2,$3,$4,'2026-11-03','2026-12-03',$5,$6,2,$7,'Pending approval',true)",
          [
            cid,
            i === 0 ? "sales" : i === 1 ? "purchase" : "expense",
            `${code}-DRAFT-00${i + 1}`,
            i < 2 ? (i === 0 ? customers[0] : suppliers[1]) : null,
            [
              "November maintenance billing",
              "Hydraulic pump assembly",
              "Site mobilisation travel",
              "Annual software renewal",
            ][i],
            ["125000", "28450", "4850", "12500"][i],
            i === 0 ? "4100" : i === 1 ? "5100" : i === 2 ? "6300" : "6500",
          ],
        );
      const bank = (
        await db.query("SELECT id FROM bank_accounts WHERE company_id=$1", [
          cid,
        ])
      ).rows[0].id;
      const recent = (
        await db.query(
          "SELECT p.*,d.kind FROM payments p JOIN documents d ON d.id=p.document_id WHERE p.company_id=$1 ORDER BY p.date DESC LIMIT 8",
          [cid],
        )
      ).rows;
      for (const [i, p] of recent.entries())
        await db.query(
          "INSERT INTO bank_transactions(company_id,bank_account_id,date,description,amount,fingerprint,payment_id,status,is_demo) VALUES($1,$2,$3,$4,$5,$6,$7,$8,true)",
          [
            cid,
            bank,
            p.date,
            p.reference,
            p.kind === "sales"
              ? p.amount
              : money(new Decimal(p.amount).negated()),
            "seed-" + p.id,
            i < 5 ? p.id : null,
            i < 5 ? "Matched" : "Unmatched",
          ],
        );
      await db.query(
        "INSERT INTO bank_transactions(company_id,bank_account_id,date,description,amount,fingerprint,is_demo) VALUES($1,$2,'2026-11-02','Bank service charge','-25','seed-charge',true)",
        [cid, bank],
      );
      const entries = [
        [
          "assets",
          "Engineering workstation",
          "FA-001",
          "8500",
          "In service",
          {
            usefulLife: 36,
            method: "Straight line",
            purchaseDate: "2026-01-01",
            account: "1500",
          },
        ],
        [
          "reconciliation",
          "October bank reconciliation",
          "REC-001",
          "0",
          "Under review",
          { category: "Bank vs General Ledger", owner: "Sarah Tan" },
        ],
        [
          "reconciliation",
          "Trade receivables control",
          "REC-002",
          "0",
          "Prepared",
          { category: "Accounts Receivable", owner: "Sarah Tan" },
        ],
        [
          "forecast",
          "Base case — November",
          "FC-001",
          "620000",
          "Draft",
          {
            scenario: "Base Case",
            month: "2026-11",
            basis: "Management assumption",
          },
        ],
        [
          "treasury",
          "Working capital facility",
          "FAC-001",
          "500000",
          "Active",
          {
            type: "Overdraft",
            interest: "6.25%",
            utilization: "125000",
            maturity: "31/12/2026",
          },
        ],
        [
          "recurring",
          "Office rental",
          "RE-001",
          "12500",
          "Active",
          { frequency: "Monthly", account: "6100" },
        ],
        ["departments", "Engineering", "DEP-001", "0", "Active", {}],
        ["departments", "Operations", "DEP-002", "0", "Active", {}],
        ["cost-centres", "Corporate office", "CC-001", "0", "Active", {}],
      ];
      for (const [module, name, ref, amt, status, details] of entries)
        await db.query(
          "INSERT INTO resources(company_id,module,name,reference,amount,status,details,created_by,is_demo) VALUES($1,$2,$3,$4,$5,$6,$7,1,true)",
          [cid, module, name, ref, amt, status, details],
        );
    }
  });
  console.log("Fictional demo data initialized.");
}
