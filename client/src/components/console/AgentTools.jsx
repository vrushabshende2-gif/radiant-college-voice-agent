import { PageHeading } from './CallHistory.jsx';
const tools = [
  ['capture_lead', "Save the caller's name, phone number, and course of interest as soon as all three are known.", 'name, phone, courseInterest'],
  ['schedule_callback', 'Book a follow-up callback with a human counselor at a date/time the caller agreed to.', 'date, time, reason'],
  ['get_website_content', 'Retrieve current public-site program, admissions, campus, or contact information through the website API.', 'resource, query'],
  ['navigate_website', 'Move the visitor to a requested public website section. Internal staff pages are excluded.', 'section']
];
export default function AgentTools() { return <div className="console-page"><PageHeading eyebrow="Agent" title="Tools" description="Functions available to Master Mrunmay during a live conversation." action={<button className="disabled-button" disabled>＋ Add integration · coming soon</button>}/><div className="tool-grid">{tools.map(([name, description, params]) => <article className="console-card tool-card" key={name}><span>ƒx Function</span><h2>{name}</h2><p>{description}</p><div><b>Parameters</b><code>{params}</code></div></article>)}</div></div>; }
