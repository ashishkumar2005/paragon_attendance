# Putting Paragon Attendance online — free

Everything below uses free plans only. No credit card is needed.

| Part | Service (free plan) | What it does |
|---|---|---|
| Database + backend | **Supabase** | Stores classes, students, face fingerprints and attendance. Checks every login. |
| Website | **GitHub Pages** | Serves the app over https, so the camera works. |
| Keep-alive | **GitHub Actions** | Calls the database twice a week so the free project does not pause in holidays. |

Total: 30–40 minutes, done once.

---

## Step 1 — Create the database (Supabase)

1. Go to **https://supabase.com** → **Start your project** → sign in with GitHub.
2. **New project**
   - Name: `paragon-attendance`
   - Database password: click **Generate** and save it somewhere safe (you will not need it for the app).
   - Region: **South Asia (Mumbai)**
   - Plan: **Free**
3. Wait about 2 minutes until the project is ready.
4. Left menu → **SQL Editor** → **New query**.
5. Open the file `app/supabase/schema.sql` from this project, copy **all** of it, paste it in, and press **Run**.
   You should see "Success. No rows returned".
6. Left menu → **Project Settings** → **API** (or **API Keys**). Copy two values:
   - **Project URL** — looks like `https://abcdefgh.supabase.co`
   - **anon public** key (or **Publishable key**, starting `sb_publishable_`) — a long text

   These two values are safe to put in the website. The **service_role / secret** key must never be used or shared.

The database now has 10 classes, 6th to 10th, each with Gems and Pearls. Each class's starting password is its name in capitals:

| Login | Password |
|---|---|
| 6th Gems … 10th Gems | `6GEMS` … `10GEMS` |
| 6th Pearls … 10th Pearls | `6PEARLS` … `10PEARLS` |
| School admin (office) | `Paragon@71` — **change it after the first login** (School overview → Change admin password) |

Class passwords are not case sensitive. The admin can add classes and change any class password.

## Step 2 — Put the website online (GitHub Pages)

The project is already on GitHub (`ashishkumar2005/paragon_attendance`).

1. On GitHub open the repository → **Settings** → **General** → make sure the repository is **Public**
   (GitHub Pages is free only for public repositories. The code is public; the school's data is not — it stays in Supabase behind the logins).
2. **Settings** → **Pages** → **Source**: choose **GitHub Actions**.
3. **Settings** → **Secrets and variables** → **Actions** → **New repository secret**, add two secrets:
   - `VITE_SUPABASE_URL` = the Project URL from step 1
   - `VITE_SUPABASE_ANON_KEY` = the anon / publishable key from step 1
4. Push this project to the `main` branch (or open **Actions** → **Deploy website** → **Run workflow**).
5. After about 2 minutes the site is live at:

   **https://ashishkumar2005.github.io/paragon_attendance/**

Every later push to `main` that changes the `app` folder updates the website automatically.

## Step 3 — First use

1. Open the site → choose **School admin (office)** → password `Paragon@71` → change the admin password.
2. **School overview** → add or rename classes as needed.
3. Open a class → **Students & faces** → **Import list**: copy the Roll and Name columns from Excel and paste.
4. For each student with signed parental consent: **Enrol face** → tick consent → take 3 photos from slightly different angles.
5. Teachers then log in with their class and password and use **Attendance → Start camera**.

## Free plan limits (enough for one school)

| Limit | Free amount | This school uses about |
|---|---|---|
| Supabase database size | 500 MB | ~20 MB per year for 1,000 students |
| Supabase data transfer | 5 GB / month | ~1 GB / month for 30 classes |
| Supabase pause | After 7 days without use | Prevented by the keep-alive workflow |
| Supabase backups | Not included on free | Use **School overview → Download full backup** every week |
| GitHub Pages bandwidth | 100 GB / month | ~10 MB per teacher on first visit, cached after |

Two things to remember:

- **GitHub turns off scheduled workflows** in a repository with no commits for 60 days. If that happens, GitHub emails you; open **Actions → Keep database awake → Enable**. If the database ever does pause, open the Supabase dashboard and click **Restore project** — no data is lost.
- **Download a full backup every week** (admin). It is a JSON file with names, attendance and face data: keep it private.

## Other free website hosts (instead of GitHub Pages)

Use one of these if the repository must stay **private**. For each: import the GitHub repository, set **Root directory** = `app`, **Build command** = `npm run build`, **Output directory** = `dist`, and add the two environment variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

- **Cloudflare Pages** — free, commercial use allowed
- **Netlify** — free starter plan
- **Vercel** — the free Hobby plan is meant for personal, non-commercial projects

## Running on your own computer

```bash
cd app
npm install
npm run dev          # opens http://localhost:5173
```

Without a `.env` file the app runs in **demo mode**: the same database runs inside the browser and data stays only on that computer. To use the real database locally, copy `.env.example` to `.env` and fill in the two values.

`npm run test:db` checks the database rules (logins, class isolation, saving) on an in-memory Postgres.
