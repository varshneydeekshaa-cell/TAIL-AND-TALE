# CollabSphere (Microproject)

CollabSphere is a student/faculty project portal with an Express backend, local SQLite storage for app data, and Supabase-integrated authentication.

## Features
- Sign in / Register (Supabase Auth via backend API)
- Student and faculty account flows
- Project/team matching, faculty recommendations, and community chat (local app data)

## Prerequisites
- [Node.js](https://nodejs.org/) (LTS recommended, includes npm)
- Internet access for Supabase login/registration and for `npm install`
- A Supabase project with Email auth enabled (URL + anon/publishable key)

## Setup
1. **Get the project files**
   - Clone/download this folder and open a terminal in the project directory.

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Configure Supabase keys (recommended)**
   - The app includes default Supabase configuration in `server.js` and `supabaseClient.js`, but for your own Supabase project create a `.env` file:
   ```bash
   cp .env.example .env
   ```
   - Edit `.env` and set:
     - `SUPABASE_URL=https://<your-project-ref>.supabase.co`
     - `SUPABASE_ANON_KEY=<your-anon-or-publishable-key>` (or `SUPABASE_PUBLISHABLE_KEY`)
   - Supabase Dashboard: **Project Settings → API** to find these values.

4. **Start the backend** (keep this terminal window open)
   ```bash
   npm start
   ```
   - Server runs at `http://localhost:3000` (API: `http://localhost:3000/api`).
   - On Windows, if `npm` is not recognized, reinstall Node.js and reopen the terminal.

5. **Open the app**
   - Recommended: open **http://localhost:3000/** in a browser after starting the server.
   - You can also open `Micro6.html` directly, but the backend must still be running on the same device.
   - Use **Register** / **Sign in** to access the portal.

## Notes for demos/sharing
- **Supabase Auth behavior:** if your Supabase project has email confirmation enabled, new users may need to confirm their email before signing in. For quick demos, you can adjust this in Supabase Dashboard → **Authentication** → **Providers** → **Email**.
- **Rate limits:** Supabase may rate-limit signup/verification emails. If you hit `email rate limit exceeded`, wait/retry or adjust limits in Supabase Dashboard → **Authentication** → **Rate Limits**. (This project also includes a local fallback for rate-limited registration so testing can continue.)
- **Local data:** projects, profiles, and chat messages are stored locally in `collabsphere.db` (SQLite) in the project folder. Delete this file to reset local app data (Supabase user accounts are not deleted).
- **Multiple devices:** if you share this project, each person runs their own local server/database. If everyone uses the same Supabase project keys, authentication is against that shared Supabase project; local profile/project/chat data remains on each machine unless you change the architecture.
- **Do not commit secrets:** keep `.env` private (already in `.gitignore`).

## Troubleshooting
- **Register/Sign in button does nothing or shows "Cannot reach the server":**
  - Make sure the backend is running (`npm start`) and the terminal shows `CollabSphere running at http://localhost:3000`.
  - Open **http://localhost:3000/** instead of only double-clicking `Micro6.html`.
  - Check the browser developer console (F12 → Console/Network) for errors and the server terminal for request logs/errors.
  - If port 3000 is in use, stop the other app or set a different `PORT` in `.env` (and open that port).
- **`npm install` fails on `sqlite3`:** ensure Node.js (LTS) is installed correctly; on some systems native build tools may be required (macOS Xcode Command Line Tools, Windows "Desktop development with C++"/Build Tools, or Linux `build-essential` and Python).
- **Port already in use:** change `PORT` in `.env` or stop the process using port 3000.
- **Login/register errors from Supabase:** check the terminal running `npm start` and verify Supabase URL/key, Auth provider settings, email confirmation, and rate limits in Supabase Dashboard.
- **"Email already registered":** try **Sign in** with that email/password, or use a different email. (Local demo data is stored per device in `collabsphere.db`.)
