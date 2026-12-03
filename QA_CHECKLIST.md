# Manual QA Checklist (`FORMIS Admin`)

Run through this checklist before distributing a new Windows build.

---

## 1. Electron Security & Hardening
- [ ] Open DevTools in a dev run (`mainWindow.webContents.openDevTools()` temporarily) and confirm `window.require`, `process`, and `Buffer` are `undefined` in the renderer (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`).
- [ ] Confirm zero Content-Security-Policy warnings appear in the console when hovering cards (spotlight), opening drawers, or switching views.
- [ ] Attempt to load an external image or `fetch('https://example.com')` from DevTools console — verify CSP (`connect-src 'none'`) and `webRequest.onBeforeRequest` block it immediately.
- [ ] Click `Open formis.space ↗`, `Open Pay Page ↗`, and `Open @username ↗` — verify they open in the default Windows browser over `https://`.
- [ ] Verify non-HTTPS URLs (`http://`, `file://`, `javascript:`) passed to `formisBridge.openExternal(...)` are rejected with an error toast.
- [ ] Inspect `%APPDATA%\formis-admin\`: confirm `config.json` contains **only** `webAppUrl` and `session.bin` contains encrypted binary bytes (not readable JSON or token strings).

## 2. Authentication, OTP / PIN & Lockout
- [ ] **Endpoint validation**: Try saving `http://script.google.com/...` or `https://example.com/exec` — verify validation rejects non-HTTPS or non-Apps-Script hosts.
- [ ] **Telegram OTP login** (`LOGIN_MODE = telegram_otp`): Enter valid username + password → confirm 4-digit code arrives in Telegram within seconds and 2-minute timer counts down.
- [ ] **OTP 3-attempt limit**: Enter wrong 4-digit code 3 times → confirm challenge becomes void and returns to Step 1.
- [ ] **OTP 2-minute expiry**: Wait 2 minutes on Step 2 → confirm challenge expires automatically and returns to Step 1.
- [ ] **Account lockout**: Fail password or code 5 times → confirm account locks for 15 minutes (`locked-until` populated in `Admins` sheet and audit entry recorded in `Log`).
- [ ] **PIN mode** (`LOGIN_MODE = pin`): Switch Script Property `LOGIN_MODE` to `pin` (with `pin-hash`/`pin-salt` set) → verify Step 2 prompts for static 4-digit PIN without sending Telegram OTP.
- [ ] **Session persistence & logout**: Restart the app while signed in → confirm session restores automatically without re-prompting. Click **Log Out** → confirm `session.bin` is deleted and workspace closes.

## 3. Dashboard & Sync Engine
- [ ] Verify all 5 counters (`Awaiting Deposit`, `In Progress`, `Awaiting Final Payment`, `Done This Month`, `Open Tickets`) match the Google Sheets rows.
- [ ] Click each counter card and verify it navigates directly to the matching filtered Orders or Tickets view.
- [ ] Verify **Orders Needing Action** surfaces 2-day unpaid `Received` orders (reminder due), 5-day unpaid `Received` orders (cancel due), `Done` unpaid orders, and `Done + Paid` orders missing a `download-code`.
- [ ] Focus the window for 30+ seconds and confirm `Synced HH:MM:SS` updates automatically; minimize/unfocus the window for 60 seconds and confirm background polling pauses while unfocused.

## 4. Orders Workflow & Business Rules
- [ ] **Search, Filter & Sort**: Filter by stage, deposit status, paid status, and country; sort by `Created`, `Order`, `USD / RUB`, `Stage`; verify search input keeps cursor focus while typing.
- [ ] **Deposit Math**:
  - Non-RU order (`country = US`, `usd = 249`): verify Deposit shows `$100` (`40%` rounded up) and post-deposit balance `$149`.
  - RU order (`country = RU`, `rub = 15001`): verify Deposit shows `₽7501` (`50%` rounded up) and post-deposit balance `₽7500`.
- [ ] **Deposit Checkbox Transition**: Tick `deposit-paid` on a `Received` order → confirm dialog appears → confirm stage moves `Received → In progress` and studio Telegram receives notification.
- [ ] **Paid Checkbox & Download Unlock**: Verify drawer badge shows `Download Locked` until **both** `stage === "Done"` and `paid === true`, then switches to `Download Unlocked`.
- [ ] **Links & Code Generator**: Click `Generate Download Code`, `Copy Pay Link` (`https://formis.space/pay/?order=ID`), and `Copy Download Link` (`https://formis.space/?order=ID&code=CODE`).
- [ ] **Certificate Lines**: Add, copy, and delete individual certificate lines and confirm the multiline `cert` field updates cleanly in Google Sheets.
- [ ] **Message-to-Client Helper**: Switch across all 5 templates and verify amounts and URLs populate accurately; click `Copy Telegram Message`.
- [ ] **Manual Order Creation**: Click `+ Create Order`, leave Order ID blank, save → confirm unique `FM-XXXXXX` order row appears in Google Sheets and `Log`.

## 5. Support Tickets
- [ ] Switch between `All`, `Unread`, and `Answered` tabs; verify sidebar badge matches unread count (`reply` empty).
- [ ] Click a Quick Reply Template chip, edit text, click **Send Reply** → verify `reply` cell updates in `Tickets` sheet and ticket moves to `Answered`.

## 6. Site Content Tables
- [ ] Open each tab (`Pricing`, `Methods`, `Promos`, `Reviews`, `Works`, `Guides`) and verify rows load accurately.
- [ ] Try entering non-numeric text in `usd`, `rub`, or `discount`, or lowercase symbols in `countries` → verify validation blocks invalid input.
- [ ] Add a new row, edit a multiline `steps` / `text` cell, and delete the test row → verify natural-key lookup (`countries+method`, `code`, etc.) updates the exact row even if sheet rows are reordered.

## 7. Offline Resilience, Conflict Handling & Reduced Motion
- [ ] **Unsaved Draft Preservation**: Edit an order in the drawer or type a ticket reply, disconnect Wi-Fi / network, and click **Save** → confirm error toast with **Retry** appears and your edited text remains intact (even after switching tabs). Reconnect and click **Retry** → confirm save succeeds.
- [ ] **Optimistic Conflict Detection**: Open an order in FORMIS Admin, manually change its `stage` directly in Google Sheets, then try changing `stage` in FORMIS Admin → confirm **Sheet Conflict Detected** modal appears showing expected vs. current sheet value, and clicking **Reload Sheet Value** refreshes the record cleanly.
- [ ] **Audit Log**: Open **Log** and filter by table, action, and admin username → confirm every mutation recorded `time`, `admin`, `action`, `table`, `key`, `column`, `old`, and `new`.
- [ ] **Reduced Motion**: Enable Windows *Settings → Accessibility → Visual effects → Animation effects: Off* (`prefers-reduced-motion: reduce`) → confirm fade/slide animations and cursor spotlight disable immediately.
- [ ] **Public Site Regression Check**: Submit a test public request on `formis.space` (`doGet` / `doPost` for orders, tickets, methods, certs, paid, verify) and confirm zero regressions.
