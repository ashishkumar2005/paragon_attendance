import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";

type Variant = "primary" | "secondary" | "success" | "danger" | "ghost";
const styles: Record<Variant, string> = {
  primary: "bg-navy text-white hover:bg-navy-700 border-navy",
  secondary: "bg-white text-navy border-sky-300 hover:bg-sky-50",
  success: "bg-ok text-white border-ok hover:brightness-95",
  danger: "bg-white text-bad border-red-200 hover:bg-red-50",
  ghost: "bg-transparent text-teal border-transparent hover:bg-sky-50",
};

export function Button({ variant = "primary", size = "md", busy, className = "", children, ...p }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" | "lg"; busy?: boolean }) {
  const sz = size === "sm" ? "px-3 py-1.5 text-sm" : size === "lg" ? "px-6 py-3 text-base" : "px-4 py-2 text-[15px]";
  return (
    <button {...p} disabled={p.disabled || busy}
      className={`inline-flex items-center justify-center gap-2 rounded-full border font-medium transition disabled:opacity-50 disabled:cursor-not-allowed ${sz} ${styles[variant]} ${className}`}>
      {busy && <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />}
      {children}
    </button>
  );
}

export function Card({ className = "", children }: { className?: string; children: ReactNode }) {
  return <div className={`rounded-2xl border border-sky-200 bg-white shadow-sm ${className}`}>{children}</div>;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-teal">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export const inputCls = "w-full rounded-xl border border-sky-300 bg-white px-3 py-2.5 text-navy outline-none focus:border-teal focus:ring-2 focus:ring-sky-200";

export function Alert({ kind = "error", children }: { kind?: "error" | "info" | "ok"; children: ReactNode }) {
  if (!children) return null;
  const c = kind === "error" ? "bg-red-50 text-bad border-red-200" : kind === "ok" ? "bg-green-50 text-green-800 border-green-200" : "bg-sky-50 text-navy border-sky-200";
  return <div role={kind === "error" ? "alert" : "status"} className={`rounded-xl border px-4 py-3 text-sm ${c}`}>{children}</div>;
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current; if (!d) return;
    if (open && !d.open) d.showModal(); else if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} onCancel={(e) => { e.preventDefault(); onClose(); }}
      className="m-auto rounded-2xl p-0 backdrop:bg-slate-900/50" style={{ width: `min(94vw, ${wide ? 640 : 440}px)` }}>
      {open && (
        <div className="p-6">
          <div className="mb-4 flex items-start justify-between gap-4">
            <h2 className="text-lg font-semibold text-navy">{title}</h2>
            <button onClick={onClose} aria-label="Close" className="-m-1 rounded-full p-1 text-2xl leading-none text-slate-400 hover:text-navy">×</button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

export function Stat({ label, value, tone = "navy" }: { label: string; value: ReactNode; tone?: "navy" | "ok" | "bad" | "mute" }) {
  const dot = { navy: "bg-navy", ok: "bg-ok", bad: "bg-bad", mute: "bg-slate-400" }[tone];
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-sky-200 bg-white px-4 py-3">
      <span className={`size-3 shrink-0 rounded-full ${dot}`} />
      <div><div className="text-2xl font-semibold leading-tight text-navy">{value}</div><div className="text-xs text-teal">{label}</div></div>
    </div>
  );
}

export function Spinner({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-teal">
      <span className="size-5 animate-spin rounded-full border-2 border-teal border-t-transparent" />{label}
    </div>
  );
}
