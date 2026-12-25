import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, MODE, SessionExpired, type ClassItem, type Session } from "./lib/api";
import { SCHOOL } from "./lib/util";
import { Spinner } from "./components/ui";
import Login from "./pages/Login";
import Attendance from "./pages/Attendance";
import Students from "./pages/Students";
import Reports from "./pages/Reports";
import Admin from "./pages/Admin";

const KEY = "paragon-session";

type Ctx = { session: Session; classId: number; className: string; expired: (msg?: string) => void };
const AppCtx = createContext<Ctx>(null!);
export const useApp = () => useContext(AppCtx);

/** Runs an API call; a session expiry sends the user back to the login screen. */
export function useGuard() {
  const { expired } = useApp();
  return useCallback(async <T,>(p: Promise<T>): Promise<T> => {
    try { return await p; } catch (e) { if (e instanceof SessionExpired) expired(e.message); throw e; }
  }, [expired]);
}

type Tab = "attendance" | "students" | "reports" | "admin";

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [checking, setChecking] = useState(true);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const saved = localStorage.getItem(KEY);
    if (!saved) { setChecking(false); return; }
    api.whoami(JSON.parse(saved).token)
      .then((s) => setSession(s))
      .catch((e) => { localStorage.removeItem(KEY); if (e instanceof SessionExpired) setNotice(e.message); })
      .finally(() => setChecking(false));
  }, []);

  const onLogin = (s: Session) => { localStorage.setItem(KEY, JSON.stringify({ token: s.token })); setNotice(""); setSession(s); };
  const logout = useCallback((msg?: string) => {
    const s = session; localStorage.removeItem(KEY); setSession(null); setNotice(msg ?? "");
    if (s && !msg) api.logout(s.token).catch(() => {});
  }, [session]);

  if (checking) return <Spinner label="Opening…" />;
  if (!session) return <Login onLogin={onLogin} notice={notice} />;
  return <Shell session={session} logout={logout} />;
}

function Shell({ session, logout }: { session: Session; logout: (msg?: string) => void }) {
  const admin = session.role === "admin";
  const [tab, setTab] = useState<Tab>(admin ? "admin" : "attendance");
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [classId, setClassId] = useState<number | null>(session.class_id);

  const loadClasses = useCallback(() => api.listClasses().then((c) => {
    setClasses(c);
    setClassId((cur) => (cur != null && c.some((k) => k.id === cur) ? cur : admin ? c[0]?.id ?? null : cur));
  }), [admin]);
  useEffect(() => { if (admin) loadClasses().catch(() => {}); }, [admin, loadClasses]);

  const className = admin ? classes.find((c) => c.id === classId)?.name ?? "" : session.class_name ?? "";
  const tabs: [Tab, string][] = [
    ...(admin ? [["admin", "School overview"]] as [Tab, string][] : []),
    ["attendance", "Attendance"], ["students", "Students & faces"], ["reports", "Reports"],
  ];
  const ctx: Ctx = { session, classId: classId ?? -1, className, expired: logout };

  return (
    <AppCtx.Provider value={ctx}>
      <div className="min-h-screen bg-navy pb-[env(safe-area-inset-bottom)] md:p-3">
        <div className="mx-auto flex min-h-[calc(100vh-1.5rem)] max-w-7xl flex-col overflow-hidden bg-beige md:rounded-3xl">
          <header className="flex flex-wrap items-center gap-3 border-b border-sky-200 bg-white px-4 py-3 md:px-6">
            <img src={SCHOOL.logo} alt="Paragon Sr. Sec. School logo" className="size-12 object-contain" />
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold leading-tight text-navy"><span className="sm:hidden">{SCHOOL.short}</span><span className="hidden sm:inline">{SCHOOL.name}</span></div>
              <div className="text-sm text-teal">{admin ? "School admin" : `Class teacher: ${className}`}</div>
            </div>
            {admin && tab !== "admin" && (
              <select aria-label="Class" value={classId ?? ""} onChange={(e) => setClassId(+e.target.value)}
                className="rounded-full border border-sky-300 bg-sky-50 px-3 py-2 text-sm font-medium text-navy">
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            )}
            <button onClick={() => logout()} className="rounded-full border border-sky-300 px-4 py-2 text-sm font-medium text-navy hover:bg-sky-50">Log out</button>
          </header>
          {MODE === "local" && (
            <div className="bg-amber-50 px-4 py-2 text-center text-sm text-amber-800">
              Demo mode: data is saved only in this browser. Connect Supabase to share data between devices (see DEPLOY.md).
            </div>
          )}
          <nav className="flex gap-1 overflow-x-auto border-b border-sky-200 bg-white px-3 md:px-5" role="tablist">
            {tabs.map(([k, label]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                className={`whitespace-nowrap border-b-[3px] px-4 py-3 text-[15px] font-medium transition ${tab === k ? "border-navy text-navy" : "border-transparent text-teal hover:text-navy"}`}>
                {label}
              </button>
            ))}
          </nav>
          <main className="flex-1 p-4 md:p-6">
            {tab === "admin" ? <Admin onOpenClass={(id) => { setClassId(id); setTab("attendance"); }} onClassesChanged={loadClasses} />
              : classId == null || classId < 0 ? <p className="text-teal">No class yet. Add one in School overview.</p>
              : tab === "attendance" ? <Attendance key={classId} />
              : tab === "students" ? <Students key={classId} />
              : <Reports key={classId} />}
          </main>
        </div>
      </div>
    </AppCtx.Provider>
  );
}
