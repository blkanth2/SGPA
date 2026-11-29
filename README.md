# JNTU SGPA & CGPA Calculator

A free, multi-user web app for JNTU students to calculate SGPA, save every
semester, track CGPA over time, and download an original-design PDF grade
card — for **R16, R19, R20, R23, R24, R25, and any future regulation**, because
grading rules live in the database, not in code.

This is one project folder with two parts:

```
jntu-calculator/
├── backend/     Node.js + Express API, PostgreSQL, JWT auth, PDF generation
└── frontend/    React (Vite) single-page app, sky-blue original UI
```

Open this whole `jntu-calculator/` folder in Kiro (or any editor) — everything
needed to run both parts is inside it.

---

## 1. Prerequisites

Install these once on your machine:

- **Node.js 18 or newer** (check with `node -v`)
- **npm** (comes with Node)
- **PostgreSQL 13+** — either:
  - installed locally, **or**
  - a free cloud instance (Supabase, Neon, Render, Railway all work — see §6)

You do **not** need Docker, Redis, or anything else. That's the whole stack.

---

## 2. Project layout (what each file is for)

```
backend/
├── .env.example              Copy to .env and fill in your own values
├── package.json
├── uploads/photos/           Profile photos (created for you)
├── storage/notes/             Admin-uploaded study notes
└── src/
    ├── server.js             Express app entry point
    ├── config/db.js          PostgreSQL connection pool
    ├── db/
    │   ├── schema.sql        Full table definitions
    │   ├── migrate.js        Applies schema.sql          → npm run migrate
    │   └── seed.js           Seeds R16–R25 regulation data → npm run seed
    ├── middleware/           auth.js (JWT guard), upload.js (photo uploads)
    ├── controllers/          Request handlers per feature
    ├── routes/               Express route definitions per feature
    ├── services/
    │   ├── calculationEngine.js   SGPA/CGPA math (regulation-agnostic)
    │   └── pdfService.js          Original-design grade card PDF renderer
    └── utils/                Validation (zod), auth helpers

frontend/
├── .env.example              Copy to .env if deploying frontend/backend separately
├── package.json
├── vite.config.js            Dev server + API proxy config
├── index.html
├── public/                   Favicon, PWA manifest, app icons
└── src/
    ├── main.jsx               React entry point
    ├── App.jsx                 Routes
    ├── api/client.js           Axios instance with auto token refresh
    ├── context/AuthContext.jsx Login/session state
    ├── hooks/useRegulations.js Loads regulation data from the API
    ├── components/             Navbar, Footer, SubjectRow, ProtectedRoute, Banner
    ├── pages/                  Home, Login, Register, Dashboard, SgpaCalculator,
    │                           Semesters, SemesterDetail, Notes, PreviousQuestionPapers,
    │                           Profile, NotFound
    └── styles/                 tokens.css (palette), global.css, components.css, layout.css
```

---

## 3. Install dependencies

From the `jntu-calculator/` folder:

```bash
cd backend
npm install

cd ../frontend
npm install
```

---

## 4. Set up the database

**A. Create a database** (skip if you already have a Postgres connection string from a cloud provider — jump to step B):

```bash
# Using the local psql client:
createdb jntu_calculator
```

**B. Configure the backend's environment file:**

```bash
cd backend
cp .env.example .env
```

Open `.env` and set at minimum:

```ini
DATABASE_URL=postgresql://YOUR_USER:YOUR_PASSWORD@localhost:5432/jntu_calculator
DB_SSL=false                     # set to true if your provider requires SSL (most cloud DBs do)
JWT_ACCESS_SECRET=<run: openssl rand -hex 64>
JWT_REFRESH_SECRET=<run: openssl rand -hex 64>   # must be DIFFERENT from the access secret
CLIENT_ORIGIN=http://localhost:5173
```

Generate strong random secrets (don't skip this — these two values are what
keep login sessions secure):

```bash
openssl rand -hex 64
```
Run it twice and paste one result into `JWT_ACCESS_SECRET` and the other into
`JWT_REFRESH_SECRET`.

**C. Create the tables, then seed the regulations (R16/R19/R20/R23/R24/R25):**

```bash
npm run migrate
npm run seed
```

You should see `✅ Schema applied successfully.` and `✅ Seed complete.`

> Adding a future regulation later (e.g. "R27") never requires touching the
> calculation code — add it to the `REGULATIONS` array in
> `backend/src/db/seed.js` and re-run `npm run seed`, or use the
> `POST /api/admin/regulations` endpoint (see §8).

---

## 5. Run the app locally

Open **two terminals**, both inside `jntu-calculator/`:

**Terminal 1 — backend API (port 4000):**
```bash
cd backend
npm run dev
```
You should see: `🎓 JNTU SGPA/CGPA Calculator API running on port 4000`

**Terminal 2 — frontend (port 5173):**
```bash
cd frontend
npm install    # if you haven't already
npm run dev
```

Open **http://localhost:5173** in your browser. The Vite dev server proxies
all `/api` calls to the backend automatically — no extra frontend
configuration is needed for local development (leave `frontend/.env` unset
or empty).

**Try it out:**
1. Click "Create free account" — enter a roll number, name, email, password.
2. Go to "SGPA Calculator", pick a regulation (e.g. R20), enter a few
   subjects with credits and grades, and calculate.
3. Pick a semester number and click "Save semester result".
4. Go to "My Semesters" or "Dashboard" to see your CGPA update.
5. Open a saved semester and click "Download grade card (PDF)".
6. Go to "Profile" to upload a photo and change your CGPA calculation method.

### Admin activity monitor

The `MEMORY ADDRESS` link appears in the footer only for admin accounts. The activity API also checks the admin role on every request. To enable it for an existing account, apply the schema update and grant the role from the backend folder:

```bash
cd backend
npm run migrate
npm run admin:grant -- admin@example.com
```

Replace the example address with the registered admin's email. The account must already exist; after granting access, sign out and back in to show the admin link. Registrations and accounts predating the audit migration remain visible in the account list, while event history is recorded from the migration onward.

---

## 6. Deploying to the cloud (free-tier friendly)

A common, no-cost-to-start setup: **Render** for the API + Postgres, and
**Vercel or Netlify** for the frontend. (Railway/Fly.io/Supabase also work
the same way — the steps are the same shape.)

### 6.1 Database (Render Postgres, Supabase, or Neon)
1. Create a free Postgres instance on your provider of choice.
2. Copy the connection string it gives you — this is your `DATABASE_URL`.
3. Most managed providers require SSL — keep `DB_SSL=true`.

### 6.2 Backend API (Render Web Service)
1. Push this repo to GitHub.
2. On Render: **New → Web Service**, connect the repo, set:
   - **Root directory:** `backend`
   - **Build command:** `npm install`
   - **Start command:** `npm start`
3. Add environment variables (same names as `backend/.env.example`):
   `DATABASE_URL`, `DB_SSL=true`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`,
   `NODE_ENV=production`, `CLIENT_ORIGIN=https://your-frontend-domain.com`,
   `COOKIE_SAMESITE=none` (required because the frontend and backend will be
   on different domains).
4. After the first deploy, open Render's **Shell** tab for this service and run:
   ```bash
   npm run migrate
   npm run seed
   ```
5. Note the backend's public URL, e.g. `https://jntu-calculator-api.onrender.com`.

### 6.3 Frontend (Vercel or Netlify)
1. **New Project**, connect the same repo, set:
   - **Root directory:** `frontend`
   - **Build command:** `npm run build`
   - **Output directory:** `dist`
2. Add one environment variable:
   ```
   VITE_API_BASE_URL=https://jntu-calculator-api.onrender.com/api
   ```
3. Deploy. Note the frontend's public URL.

### 6.4 Close the loop
Go back to the backend service's environment variables and set
`CLIENT_ORIGIN` to the frontend's actual deployed URL, then redeploy the
backend so CORS allows it.

That's it — free-tier database, free-tier API host, free-tier static frontend.

---

## 7. Security notes (already built in)

- Passwords are hashed with **bcrypt** (never stored in plain text).
- Login is **not** OTP-based: it's roll-number/email + password, with
  **rate limiting** and **account lockout** after repeated failed attempts.
- Sessions use short-lived **JWT access tokens** plus a rotating,
  **httpOnly** refresh token cookie (not readable by JavaScript, so it
  can't be stolen via XSS). Refresh tokens are stored server-side only as a
  **SHA-256 hash**, never in plain text.
- Every semester/profile/grade-card route is scoped to `req.user.id` —
  one student can never read or download another student's data.
- Uploaded photos are re-encoded server-side (via `sharp`), which strips
  EXIF metadata and normalizes the file — raw uploaded bytes are never
  written to disk as-is.
- Study-note and previous-question-paper uploads are restricted to admins by
  the API. Students can browse by regulation/subject, preview PDFs, and
  download resources; question papers are PDFs up to 20 MB.
- All request bodies are validated with **zod** schemas before touching
  the database.

---

## 8. Admin: adding a future regulation without touching code

1. Promote a user to admin (run once, directly in Postgres):
   ```sql
   UPDATE users SET is_admin = TRUE WHERE roll_number = 'YOUR_ROLL_NUMBER';
   ```
2. Log in as that user, then call the admin endpoint (e.g. with curl or
   Postman), attaching that user's access token:
   ```bash
   curl -X POST https://your-api/api/admin/regulations \
     -H "Authorization: Bearer <accessToken>" \
     -H "Content-Type: application/json" \
     -d '{
       "code": "R27",
       "displayName": "JNTU Regulation R27",
       "totalSemesters": 8,
       "cgpaFormula": "credit_weighted",
       "gradeScale": [
         { "gradeLetter": "O", "gradePoint": 10, "isPassing": true },
         { "gradeLetter": "A+", "gradePoint": 9, "isPassing": true },
         { "gradeLetter": "F", "gradePoint": 0, "isPassing": false }
       ]
     }'
   ```
   The new regulation immediately appears in the registration and calculator
   dropdowns — no deploy required.

---

## 9. Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| Frontend shows "Could not load regulations" | Backend isn't running, or `npm run seed` was never run. |
| Login works but refreshing the page logs you out | Cookies blocked — check `CLIENT_ORIGIN` matches the frontend's exact URL (protocol + domain), and in production set `COOKIE_SAMESITE=none` with HTTPS on both sides. |
| CORS error in the browser console | The frontend's origin isn't in the backend's `CLIENT_ORIGIN` list. |
| Photo upload fails | Check `MAX_PHOTO_SIZE_MB` in `.env` and that the file is JPEG/PNG/WEBP. |
| `npm run migrate` fails with a permissions error | Your Postgres user needs `CREATE` privileges on the database. |

---

## 10. What "not hard-coded" actually means here

The calculation engine (`backend/src/services/calculationEngine.js`) contains
**zero** grade tables or regulation names. Every grade letter, grade point,
passing/failing flag, semester count, and CGPA formula is a row in the
`regulations` / `regulation_grade_scale` / `regulation_semesters` tables
(`backend/src/db/schema.sql`). R16, R19, R20, R23, R24, and R25 are just the initial
rows inserted by `backend/src/db/seed.js` — the app has no idea those codes
are "special"; it treats every regulation identically as data.
