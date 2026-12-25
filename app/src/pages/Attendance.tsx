import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp, useGuard } from "../App";
import { api, type ClassData, type Day, type Mark } from "../lib/api";
import { dailyPdf } from "../lib/pdf";
import { addDays, errMsg, fmtDate, fmtTime } from "../lib/util";
import { Alert, Button, Modal, Spinner, Stat } from "../components/ui";
import LiveCamera from "../components/LiveCamera";

type Filter = "all" | "none" | "P" | "A";

export default function Attendance() {
  const { session, classId, className } = useApp();
  const guard = useGuard();
  const [cls, setCls] = useState<ClassData | null>(null);
  const [date, setDate] = useState("");
  const [day, setDay] = useState<Day | null>(null);
  const [draft, setDraft] = useState<Record<string, Mark>>({});
  const [editing, setEditing] = useState(false);
  const [camera, setCamera] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [err, setErr] = useState("");
  const [okMsg, setOkMsg] = useState("");
  const draftRef = useRef(draft); draftRef.current = draft;
  const draftKey = `paragon-draft:${classId}:${date}`;

  useEffect(() => {
    guard(api.getClass(session.token, classId)).then((c) => { setCls(c); setDate(c.today); }).catch((e) => setErr(errMsg(e)));
  }, [session.token, classId, guard]);

  useEffect(() => {
    if (!date) return;
    setDay(null); setEditing(false); setCamera(false); setOkMsg(""); setErr("");
    guard(api.getDay(session.token, classId, date)).then((d) => {
      setDay(d);
      let saved: Record<string, Mark> | null = null;
      try { saved = JSON.parse(localStorage.getItem(`paragon-draft:${classId}:${date}`) || "null"); } catch { /* ignore */ }
      setDraft(!d.saved_at && saved ? saved : d.marks);
    }).catch((e) => setErr(errMsg(e)));
  }, [date, session.token, classId, guard]);

  const open = !!day && day.can_edit && (!day.saved_at || editing);

  useEffect(() => {
    if (open && !editing && Object.keys(draft).length) localStorage.setItem(draftKey, JSON.stringify(draft));
  }, [draft, open, editing, draftKey]);

  const setMark = (id: number, status: "P" | "A") => setDraft((d) => ({ ...d, [id]: { status, method: "manual", marked_at: new Date().toISOString() } }));
  const onSeen = useCallback((id: number) => setDraft((d) => (d[id]?.status === "P" ? d : { ...d, [id]: { status: "P", method: "face", marked_at: new Date().toISOString() } })), []);

  const students = cls?.students ?? [];
  const marks = open ? draft : day?.marks ?? {};
  const count = useMemo(() => {
    let P = 0, A = 0;
    students.forEach((s) => { const m = marks[s.id]?.status; if (m === "P") P++; else if (m === "A") A++; });
    return { P, A, none: students.length - P - A };
  }, [students, marks]);

  async function save() {
    if (!cls || !day) return;
    setSaving(true); setErr("");
    const now = new Date().toISOString();
    try {
      const res = await guard(api.saveDay(session.token, classId, day.day, students.map((s) => {
        const m = draft[s.id];
        return { student_id: s.id, status: m?.status ?? "A", method: m?.method ?? "manual", marked_at: m?.marked_at ?? now };
      })));
      localStorage.removeItem(draftKey);
      setDay(res); setDraft(res.marks); setEditing(false); setCamera(false); setConfirm(false);
      setOkMsg(`Attendance saved for ${fmtDate(res.day)}.`);
    } catch (e) { setErr(errMsg(e)); setConfirm(false); }
    finally { setSaving(false); }
  }

  async function pdf() {
    if (!cls || !day) return;
    try { await dailyPdf(className, students, day); } catch (e) { setErr("Could not create the PDF. " + errMsg(e)); }
  }

  if (!cls || !day) return err ? <Alert>{err}</Alert> : <Spinner />;
  const isToday = day.day === day.today;
  const shown = students.filter((s) => {
    const m = marks[s.id]?.status;
    return filter === "all" || (filter === "none" ? !m : m === filter);
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-navy">Attendance · {className}</h1>
          <p className="text-sm text-teal">{fmtDate(day.day, true)}{isToday ? " (today)" : ""}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))} disabled={camera}>‹</Button>
          <input type="date" aria-label="Date" value={date} max={day.today} disabled={camera}
            onChange={(e) => e.target.value && setDate(e.target.value > day.today ? day.today : e.target.value)}
            className="rounded-full border border-sky-300 bg-white px-3 py-1.5 text-sm" />
          <Button variant="secondary" size="sm" aria-label="Next day" onClick={() => setDate(addDays(date, 1))} disabled={camera || isToday}>›</Button>
          {!isToday && <Button variant="secondary" size="sm" onClick={() => setDate(day.today)} disabled={camera}>Today</Button>}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Students" value={students.length} />
        <Stat label="Present" value={count.P} tone="ok" />
        <Stat label="Absent" value={count.A} tone="bad" />
        <Stat label="Not marked" value={count.none} tone="mute" />
      </div>

      <Alert>{err}</Alert>
      <Alert kind="ok">{okMsg}</Alert>

      {!students.length ? (
        <div className="rounded-2xl border border-dashed border-sky-300 bg-white p-10 text-center text-teal">
          No students in {className} yet. Add them in <b>Students &amp; faces</b>.
        </div>
      ) : !open && !day.saved_at ? (
        <Alert kind="info">No attendance was saved for {fmtDate(day.day)}.{!day.can_edit && " Teachers can only take today's attendance."}</Alert>
      ) : (
        <>
          {day.saved_at && !editing && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ok bg-green-50 px-5 py-4 text-green-800">
              <b>✓ Attendance saved at {fmtTime(day.saved_at)}{day.saved_by === "admin" ? " by the admin" : ""}</b>
              <div className="flex flex-wrap gap-2">
                <Button variant="success" onClick={pdf}>Download PDF</Button>
                {day.can_edit && <Button variant="secondary" onClick={() => { setDraft(day.marks); setEditing(true); setOkMsg(""); }}>Edit attendance</Button>}
              </div>
            </div>
          )}

          {open && (camera ? (
            <LiveCamera students={students} marksRef={draftRef} present={count.P} onSeen={onSeen} onStop={() => setCamera(false)} />
          ) : (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-sky-200 bg-white px-5 py-6 text-center md:flex-row md:text-left">
              <div className="flex-1">
                <div className="text-lg font-semibold text-navy">{editing ? "Editing saved attendance" : "Take attendance with the camera"}</div>
                <p className="text-sm text-teal">Students come in front of the camera one by one and are marked Present automatically. You can change any row by hand.</p>
              </div>
              <Button size="lg" onClick={() => { setCamera(true); setOkMsg(""); }}>📷 Start camera</Button>
            </div>
          ))}

          <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
            {([["all", `All (${students.length})`], ["none", `Not marked (${count.none})`], ["P", `Present (${count.P})`], ["A", `Absent (${count.A})`]] as [Filter, string][]).map(([k, l]) => (
              <button key={k} onClick={() => setFilter(k)} aria-pressed={filter === k}
                className={`rounded-full border px-3 py-1 text-sm ${filter === k ? "border-navy bg-navy text-white" : "border-sky-300 bg-white text-navy"}`}>{l}</button>
            ))}
          </div>

          <div className="overflow-hidden rounded-2xl border border-sky-200 bg-white">
            <div className="grid grid-cols-[56px_1fr_auto] gap-3 bg-sky-200 px-4 py-2.5 text-sm font-semibold text-navy">
              <div>Roll</div><div>Student</div><div className="pr-1">Attendance</div>
            </div>
            {shown.map((s) => {
              const m = marks[s.id];
              return (
                <div key={s.id} className="grid grid-cols-[56px_1fr_auto] items-center gap-3 border-t border-sky-100 px-4 py-2.5">
                  <div className="font-semibold text-navy">{s.roll}</div>
                  <div className="min-w-0">
                    <div className="truncate font-medium">{s.name}</div>
                    {m?.method === "face" && m.status === "P" && <div className="text-xs text-green-700">Face camera · {fmtTime(m.marked_at)}</div>}
                    {!s.faces.length && <div className="text-xs text-slate-400">No face enrolled</div>}
                  </div>
                  <div className="flex gap-1.5">
                    {(["P", "A"] as const).map((v) => {
                      const on = m?.status === v;
                      const tone = v === "P" ? (on ? "bg-ok border-ok text-white" : "border-sky-300 text-ok") : on ? "bg-bad border-bad text-white" : "border-sky-300 text-bad";
                      return (
                        <button key={v} disabled={!open} onClick={() => setMark(s.id, v)} aria-pressed={on}
                          className={`min-w-11 rounded-full border px-3 py-1.5 text-sm font-semibold transition disabled:cursor-default ${tone} ${!open && !on ? "opacity-40" : ""}`}>
                          <span className="sm:hidden">{v}</span><span className="hidden sm:inline">{v === "P" ? "Present" : "Absent"}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            {!shown.length && <div className="border-t border-sky-100 px-4 py-6 text-center text-sm text-teal">No students in this list.</div>}
          </div>

          {open && (
            <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-200 bg-white px-5 py-4 shadow-lg">
              <span className="text-sm text-navy">
                {count.none ? <><b>{count.none}</b> not marked. They will be saved as <b className="text-bad">Absent</b>.</> : <>All {students.length} students are marked.</>}
              </span>
              <div className="flex flex-wrap gap-2">
                {editing && <Button variant="secondary" onClick={() => { setEditing(false); setDraft(day.marks); setCamera(false); }}>Cancel</Button>}
                {count.none > 0 && <Button variant="secondary" onClick={() => setDraft((d) => { const n = { ...d }; students.forEach((s) => { if (!n[s.id]) n[s.id] = { status: "P", method: "manual", marked_at: new Date().toISOString() }; }); return n; })}>Mark rest Present</Button>}
                <Button variant="success" size="lg" onClick={() => setConfirm(true)}>Save attendance</Button>
              </div>
            </div>
          )}
        </>
      )}

      <Modal open={confirm} onClose={() => setConfirm(false)} title={`Save attendance for ${fmtDate(day.day)}?`}>
        <div className="space-y-3 text-sm text-navy">
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Present" value={count.P} tone="ok" />
            <Stat label="Absent" value={count.A + count.none} tone="bad" />
          </div>
          {count.none > 0 && <p>{count.none} student(s) not marked will be saved as Absent.</p>}
          {camera && <p>The camera will be switched off.</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setConfirm(false)}>Go back</Button>
            <Button variant="success" busy={saving} onClick={save}>Save</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
