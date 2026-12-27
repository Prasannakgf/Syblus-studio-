# Aviator Signal Analyzer Pro — Vercel + Telegram Integration

Zero-modification, backend-secured Telegram Bot API integration ready for **Vercel** (`vercel.com`).

## What Happens When You Click Generate

1. Sends `🛎️ GET READY FOR THE SIGNAL ‼️🚨` to your Telegram channel.
2. Waits **1 second**.
3. Sends a clean **IST** message:
   ```text
   🎯 Signal: 8.82x
   ⏰ Time: 11:56:59 IST
   🕒 Generated: 2026-12-27 11:55:59 IST
   ```
- Skips the page's `DOMContentLoaded` auto-start run (only real clicks on **GENERATE SIGNAL & TIME** send).
- Cancels pending sends if **Reset** is clicked before generation finishes.
- Blocks duplicate messages (client `sessionStorage` + backend `idempotencyKey` & SHA-256 content fingerprint).
- Keeps `TELEGRAM_BOT_TOKEN` securely on the server inside Vercel Environment Variables.

## Easy Deploy to Vercel

1. **Upload / Push** this folder to a GitHub repo (or deploy via `npx vercel --prod`).
2. Open **[vercel.com](https://vercel.com)** → **Add New → Project** → import that repo.
   - `vercel.json` automatically serves `public/` and exposes `/api/send-telegram`.
3. Go to **Project → Settings → Environment Variables** and add:
   - `TELEGRAM_BOT_TOKEN` = your bot token from `@BotFather` *(rotate if previously shared in chat!)*
   - `TELEGRAM_CHANNEL_ID` = `-1004445974068`
   - *(Optional)* `DISPLAY_TIMEZONE` = `Asia/Kolkata` (default — prints cleanly as **`IST`**, never `"Asia/Kolkata"`)
4. **Deploy / Redeploy** the project so the Environment Variables take effect.
5. Open your live `.vercel.app` site and click **GENERATE SIGNAL & TIME**.

## Run Local Tests

```bash
npm test
```
