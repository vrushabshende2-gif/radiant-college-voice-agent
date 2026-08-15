import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import multer from 'multer';
import { createApplicationDraft, findApplication, listApplications, publicApplication, updateApplication } from '../services/applications.js';
import { extractApplicationDocuments } from '../services/gemini.js';

const router = Router();
const uploadDirectory = path.resolve(process.env.UPLOADS_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'uploads'));
const useBlobStorage = Boolean(process.env.BLOB_READ_WRITE_TOKEN);
const useMemoryUploads = Boolean(process.env.VERCEL || useBlobStorage);
let blobClient = null;
if (!useMemoryUploads) fs.mkdirSync(uploadDirectory, { recursive: true });
const allowedTypes = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
const storage = useMemoryUploads
  ? multer.memoryStorage()
  : multer.diskStorage({
      destination: uploadDirectory,
      filename: (_req, file, callback) => callback(null, `${Date.now()}-${Math.random().toString(36).slice(2)}${path.extname(file.originalname).toLowerCase()}`)
    });
const upload = multer({
  storage,
  limits: { files: 6, fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, callback) => {
    if (!allowedTypes.has(file.mimetype)) return callback(new Error('Only PDF, JPG, PNG, and WEBP documents are accepted.'));
    return callback(null, true);
  }
});


function validDraft(application, token) {
  return Boolean(application && token && application.accessToken === token);
}

async function persistDocument(file) {
  const documentId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  if (useBlobStorage) {
    if (!blobClient) blobClient = await import('@vercel/blob');
    const extension = path.extname(file.originalname).toLowerCase();
    const blob = await blobClient.put(`applications/${documentId}${extension}`, file.buffer, {
      access: 'private',
      contentType: file.mimetype
    });
    return { id: documentId, originalName: file.originalname, storedName: blob.pathname, url: blob.url, mimeType: file.mimetype, size: file.size, uploadedAt: new Date().toISOString() };
  }

  return { id: documentId, originalName: file.originalname, storedName: file.filename || documentId, mimeType: file.mimetype, size: file.size, uploadedAt: new Date().toISOString() };
}

router.post('/draft', async (req, res) => {
  try {
    const { name, phone, email, courseInterest, source = 'website', callSid = null } = req.body || {};
    if (!name?.trim() || !phone?.trim() || !courseInterest?.trim()) return res.status(400).json({ error: 'Name, phone number, and course interest are required to start an application.' });
    const application = await createApplicationDraft({ name, phone, email, courseInterest, source, callSid });
    return res.status(201).json({ application: publicApplication(application), uploadUrl: `/apply?draft=${application.id}&token=${application.accessToken}` });
  } catch (error) {
    console.error('[POST /api/applications/draft]', error.message);
    return res.status(500).json({ error: 'Could not start the application draft.' });
  }
});

router.get('/', async (_req, res) => {
  try {
    const applications = await listApplications();
    return res.json(applications.map(publicApplication));
  } catch (error) {
    console.error('[GET /api/applications]', error.message);
    return res.status(500).json({ error: 'Could not retrieve applications.' });
  }
});

router.get('/draft/:id', async (req, res) => {
  try {
    const application = await findApplication(req.params.id);
    if (!validDraft(application, req.query.token)) return res.status(404).json({ error: 'Application draft not found.' });
    return res.json({ application: publicApplication(application) });
  } catch (error) {
    console.error('[GET /api/applications/draft/:id]', error.message);
    return res.status(500).json({ error: 'Could not retrieve the application draft.' });
  }
});

router.post('/', upload.array('documents', 6), async (req, res) => {
  try {
    const { draftId, token, name, phone, email, courseInterest } = req.body || {};
    if (!name?.trim() || !phone?.trim() || !email?.trim() || !courseInterest?.trim()) return res.status(400).json({ error: 'Name, phone, email, and course interest are required.' });
    let application = draftId ? await findApplication(draftId) : null;
    if (draftId && !validDraft(application, token)) return res.status(404).json({ error: 'Application draft not found.' });
    if (!application) application = await createApplicationDraft({ name, phone, email, courseInterest, source: 'website' });

    const files = req.files || [];
    let extraction = { extractedFields: {}, documentTypes: [], warnings: [] };
    try { extraction = await extractApplicationDocuments(files); }
    catch (error) { extraction.warnings = ['Documents were saved, but automatic extraction needs staff review.']; console.error('[POST /api/applications] document extraction:', error.message); }

    const documents = await Promise.all(files.map((file) => persistDocument(file)));
    application = await updateApplication(application.id, {
      name: name.trim(),
      phone: phone.trim(),
      email: email.trim(),
      courseInterest: courseInterest.trim(),
      status: 'submitted',
      submittedAt: new Date().toISOString(),
      documents: [...application.documents, ...documents],
      extractedFields: { ...application.extractedFields, ...extraction.extractedFields },
      documentTypes: extraction.documentTypes,
      extractionWarnings: extraction.warnings
    });
    return res.status(201).json({ application: publicApplication(application) });
  } catch (error) {
    console.error('[POST /api/applications]', error.message);
    return res.status(500).json({ error: 'Could not submit the application. Your files were not processed.' });
  }
});

router.use((error, _req, res, _next) => {
  if (error instanceof multer.MulterError) return res.status(400).json({ error: 'Upload up to six PDF, JPG, PNG, or WEBP files, each no larger than 8 MB.' });
  console.error('[Application upload]', error.message);
  return res.status(400).json({ error: 'Only PDF, JPG, PNG, and WEBP documents are accepted.' });
});

export default router;
