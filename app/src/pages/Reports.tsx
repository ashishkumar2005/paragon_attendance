import { useCallback, useEffect, useState } from "react";
import { useApp, useGuard } from "../App";
import { api, type ClassData, type ReportDay } from "../lib/api";
import { rangePdf } from "../lib/pdf";
import { addDays, errMsg, fmtDate, monthStart } from "../lib/util";
import { Alert, Button, Field, Spinner, Stat, inputCls } from "../components/ui";

export default function Reports() {
  const { session, classId, className } = useApp();
  const guard = useGuard();
  const [cls, setCls] = useState<ClassData | null>(null);
  const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const [days, setDays] = useState<ReportDay[] | null>(null);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);

  useEffect(() => {
    guard(api.getClass(session.token, classId)).then((c) => { setCls(c); setFrom(monthStart(c.today)); setTo(c.today); }).catch((e) => setErr(errMsg(e)));
  }, [session.token, classId, guard]);

  const load = useCallback(() => {
    if (!from || !to) return;
    if (from > to) { setErr("The start date is after the end date."); return; }
    setErr(""); setDays(null);
    guard(api.getReport(session.token, classId, from, to)).then(setDays).catch((e) => setErr(errMsg(e)));
  }, [from, to, session.token, classId, guard]);
  useEffect(() => { load(); }, [load]);

  if (!cls) return err ? <Alert>{err}</Alert> : <Spinner />;
  const today = cls.today, lastMonthEnd = addDays(monthStart(today), -1);
  const rows = cls.students.map((s) => {
    let P = 0, A = 0;
    (days ?? []).forEach((d) => { const m = d.marks[s.id]; if (m === "P") P++; else if (m === "A") A++; });
    return { s, P, A, pc: P + A ? Math.round((P * 100) / (P + A)) : null };
  });
  const rated = rows.filter((r) => r.pc != null);
  const avg = rated.length ? Math.round(rated.reduce((a, r) => a + r.pc!, 0) / rated.length) : 0;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-navy">Reports · {className}</h1>
        <p className="text-sm text-teal">Attendance totals for any period, and the PDF register.</p>
      </div>
      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-sky-200 bg-white p-4">
        <Field label="From"><input type="date" value={from} max={today} onChange={(e) => setFrom(e.target.value)} className={inputCls} /></Field>
        <Field label="To"><input type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} className={inputCls} /></Field>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => { setFrom(monthStart(today)); setTo(today); }}>This month</Button>
          <Button variant="secondary" size="sm" onClick={() => { setFrom(monthStart(lastMonthEnd)); setTo(lastMonthEnd); }}>Last month</Button>
        </div>
        <div className="ml-auto">
          <Button variant="success" disabled={!days} busy={busy}
            onClick={async () => { setBusy(true); try { await rangePdf(className, cls.students, from, to, days ?? []); } catch (e) { setErr("Could not create the PDF. " + errMsg(e)); } finally { setBusy(false); } }}>
            Download PDF register
          </Button>
        </div>
      </div>
      <Alert>{err}</Alert>
      {!days ? (!err && <Spinner />) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Days recorded" value={days.length} />
            <Stat label="Students" value={cls.students.length} />
            <Stat label="Average attendance" value={`${avg}%`} tone="ok" />
            <Stat label="Below 75%" value={rated.filter((r) => r.pc! < 75).length} tone="bad" />
          </div>
          {!days.length ? <Alert kind="info">No attendance saved between {fmtDate(from)} and {fmtDate(to)}.</Alert> : (
            <div className="overflow-x-auto rounded-2xl border border-sky-200 bg-white">
              <table className="w-full text-sm">
                <thead className="bg-sky-200 text-left text-navy">
                  <tr><th className="px-4 py-2.5">Roll</th><th className="px-4 py-2.5">Name</th><th className="px-4 py-2.5 text-right">Present</th><th className="px-4 py-2.5 text-right">Absent</th><th className="px-4 py-2.5 text-right">Attendance</th></tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.s.id} className="border-t border-sky-100">
                      <td className="px-4 py-2 font-semibold">{r.s.roll}</td><td className="px-4 py-2">{r.s.name}</td>
                      <td className="px-4 py-2 text-right text-ok">{r.P}</td><td className="px-4 py-2 text-right text-bad">{r.A}</td>
                      <td className={`px-4 py-2 text-right font-semibold ${r.pc != null && r.pc < 75 ? "text-bad" : ""}`}>{r.pc == null ? "–" : `${r.pc}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
