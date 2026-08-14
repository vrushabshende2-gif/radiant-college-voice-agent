import express from 'express';
import cors from 'cors';
import 'dotenv/config';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import sessionRouter from './routes/session.js';
import leadsRouter from './routes/leads.js';
import callsRouter from './routes/calls.js';
import websiteRouter from './routes/website.js';
import applicationsRouter from './routes/applications.js';
import telephonyRouter from './routes/telephony.js';
import { databaseHealth } from './routes/store.js';

const isProduction = process.env.NODE_ENV === 'production';
const configuredOrigins = (process.env.CLIENT_ORIGIN || '').split(',').map((origin) => origin.trim()).filter(Boolean);
const allowedOrigins = new Set(['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:5174', 'http://127.0.0.1:5174', 'http://localhost:5180', 'http://127.0.0.1:5180', ...configuredOrigins]);
const twilioValues = ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_PHONE_NUMBER', 'PUBLIC_BASE_URL'];
const configuredTwilioValues = twilioValues.filter((key) => Boolean(process.env[key]));

if (isProduction && !process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is required when NODE_ENV=production.');
if (configuredTwilioValues.length > 0 && configuredTwilioValues.length < twilioValues.length) {
  throw new Error(`Twilio is partially configured. Set all of: ${twilioValues.join(', ')}.`);
}
if (isProduction && process.env.PUBLIC_BASE_URL && !/^https:\/\//.test(process.env.PUBLIC_BASE_URL)) {
  throw new Error('PUBLIC_BASE_URL must use HTTPS in production.');
}

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    return callback(new Error('Origin is not allowed by CORS.'));
  }
}));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false }));
app.get('/api/health', (_req, res) => {
  const database = databaseHealth();
  res.status(database.connected ? 200 : 503).json({
    ok: database.connected,
    realtimeConfigured: Boolean(process.env.GEMINI_API_KEY),
    telephonyConfigured: configuredTwilioValues.length === twilioValues.length,
    provider: 'gemini',
    database
  });
});
app.use('/api/session', sessionRouter);
app.use('/api/leads', leadsRouter);
app.use('/api', leadsRouter);
app.use('/api/calls', callsRouter);
app.use('/api/website', websiteRouter);
app.use('/api/applications', applicationsRouter);
app.use('/api/telephony', telephonyRouter);
app.use((err, _req, res, _next) => { console.error('[Unhandled route error]', err.message); res.status(500).json({ error: 'Unexpected server error.' }); });

const clientDirectory = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'client', 'dist');
if (fs.existsSync(clientDirectory)) {
  app.use(express.static(clientDirectory, { index: false, maxAge: isProduction ? '1h' : 0 }));
  app.use('/api', (_req, res) => res.status(404).json({ error: 'API endpoint not found.' }));
  app.get('*', (_req, res) => res.sendFile(path.join(clientDirectory, 'index.html')));
}

const port = Number(process.env.PORT) || 3001;
if (!process.env.GEMINI_API_KEY) console.warn('GEMINI_API_KEY is missing. Voice sessions will be unavailable until server/.env is configured.');
app.listen(port, () => console.log(`Radiant server listening at http://localhost:${port}`));
