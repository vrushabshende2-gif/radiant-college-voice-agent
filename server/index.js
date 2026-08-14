import 'dotenv/config';
import app from './app.js';

const port = Number(process.env.PORT) || 3001;
if (!process.env.GEMINI_API_KEY) console.warn('GEMINI_API_KEY is missing. Voice sessions will be unavailable until server/.env is configured.');
app.listen(port, () => console.log(`Radiant server listening at http://localhost:${port}`));
