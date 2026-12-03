# FORMIS Admin

Private Windows desktop administration panel for the **FORMIS** web studio (`formis.space`), built with **Electron** + vanilla HTML/CSS/JS (zero runtime dependencies) and a hardened **Google Apps Script** backend.

---

## Architecture & Security Highlights

- **Zero Google Credentials on Client**: The desktop app stores only the Apps Script Web App `/exec` URL (`%APPDATA%/formis-admin/config.json`) and an OS-encrypted 6-hour session token (`Electron safeStorage` / Windows DPAPI in `session.bin`). The renderer never sees the raw session token.
- **Hardened Electron Sandbox**:
  - `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`, `webviewTag: false`
  - Strict Content-Security-Policy (`default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'none'`)
  - All remote network requests are blocked in the renderer; API calls execute exclusively through the main-process Apps Script dispatcher (`https://script.google.com` / `https://script.googleusercontent.com`)
  - Navigation locked (`will-navigate` blocked); external links open via `shell.openExternal` **only** for validated `https://` URLs
- **Two-Step Admin Authentication**:
  - Salted 10,000-round SHA-256 password verification (`Utilities.computeDigest`)
  - `LOGIN_MODE = "telegram_otp"` (default: 4-digit OTP sent via Telegram bot, 2-minute TTL, max 3 attempts) or `"pin"` (salted+hashed 4-digit PIN)
  - Per-account rate limiting + 15-minute lockout after 5 failed attempts
- **Conflict-Safe Sheet Writes & Audit Trail**:
  - Natural-key row resolution on every table (never row index)
  - `LockService` concurrency guard, column whitelists, and `{ old, new }` cell-level optimistic concurrency checks with one-click **Reload Sheet Value** recovery
  - Full audit log written to the `Log` sheet on every mutation

---

## Project Layout

```text
formis-manage-prog/
├── backend/
│   └── Admin.gs                        # Google Apps Script admin backend
├── build/
│   ├── icon.ico                        # Windows installer & executable icon
│   └── icon.png                        # Window icon
├── src/
│   ├── main/
│   │   ├── main.js                     # Hardened Electron main process & CSP
│   │   ├── storage.js                  # Config & DPAPI safeStorage session manager
│   │   └── apiClient.js                # Validated Apps Script POST client
│   ├── preload/
│   │   └── preload.js                  # Minimal frozen contextBridge API
│   ├── shared/
│   │   └── hashing.js                  # SHA-256 rounds, timingSafeEqual, URL validators
│   └── renderer/
│       ├── index.html                  # App shell, login, drawer, modals, toasts
│       ├── assets/fonts/               # Bundled local WOFF2 fonts (Cal Sans, Manrope, IBM Plex Mono)
│       ├── css/
│       │   ├── tokens.css              # FORMIS dark palette & typography
│       │   ├── layout.css              # Sidebar, surfaces, geometric motifs, drawer
│       │   └── components.css          # Tables, forms, badges, inbox, certificates
│       └── js/
│           ├── domain.js               # Pure business rules, deposit math, diffs & validation
│           ├── state.js                # State, persistent draft store, modals & toasts
│           ├── spotlight.js            # 20px-clipped canvas radial spotlight (reduced-motion aware)
│           ├── views-dashboard-orders.js
│           ├── views-tickets-content.js
│           └── app.js                  # Auth flow, 30s focused auto-refresh & routing
├── tests/
│   ├── domain-and-security.test.js     # Pure business rules & SHA-256 hashing tests
│   └── storage-and-api.test.js         # Storage encryption & API dispatcher tests
├── electron-builder.json               # Windows NSIS installer configuration
├── SETUP.md                            # One-time Sheets & Apps Script setup guide
└── QA_CHECKLIST.md                     # Manual QA verification checklist
```

---

## Exact Setup Steps (In Order)

### Step 1 — Configure Google Sheets & Apps Script Backend
Complete all 5 steps in [SETUP.md](./SETUP.md):
1. Create the private `Admins` and `Log` spreadsheets and confirm public sheet IDs (`Orders`, `Tickets`, `Pricing`, `Promos`, `Methods`, `Reviews`, `Works`, `Guides`).
2. Add the Script Properties (`REVIEWS_SHEET_ID`, `WORKS_SHEET_ID`, `GUIDES_SHEET_ID`, `ADMINS_SHEET_ID`, `LOG_SHEET_ID`, `LOGIN_MODE`).
3. Add `backend/Admin.gs` to your Apps Script project and add the `if (isAdminRequest(data)) return handleAdminPost(data);` branch in `doPost(e)`.
4. Run `createFirstAdminFromEditor()` once from the Apps Script editor to hash and store your `owner` account.
5. Deploy a new version of the Apps Script Web App and copy its `https://script.google.com/macros/s/.../exec` URL.

### Step 2 — Install Local Development Dependencies
Requires **Node.js 20+** on Windows:

```powershell
npm install
```

### Step 3 — Run Automated Unit Tests
```powershell
npm test
```

### Step 4 — Launch FORMIS Admin in Development Mode
```powershell
npm start
```
1. On the login card, click **Configure Apps Script Endpoint**, paste your `/exec` Web App URL, and click **Save Endpoint URL**.
2. Sign in with your administrator username and password, then enter the 4-digit Telegram verification code (or static PIN if `LOGIN_MODE=pin`).

### Step 5 — Build the Windows NSIS Installer
```powershell
npm run dist
```
The packaged Windows installer (`FORMIS-Admin-Setup-1.0.0.exe`) is written to `dist/`.
