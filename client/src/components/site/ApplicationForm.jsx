import { useEffect, useMemo, useState } from 'react';
import { PROGRAMS, api, apiUrl } from '../../lib.js';

const emptyForm = { name: '', phone: '', email: '', courseInterest: '', consent: false };

export default function ApplicationForm() {
  const query = useMemo(() => new URLSearchParams(window.location.search), []);
  const [form, setForm] = useState(emptyForm);
  const [files, setFiles] = useState([]);
  const [draft] = useState({ id: query.get('draft') || '', token: query.get('token') || '' });
  const [loading, setLoading] = useState(Boolean(query.get('draft') && query.get('token')));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [application, setApplication] = useState(null);

  useEffect(() => {
    if (!draft.id || !draft.token) return;
    let active = true;
    api(`/api/applications/draft/${encodeURIComponent(draft.id)}?token=${encodeURIComponent(draft.token)}`)
      .then(({ application: existing }) => {
        if (!active) return;
        setForm((current) => ({ ...current, name: existing.name || '', phone: existing.phone || '', email: existing.email || '', courseInterest: existing.courseInterest || '' }));
      })
      .catch((requestError) => active && setError(requestError.message || 'This application link is no longer available.'))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [draft.id, draft.token]);

  const update = (event) => {
    const { name, value, checked, type } = event.target;
    setForm((current) => ({ ...current, [name]: type === 'checkbox' ? checked : value }));
  };

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!form.consent) return setError('Please confirm that Radiant College may process the details and documents you provide.');
    setSaving(true);
    try {
      const payload = new FormData();
      Object.entries(form).forEach(([key, value]) => {
        if (key !== 'consent') payload.append(key, value);
      });
      if (draft.id) payload.append('draftId', draft.id);
      if (draft.token) payload.append('token', draft.token);
      files.forEach((file) => payload.append('documents', file));
      const response = await fetch(apiUrl('/api/applications'), { method: 'POST', body: payload });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Application could not be submitted.');
      setApplication(result.application);
    } catch (requestError) {
      setError(requestError.message || 'Application could not be submitted.');
    } finally {
      setSaving(false);
    }
  };

  if (application) return <main className="application-page"><section className="application-card application-success"><p className="application-kicker">Radiant College / Admissions</p><h1>Application received.</h1><p>Thank you, {application.name}. Your admission application is now with the admissions team.</p><div className="application-summary"><span>Programme</span><b>{application.courseInterest}</b><span>Documents</span><b>{application.documents.length} received</b></div>{application.extractionWarnings?.length ? <p className="application-note">Some documents may need a staff review. This does not prevent the admissions team from receiving your application.</p> : null}<a className="application-back" href="/">Return to Radiant College <span>→</span></a></section></main>;

  return <main className="application-page"><section className="application-card"><a className="application-brand" href="/">RADIANT <b>COLLEGE</b></a><p className="application-kicker">Secure admissions intake</p><h1>Complete your application.</h1><p className="application-intro">Tell us about yourself and upload the documents you would like the admissions team to review. Aanya may have pre-filled details from your conversation.</p>{loading ? <p className="application-loading">Loading your secure application…</p> : <form className="application-form" onSubmit={submit} noValidate><div className="application-grid"><label>Full name<input name="name" value={form.name} onChange={update} autoComplete="name" required /></label><label>Phone number<input name="phone" value={form.phone} onChange={update} inputMode="tel" autoComplete="tel" required /></label><label>Email address<input name="email" value={form.email} onChange={update} type="email" autoComplete="email" required /></label><label>Programme<select name="courseInterest" value={form.courseInterest} onChange={update} required><option value="">Choose a programme</option>{PROGRAMS.map(([name]) => <option key={name} value={name}>{name}</option>)}</select></label></div><label className="application-upload">Supporting documents<input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" multiple onChange={(event) => setFiles(Array.from(event.target.files || []))} /><span>PDF, JPG, PNG, or WEBP · up to 6 files · 8 MB each</span>{files.length ? <b>{files.length} file{files.length === 1 ? '' : 's'} ready for secure processing</b> : null}</label><label className="application-consent"><input name="consent" type="checkbox" checked={form.consent} onChange={update} /> <span>I consent to Radiant College securely processing my application details and uploaded documents for admissions.</span></label>{error ? <p className="application-error" role="alert">{error}</p> : null}<button className="application-submit" disabled={saving}>{saving ? 'Processing application…' : 'Submit application'} <span>→</span></button></form>}<p className="application-privacy">Your documents are stored for admissions review. They are not published on this website.</p></section></main>;
}
