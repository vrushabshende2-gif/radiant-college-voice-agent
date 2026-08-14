import { Router } from 'express';

const router = Router();

const programs = [
  'B.Tech Computer Science',
  'B.Tech AI & Data Science',
  'B.Tech E&TC',
  'B.Tech Cyber Security',
  'B.Tech Civil',
  'B.Tech Mechanical',
  'BBA',
  'B.Com',
  'B.Des',
  'BA Economics'
].map((name) => ({ name, summary: 'Programme available at the college.' }));

const admissions = {
  applicationWindow: 'Applications open in March and close on June 30. Classes begin in August.',
  fees: 'Fees are roughly ₹80,000-₹1.2 lakh per year.',
  scholarships: 'Merit and financial-need scholarships are available.'
};

const campus = {
  location: 'Nagpur campus',
  facilities: 'Hostels are available.',
  outcomes: '92% placement rate and a ₹6.2 LPA average package.'
};

const contact = {
  note: 'A human counselor can provide further details.'
};

router.get('/context', (_req, res) => {
  try {
    res.json({ sections: ['home', 'programs', 'admissions', 'campus', 'contact'], programs, admissions, campus, contact });
  } catch (error) {
    console.error('[GET /api/website/context]', error.message);
    res.status(500).json({ error: 'Could not retrieve website content.' });
  }
});

router.get('/programs', (req, res) => {
  try {
    const query = String(req.query.q || '').trim().toLowerCase();
    const matches = query ? programs.filter((program) => program.name.toLowerCase().includes(query)) : programs;
    res.json({ programs: matches, total: matches.length });
  } catch (error) {
    console.error('[GET /api/website/programs]', error.message);
    res.status(500).json({ error: 'Could not retrieve programs.' });
  }
});

router.get('/programs/:slug', (req, res) => {
  try {
    const target = String(req.params.slug).replace(/-/g, ' ').toLowerCase();
    const program = programs.find((item) => item.name.toLowerCase() === target);
    if (!program) return res.status(404).json({ error: 'Program not found.' });
    return res.json({ program });
  } catch (error) {
    console.error('[GET /api/website/programs/:slug]', error.message);
    return res.status(500).json({ error: 'Could not retrieve that program.' });
  }
});

router.get('/admissions', (_req, res) => {
  try { res.json({ admissions }); }
  catch (error) { console.error('[GET /api/website/admissions]', error.message); res.status(500).json({ error: 'Could not retrieve admissions information.' }); }
});

router.get('/campus', (_req, res) => {
  try { res.json({ campus }); }
  catch (error) { console.error('[GET /api/website/campus]', error.message); res.status(500).json({ error: 'Could not retrieve campus information.' }); }
});

router.get('/contact', (_req, res) => {
  try { res.json({ contact }); }
  catch (error) { console.error('[GET /api/website/contact]', error.message); res.status(500).json({ error: 'Could not retrieve contact information.' }); }
});

export default router;
