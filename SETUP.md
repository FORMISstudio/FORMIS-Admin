# One-Time Backend & Sheets Setup Guide (`FORMIS Admin`)

Follow these steps once to prepare the Google Sheets, Script Properties, Apps Script deployment, and initial `owner` administrator account without affecting the live `formis.space` endpoints.

---

## 1. Prepare Google Sheets

Ensure you have the following Google Spreadsheets ready. Copy each spreadsheet's ID from its URL (`https://docs.google.com/spreadsheets/d/<SHEET_ID>/edit`).

### Existing Sheets (Keep As-Is)
Verify row 1 headers (case-insensitive):
- **Orders** (`ORDERS_SHEET_ID`): `order`, `username`, `amount`, `usd`, `rub`, `payment`, `paid`, `deposit-paid`, `stage`, `payment-type`, `cert`, `download-code`, `country`, `created`, `reminded`
- **Tickets** (`TICKETS_SHEET_ID`): `ticket`, `type`, `message`, `reply`, `created`
- **Pricing** (`PRICING_SHEET_ID`): `title`, `description`, `price`, `type`, `usd`, `rub`
- **Promos** (`PROMOS_SHEET_ID`): `code`, `discount`
- **Methods** (`METHODS_SHEET_ID`): `countries`, `method`, `title`, `details`, `steps`, `note`

### Public Content Sheets (Verify Headers)
- **Reviews** (`REVIEWS_SHEET_ID`): `username`, `review`, `link`
- **Works** (`WORKS_SHEET_ID`): `title`, `link`
- **Guides** (`GUIDES_SHEET_ID`): `title`, `text`

### New Private Admin Sheets (Create & Restrict Sharing)
Create two **private** Google Spreadsheets accessible **only** to the Google account running your Apps Script:

1. **Admins** (`ADMINS_SHEET_ID`) — name the first tab `Admins` and set row 1 headers (or leave completely empty; `Admin.gs` initializes headers automatically):
   `username | password-hash | salt | role | telegram-chat-id | active | failed | locked-until | pin-hash | pin-salt`
2. **Log** (`LOG_SHEET_ID`) — name the first tab `Log` and set row 1 headers (or leave empty):
   `time | admin | action | table | key | column | old | new`

---

## 2. Configure Script Properties

Open your existing `formis.space` Google Apps Script project:
1. Go to **Project Settings** (gear icon on the left) → **Script Properties**.
2. Keep your existing properties (`ORDERS_SHEET_ID`, `PRICING_SHEET_ID`, `PROMOS_SHEET_ID`, `METHODS_SHEET_ID`, `TICKETS_SHEET_ID`, `BOT_TOKEN`, `CHAT_ID`).
3. Add the following new Script Properties:

| Property | Value |
| --- | --- |
| `REVIEWS_SHEET_ID` | Spreadsheet ID of the Reviews sheet |
| `WORKS_SHEET_ID` | Spreadsheet ID of the Works sheet |
| `GUIDES_SHEET_ID` | Spreadsheet ID of the Guides sheet |
| `ADMINS_SHEET_ID` | Spreadsheet ID of the private `Admins` sheet |
| `LOG_SHEET_ID` | Spreadsheet ID of the private `Log` sheet |
| `LOGIN_MODE` | `telegram_otp` (default) or `pin` |

---

## 3. Add `Admin.gs` & Route Admin Requests in `doPost(e)`

1. In the Apps Script **Editor**, click **+** next to Files → **Script**, name it `Admin`, and paste the full contents of `backend/Admin.gs`.
2. In your existing `doPost(e)` handler (in `Code.gs`), add **one branch** right after parsing the incoming JSON body so all public endpoints (`orders`, `tickets`, `methods`, `certs`, `paid`, public `verify`) stay completely untouched:

```javascript
function doPost(e) {
  const data = JSON.parse((e && e.postData && e.postData.contents) || '{}');

  if (isAdminRequest(data)) {
    return handleAdminPost(data);
  }

  // Keep all existing public formis.space logic below untouched
}
```

> Note: `isAdminRequest(data)` distinguishes admin `verify` (`{ action: "verify", challengeId, code }`) from public site `verify` calls automatically, so public order/download verification continues working identically.

---

## 4. Create the First Administrator Account

Never type plain-text passwords into source code or Google Sheets. Instead:

1. In **Project Settings → Script Properties**, add these temporary bootstrap properties:
   - `BOOTSTRAP_ADMIN_USER`: e.g. `owner`
   - `BOOTSTRAP_ADMIN_PASSWORD`: a strong password (minimum 8 characters)
   - `BOOTSTRAP_ADMIN_CHAT_ID`: your numeric Telegram Chat ID (start a chat with your studio bot first so it can message you)
   - `BOOTSTRAP_ADMIN_PIN`: *(optional)* 4-digit PIN (e.g. `4829`) if you ever switch `LOGIN_MODE` to `pin`
2. Return to the **Editor**, select `Admin.gs`, choose `createFirstAdminFromEditor` in the toolbar function dropdown, and click **Run** (grant permissions if prompted).
3. `createFirstAdminFromEditor()` generates random 16-byte salts, hashes the password (and optional PIN) with 10,000 rounds of SHA-256, writes the row to the `Admins` sheet, and **automatically deletes** `BOOTSTRAP_ADMIN_PASSWORD` and `BOOTSTRAP_ADMIN_PIN` from Script Properties.
4. Remove `BOOTSTRAP_ADMIN_USER` and `BOOTSTRAP_ADMIN_CHAT_ID` from Script Properties once finished.

To add more admins later, repeat with a new `BOOTSTRAP_ADMIN_USER` (and change `role` from `owner` to `admin` in the `Admins` sheet if needed) or call `upsertAdminAccount({ username, password, role, telegramChatId, pin })`.

---

## 5. Deploy Updated Web App Revision

1. Click **Deploy → Manage deployments** in the Apps Script top-right bar.
2. Click the pencil (**Edit**) icon on your active Web App deployment (so your existing `/exec` URL does not change, or create a new deployment if desired).
3. Under **Version**, select **New version**, keep **Execute as: Me** and **Who has access: Anyone**, and click **Deploy**.
4. Copy the `https://script.google.com/macros/s/.../exec` Web App URL and paste it into **FORMIS Admin** on first launch.

---

## 6. Optional: Automatic 2-Day Reminder / 5-Day Cancellation Trigger

Dashboard highlights unpaid `Received` orders after 2 days (reminder due) and 5 days (cancellation due). If you also want Apps Script to automatically stamp `reminded` / move 5-day unpaid `Received` orders to `Cancelled` on a schedule:
1. Open **Triggers** (clock icon) in Apps Script.
2. Click **+ Add Trigger** → function `runReceivedOrdersSweep`, event source **Time-driven**, **Hour timer** → **Every 6 hours**.
