import pg from "pg";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import assert from "node:assert/strict";
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const base = "http://127.0.0.1:5001";
const tag = Date.now(),
  email = `production-check-${tag}@lfms.test`,
  password = crypto.randomBytes(24).toString("hex");
let uid, cid;
try {
  const u = (
    await pool.query(
      "INSERT INTO users(email,name,role,password_hash,is_demo) VALUES($1,'Deployment verification','admin',$2,false) RETURNING id",
      [email, await bcrypt.hash(password, 12)],
    )
  ).rows[0];
  uid = u.id;
  await pool.query("INSERT INTO user_company_access VALUES($1,1)", [uid]);
  const demo = await fetch(base + "/api/auth/demo", { method: "POST" });
  assert.equal(demo.status, 403);
  const known = await fetch(base + "/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "director@lenog.demo",
      password: "LenogDemo2026!",
    }),
  });
  assert.equal(known.status, 401);
  const login = await fetch(base + "/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 200);
  const raw = login.headers.get("set-cookie");
  assert.ok(
    raw.includes("Secure") &&
      raw.includes("HttpOnly") &&
      raw.includes("SameSite=Lax"),
  );
  const cookie = raw.split(";")[0];
  const headers = { "Content-Type": "application/json", Cookie: cookie };
  const create = await fetch(base + "/api/companies", {
    method: "POST",
    headers,
    body: JSON.stringify({
      name: "Production build verification " + tag,
      code: "P" + String(tag).slice(-7),
      short_name: "Verification",
    }),
  });
  assert.equal(create.status, 201);
  cid = (await create.json()).id;
  const companies = await (
    await fetch(base + "/api/companies", { headers })
  ).json();
  assert.equal(companies.length, 1);
  assert.equal(companies[0].id, cid);
  assert.equal(
    (await fetch(base + "/api/ledger?company=1", { headers })).status,
    403,
  );
  const dash = await fetch(
    base + `/api/dashboard?company=${cid}&year=2026&month=11`,
    { headers },
  );
  assert.equal(dash.status, 200);
  assert.equal((await dash.json()).kpis.revenue, "0.00");
  const html = await (await fetch(base)).text();
  assert.ok(html.includes("/assets/index-"));
  console.log(
    JSON.stringify({
      status: "Passed",
      checks: [
        "Production build served",
        "Demo login disabled",
        "Known demo credentials rejected",
        "Secure session cookie flags",
        "Production company persisted",
        "Demo company excluded from list",
        "Direct demo company API rejected",
        "Empty production ledger verified",
      ],
    }),
  );
} finally {
  if (cid)
    await pool.query("UPDATE companies SET active=false WHERE id=$1", [cid]);
  if (uid) {
    await pool.query("DELETE FROM sessions WHERE user_id=$1", [uid]);
    await pool.query("UPDATE users SET is_demo=true WHERE id=$1", [uid]);
  }
  await pool.end();
}
