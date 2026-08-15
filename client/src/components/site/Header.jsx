import { useEffect, useState } from 'react';

export default function Header({ onTalk }) {
  const [session, setSession] = useState(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('pallotti-auth-session'));
      if (saved) setSession(saved);
    } catch (e) {
      // Ignore storage errors
    }
  }, []);

  return (
    <header className="site-header">
      <a className="brand" href="#home" aria-label="St. Vincent Pallotti College of Engg & Tech. home">
        <span className="crest"><i/><i/><i/></span>
        <span>St. Vincent Pallotti<br/><b>College of Engg & Tech.</b></span>
      </a>
      <nav aria-label="Primary navigation">
        <a href="#home">Home</a>
        <a href="#programs">Programs</a>
        <a href="#admissions">Admissions</a>
        <a href="#campus">Campus Life</a>
        <a href="#contact">Contact</a>
      </nav>
      <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
        {session ? (
          <a href={session.role === 'user' ? '/apply' : '/console'} className="header-link" style={{ fontSize: '13px', fontWeight: '800', textDecoration: 'none', color: 'var(--ink)', transition: 'color 0.2s' }}>
            Go to {session.role === 'user' ? 'Application' : 'Console'}
          </a>
        ) : (
          <a href="/login" className="header-link" style={{ fontSize: '13px', fontWeight: '800', textDecoration: 'none', color: 'var(--ink)', transition: 'color 0.2s' }}>
            Sign In
          </a>
        )}
        <button className="header-cta" onClick={onTalk}>Talk to Admissions <span>↗</span></button>
      </div>
    </header>
  );
}

