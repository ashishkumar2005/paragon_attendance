import { useEffect, useRef, useState, type MutableRefObject } from "react";
import type { Mark, Student } from "../lib/api";
import { beep, detectFaces, listCameras, matchFaces, openCamera, stopStream } from "../lib/face";
import { fmtTime } from "../lib/util";
import { Alert, Button } from "./ui";

type Props = {
  students: Student[];
  marksRef: MutableRefObject<Record<string, Mark>>;
  present: number;
  onSeen: (studentId: number) => void;
  onStop: () => void;
};

/** Live camera: every student recognised in 2 frames in a row is marked Present. */
export default function LiveCamera({ students, marksRef, present, onSeen, onStop }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [cams, setCams] = useState<MediaDeviceInfo[]>([]);
  const [camId, setCamId] = useState<string | undefined>(() => localStorage.getItem("paragon-camera") || undefined);
  const [msg, setMsg] = useState("Starting the camera…");
  const [err, setErr] = useState("");
  const [ratio, setRatio] = useState(4 / 3);
  const [flash, setFlash] = useState<{ text: string; kind: "new" | "old" } | null>(null);
  const [recent, setRecent] = useState<{ id: number; name: string; at: string }[]>([]);
  const enrolled = students.filter((s) => s.faces.length);
  const onSeenRef = useRef(onSeen); onSeenRef.current = onSeen;

  useEffect(() => {
    let alive = true, stream: MediaStream | null = null, timer = 0, flashTimer = 0, size = 320;
    const hits = new Map<number, number>();
    const byId = new Map(students.map((s) => [s.id, s]));
    const show = (text: string, kind: "new" | "old") => {
      setFlash({ text, kind }); clearTimeout(flashTimer); flashTimer = window.setTimeout(() => setFlash(null), 1800);
    };

    async function tick() {
      if (!alive) return;
      const v = video.current, c = canvas.current;
      try {
        if (v && c && v.readyState >= 2 && v.videoWidth) {
          const found = await detectFaces(v, size, 0.5);
          if (!alive) return;
          // near faces are found at 320, faces further away at 416: alternate while nobody is seen
          size = found.length ? size : size === 320 ? 416 : 320;
          const match = matchFaces(found, enrolled, 0.45);
          c.width = v.videoWidth; c.height = v.videoHeight;
          const g = c.getContext("2d")!;
          g.lineWidth = Math.max(3, c.width / 250); g.font = `bold ${Math.max(18, Math.round(c.width / 36))}px sans-serif`;
          found.forEach((f, i) => {
            const s = byId.get(match.get(i) ?? -1);
            g.strokeStyle = g.fillStyle = s ? "#2e9e5b" : "#e08a2e";
            g.strokeRect(f.box.x, f.box.y, f.box.width, f.box.height);
            g.fillText(s ? s.name : "Not recognised", f.box.x, Math.max(24, f.box.y - 8));
          });
          const now = new Set(match.values());
          for (const k of [...hits.keys()]) if (!now.has(k)) hits.delete(k);
          for (const id of now) {
            const n = (hits.get(id) ?? 0) + 1; hits.set(id, n);
            if (n !== 2) continue;
            const s = byId.get(id)!;
            if (marksRef.current[id]?.status === "P") { show(`${s.name} is already marked Present`, "old"); continue; }
            onSeenRef.current(id); beep(); show(`${s.roll}. ${s.name}  —  Present`, "new");
            setRecent((r) => [{ id, name: `${s.roll}. ${s.name}`, at: new Date().toISOString() }, ...r.filter((x) => x.id !== id)]);
          }
        }
      } catch (e) { if (alive) setErr(e instanceof Error ? e.message : String(e)); }
      if (alive) timer = window.setTimeout(tick, 200);
    }

    (async () => {
      try {
        setErr(""); setMsg("Starting the camera…");
        const st = await openCamera(camId);
        if (!alive) { stopStream(st); return; }
        stream = st;
        const v = video.current!; v.srcObject = st; await v.play();
        if (v.videoWidth) setRatio(v.videoWidth / v.videoHeight);
        listCameras().then((l) => alive && setCams(l));
        setMsg("Loading face recognition (a few seconds the first time)…");
        await detectFaces(v, 160, 0.9).catch(() => []);
        if (!alive) return;
        setMsg("Camera is on. Students come in front of the camera one at a time.");
        tick();
      } catch (e) { if (alive) { setErr(e instanceof Error ? e.message : String(e)); setMsg(""); } }
    })();

    return () => { alive = false; clearTimeout(timer); clearTimeout(flashTimer); stopStream(stream); if (video.current) video.current.srcObject = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camId]);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div>
        <div className="relative mx-auto overflow-hidden rounded-2xl bg-black" style={{ aspectRatio: String(ratio), width: `min(100%, calc(68vh * ${ratio.toFixed(4)}))` }}>
          <video ref={video} playsInline muted className="absolute inset-0 size-full object-cover" />
          <canvas ref={canvas} className="pointer-events-none absolute inset-0 size-full" />
          {flash && (
            <div className={`absolute inset-x-4 top-4 rounded-xl px-4 py-3 text-center text-lg font-semibold text-white shadow-lg ${flash.kind === "new" ? "bg-ok" : "bg-navy/90"}`}>
              {flash.kind === "new" ? "✓ " : ""}{flash.text}
            </div>
          )}
          <div className="absolute bottom-3 left-3 rounded-full bg-black/60 px-3 py-1 text-sm font-medium text-white">
            Present: {present} / {students.length}
          </div>
        </div>
        <p className="mt-2 text-sm text-teal" role="status">{msg}</p>
        {err && <div className="mt-2"><Alert>{err}</Alert></div>}
        {!enrolled.length && <div className="mt-2"><Alert>No student in this class has a face enrolled. Add faces in Students &amp; faces first, or mark attendance by hand.</Alert></div>}
      </div>
      <div className="flex flex-col gap-3">
        <Button variant="danger" size="lg" onClick={onStop} className="w-full">Stop camera</Button>
        {cams.length > 1 && (
          <select aria-label="Camera" value={camId ?? ""} onChange={(e) => { const id = e.target.value || undefined; setCamId(id); if (id) localStorage.setItem("paragon-camera", id); else localStorage.removeItem("paragon-camera"); }}
            className="rounded-xl border border-sky-300 bg-white px-3 py-2 text-sm">
            <option value="">Default camera</option>
            {cams.map((c, i) => <option key={c.deviceId} value={c.deviceId}>{c.label || `Camera ${i + 1}`}</option>)}
          </select>
        )}
        <div className="rounded-2xl border border-sky-200 bg-white p-4">
          <div className="mb-2 text-sm font-semibold text-navy">Marked by camera ({recent.length})</div>
          {recent.length ? (
            <ul className="max-h-80 space-y-1 overflow-y-auto text-sm">
              {recent.map((r) => (
                <li key={r.id} className="flex justify-between gap-2 rounded-lg bg-green-50 px-2 py-1 text-green-800">
                  <span className="truncate">✓ {r.name}</span><span className="shrink-0 text-xs">{fmtTime(r.at)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-slate-500">Recognised students appear here.</p>}
        </div>
        <p className="text-xs text-slate-500">Nothing is recorded. The video stays on this device; only the attendance is saved.</p>
      </div>
    </div>
  );
}
