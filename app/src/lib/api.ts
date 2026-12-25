// All data goes through the database functions in supabase/schema.sql.
// Cloud mode: Supabase (when VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are set).
// Local demo mode: the same SQL runs inside this browser (PGlite), saved in IndexedDB.
import type { SupabaseClient } from "@supabase/supabase-js";

const URL_ = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();
export const MODE: "cloud" | "local" = URL_ && KEY ? "cloud" : "local";

export type Session = { token: string; role: "teacher" | "admin"; class_id: number | null; class_name: string | null };
export type ClassItem = { id: number; name: string };
export type Student = { id: number; roll: string; name: string; faces: number[][] };
export type ClassData = { id: number; name: string; today: string; students: Student[] };
export type Mark = { status: "P" | "A"; method: "face" | "manual"; marked_at: string };
export type Day = { day: string; today: string; saved_at: string | null; saved_by: string | null; can_edit: boolean; marks: Record<string, Mark> };
export type ReportDay = { day: string; saved_at: string; marks: Record<string, "P" | "A"> };
export type Overview = { id: number; name: string; students: number; with_face: number; saved_at: string | null; present: number; absent: number };

export class SessionExpired extends Error {}

type Args = Record<string, unknown>;
let supa: Promise<SupabaseClient> | null = null;
let local: Promise<(fn: string, a: Args) => Promise<unknown>> | null = null;

function cloud() {
  supa ??= import("@supabase/supabase-js").then((m) =>
    m.createClient(URL_!, KEY!, { auth: { persistSession: false, autoRefreshToken: false } }),
  );
  return supa;
}

function localDb() {
  local ??= (async () => {
    const [{ PGlite }, { pgcrypto }, schema] = await Promise.all([
      import("@electric-sql/pglite"),
      import("@electric-sql/pglite/contrib/pgcrypto"),
      import("../../supabase/schema.sql?raw"),
    ]);
    const db = await PGlite.create("idb://paragon-attendance", { extensions: { pgcrypto } });
    await db.exec(schema.default);
    return async (fn: string, a: Args) => {
      const keys = Object.keys(a);
      const q = `select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(", ")}) as r`;
      const vals = keys.map((k) => (a[k] !== null && typeof a[k] === "object" ? JSON.stringify(a[k]) : a[k]));
      const res = await db.query<{ r: unknown }>(q, vals);
      return res.rows[0]?.r ?? null;
    };
  })();
  local.catch(() => (local = null));
  return local;
}

function clean(msg: string) {
  return msg.replace(/^.*?ERROR:\s*/i, "").replace(/^SESSION_EXPIRED:\s*/, "");
}

async function rpc<T>(fn: string, a: Args = {}): Promise<T> {
  try {
    if (MODE === "cloud") {
      const { data, error } = await (await cloud()).rpc(fn, a);
      if (error) throw new Error(error.message);
      return data as T;
    }
    return (await (await localDb())(fn, a)) as T;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("SESSION_EXPIRED")) throw new SessionExpired(clean(msg));
    if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) throw new Error("Cannot reach the server. Check the internet connection and try again.");
    throw new Error(clean(msg));
  }
}

async function login(fn: string, a: Args) {
  const r = await rpc<Session & { error?: string }>(fn, a);
  if (r.error) throw new Error(r.error);
  return r as Session;
}

export const api = {
  listClasses: () => rpc<ClassItem[]>("list_classes"),
  loginClass: (classId: number, password: string) => login("login_class", { p_class_id: classId, p_password: password }),
  loginAdmin: (password: string) => login("login_admin", { p_password: password }),
  whoami: (t: string) => rpc<Session>("whoami", { p_token: t }),
  logout: (t: string) => rpc<null>("logout", { p_token: t }),
  getClass: (t: string, classId: number) => rpc<ClassData>("get_class", { p_token: t, p_class_id: classId }),
  getDay: (t: string, classId: number, day: string) => rpc<Day>("get_day", { p_token: t, p_class_id: classId, p_day: day }),
  saveDay: (t: string, classId: number, day: string, marks: { student_id: number; status: "P" | "A"; method: string; marked_at: string }[]) =>
    rpc<Day>("save_day", { p_token: t, p_class_id: classId, p_day: day, p_marks: marks }),
  getReport: (t: string, classId: number, from: string, to: string) =>
    rpc<ReportDay[]>("get_report", { p_token: t, p_class_id: classId, p_from: from, p_to: to }),
  saveStudent: (t: string, classId: number, id: number | null, roll: string, name: string) =>
    rpc<{ id: number }>("save_student", { p_token: t, p_class_id: classId, p_id: id, p_roll: roll, p_name: name }),
  deleteStudent: (t: string, id: number) => rpc<null>("delete_student", { p_token: t, p_student_id: id }),
  importStudents: (t: string, classId: number, rows: { roll: string; name: string }[]) =>
    rpc<number>("import_students", { p_token: t, p_class_id: classId, p_rows: rows }),
  addFace: (t: string, studentId: number, descriptor: number[]) =>
    rpc<number>("add_face", { p_token: t, p_student_id: studentId, p_descriptor: descriptor }),
  deleteFaces: (t: string, studentId: number) => rpc<null>("delete_faces", { p_token: t, p_student_id: studentId }),
  adminOverview: (t: string) => rpc<Overview[]>("admin_overview", { p_token: t }),
  adminSaveClass: (t: string, id: number | null, name: string, password: string) =>
    rpc<ClassItem>("admin_save_class", { p_token: t, p_id: id, p_name: name, p_password: password }),
  adminDeleteClass: (t: string, id: number) => rpc<null>("admin_delete_class", { p_token: t, p_id: id }),
  adminExport: (t: string) => rpc<Record<string, unknown>>("admin_export", { p_token: t }),
  adminChangePassword: (t: string, oldPw: string, newPw: string) =>
    rpc<null>("admin_change_password", { p_token: t, p_old: oldPw, p_new: newPw }),
};
