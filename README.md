# PrintDrop — Private Key-Based Document Printing Monolith

A privacy-first, single-process **Node.js + Express + SQLite** monolith for personal document printing. Upload your documents securely with **Google Sign-In**, receive a **unique 8-character key**, and share only that key with the print shopkeeper at **`/store`**.

No admin dashboard can view your files, and no public queue exposes other users' documents.

---

## Key Features

- **Google OAuth 2.0 Customer Portal (`/`)**
  - Each user signs in with Google (or a local demo account when `GOOGLE_CLIENT_ID` is unset).
  - Strict per-user isolation: you can only view, update, or delete your own uploads.
- **Single & Bundle Upload Modes**
  - **Single Upload**: Upload one document and get a unique key.
  - **Bundle Upload**: Group up to 20 documents under a single unique key (e.g., `K7M9-P2X4`).
- **Privacy Controls**
  - **Allow Shopkeeper Download**: Toggle whether the shopkeeper can download files or only preview/print them.
  - **Auto-Delete After Print**: Automatically erases physical files from disk as soon as the shopkeeper marks the job printed.
  - **Automatic Expiration**: Keys and files expire and purge automatically (1h – 7d).
- **Shopkeeper Terminal (`/store`)**
  - Clean key-entry screen. Entering a key loads **only** the documents belonging to that key.
  - In-browser preview (PDF, PNG, JPG, WEBP, TXT), 1-click **Print**, optional **Download**, and **Mark Printed**.
- **Minimalist Dark/Light UI**
  - Clean monochrome surfaces, crisp borders, and persistent Dark/Light mode toggle.
- **Docker + Caddy Reverse Proxy**
  - Production-ready multi-stage `Dockerfile`, `docker-compose.yml`, and `Caddyfile` with automatic HTTPS, zstd/gzip compression, and 100 MB upload support.

---

## Tech Stack

- **Monolith Backend**: Node.js 22+, Express, SQLite (`better-sqlite3`), Multer, `google-auth-library`
- **Frontend**: React 19, Vite, Tailwind CSS v4, Lucide Icons
- **Testing**: Vitest, Supertest, React Testing Library, `@vitest/coverage-v8` (100% coverage threshold)
- **Reverse Proxy & Containers**: Caddy 2, Docker Compose

---

## Quick Start (Local — No Docker or Caddy Required)

The app binds to `0.0.0.0`, so it is automatically reachable on both `http://localhost` and your machine's local network IP (e.g. `http://192.168.x.x`) for phones or shopkeeper PCs on the same Wi-Fi/LAN.

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment**
   ```bash
   cp .env.example .env
   ```
   - Leave `GOOGLE_CLIENT_ID` empty to use the built-in **Local Demo Account** button during development.
   - For Google Sign-In, set both `GOOGLE_CLIENT_ID` and `VITE_GOOGLE_CLIENT_ID` to your Google OAuth Web Client ID.

3. **Run in development (API + Frontend)**
   ```bash
   npm run dev
   ```
   - Customer Portal: `http://localhost:3000` (or `http://<your-local-ip>:3000`)
   - Shopkeeper Terminal: `http://localhost:3000/store` (or `http://<your-local-ip>:3000/store`)

4. **Run as a single monolith (Production / LAN)**
   ```bash
   npm run build
   npm start
   ```
   Open `http://localhost:5000` or `http://<your-local-ip>:5000`.

---

## How to Use

### 1. Customer Flow (`/`)
1. Open `http://localhost:3000` (or `http://<your-local-ip>:3000` / `:5000` in monolith mode).
2. Sign in with **Google** (if `GOOGLE_CLIENT_ID` is configured in `.env`) or click **Continue with Local Demo Account**.
3. Choose **Single** (1 file) or **Bundle** (up to 20 files), select your document(s), and optionally set:
   - **Label** (e.g. `Tax Documents`)
   - **Allow shopkeeper to download** (on/off)
   - **Auto-delete after shopkeeper prints** (on/off)
   - **Key expires after** (`1 hour`, `24 hours`, `3 days`, `7 days`)
4. Click **Upload Document & Get Key** (or **Upload Bundle & Get Key**).
5. Copy the generated 8-character key (e.g. `VGSK-CL68`) or click **Copy Store Link** to share with the shopkeeper.

### 2. Shopkeeper Flow (`/store`)
1. Open `http://localhost:3000/store` (or `http://<your-local-ip>:3000/store`).
2. Enter the customer's unique key and click **Open Documents**.
3. For bundles, select files from the left sidebar or use **Next File** to print them one by one with **Print Current** (or **Print** for single files).
4. Optionally click **Download** (when enabled by the customer).
5. Click **Complete Print** when finished (automatically wipes files from disk if the customer enabled auto-delete).

---

## All Commands Reference

| Command | Description |
| --- | --- |
| `npm run dev` | Start both Express API (`:5000`) and Vite frontend (`:3000`) on `0.0.0.0` |
| `npm run dev:server` | Run only the Express API server with `--watch` on port `5000` |
| `npm run dev:client` | Run only the Vite dev server on port `3000` |
| `npm run build` | Build the production React bundle into `dist/` |
| `npm start` | Start the production monolith server (`dist/` + `/api` on port `5000`) |
| `npm run lint` | Run TypeScript typechecking (`tsc --noEmit`) |
| `npm test` | Run all backend and frontend tests once |
| `npm run test:coverage` | Run all tests and enforce **100%** statement, branch, function, and line coverage |
| `npm run clean` | Remove `dist/` and `coverage/` build artifacts |

---

## Vercel Deployment (with Neon Postgres + Vercel Blob + Google Auth)

The repository includes `vercel.json` and `api/index.js` for serverless deployment on Vercel:

1. **Import repo in Vercel**:
   - Connect your GitHub repository (`feat/customer-portal-store-key` or `main`) in the Vercel Dashboard.
   - Framework Preset: **Vite** (already configured via `vercel.json`).
2. **Add Storage in Vercel (Storage tab)**:
   - Connect **Neon Postgres** (sets `DATABASE_URL` / `POSTGRES_URL` automatically).
   - Connect **Vercel Blob** (sets `BLOB_READ_WRITE_TOKEN` automatically).
3. **Set Environment Variables in Vercel (Settings → Environment Variables)**:
   - `SESSION_SECRET`: a long random secret string
   - `GOOGLE_CLIENT_ID`: your Google OAuth 2.0 Web Client ID
4. **Configure Google Cloud Console**:
   - Add your Vercel URL (`https://<your-project>.vercel.app`) to **Authorized JavaScript origins** for your OAuth Client ID.
5. **Deploy**: Vercel builds the frontend (`dist/`) and routes `/api/*` to `api/index.js` automatically.

---

## Docker & Caddy Deployment (Optional)

If you prefer not to install Node.js or Caddy on your host, you can run the full containerized stack (Node.js monolith + Caddy reverse proxy + persistent volumes):

```bash
# Build and start containers in background (set CADDY_DOMAIN=print.yourdomain.com in .env for HTTPS, defaults to :80)
docker compose up -d --build

# View container logs
docker compose logs -f

# Stop and remove containers (keeps persistent volumes)
docker compose down

# Stop and remove containers + volumes
docker compose down -v
```

Persistent volumes:
- `sqlite_data` → `/app/data/print-bridge.db`
- `uploads_data` → `/app/uploads`
- `caddy_data` / `caddy_config` → TLS certificates and Caddy state

---

## Testing & 100% Coverage

```bash
# Typecheck
npm run lint

# Run all unit & integration tests with 100% coverage enforcement
npm run test:coverage
```

---

## CI/CD

GitHub Actions (`.github/workflows/ci.yml`) automatically runs on every push and pull request to `main` and `feat/**`:
1. `npm ci`
2. `npm run lint` (`tsc --noEmit`)
3. `npm run test:coverage` (enforces 100% lines, functions, branches, and statements)
4. `npm run build`
5. `docker build -t printdrop-monolith:ci .`
