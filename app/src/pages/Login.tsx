import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { api, MODE, type ClassItem, type Session } from "../lib/api";
import { SCHOOL, errMsg } from "../lib/util";
import { Alert, Button } from "../components/ui";

const ADMIN = "admin";
const PHOTO = import.meta.env.BASE_URL + "school.jpg";

const Icon = {
  users: <path d="M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 17.5V19M10 10.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM20 19v-1.5a3.5 3.5 0 0 0-2.5-3.35M15.5 3.65a3.5 3.5 0 0 1 0 6.7" />,
  lock: <><rect x="4.5" y="10.5" width="15" height="10" rx="2.5" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></>,
  camera: <><path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.6l1.4-2h5l1.4 2h1.6A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5Z" /><circle cx="12" cy="12.5" r="3.5" /></>,
  doc: <><path d="M14 3.5H7.5A2.5 2.5 0 0 0 5 6v12a2.5 2.5 0 0 0 2.5 2.5h9A2.5 2.5 0 0 0 19 18V8.5Z" /><path d="M14 3.5v5h5M8.5 13h7M8.5 16.5h5" /></>,
  shield: <><path d="M12 3.5 5 6v5.5c0 4.2 2.9 7.8 7 9 4.1-1.2 7-4.8 7-9V6Z" /><path d="m9 12 2.2 2.2L15.5 10" /></>,
  arrow: <path d="M5 12h14m-5-5 5 5-5 5" />,
};
function Svg({ children, className = "size-5" }: { children: ReactNode; className?: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">{children}</svg>;
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

const fieldBox = "flex items-center gap-3 rounded-2xl border border-sky-300 bg-sky-50/60 px-4 transition focus-within:border-teal focus-within:bg-white focus-within:ring-4 focus-within:ring-sky-200/70";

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

  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-navy p-4 md:p-8">
      {/* page background: the school photo, blurred and tinted */}
      <img src={PHOTO} alt="" aria-hidden="true" className="pointer-events-none absolute inset-0 size-full scale-110 object-cover blur-md" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-navy/85 via-navy/70 to-[#1e2c3b]/90" />

      <div className="relative grid w-full max-w-5xl overflow-hidden rounded-[2rem] bg-white shadow-[0_30px_80px_-20px_rgba(0,0,0,0.7)] ring-1 ring-white/15 md:grid-cols-[1.1fr_1fr]">
        {/* brand panel: the school building, sharp, with name and logo over a dark fade */}
        <section className="relative flex min-h-[300px] flex-col items-center justify-end gap-4 overflow-hidden px-8 pb-8 pt-36 text-center text-white md:min-h-[580px] md:items-start md:px-10 md:pb-10 md:text-left">
          <img src={PHOTO} alt="Paragon Senior Secondary School - 71 building" className="absolute inset-0 size-full object-cover object-[48%_30%] motion-safe:animate-[bgzoom_30s_ease-in-out_infinite_alternate]" />
          <div className="absolute inset-0 bg-gradient-to-b from-navy/5 via-navy/45 to-navy/95" />
          <div className="relative flex flex-col items-center gap-4 md:flex-row md:items-center">
            <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-full bg-white shadow-xl ring-4 ring-white/25 md:size-[88px]">
              <img src={SCHOOL.logo} alt="Paragon Sr. Sec. School logo" className="size-[70%] object-contain" />
            </div>
            <div>
              <h1 className="text-2xl font-bold leading-tight drop-shadow md:text-[1.75rem]">{SCHOOL.name}</h1>
              <p className="mt-1.5 text-xs font-medium uppercase tracking-[0.18em] text-sky-200 md:text-[13px] md:tracking-[0.22em]">S.A.S. Nagar · Light and Truth</p>
            </div>
          </div>
          <ul className="relative mt-2 hidden w-full gap-2 text-sm text-sky-50 md:grid">
            {[[Icon.camera, "Attendance by face, in seconds"], [Icon.doc, "Daily and monthly PDF reports"], [Icon.shield, "Private: photos never leave the device"]].map(([ic, t], i) => (
              <li key={i} className="flex items-center gap-3 rounded-xl bg-white/10 px-3 py-2 backdrop-blur-sm">
                <Svg className="size-[18px] shrink-0">{ic}</Svg>{t}
              </li>
            ))}
          </ul>
        </section>

        {/* form panel */}
        <form onSubmit={submit} className="flex flex-col justify-center gap-5 bg-white px-6 py-8 sm:px-10 md:px-12 md:py-14">
          <div>
            <p className="text-sm font-medium text-teal">{greeting()} 👋</p>
            <h2 className="mt-1 text-[1.7rem] font-bold leading-tight text-navy">Attendance login</h2>
            <p className="mt-1 text-sm text-slate-500">{today}</p>
          </div>

          {notice && <Alert kind="info">{notice}</Alert>}

          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-navy">Class</span>
            <div className={fieldBox}>
              <Svg className="size-5 shrink-0 text-teal">{Icon.users}</Svg>
              <select value={who} onChange={(e) => { setWho(e.target.value); setErr(""); }} disabled={!classes} autoFocus
                className="w-full cursor-pointer appearance-none bg-transparent py-3.5 text-[15px] font-medium text-navy outline-none disabled:cursor-wait">
                <option value="">{classes ? "Choose your class" : "Loading classes…"}</option>
                {classes?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                {classes && <option value={ADMIN}>School admin (office)</option>}
              </select>
              <svg viewBox="0 0 20 20" fill="currentColor" className="size-5 shrink-0 text-teal" aria-hidden="true"><path d="M5.5 7.5 10 12l4.5-4.5" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </div>
          </label>

          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-navy">Password</span>
            <div className={fieldBox}>
              <Svg className="size-5 shrink-0 text-teal">{Icon.lock}</Svg>
              <input type={show ? "text" : "password"} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password"
                placeholder={who && who !== ADMIN ? "Class password" : "Password"}
                className="w-full bg-transparent py-3.5 text-[15px] text-navy outline-none placeholder:text-slate-400" />
              <button type="button" onClick={() => setShow(!show)} className="shrink-0 rounded-lg px-2 py-1 text-sm font-semibold text-teal hover:bg-sky-100">{show ? "Hide" : "Show"}</button>
            </div>
          </label>

          <Alert>{err}</Alert>
          {classes && classes.length === 0 && err && <Button type="button" variant="secondary" onClick={load} className="w-full">Try again</Button>}

          <Button type="submit" size="lg" busy={busy}
            className="group w-full !rounded-2xl !border-0 bg-gradient-to-r from-navy to-teal !py-3.5 text-base shadow-lg shadow-navy/25 hover:brightness-110">
            Log in <Svg className="size-5 transition group-hover:translate-x-1">{Icon.arrow}</Svg>
          </Button>

          <p className="text-center text-xs text-slate-500">
            {MODE === "local" ? "Demo mode · class password is the class name in capitals, e.g. 8th Gems → 8GEMS" : "Forgot the password? Ask the school office."}
          </p>
        </form>
      </div>
    </div>
  );
}
