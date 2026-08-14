import crypto from 'node:crypto';
import { Router } from 'express';
import { id, readStore, writeStore } from './store.js';
import { createApplicationDraft } from '../services/applications.js';
import { runTelephoneAgent } from '../services/gemini.js';

const router = Router();
const voice = process.env.TWILIO_TTS_VOICE || 'Google.en-IN-Chirp3-HD-Fenrir';
const language = process.env.TWILIO_LANGUAGE || 'en-IN';
const hindiVoice = process.env.TWILIO_HINDI_TTS_VOICE || 'Google.hi-IN-Chirp3-HD-Fenrir';

const escapeXml = (value = '') => String(value).replace(/[<>&"']/g, (character) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;' }[character]));
const publicBaseUrl = (req) => (process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
const telephoneUrl = (req, path) => `${publicBaseUrl(req)}${path}`;
const twiml = (body) => `<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`;

function gatherResponse(req, prompt) {
  const action = telephoneUrl(req, '/api/telephony/input');
  const safePrompt = escapeXml(String(prompt).slice(0, 900));
  const isHindi = /[\u0900-\u097F]/u.test(prompt);
  const speechLanguage = isHindi ? 'hi-IN' : language;
  const speechVoice = isHindi ? hindiVoice : voice;
  return twiml(`<Gather input="speech dtmf" action="${escapeXml(action)}" method="POST" language="${speechLanguage}" speechTimeout="auto" timeout="6" actionOnEmptyResult="true"><Say voice="${speechVoice}" language="${speechLanguage}">${safePrompt}</Say></Gather><Redirect method="POST">${escapeXml(action)}</Redirect>`);
}

function readTwilioRequest(req) {
  if (process.env.TWILIO_VALIDATE_SIGNATURE !== 'true') return true;
  const signature = req.get('x-twilio-signature');
  if (!signature || !process.env.TWILIO_AUTH_TOKEN || !process.env.PUBLIC_BASE_URL) return false;
  const url = `${publicBaseUrl(req)}${req.originalUrl}`;
  const payload = `${url}${Object.keys(req.body || {}).sort().map((key) => `${key}${req.body[key]}`).join('')}`;
  const expected = crypto.createHmac('sha1', process.env.TWILIO_AUTH_TOKEN).update(payload).digest('base64');
  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(signature);
  return expectedBuffer.length === actualBuffer.length && crypto.timingSafeEqual(expectedBuffer, actualBuffer);
}

async function getSession(callSid, from = '', direction = 'inbound') {
  const sessions = await readStore('telephony_sessions');
  let session = sessions.find((item) => item.callSid === callSid);
  if (!session) {
    session = { id: id('phone_session'), callSid, from, direction, history: [], lead: { phone: from }, leadCaptured: false, callbackCaptured: false, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    sessions.push(session);
    await writeStore('telephony_sessions', sessions);

    const calls = await readStore('calls');
    calls.push({ id: id('call'), externalId: callSid, mode: direction, channel: 'Twilio Voice STT/TTS', startedAt: new Date().toISOString(), endedAt: null, durationSeconds: 0, outcome: 'active', transcript: [], leadCaptured: false });
    await writeStore('calls', calls);
  }
  return session;
}

async function saveSession(session) {
  const sessions = await readStore('telephony_sessions');
  const index = sessions.findIndex((item) => item.callSid === session.callSid);
  if (index >= 0) {
    sessions[index] = { ...session, updatedAt: new Date().toISOString() };
    await writeStore('telephony_sessions', sessions);
  }
}

async function persistLead(session) {
  const { name, phone, courseInterest } = session.lead;
  if (session.leadCaptured || !name?.trim() || !phone?.trim() || !courseInterest?.trim()) return false;
  const leads = await readStore('leads');
  const record = { id: id('lead'), name: name.trim(), phone: phone.trim(), courseInterest: courseInterest.trim(), mode: session.direction, callId: session.callSid, capturedAt: new Date().toISOString(), callback: null };
  leads.push(record);
  await writeStore('leads', leads);
  session.leadCaptured = true;
  session.leadId = record.id;
  return true;
}

async function persistCallback(session, callback) {
  if (session.callbackCaptured || !callback?.date?.trim() || !callback?.time?.trim()) return false;
  const leads = await readStore('leads');
  const record = leads.find((lead) => lead.id === session.leadId) || leads.find((lead) => lead.phone === session.lead.phone);
  const entry = { id: id('callback'), date: callback.date.trim(), time: callback.time.trim(), reason: callback.reason?.trim() || '', callbackAt: new Date().toISOString() };
  if (record) record.callback = entry;
  else leads.push({ id: id('callback_lead'), name: session.lead.name || 'Prospective student', phone: session.lead.phone || 'Not captured', courseInterest: session.lead.courseInterest || 'Not specified', mode: session.direction, callId: session.callSid, capturedAt: new Date().toISOString(), callback: entry, standaloneCallback: true });
  await writeStore('leads', leads);
  session.callbackCaptured = true;
  return true;
}

async function sendApplicationLink(phone, url) {
  if (!process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN || !process.env.TWILIO_PHONE_NUMBER || !/^\+\d{8,15}$/.test(phone || '')) return false;
  const auth = Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');
  const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: phone, From: process.env.TWILIO_PHONE_NUMBER, Body: `Radiant College application upload: ${url}` })
  });
  return response.ok;
}

router.post('/voice', async (req, res) => {
  try {
    if (!readTwilioRequest(req)) return res.status(403).send('Invalid Twilio signature.');
    const callSid = req.body?.CallSid || id('call');
    const direction = req.query.mode === 'outbound' || req.body?.Direction === 'outbound-api' ? 'outbound' : 'inbound';
    await getSession(callSid, req.body?.From || '', direction);
    const opening = direction === 'outbound' ? "Hi, Master Mrunmay here from St. Vincent Pallotti College of Engg & Tech. You recently showed interest in our programmes. How can I help today?" : 'Hi, Master Mrunmay here from St. Vincent Pallotti College of Engg & Tech. Thanks for calling. How can I help today?';
    res.type('text/xml').send(gatherResponse(req, opening));
  } catch (error) {
    console.error('[POST /api/telephony/voice]', error.message);
    res.type('text/xml').status(500).send(twiml('<Say>We are unable to start the admissions assistant right now. Please try again shortly.</Say>'));
  }
});

router.post('/input', async (req, res) => {
  try {
    if (!readTwilioRequest(req)) return res.status(403).send('Invalid Twilio signature.');
    const callSid = req.body?.CallSid || id('call');
    const callerText = String(req.body?.SpeechResult || req.body?.Digits || '').trim();
    const session = await getSession(callSid, req.body?.From || '');
    if (!callerText) return res.type('text/xml').send(gatherResponse(req, 'I did not catch that. Please say your question again.'));

    session.history.push({ role: 'user', text: callerText, at: new Date().toISOString() });
    let result;
    try {
      result = await runTelephoneAgent({ history: session.history, callerText, knownLead: session.lead });
    } catch (error) {
      console.error('[POST /api/telephony/input] Gemini:', error.message);
      result = { reply: 'I am having trouble retrieving that right now. A counselor can follow up with you shortly.', lead: {}, callback: {}, startApplication: false };
    }

    session.lead = { ...session.lead, ...Object.fromEntries(Object.entries(result.lead).filter(([, value]) => typeof value === 'string' && value.trim())) };
    await persistLead(session);
    await persistCallback(session, result.callback);

    let reply = result.reply;
    if (result.startApplication && session.lead.name && session.lead.phone && session.lead.courseInterest && !session.applicationId) {
      const application = await createApplicationDraft({ ...session.lead, source: 'telephone', callSid });
      session.applicationId = application.id;
      const url = `${publicBaseUrl(req)}/apply?draft=${application.id}&token=${application.accessToken}`;
      const sent = await sendApplicationLink(session.lead.phone, url).catch((error) => { console.error('[POST /api/telephony/input] SMS:', error.message); return false; });
      reply = sent ? `${reply} I have sent a secure document-upload link to this phone number.` : `${reply} I have prepared an application draft. Our admissions team can share the secure document-upload link with you.`;
    }

    session.history.push({ role: 'assistant', text: reply, at: new Date().toISOString() });
    await saveSession(session);
    return res.type('text/xml').send(gatherResponse(req, reply));
  } catch (error) {
    console.error('[POST /api/telephony/input]', error.message);
    return res.type('text/xml').status(500).send(twiml('<Say>We are unable to continue this call right now. Please try again shortly.</Say>'));
  }
});

router.post('/status', async (req, res) => {
  try {
    if (!readTwilioRequest(req)) return res.status(403).send('Invalid Twilio signature.');
    const calls = await readStore('calls');
    const record = calls.find((call) => call.externalId === req.body?.CallSid);
    if (record && ['completed', 'busy', 'failed', 'no-answer', 'canceled'].includes(req.body?.CallStatus)) {
      const end = new Date();
      record.endedAt = end.toISOString();
      record.durationSeconds = Math.max(0, Math.round((end - new Date(record.startedAt)) / 1000));
      record.outcome = req.body.CallStatus === 'completed' ? 'completed' : 'failed';
      await writeStore('calls', calls);
    }
    return res.sendStatus(204);
  } catch (error) {
    console.error('[POST /api/telephony/status]', error.message);
    return res.sendStatus(500);
  }
});

router.post('/outbound', async (req, res) => {
  try {
    if (!process.env.TELEPHONY_ADMIN_TOKEN || req.get('x-telephony-admin-token') !== process.env.TELEPHONY_ADMIN_TOKEN) return res.status(403).json({ error: 'Telephony admin authorization is required.' });
    const { to } = req.body || {};
    if (!/^\+\d{8,15}$/.test(to || '')) return res.status(400).json({ error: 'Use an E.164 destination number, for example +919876543210.' });
    if (!process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN || !process.env.TWILIO_PHONE_NUMBER || !process.env.PUBLIC_BASE_URL) return res.status(503).json({ error: 'Twilio credentials and PUBLIC_BASE_URL must be configured first.' });
    const auth = Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}/Calls.json`, {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: to, From: process.env.TWILIO_PHONE_NUMBER, Url: `${process.env.PUBLIC_BASE_URL.replace(/\/$/, '')}/api/telephony/voice?mode=outbound`, StatusCallback: `${process.env.PUBLIC_BASE_URL.replace(/\/$/, '')}/api/telephony/status` })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) return res.status(502).json({ error: 'Twilio could not start the outbound call.' });
    return res.status(201).json({ callSid: payload.sid, status: payload.status });
  } catch (error) {
    console.error('[POST /api/telephony/outbound]', error.message);
    return res.status(500).json({ error: 'Could not start the outbound call.' });
  }
});

export default router;
