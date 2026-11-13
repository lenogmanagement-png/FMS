import bcrypt from "bcryptjs";
import { migrate } from "./migrate";
import { query, pool } from "./db";
await migrate();
const email = process.env.ADMIN_EMAIL,
  password = process.env.ADMIN_PASSWORD,
  name = process.env.ADMIN_NAME ?? "LFMS Administrator";
if (!email || !password || password.length < 14)
  throw Error(
    "Set ADMIN_EMAIL and an ADMIN_PASSWORD of at least 14 characters",
  );
const hash = await bcrypt.hash(password, 12);
await query(
  "INSERT INTO users(email,name,role,password_hash,is_demo) VALUES($1,$2,'admin',$3,false)",
  [email, name, hash],
);
console.log(
  "Administrator created. Sign in and create your first legal entity.",
);
await pool.end();
