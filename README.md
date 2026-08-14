# Radiant College — AI Admissions Voice Agent

## Design plan

**Public experience — “Radiant Signal”**

- Palette: Ink `#11233B`, electric blue `#3B6CFF`, lime `#BEFF74`, mist `#EFF4FA`, sky `#BCE6FF`, live teal `#22C7A8`.
- Type: Space Grotesk for display and Manrope for body copy.
- Layout: an asymmetric editorial signal-grid: oversized copy lives beside a live admissions panel, with fine grid lines and offset cards tying each section together.
- Signature: the Aanya Orbit — a central, animated three-ring voice visual whose color and tempo signal idle, listening, and speaking states.

**Admissions Console — “Graphite Ops”**

- Palette is scoped to `.console`: shell `#0A0A0B`, sidebar `#111113`, surface `#151517`, border `#242428`, text `#F2F2F3`, muted `#9A9A9E`, success `#79B58B`, alert `#CB7882`.
- Tight, high-density Manrope interface with a persistent sidebar, restrained semantic badges, white primary actions, and designed empty states.

## Run

1. Copy `server/.env.example` to `server/.env` and add a Gemini API key as `GEMINI_API_KEY`.
2. `npm install && npm --prefix server install && npm --prefix client install`
3. `npm run dev`
4. Open `http://localhost:5180`; staff console: `http://localhost:5180/console`.

The backend runs on port 3199. The Vite dev server proxies `/api` to it. The health check at `/api/health` confirms Gemini, Twilio, and SQLite status.

## Production deployment

This app serves the built client and API from one Express process. Its persistent state is SQLite at `DATABASE_PATH`; mount a persistent volume at `/data` when using Docker. Do not run more than one API replica against the same SQLite file.

1. Set `NODE_ENV=production`, `GEMINI_API_KEY`, `DATABASE_PATH`, `UPLOADS_DIR`, and, if the frontend is hosted separately, `CLIENT_ORIGIN`.
2. For Twilio, set every Twilio variable in `server/.env.example` and use the public HTTPS deployment URL as `PUBLIC_BASE_URL`.
3. Build and run with `npm run start:prod`, or build the included container: `docker build -t mrunmay-agent .` then `docker run --env-file server/.env -p 3001:3001 -v mrunmay-data:/data mrunmay-agent`.
4. Verify `https://YOUR_DOMAIN/api/health` returns `ok: true` before configuring the Twilio webhook.

## Telephone admissions bot

The project includes a Twilio telephone workflow. Twilio performs speech-to-text and text-to-speech during the phone call; Gemini reasons over the resulting conversation and captures leads, callbacks, and application requests.

1. Create a Twilio Voice-capable phone number and a public HTTPS address for the local server (for example, a tunnel while developing). A regular `localhost` address cannot receive phone-provider webhooks.
2. Add these values to `server/.env`: `PUBLIC_BASE_URL`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`, and a long random `TELEPHONY_ADMIN_TOKEN`. Keep `TWILIO_VALIDATE_SIGNATURE=true` in production.
3. In the Twilio phone-number configuration, set the incoming Voice webhook to `POST https://YOUR_PUBLIC_URL/api/telephony/voice`.
4. Restart `npm run dev`, then call the Twilio number. For a controlled outbound call, an authenticated client may post an E.164 `to` number to `/api/telephony/outbound` with the `x-telephony-admin-token` header.

When a caller explicitly asks to apply and their name, phone number, and programme are known, the bot creates a private application draft. With Twilio SMS configured, it sends that caller the secure upload link. The same intake form is available at `http://localhost:5173/apply`; it accepts up to six PDF, JPG, PNG, or WEBP files (8 MB each), saves them outside the public web root, and asks Gemini to extract only clearly visible admission facts for staff review.
