import { Router } from 'express';
import { id, readStore, writeStore } from './store.js';

const router = Router();
router.get('/', async (_req, res) => {
  try { res.json((await readStore('leads')).sort((a, b) => new Date(b.capturedAt || b.callbackAt || 0) - new Date(a.capturedAt || a.callbackAt || 0))); }
  catch (error) { console.error('[GET /api/leads]', error.message); res.status(500).json({ error: 'Could not read leads.' }); }
});
router.post('/', async (req, res) => {
  try {
    const { name, phone, courseInterest, mode = 'inbound', callId } = req.body || {};
    if (!name?.trim() || !phone?.trim()) return res.status(400).json({ error: 'Name and phone are required.' });
    const leads = await readStore('leads');
    const record = { id: id('lead'), name: name.trim(), phone: phone.trim(), courseInterest: courseInterest?.trim() || 'Not specified', mode, callId: callId || null, capturedAt: new Date().toISOString(), callback: null };
    leads.push(record); await writeStore('leads', leads); res.status(201).json(record);
  } catch (error) { console.error('[POST /api/leads]', error.message); res.status(500).json({ error: 'Could not save the lead.' }); }
});
router.post('/callbacks', async (req, res) => {
  try {
    const { leadId, name, phone, date, time, reason = '', callId } = req.body || {};
    if (!date?.trim() || !time?.trim()) return res.status(400).json({ error: 'Callback date and time are required.' });
    const leads = await readStore('leads');
    let record = leads.find((lead) => lead.id === leadId) || leads.find((lead) => phone && lead.phone === phone) || leads.find((lead) => name && lead.name.toLowerCase() === name.toLowerCase());
    const callback = { id: id('callback'), date: date.trim(), time: time.trim(), reason: reason.trim(), callbackAt: new Date().toISOString() };
    if (record) { record.callback = callback; if (callId) record.callId = callId; }
    else { record = { id: id('callback_lead'), name: name?.trim() || 'Prospective student', phone: phone?.trim() || 'Not captured', courseInterest: 'Not specified', callId: callId || null, capturedAt: new Date().toISOString(), callback, standaloneCallback: true }; leads.push(record); }
    await writeStore('leads', leads); res.status(201).json(record);
  } catch (error) { console.error('[POST /api/callbacks]', error.message); res.status(500).json({ error: 'Could not save the callback.' }); }
});
export default router;
