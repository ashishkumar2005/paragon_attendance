import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useApp, useGuard } from "../App";
import { api, type Overview } from "../lib/api";
import { errMsg, fmtTime } from "../lib/util";
import { Alert, Button, Field, Modal, Spinner, Stat, inputCls } from "../components/ui";

export default function Admin({ onOpenClass, onClassesChanged }: { onOpenClass: (id: number) => void; onClassesChanged: () => Promise<unknown> }) {
  const { session } = useApp();
  const guard = useGuard();
  const [list, setList] = useState<Overview[] | null>(null);
  const [err, setErr] = useState("");
  const [edit, setEdit] = useState<Overview | "new" | null>(null);
  const [del, setDel] = useState<Overview | null>(null);
  const [pw, setPw] = useState(false);

  const load = useCallback(() => guard(api.adminOverview(session.token)).then(setList).catch((e) => setErr(errMsg(e))), [session.token, guard]);
  useEffect(() => { load(); }, [load]);
  const changed = () => { load(); onClassesChanged().catch(() => {}); };
  async function backup() {
    try {
      const data = await guard(api.adminExport(session.token));
      const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
      const a = document.createElement("a"); a.href = url; a.download = `Paragon attendance backup ${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (e) { setErr(errMsg(e)); }
  }

  if (!list) return err ? <Alert>{err}</Alert> : <Spinner />;
  const saved = list.filter((c) => c.saved_at).length;
  const P = list.reduce((a, c) => a + c.present, 0), A = list.reduce((a, c) => a + c.absent, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-xl font-semibold text-navy">School overview · today</h1><p className="text-sm text-teal">All classes, their teachers' logins and today's attendance.</p></div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={backup}>Download full backup</Button>
          <Button variant="secondary" onClick={() => setPw(true)}>Change admin password</Button>
          <Button onClick={() => setEdit("new")}>+ Add class</Button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Classes saved today" value={`${saved} / ${list.length}`} />
        <Stat label="Present today" value={P} tone="ok" />
        <Stat label="Absent today" value={A} tone="bad" />
        <Stat label="Students" value={list.reduce((a, c) => a + c.students, 0)} tone="mute" />
      </div>
      <Alert>{err}</Alert>
      <div className="overflow-x-auto rounded-2xl border border-sky-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-sky-200 text-left text-navy">
            <tr><th className="px-4 py-2.5">Class</th><th className="px-4 py-2.5">Students</th><th className="px-4 py-2.5">Faces enrolled</th><th className="px-4 py-2.5">Today</th><th className="px-4 py-2.5" /></tr>
          </thead>
          <tbody>
            {list.map((c) => (
              <tr key={c.id} className="border-t border-sky-100">
                <td className="px-4 py-2.5 font-semibold">{c.name}</td>
                <td className="px-4 py-2.5">{c.students}</td>
                <td className="px-4 py-2.5">{c.with_face} / {c.students}</td>
                <td className="px-4 py-2.5">{c.saved_at
                  ? <span className="text-green-700">✓ Saved {fmtTime(c.saved_at)} · <b className="text-ok">{c.present} P</b> · <b className="text-bad">{c.absent} A</b></span>
                  : <span className="text-amber-700">Not taken yet</span>}</td>
                <td className="px-4 py-2.5">
                  <div className="flex justify-end gap-1">
                    <Button size="sm" onClick={() => onOpenClass(c.id)}>Open</Button>
                    <Button size="sm" variant="ghost" onClick={() => setEdit(c)}>Edit</Button>
                    <Button size="sm" variant="ghost" className="!text-bad" onClick={() => setDel(c)}>Delete</Button>
                  </div>
                </td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={5} className="px-4 py-8 text-center text-teal">No classes yet. Add one.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">Teachers log in by choosing their class and typing the class password. You can change a password with Edit; that teacher is logged out everywhere. Download a full backup every week and keep it safe: it contains students' names, attendance and face data.</p>

      <ClassForm value={edit} onClose={() => setEdit(null)} onSaved={changed} />
      <DeleteClass c={del} onClose={() => setDel(null)} onDone={() => { setDel(null); changed(); }} />
      <AdminPassword open={pw} onClose={() => setPw(false)} />
    </div>
  );
}

function ClassForm({ value, onClose, onSaved }: { value: Overview | "new" | null; onClose: () => void; onSaved: () => void }) {
  const { session } = useApp(); const guard = useGuard();
  const c = value && value !== "new" ? value : null;
  const [name, setName] = useState(""); const [pw, setPw] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => { if (value) { setName(c?.name ?? ""); setPw(""); setErr(""); } /* eslint-disable-next-line */ }, [value]);
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    try { await guard(api.adminSaveClass(session.token, c?.id ?? null, name, pw)); onSaved(); onClose(); }
    catch (e2) { setErr(errMsg(e2)); } finally { setBusy(false); }
  }
  return (
    <Modal open={!!value} onClose={onClose} title={c ? `Edit ${c.name}` : "Add class"}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Class name"><input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} placeholder="e.g. 8th Rubies" autoFocus /></Field>
        <Field label={c ? "New password (leave empty to keep the current one)" : "Class password"} hint="Not case sensitive. Suggestion: class name in capitals, e.g. 8RUBIES.">
          <input value={pw} onChange={(e) => setPw(e.target.value.toUpperCase())} className={inputCls} autoComplete="off" />
        </Field>
        <Alert>{err}</Alert>
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" busy={busy}>Save</Button></div>
      </form>
    </Modal>
  );
}

function DeleteClass({ c, onClose, onDone }: { c: Overview | null; onClose: () => void; onDone: () => void }) {
  const { session } = useApp(); const guard = useGuard();
  const [typed, setTyped] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => { setTyped(""); setErr(""); }, [c]);
  return (
    <Modal open={!!c} onClose={onClose} title={`Delete ${c?.name ?? ""}?`}>
      {c && (
        <div className="space-y-4 text-sm">
          <Alert>This deletes the class with its {c.students} students, their face data and all attendance records. This cannot be undone.</Alert>
          <Field label={`Type ${c.name} to confirm`}><input value={typed} onChange={(e) => setTyped(e.target.value)} className={inputCls} /></Field>
          <Alert>{err}</Alert>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button variant="danger" disabled={typed.trim() !== c.name} busy={busy}
              onClick={async () => { setBusy(true); try { await guard(api.adminDeleteClass(session.token, c.id)); onDone(); } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); } }}>Delete class</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function AdminPassword({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { session } = useApp(); const guard = useGuard();
  const [a, setA] = useState(""); const [b, setB] = useState(""); const [c, setC] = useState("");
  const [err, setErr] = useState(""); const [ok, setOk] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setA(""); setB(""); setC(""); setErr(""); setOk(""); } }, [open]);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr("");
    if (b !== c) return setErr("The two new passwords are not the same.");
    setBusy(true);
    try { await guard(api.adminChangePassword(session.token, a, b)); setOk("Admin password changed."); setA(""); setB(""); setC(""); }
    catch (e2) { setErr(errMsg(e2)); } finally { setBusy(false); }
  }
  return (
    <Modal open={open} onClose={onClose} title="Change admin password">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Current password"><input type="password" value={a} onChange={(e) => setA(e.target.value)} className={inputCls} autoComplete="current-password" /></Field>
        <Field label="New password" hint="At least 8 characters."><input type="password" value={b} onChange={(e) => setB(e.target.value)} className={inputCls} autoComplete="new-password" /></Field>
        <Field label="New password again"><input type="password" value={c} onChange={(e) => setC(e.target.value)} className={inputCls} autoComplete="new-password" /></Field>
        <Alert>{err}</Alert><Alert kind="ok">{ok}</Alert>
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Close</Button><Button type="submit" busy={busy}>Change password</Button></div>
      </form>
    </Modal>
  );
}
