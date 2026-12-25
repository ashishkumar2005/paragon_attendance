# Paragon Attendance

Face-recognition attendance for Paragon Senior Secondary School, S.A.S. Nagar.

A class teacher logs in by choosing their class and typing the class password, starts the camera, and students walk past one at a time. Each recognised student is marked **Present**. The teacher checks the list, presses **Save attendance**, and can download the day's PDF. The school admin sees every class, manages classes and passwords, and downloads reports and backups.

## Where things are

| Path | What it is |
|---|---|
| `app/` | The application (React + TypeScript + Vite + Tailwind) |
| `app/supabase/schema.sql` | The whole database: tables, security rules, login and attendance functions |
| `app/DEPLOY.md` | **How to put it online for free** (Supabase + GitHub Pages) |
| `.github/workflows/` | Automatic deploy to GitHub Pages, and a keep-alive for the free database |
| `index.html`, `Attendance offline version.html` | The old single-file version, kept for reference. Not used by the new app. |

## Privacy

- Photos are never uploaded or stored. The browser turns a face into 128 numbers, and only those numbers are saved.
- Face recognition runs on the teacher's device. The live video never leaves it.
- A teacher can only reach their own class. The database enforces this in every function, not just the website.
- Passwords are stored as bcrypt hashes.
- Face data needs written parental consent (DPDP Act, 2023). The enrol screen requires the consent box to be ticked.

## Quick start

```bash
cd app
npm install
npm run dev
```

Without Supabase settings the app runs in demo mode in the browser. Logins: classes 6th–10th Gems/Pearls with the class name in capitals as password (e.g. `8th Gems` / `8GEMS`), and `School admin` / `Paragon@71`.
