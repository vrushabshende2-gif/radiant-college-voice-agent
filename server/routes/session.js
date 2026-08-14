import { Router } from 'express';
import { BASE_INSTRUCTIONS, WEBSITE_AUTOMATION_INSTRUCTIONS, openingFor } from '../constants.js';

const router = Router();
const model = 'gemini-3.1-flash-live-preview';

const instructionsFor = (mode) => `${BASE_INSTRUCTIONS}${WEBSITE_AUTOMATION_INSTRUCTIONS}

OPENING LINE — say this as your first response: ${openingFor(mode)}`;

router.get('/', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({ error: 'Server is missing GEMINI_API_KEY. Add it to server/.env and restart.' });
    }

    const mode = req.query.mode === 'outbound' ? 'outbound' : 'inbound';
    const now = Date.now();
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/auth_tokens', {
      method: 'POST',
      headers: {
        'x-goog-api-key': process.env.GEMINI_API_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        uses: 1,
        expireTime: new Date(now + 30 * 60 * 1000).toISOString(),
        newSessionExpireTime: new Date(now + 60 * 1000).toISOString()
      })
    });
    const payload = await response.json().catch(() => ({}));

    if (!response.ok || !payload.name) {
      console.error('[GET /api/session] Gemini:', response.status, payload?.error?.message || payload?.error?.status || 'Unknown error');
      return res.status(502).json({ error: 'Gemini could not create a secure voice session. Check that this API key has Gemini Live API access and available quota.' });
    }

    return res.json({ token: payload.name, model, instructions: instructionsFor(mode) });
  } catch (error) {
    console.error('[GET /api/session]', error.message);
    return res.status(500).json({ error: 'Unable to start the voice session. Please try again.' });
  }
});

export default router;
