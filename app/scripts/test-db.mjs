// Runs supabase/schema.sql on an in-memory Postgres (PGlite) and checks the API.
// Usage: npm run test:db
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";

const sql = readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8");
const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(sql);
await db.exec(sql); // must be safe to run twice

let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
async function rpc(fn, args = {}) {
  const keys = Object.keys(args);
  const call = `select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(", ")}) as r`;
  const vals = keys.map((k) => (args[k] !== null && typeof args[k] === "object" ? JSON.stringify(args[k]) : args[k]));
  const res = await db.query(call, vals);
  return res.rows[0].r;
}
async function err(fn, args) { try { await rpc(fn, args); return null; } catch (e) { return e.message; } }

const classes = await rpc("list_classes");
ok(classes.length === 10 && classes[0].name === "6th Gems" && classes[9].name === "10th Pearls", "Classes 6th-10th Gems/Pearls seeded in order, run twice without duplicates");
const gems = classes.find((c) => c.name === "8th Gems").id, pearls = classes.find((c) => c.name === "8th Pearls").id;

ok(/Wrong password/.test((await rpc("login_class", { p_class_id: gems, p_password: "8PEARLS" })).error), "Wrong class password rejected");
const t = await rpc("login_class", { p_class_id: gems, p_password: " 8gems " });
ok(t.role === "teacher" && t.class_id === gems && t.token, "Teacher login 8GEMS works (not case sensitive)");
ok(/own class/.test(await err("get_class", { p_token: t.token, p_class_id: pearls })), "Teacher cannot open another class");

const s1 = await rpc("save_student", { p_token: t.token, p_class_id: gems, p_id: null, p_roll: "2", p_name: "Bina" });
const s2 = await rpc("save_student", { p_token: t.token, p_class_id: gems, p_id: null, p_roll: "10", p_name: "Asha" });
ok(/already used/.test(await err("save_student", { p_token: t.token, p_class_id: gems, p_id: null, p_roll: "2", p_name: "X" })), "Duplicate roll rejected");
const n = await rpc("import_students", { p_token: t.token, p_class_id: gems, p_rows: [{ roll: "1", name: "Chetan" }, { roll: "2", name: "Bina K" }, { roll: "", name: "skip" }] });
ok(n === 2, "Import adds/updates by roll");

const desc = Array.from({ length: 128 }, (_, i) => i / 1000);
for (let i = 0; i < 6; i++) await rpc("add_face", { p_token: t.token, p_student_id: s1.id, p_descriptor: desc });
ok(/not valid/.test(await err("add_face", { p_token: t.token, p_student_id: s1.id, p_descriptor: [1, 2] })), "Bad face data rejected");
let c = await rpc("get_class", { p_token: t.token, p_class_id: gems });
ok(c.students.map((s) => s.roll).join() === "1,2,10", "Students sorted by roll number");
const bina = c.students.find((s) => s.id === s1.id);
ok(bina.faces.length === 5 && bina.faces[0].length === 128 && bina.name === "Bina K", "Max 5 faces kept, 128 numbers each");

const marks = c.students.map((s) => ({ student_id: s.id, status: s.id === s2.id ? "A" : "P", method: s.id === s1.id ? "face" : "manual" }));
const day = await rpc("save_day", { p_token: t.token, p_class_id: gems, p_day: c.today, p_marks: marks });
ok(day.saved_at && day.marks[s1.id].status === "P" && day.marks[s1.id].method === "face" && day.marks[s2.id].status === "A", "Save today's attendance");
ok(/only save today/.test(await err("save_day", { p_token: t.token, p_class_id: gems, p_day: "2020-01-01", p_marks: marks })), "Teacher cannot change an older day");
ok(/changed/.test(await err("save_day", { p_token: t.token, p_class_id: gems, p_day: c.today, p_marks: [{ student_id: 99999, status: "P" }] })), "Foreign student rejected");

const a = await rpc("login_admin", { p_password: "Paragon@71" });
ok(a.role === "admin", "Admin login works");
ok(/Only the school admin/.test(await err("admin_overview", { p_token: t.token })), "Teacher cannot use admin functions");
await rpc("save_day", { p_token: a.token, p_class_id: gems, p_day: "2026-01-05", p_marks: marks });
const rep = await rpc("get_report", { p_token: t.token, p_class_id: gems, p_from: "2026-01-01", p_to: c.today });
ok(rep.length === 2 && rep[0].day === "2026-01-05", "Admin can save an older day; report lists both days");
const ov = await rpc("admin_overview", { p_token: a.token });
const og = ov.find((c) => c.id === gems), op = ov.find((c) => c.id === pearls);
ok(og.students === 3 && og.with_face === 1 && og.present === 2 && op.saved_at === null, "Admin overview counts");

const rb = await rpc("admin_save_class", { p_token: a.token, p_id: null, p_name: "8th Rubies", p_password: "8rubies" });
ok((await rpc("login_class", { p_class_id: rb.id, p_password: "8RUBIES" })).class_name === "8th Rubies", "Admin adds class with password");
await rpc("admin_save_class", { p_token: a.token, p_id: gems, p_name: "8th Gems", p_password: "NEWPASS" });
ok(/SESSION_EXPIRED/.test(await err("get_class", { p_token: t.token, p_class_id: gems })), "Changing a class password logs its teacher out");
await rpc("admin_delete_class", { p_token: a.token, p_id: rb.id });
ok((await rpc("list_classes")).length === 10, "Admin deletes class");

for (let i = 0; i < 10; i++) await rpc("login_class", { p_class_id: pearls, p_password: "nope" });
ok(/Too many/.test(await err("login_class", { p_class_id: pearls, p_password: "8PEARLS" })), "Locked after 10 wrong passwords");

const ex = await rpc("admin_export", { p_token: a.token });
ok(ex.students.length === 3 && ex.faces.length === 5 && !JSON.stringify(ex).includes("password"), "Admin export has data, no password hashes");
ok(/Only the school admin/.test(await err("admin_export", { p_token: (await rpc("login_class", { p_class_id: gems, p_password: "NEWPASS" })).token })), "Teacher cannot export");
await rpc("logout", { p_token: a.token });
ok(/SESSION_EXPIRED/.test(await err("whoami", { p_token: a.token })), "Logout ends the session");

const direct = await db.query("select count(*)::int as n from app.faces");
ok(direct.rows[0].n === 5, "Face table holds only numbers (no photos)");
process.exit(fails ? 1 : 0);
