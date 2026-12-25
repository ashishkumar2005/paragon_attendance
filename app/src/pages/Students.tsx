import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useApp, useGuard } from "../App";
import { api, type ClassData, type Student } from "../lib/api";
import { errMsg, parseRows } from "../lib/util";
import { Alert, Button, Field, Modal, Spinner, inputCls } from "../components/ui";
import FaceEnrol from "../components/FaceEnrol";

function nextRoll(list: Student[]) {
  let mx = 0; list.forEach((s) => { const n = parseInt(s.roll, 10); if (!isNaN(n) && n > mx) mx = n; });
  return String(mx + 1);
}

export default function Students() {
  const { session, classId, className } = useApp();
  const guard = useGuard();
  const [cls, setCls] = useState<ClassData | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<Student | "new" | null>(null);
  const [face, setFace] = useState<Student | null>(null);
  const [del, setDel] = useState<Student | null>(null);
  const [imp, setImp] = useState(false);

  const load = useCallback(() => guard(api.getClass(session.token, classId)).then(setCls).catch((e) => setErr(errMsg(e))), [session.token, classId, guard]);
  useEffect(() => { load(); }, [load]);

  if (!cls) return err ? <Alert>{err}</Alert> : <Spinner />;
  const list = cls.students.filter((s) => !q || s.name.toLowerCase().includes(q.toLowerCase()) || s.roll === q.trim());
  const withFace = cls.students.filter((s) => s.faces.length).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-navy">Students & faces · {className}</h1>
          <p className="text-sm text-teal">{cls.students.length} students · {withFace} with face enrolled</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setImp(true)}>Import list</Button>
          <Button onClick={() => setEdit("new")}>+ Add student</Button>
        </div>
      </div>
      <Alert>{err}</Alert>
      {cls.students.length > 0 && (
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or roll number" className={inputCls + " max-w-sm"} aria-label="Search" />
      )}

      {!cls.students.length ? (
        <div className="rounded-2xl border border-dashed border-sky-300 bg-white p-10 text-center text-teal">
          No students yet. Use <b>+ Add student</b>, or <b>Import list</b> to paste the whole class from Excel.
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-sky-200 bg-white">
          <div className="grid grid-cols-[56px_1fr_auto] gap-3 bg-sky-200 px-4 py-2.5 text-sm font-semibold text-navy md:grid-cols-[56px_1fr_150px_auto]">
            <div>Roll</div><div>Name</div><div className="hidden md:block">Face</div><div />
          </div>
          {list.map((s) => (
            <div key={s.id} className="grid grid-cols-[56px_1fr_auto] items-center gap-3 border-t border-sky-100 px-4 py-2.5 md:grid-cols-[56px_1fr_150px_auto]">
              <div className="font-semibold">{s.roll}</div>
              <div className="min-w-0 truncate font-medium">{s.name}</div>
              <div className="col-span-3 -mt-1 md:col-span-1 md:mt-0">
                <button onClick={() => setFace(s)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium ${s.faces.length ? "border-ok bg-green-50 text-green-800" : "border-sky-300 text-teal hover:bg-sky-50"}`}>
                  {s.faces.length ? `Face ✓ (${s.faces.length})` : "Enrol face"}
                </button>
              </div>
              <div className="col-start-3 row-start-1 flex gap-1 md:col-start-auto md:row-start-auto">
                <Button variant="ghost" size="sm" onClick={() => setEdit(s)}>Edit</Button>
                <Button variant="ghost" size="sm" className="!text-bad" onClick={() => setDel(s)}>Remove</Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <StudentForm value={edit} students={cls.students} onClose={() => setEdit(null)} onSaved={load} />
      <FaceEnrol student={face} all={cls.students} onClose={() => setFace(null)} onChanged={load} />
      <ImportDialog open={imp} onClose={() => setImp(false)} onDone={load} />
      <Modal open={!!del} onClose={() => setDel(null)} title="Remove student?">
        {del && <RemoveBody s={del} onClose={() => setDel(null)} onDone={() => { setDel(null); load(); }} />}
      </Modal>
    </div>
  );
}

function RemoveBody({ s, onClose, onDone }: { s: Student; onClose: () => void; onDone: () => void }) {
  const { session } = useApp(); const guard = useGuard();
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  return (
    <div className="space-y-4 text-sm">
      <p>Remove <b>{s.roll}. {s.name}</b>? Their face data and all their attendance history will be deleted. This cannot be undone.</p>
      <Alert>{err}</Alert>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button variant="danger" busy={busy} onClick={async () => { setBusy(true); try { await guard(api.deleteStudent(session.token, s.id)); onDone(); } catch (e) { setErr(errMsg(e)); setBusy(false); } }}>Remove</Button>
      </div>
    </div>
  );
}

function StudentForm({ value, students, onClose, onSaved }: { value: Student | "new" | null; students: Student[]; onClose: () => void; onSaved: () => void }) {
  const { session, classId } = useApp(); const guard = useGuard();
  const s = value && value !== "new" ? value : null;
  const [roll, setRoll] = useState(""); const [name, setName] = useState("");
  const [err, setErr] = useState(""); const [done, setDone] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => { if (value) { setRoll(s ? s.roll : nextRoll(students)); setName(s ? s.name : ""); setErr(""); setDone(""); } /* eslint-disable-next-line */ }, [value]);

  async function submit(e: FormEvent, next: boolean) {
    e.preventDefault(); setErr(""); setBusy(true);
    try {
      await guard(api.saveStudent(session.token, classId, s?.id ?? null, roll, name));
      onSaved();
      if (next && !s) { setDone(`Added: ${roll.trim()}. ${name.trim()}`); setRoll(String((parseInt(roll, 10) || 0) + 1)); setName(""); document.getElementById("stu-name")?.focus(); }
      else onClose();
    } catch (e2) { setErr(errMsg(e2)); } finally { setBusy(false); }
  }

  return (
    <Modal open={!!value} onClose={onClose} title={s ? "Edit student" : "Add student"}>
      <form onSubmit={(e) => submit(e, !s)} className="space-y-4">
        <Field label="Roll number"><input value={roll} onChange={(e) => setRoll(e.target.value)} className={inputCls} /></Field>
        <Field label="Student name"><input id="stu-name" value={name} onChange={(e) => setName(e.target.value)} className={inputCls} autoFocus placeholder="e.g. Aarav Sharma" /></Field>
        <Alert>{err}</Alert>
        {done && <p className="text-sm text-green-700">{done}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Close</Button>
          {!s && <Button type="button" variant="secondary" busy={busy} onClick={(e) => submit(e as unknown as FormEvent, false)}>Save</Button>}
          <Button type="submit" busy={busy}>{s ? "Save" : "Save and add next"}</Button>
        </div>
      </form>
    </Modal>
  );
}

function ImportDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const { session, classId, className } = useApp(); const guard = useGuard();
  const [text, setText] = useState(""); const [err, setErr] = useState(""); const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setText(""); setErr(""); setMsg(""); } }, [open]);
  const rows = parseRows(text);

  async function go() {
    setBusy(true); setErr("");
    try { const n = await guard(api.importStudents(session.token, classId, rows)); setMsg(`${n} students added or updated in ${className}.`); setText(""); onDone(); }
    catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  }

  return (
    <Modal open={open} onClose={onClose} title={`Import students into ${className}`} wide>
      <div className="space-y-4 text-sm">
        <p className="text-teal">In Excel, select the two columns <b>Roll number</b> and <b>Name</b>, copy, and paste below. A CSV file with lines like <code>12,Aarav Sharma</code> also works. A student whose roll number already exists gets the new name.</p>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={9} className={inputCls + " font-mono text-sm"} placeholder={"1\tAaradhya\n2\tAbhijot\n3\tAgampreet"} />
        <label className="inline-flex cursor-pointer items-center rounded-full border border-sky-300 px-4 py-2 font-medium text-navy hover:bg-sky-50">
          Choose CSV file<input type="file" accept=".csv,.txt,text/csv" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()); e.target.value = ""; }} />
        </label>
        {text && <p className="text-navy">{rows.length} students found{rows.length ? `: ${rows.slice(0, 3).map((r) => `${r.roll}. ${r.name}`).join(", ")}${rows.length > 3 ? "…" : ""}` : ". Each line needs a roll number and a name."}</p>}
        <Alert>{err}</Alert><Alert kind="ok">{msg}</Alert>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Close</Button>
          <Button disabled={!rows.length} busy={busy} onClick={go}>Import {rows.length || ""} students</Button>
        </div>
      </div>
    </Modal>
  );
}
