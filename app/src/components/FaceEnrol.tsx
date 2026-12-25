import { useEffect, useRef, useState } from "react";
import { useApp, useGuard } from "../App";
import { api, type Student } from "../lib/api";
import { closestOther, detectAnySize, fileToCanvas, openCamera, round, stopStream, videoToCanvas } from "../lib/face";
import { errMsg } from "../lib/util";
import { Alert, Button, Modal } from "./ui";

type Props = { student: Student | null; all: Student[]; onClose: () => void; onChanged: () => void };

export default function FaceEnrol({ student, all, onClose, onChanged }: Props) {
  return (
    <Modal open={!!student} onClose={onClose} title={student ? `Face: ${student.roll}. ${student.name}` : ""} wide>
      {student && <Body key={student.id} student={student} all={all} onClose={onClose} onChanged={onChanged} />}
    </Modal>
  );
}

function Body({ student, all, onClose, onChanged }: Props & { student: Student }) {
  const { session } = useApp();
  const guard = useGuard();
  const [consent, setConsent] = useState(student.faces.length > 0);
  const [count, setCount] = useState(student.faces.length);
  const [cam, setCam] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [warn, setWarn] = useState<{ desc: number[]; text: string } | null>(null);
  const [confirmRm, setConfirmRm] = useState(false);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!cam) return;
    let alive = true, stream: MediaStream | null = null;
    openCamera().then(async (s) => {
      if (!alive) return stopStream(s);
      stream = s; const v = video.current!; v.srcObject = s; await v.play();
    }).catch((e) => { if (alive) { setErr(errMsg(e)); setCam(false); } });
    return () => { alive = false; stopStream(stream); };
  }, [cam]);

  async function store(desc: number[]) {
    const n = await guard(api.addFace(session.token, student.id, desc));
    setCount(n); setWarn(null); onChanged();
    setMsg(`Saved. ${n} of 5 face photos stored.${n < 3 ? " Add " + (3 - n) + " more from slightly different angles for better results." : ""}`);
  }

  async function use(canvas: HTMLCanvasElement) {
    setErr(""); setMsg("Checking the photo (a few seconds the first time)…"); setBusy(true); setWarn(null);
    try {
      const found = await detectAnySize(canvas);
      if (found.length !== 1) {
        setMsg("");
        return setErr(found.length ? `${found.length} faces found. Only ${student.name} should be in the photo.` : "No face found. Use a clear, front-facing photo in good light.");
      }
      const desc = round(found[0].descriptor), near = closestOther(desc, all, student.id);
      if (near && near.d < 0.4) {
        setMsg("");
        return setWarn({ desc, text: `This face looks very similar to ${near.s.roll}. ${near.s.name}, who is already enrolled. Check that you chose the right student.` });
      }
      await store(desc);
    } catch (e) { setMsg(""); setErr(errMsg(e)); }
    finally { setBusy(false); }
  }

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    for (const f of Array.from(files)) {
      try { await use(await fileToCanvas(f)); } catch (e) { setErr(errMsg(e)); }
    }
  }

  async function removeAll() {
    setBusy(true);
    try { await guard(api.deleteFaces(session.token, student.id)); setCount(0); setConfirmRm(false); onChanged(); setMsg("Face data removed."); }
    catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-4 text-sm">
      <p className="text-teal">The photo is not saved anywhere. Only a face fingerprint (128 numbers) is stored, so the camera can recognise this student.</p>
      <label className="flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 p-3 text-navy">
        <input type="checkbox" className="mt-0.5 size-4" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>Written parental consent for storing this student’s face data has been received.</span>
      </label>
      <div className="flex items-center justify-between rounded-xl border border-sky-200 px-3 py-2">
        <span className="text-navy">Face photos stored: <b>{count} / 5</b></span>
        {count > 0 && <Button variant="danger" size="sm" onClick={() => setConfirmRm(true)}>Remove face data</Button>}
      </div>
      {confirmRm && (
        <Alert kind="error">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>Remove all face data for {student.name}? This cannot be undone.</span>
            <span className="flex gap-2"><Button size="sm" variant="secondary" onClick={() => setConfirmRm(false)}>Keep</Button><Button size="sm" variant="danger" busy={busy} onClick={removeAll}>Remove</Button></span>
          </div>
        </Alert>
      )}

      {cam ? (
        <div className="space-y-2">
          <div className="relative overflow-hidden rounded-xl bg-black">
            <video ref={video} playsInline muted className="block w-full" />
            <Button className="absolute bottom-3 left-1/2 -translate-x-1/2" busy={busy} onClick={() => video.current?.videoWidth && use(videoToCanvas(video.current))}>Capture photo</Button>
          </div>
          <Button variant="secondary" size="sm" onClick={() => setCam(false)}>Close camera</Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button disabled={!consent || busy} onClick={() => { setErr(""); setCam(true); }}>📷 Use camera</Button>
          <label className={`inline-flex cursor-pointer items-center rounded-full border border-sky-300 bg-white px-4 py-2 font-medium text-navy hover:bg-sky-50 ${!consent || busy ? "pointer-events-none opacity-50" : ""}`}>
            Upload photo(s)
            <input type="file" accept="image/*" multiple hidden disabled={!consent || busy} onChange={(e) => { onFiles(e.target.files); e.target.value = ""; }} />
          </label>
        </div>
      )}
      {!consent && <p className="text-xs text-bad">Tick the consent box first.</p>}

      {warn && (
        <Alert kind="error">
          <p className="mb-2">{warn.text}</p>
          <div className="flex gap-2"><Button size="sm" variant="secondary" onClick={() => setWarn(null)}>Don't save</Button><Button size="sm" variant="danger" onClick={() => store(warn.desc).catch((e) => setErr(errMsg(e)))}>Save anyway (e.g. twins)</Button></div>
        </Alert>
      )}
      <Alert>{err}</Alert>
      {msg && <p className="text-teal" role="status">{msg}</p>}
      <div className="flex justify-end"><Button variant="secondary" onClick={onClose}>Done</Button></div>
    </div>
  );
}
