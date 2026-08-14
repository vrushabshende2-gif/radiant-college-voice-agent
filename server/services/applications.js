import crypto from 'node:crypto';
import { id, readStore, writeStore } from '../routes/store.js';

export async function createApplicationDraft({ name = '', phone = '', email = '', courseInterest = '', source = 'website', callSid = null } = {}) {
  const applications = await readStore('applications');
  const application = {
    id: id('application'),
    accessToken: crypto.randomBytes(24).toString('base64url'),
    name: name.trim(),
    phone: phone.trim(),
    email: email.trim(),
    courseInterest: courseInterest.trim(),
    source,
    callSid,
    status: 'draft',
    documents: [],
    extractedFields: {},
    extractionWarnings: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    submittedAt: null
  };
  applications.push(application);
  await writeStore('applications', applications);
  return application;
}

export async function findApplication(idValue) {
  const applications = await readStore('applications');
  return applications.find((application) => application.id === idValue) || null;
}

export async function listApplications() {
  const applications = await readStore('applications');
  return applications.sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt));
}

export async function updateApplication(idValue, update) {
  const applications = await readStore('applications');
  const index = applications.findIndex((application) => application.id === idValue);
  if (index < 0) return null;
  const next = { ...applications[index], ...update, updatedAt: new Date().toISOString() };
  applications[index] = next;
  await writeStore('applications', applications);
  return next;
}

export function publicApplication(application) {
  if (!application) return null;
  const { accessToken, documents, ...safe } = application;
  return { ...safe, documents: documents.map(({ storedName, ...document }) => document) };
}
