export const SCHOOL = {
  name: "Paragon Senior Secondary School - 71",
  short: "Paragon Sr. Sec. School - 71",
  tagline: "S.A.S. Nagar  -  Light and Truth",
  logo: import.meta.env.BASE_URL + "logo.jpg",
};

export function fmtDate(d: string, long = false) {
  return new Date(d + "T00:00:00").toLocaleDateString("en-IN",
    long ? { weekday: "long", day: "numeric", month: "long", year: "numeric" } : { day: "numeric", month: "short", year: "numeric" });
}

export function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

export function addDays(d: string, n: number) {
  const x = new Date(d + "T00:00:00"); x.setDate(x.getDate() + n);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
}

export function monthStart(d: string) { return d.slice(0, 8) + "01"; }

export function errMsg(e: unknown) { return e instanceof Error ? e.message : String(e); }

/** Reads "roll, name" rows pasted from Excel (tab separated) or a CSV file. */
export function parseRows(text: string) {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const parts = l.includes("\t") ? l.split("\t") : l.split(",");
    return { roll: (parts[0] ?? "").trim().replace(/^"|"$/g, ""), name: parts.slice(1).join(" ").trim().replace(/^"|"$/g, "") };
  }).filter((r) => r.roll && r.name && !/^roll/i.test(r.roll));
}
