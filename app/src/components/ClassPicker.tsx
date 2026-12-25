import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import type { ClassItem } from "../lib/api";

export const ADMIN = "admin";

type Group = { label: string; items: { id: string; name: string; section: string }[] };

/** "8th Gems" -> group "Class 8", section "Gems". Names that do not start with a number go under "Other classes". */
function groupClasses(classes: ClassItem[]): Group[] {
  const map = new Map<string, Group>();
  for (const c of classes) {
    const m = c.name.match(/^(\d+)\s*(?:st|nd|rd|th)?\b\s*(.*)$/i);
    const key = m ? m[1] : "other";
    if (!map.has(key)) map.set(key, { label: m ? `Class ${m[1]}` : "Other classes", items: [] });
    map.get(key)!.items.push({ id: String(c.id), name: c.name, section: m && m[2] ? m[2] : c.name });
  }
  return [...map.values()];
}

const tone = (section: string) => (/gem/i.test(section) ? "bg-teal" : /pearl/i.test(section) ? "bg-sky-300" : "bg-navy");

export default function ClassPicker({ classes, value, onChange }: { classes: ClassItem[] | null; value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState<{ left: number; top: number; width: number; up: boolean; max: number } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const groups = useMemo(() => groupClasses(classes ?? []), [classes]);
  const label = value === ADMIN ? "School admin (office)" : classes?.find((c) => String(c.id) === value)?.name;

  // place the panel under (or above, if there is no room) the trigger
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = trigger.current!.getBoundingClientRect();
      const below = window.innerHeight - r.bottom - 16, above = r.top - 16;
      const up = below < 320 && above > below;
      setRect({ left: r.left, top: up ? r.top - 8 : r.bottom + 8, width: r.width, up, max: Math.min(440, Math.max(220, up ? above : below)) });
    };
    place();
    window.addEventListener("resize", place); window.addEventListener("scroll", place, true);
    return () => { window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !trigger.current?.contains(t)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    requestAnimationFrame(() => {
      const opts = panel.current?.querySelectorAll<HTMLButtonElement>('[role="option"]');
      (panel.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]') ?? opts?.[0])?.focus();
    });
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  function pick(v: string) { onChange(v); setOpen(false); trigger.current?.focus(); }

  function onKey(e: KeyboardEvent) {
    const opts = [...(panel.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? [])];
    const i = opts.indexOf(document.activeElement as HTMLButtonElement);
    const go = (n: number) => { e.preventDefault(); opts[(n + opts.length) % opts.length]?.focus(); };
    if (e.key === "ArrowRight" || e.key === "ArrowDown") go(i + 1);
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") go(i - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(opts.length - 1);
    else if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); setOpen(false); trigger.current?.focus(); }
  }

  return (
    <>
      <button ref={trigger} type="button" disabled={!classes} aria-haspopup="listbox" aria-expanded={open} aria-label={label ? `Class: ${label}` : "Choose your class"}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => { if (e.key === "ArrowDown" && !open) { e.preventDefault(); setOpen(true); } }}
        className={`flex w-full items-center gap-3 rounded-2xl border bg-sky-50/60 px-4 py-3.5 text-left transition disabled:cursor-wait ${open ? "border-teal bg-white ring-4 ring-sky-200/70" : "border-sky-300 hover:border-teal"}`}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-5 shrink-0 text-teal" aria-hidden="true">
          <path d="M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 17.5V19M10 10.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM20 19v-1.5a3.5 3.5 0 0 0-2.5-3.35M15.5 3.65a3.5 3.5 0 0 1 0 6.7" />
        </svg>
        <span className={`flex-1 truncate text-[15px] ${label ? "font-semibold text-navy" : "text-slate-400"}`}>
          {!classes ? "Loading classes…" : label ?? "Choose your class"}
        </span>
        <svg viewBox="0 0 20 20" className={`size-5 shrink-0 text-teal transition-transform duration-200 ${open ? "rotate-180" : ""}`} aria-hidden="true">
          <path d="M5.5 7.5 10 12l4.5-4.5" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && rect && createPortal(
        <div ref={panel} role="listbox" aria-label="Classes" onKeyDown={onKey}
          style={{ left: rect.left, top: rect.top, width: rect.width, maxHeight: rect.max, transform: rect.up ? "translateY(-100%)" : undefined }}
          className="fixed z-50 overflow-y-auto rounded-2xl border border-sky-200 bg-white p-2 shadow-[0_24px_60px_-12px_rgba(20,35,50,0.45)] motion-safe:animate-[pop_.14s_ease-out]">
          {groups.map((g) => (
            <div key={g.label} className="flex items-center gap-3 rounded-xl px-2 py-1.5">
              <span className="w-[4.5rem] shrink-0 text-xs font-semibold uppercase tracking-wide text-slate-400">{g.label}</span>
              <div className="grid flex-1 grid-cols-2 gap-2">
                {g.items.map((it) => {
                  const sel = it.id === value;
                  return (
                    <button key={it.id} type="button" role="option" aria-selected={sel} aria-label={it.name} onClick={() => pick(it.id)}
                      className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold outline-none transition focus-visible:ring-4 focus-visible:ring-sky-200 ${sel ? "border-navy bg-navy text-white shadow-md" : "border-sky-200 bg-sky-50 text-navy hover:border-teal hover:bg-white"}`}>
                      <span className={`size-2 rounded-full ${sel ? "bg-white" : tone(it.section)}`} />
                      <span className="truncate">{it.section}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <div className="mx-2 my-2 border-t border-sky-100" />
          <button type="button" role="option" aria-selected={value === ADMIN} aria-label="School admin (office)" onClick={() => pick(ADMIN)}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold outline-none transition focus-visible:ring-4 focus-visible:ring-sky-200 ${value === ADMIN ? "bg-navy text-white" : "text-navy hover:bg-sky-50"}`}>
            <span className={`grid size-8 place-items-center rounded-lg ${value === ADMIN ? "bg-white/15" : "bg-sky-100 text-teal"}`}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-[18px]" aria-hidden="true">
                <path d="M12 3.5 5 6v5.5c0 4.2 2.9 7.8 7 9 4.1-1.2 7-4.8 7-9V6Z" /><path d="m9 12 2.2 2.2L15.5 10" />
              </svg>
            </span>
            <span className="flex-1">School admin (office)</span>
            {value === ADMIN && <span aria-hidden="true">✓</span>}
          </button>
        </div>,
        document.body,
      )}
    </>
  );
}
