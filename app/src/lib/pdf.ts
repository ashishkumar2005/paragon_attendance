import type { Day, ReportDay, Student } from "./api";
import { SCHOOL, fmtDate, fmtTime } from "./util";

let logo: Promise<string> | null = null;
function logoData() {
  logo ??= fetch(import.meta.env.BASE_URL + "logo.jpg")
    .then((r) => r.blob())
    .then((b) => new Promise<string>((ok) => { const fr = new FileReader(); fr.onload = () => ok(fr.result as string); fr.readAsDataURL(b); }));
  return logo;
}

const NAVY: [number, number, number] = [47, 65, 86];
const GREEN: [number, number, number] = [46, 158, 91];
const RED: [number, number, number] = [214, 69, 61];
const GREY: [number, number, number] = [110, 122, 135];

async function start(title: string, subtitle: string) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  doc.setFillColor(...NAVY); doc.rect(0, 0, W, 96, "F");
  doc.setFillColor(255, 255, 255); doc.roundedRect(36, 12, 72, 72, 8, 8, "F");
  try { doc.addImage(await logoData(), "JPEG", 40, 17, 64, 59); } catch { /* logo optional */ }
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold"); doc.setFontSize(17); doc.text(SCHOOL.name, 124, 38);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); doc.setTextColor(200, 217, 230); doc.text(SCHOOL.tagline, 124, 55);
  doc.setFont("helvetica", "bold"); doc.setFontSize(11.5); doc.setTextColor(255, 255, 255); doc.text(title, 124, 76);
  doc.setTextColor(29, 39, 51); doc.setFontSize(11); doc.text(subtitle, 36, 122);
  return { doc, autoTable, W };
}

function finish(doc: import("jspdf").jsPDF, file: string) {
  const n = doc.getNumberOfPages(), W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  const gen = new Date().toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(...GREY);
    doc.text(`Generated ${gen}  -  ${SCHOOL.name}`, 36, H - 20);
    doc.text(`Page ${i} of ${n}`, W - 36, H - 20, { align: "right" });
  }
  doc.save(file.replace(/[^\w\- .]+/g, "") + ".pdf");
}

function stats(doc: import("jspdf").jsPDF, y: number, W: number, boxes: [string, number, [number, number, number]][]) {
  const w = (W - 72 - 10 * (boxes.length - 1)) / boxes.length;
  boxes.forEach(([label, v, col], i) => {
    const x = 36 + i * (w + 10);
    doc.setFillColor(241, 245, 248); doc.rect(x, y, w, 46, "F");
    doc.setFillColor(...col); doc.rect(x, y, 4, 46, "F");
    doc.setFont("helvetica", "bold"); doc.setFontSize(16); doc.setTextColor(...col); doc.text(String(v), x + 14, y + 22);
    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(...GREY); doc.text(label, x + 14, y + 37);
  });
  return y + 60;
}

const head = { fillColor: [200, 217, 230] as [number, number, number], textColor: NAVY, fontStyle: "bold" as const };

/** One day's attendance for a class. */
export async function dailyPdf(className: string, students: Student[], day: Day) {
  const { doc, autoTable, W } = await start(`Daily attendance  -  ${className}`, `Class: ${className}     Date: ${fmtDate(day.day, true)}`);
  let P = 0, A = 0;
  students.forEach((s) => { const m = day.marks[s.id]?.status; if (m === "P") P++; else if (m === "A") A++; });
  doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); doc.setTextColor(...GREY);
  doc.text(day.saved_at ? `Saved at ${fmtTime(day.saved_at)}` : "Not saved yet", 36, 138);
  const y = stats(doc, 150, W, [["Students", students.length, NAVY], ["Present", P, GREEN], ["Absent", A, RED], ["Not marked", students.length - P - A, GREY]]);
  autoTable(doc, {
    startY: y, margin: { left: 36, right: 36 }, headStyles: head, styles: { fontSize: 10, cellPadding: 6 },
    head: [["Roll", "Student name", "Status", "How marked", "Time"]],
    body: students.map((s) => {
      const m = day.marks[s.id];
      return [s.roll, s.name, m?.status === "P" ? "Present" : m?.status === "A" ? "Absent" : "Not marked",
        m ? (m.method === "face" ? "Face camera" : "Teacher") : "-", m?.status === "P" && m.method === "face" ? fmtTime(m.marked_at) : "-"];
    }),
    didParseCell: (d) => {
      if (d.section === "body" && d.column.index === 2) {
        d.cell.styles.fontStyle = "bold";
        d.cell.styles.textColor = d.cell.raw === "Present" ? GREEN : d.cell.raw === "Absent" ? RED : GREY;
      }
    },
  });
  finish(doc, `Attendance ${className} ${day.day}`);
}

/** Totals per student and a day-wise record for a date range. */
export async function rangePdf(className: string, students: Student[], from: string, to: string, days: ReportDay[]) {
  const { doc, autoTable, W } = await start(`Attendance register  -  ${className}`,
    `Class: ${className}     Period: ${fmtDate(from)} to ${fmtDate(to)}     Days recorded: ${days.length}`);
  const rows = students.map((s) => {
    let P = 0, A = 0;
    days.forEach((d) => { const m = d.marks[s.id]; if (m === "P") P++; else if (m === "A") A++; });
    return { s, P, A, pc: P + A ? Math.round((P * 100) / (P + A)) : null };
  });
  const avg = rows.filter((r) => r.pc != null);
  const y = stats(doc, 140, W, [
    ["Students", students.length, NAVY], ["Days recorded", days.length, NAVY],
    ["Average attendance %", avg.length ? Math.round(avg.reduce((a, r) => a + r.pc!, 0) / avg.length) : 0, GREEN],
    ["Below 75%", avg.filter((r) => r.pc! < 75).length, RED],
  ]);
  autoTable(doc, {
    startY: y, margin: { left: 36, right: 36 }, headStyles: head, styles: { fontSize: 10, cellPadding: 6 },
    head: [["Roll", "Student name", "Present", "Absent", "Attendance %"]],
    body: rows.map((r) => [r.s.roll, r.s.name, r.P, r.A, r.pc == null ? "-" : r.pc + "%"]),
    columnStyles: { 2: { halign: "right", textColor: GREEN }, 3: { halign: "right", textColor: RED }, 4: { halign: "right", fontStyle: "bold" } },
    didParseCell: (d) => {
      if (d.section === "head" && d.column.index >= 2) d.cell.styles.halign = "right";
      if (d.section === "body" && d.column.index === 4 && parseInt(String(d.cell.raw)) < 75) d.cell.styles.textColor = RED;
    },
  });
  const ly = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 26;
  doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(...NAVY); doc.text("Day-wise record", 36, ly);
  autoTable(doc, {
    startY: ly + 8, margin: { left: 36, right: 36 }, headStyles: head, styles: { fontSize: 9.5, cellPadding: 5 },
    head: [["Date", "Present", "Absent", "Absent students"]],
    body: days.length ? days.map((d) => {
      let P = 0; const ab: string[] = [];
      students.forEach((s) => { const m = d.marks[s.id]; if (m === "P") P++; else if (m === "A") ab.push(`${s.roll} - ${s.name}`); });
      return [fmtDate(d.day), P, ab.length, ab.join(", ") || "None"];
    }) : [["No attendance saved in this period.", "", "", ""]],
    columnStyles: { 0: { cellWidth: 80 }, 1: { halign: "right", cellWidth: 55, textColor: GREEN }, 2: { halign: "right", cellWidth: 50, textColor: RED } },
    didParseCell: (d) => { if (d.section === "head" && (d.column.index === 1 || d.column.index === 2)) d.cell.styles.halign = "right"; },
  });
  finish(doc, `Attendance register ${className} ${from} to ${to}`);
}
