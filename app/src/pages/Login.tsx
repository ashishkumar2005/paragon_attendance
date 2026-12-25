import { useEffect, useState, type FormEvent } from "react";
import { api, MODE, type ClassItem, type Session } from "../lib/api";
import { SCHOOL, errMsg } from "../lib/util";
import { Alert, Button, Field, inputCls } from "../components/ui";

const ADMIN = "admin";

export default function Login({ onLogin, notice }: { onLogin: (s: Session) => void; notice: string }) {
  const [classes, setClasses] = useState<ClassItem[] | null>(null);
  const [who, setWho] = useState("");
  const [pw, setPw] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const load = () => {
    setErr(""); setClasses(null);
    api.listClasses()
      .then((c) => { setClasses(c); const last = localStorage.getItem("paragon-last-class"); setWho(last && (last === ADMIN || c.some((k) => String(k.id) === last)) ? last : ""); })
      .catch((e) => { setClasses([]); setErr(errMsg(e)); });
  };
  useEffect(load, []);

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr("");
    if (!who) return setErr("Choose your class.");
    if (!pw.trim()) return setErr("Enter the password.");
    setBusy(true);
    try {
      const s = who === ADMIN ? await api.loginAdmin(pw) : await api.loginClass(+who, pw);
      localStorage.setItem("paragon-last-class", who);
      onLogin(s);
    } catch (e2) { setErr(errMsg(e2)); setPw(""); }
    finally { setBusy(false); }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-navy p-4">
      <div className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="flex flex-col items-center gap-3 bg-beige px-6 pb-6 pt-8 text-center">
          <img src={SCHOOL.logo} alt="Paragon Sr. Sec. School logo" className="size-32 object-contain drop-shadow" />
          <div>
            <h1 className="text-xl font-semibold text-navy">{SCHOOL.name}</h1>
            <p className="text-sm text-teal">S.A.S. Nagar · Attendance</p>
          </div>
        </div>
        <form onSubmit={submit} className="space-y-4 px-6 py-6">
          {notice && <Alert kind="info">{notice}</Alert>}
          <Field label="Class">
            <select value={who} onChange={(e) => { setWho(e.target.value); setErr(""); }} className={inputCls} disabled={!classes} autoFocus>
              <option value="">{classes ? "Choose your class" : "Loading classes…"}</option>
              {classes?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              {classes && <option value={ADMIN}>School admin (office)</option>}
            </select>
          </Field>
          <Field label="Password">
            <div className="relative">
              <input type={show ? "text" : "password"} value={pw} onChange={(e) => setPw(e.target.value)} className={inputCls + " pr-16"}
                autoComplete="current-password" placeholder={who && who !== ADMIN ? "Class password" : "Password"} />
              <button type="button" onClick={() => setShow(!show)} className="absolute inset-y-0 right-3 text-sm font-medium text-teal">{show ? "Hide" : "Show"}</button>
            </div>
          </Field>
          <Alert>{err}</Alert>
          {classes && classes.length === 0 && err && <Button type="button" variant="secondary" onClick={load} className="w-full">Try again</Button>}
          <Button type="submit" size="lg" busy={busy} className="w-full">Log in</Button>
          {MODE === "local" && <p className="text-center text-xs text-slate-500">Demo mode · class password is the class name in capitals, e.g. 8th Gems → 8GEMS</p>}
        </form>
      </div>
    </div>
  );
}
