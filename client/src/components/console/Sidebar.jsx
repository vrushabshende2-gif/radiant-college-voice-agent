const items = [['Dashboard','/console'], ['Call History','/console/calls'], ['Scheduled Callbacks','/console/callbacks'], ['Applications','/console/applications'], ['Phonebook','/console/phonebook'], ['Configuration','/console/configuration'], ['Prompt','/console/prompt'], ['Tools','/console/tools'], ['Knowledge Base','/console/knowledge']];

export default function Sidebar({ onTestCall }) {
  const path = window.location.pathname;
  const logout = () => { localStorage.removeItem('pallotti-auth-session'); window.location.href = '/login'; };
  return <aside className="console-sidebar"><a className="console-brand" href="/console"><span className="console-mark">M</span> Pallotti Console</a><div className="agent-switch"><b>Master Mrunmay — Admissions Agent</b><span><i /> Voice · Inbound &amp; Outbound</span></div><button className="new-call" onClick={onTestCall}>＋ New test call</button><div className="recent"><label>Recent</label><p>No calls yet</p></div><nav className="console-nav"><label>Platform</label>{items.map(([name, href], index) => <a className={path === href ? 'active' : ''} href={href} key={href}>{index === 1 && <small>Calls</small>}{name}</a>)}</nav><div className="console-user"><span>KS</span><div><b>Kapil Sharma</b><small>Admissions staff</small></div><button className="console-logout" onClick={logout}>Log out</button></div></aside>;
}
