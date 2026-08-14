import { useEffect, useRef, useState } from 'react';
import { useRealtimeAgent } from '../../hooks/useRealtimeAgent.js';

const readable = {
  idle: 'Mic is warmed up. Mrunmay is pretending not to be excited.',
  connecting: 'Tuning the chaos dial…',
  connected: 'Live, listening, and dangerously conversational.',
  disconnected: 'The conversation took a tiny tea break.'
};

const starters = [
  '“Which course should I pick?”',
  '“Tell me about fees.”',
  '“Can I get a scholarship?”'
];

export default function VoiceAgentModal({ open, onClose }) {
  const [mode, setMode] = useState('inbound');
  const { status, transcript, lead, error, voiceState, connect, stop } = useRealtimeAgent();
  const transcriptEnd = useRef(null);
  const capturedCount = [lead.name, lead.phone, lead.courseInterest].filter(Boolean).length;
  const energyCopy = voiceState === 'listening'
    ? 'Your turn. I am all ears — the useful kind.'
    : voiceState === 'speaking'
      ? 'Mrunmay is cooking up an answer.'
      : status === 'connecting'
        ? 'Booting the campus senior energy…'
        : 'Ask a real question. Boring FAQs are optional.';

  useEffect(() => { if (open) connect(mode); }, [open]);
  useEffect(() => {
    const target = transcriptEnd.current;
    if (typeof target?.scrollIntoView === 'function') target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [transcript]);

  if (!open) return null;
  const close = async () => { await stop(status === 'disconnected' ? 'failed' : 'completed'); onClose(); };
  const reconnect = () => connect(mode);

  return <div className="voice-backdrop mrunmay-backdrop" role="presentation"><section className="voice-modal mrunmay-modal" role="dialog" aria-modal="true" aria-labelledby="voice-title"><header className="voice-header mrunmay-header"><div><p className="modal-kicker">St. Vincent Pallotti College of Engg & Tech. / admissions lounge</p><h2 id="voice-title">Meet Master Mrunmay <span>✦</span></h2></div><div className="mrunmay-header-actions"><span className="mrunmay-live"><i/> chaos-friendly mode</span><button className="icon-button" aria-label="Close voice call" onClick={close}>×</button></div></header><div className="voice-main mrunmay-main"><section className="voice-stage mrunmay-stage"><div className="mode-switch" aria-label="Call direction"><button className={mode === 'inbound' ? 'active' : ''} disabled={status === 'connected' || status === 'connecting'} onClick={() => setMode('inbound')}>You call</button><button className={mode === 'outbound' ? 'active' : ''} disabled={status === 'connected' || status === 'connecting'} onClick={() => setMode('outbound')}>Mrunmay calls</button></div><div className={`mrunmay-orbit ${voiceState} ${status}`} aria-label={`Master Mrunmay is ${voiceState}`}><i/><i/><i/><div className="mrunmay-core"><span>MM</span><b>{voiceState === 'listening' ? 'Listening' : voiceState === 'speaking' ? 'Speaking' : status === 'connecting' ? 'Joining' : 'Mrunmay'}</b><small>your campus senior</small></div></div><p className="mrunmay-energy">{energyCopy}</p><div className={`connection-pill ${status}`}><i/>{readable[status]}</div>{error && <div className="voice-error"><b>One tiny snag</b><span>{error}</span>{status === 'disconnected' && <button onClick={reconnect}>Try again</button>}</div>}<div className="mrunmay-vibe"><span>smart answers</span><span>good banter</span><span>zero robot voice</span></div><button className="end-call mrunmay-end" onClick={close}>Wrap it up <span>×</span></button></section><section className="conversation-pane mrunmay-conversation"><div className="pane-heading"><div><span>Conversation, but make it useful</span><small>{status === 'connected' ? 'Live transcription is on' : 'Getting the mic ready'}</small></div><b>{transcript.length ? `${transcript.length} beats` : '01 start'}</b></div><div className="transcript mrunmay-transcript">{!transcript.length && <div className="transcript-empty mrunmay-empty"><span>✦</span><h3>{status === 'connecting' ? 'Mrunmay is joining…' : 'Start with something real.'}</h3><p>{status === 'connecting' ? 'Give the mic a moment. Dramatic entrances take effort.' : 'Fees, programmes, scholarships, hostel life — he has the facts and the personality.'}</p><div className="mrunmay-starters">{starters.map((starter) => <span key={starter}>{starter}</span>)}</div></div>}{transcript.map((line) => <div className={`transcript-line ${line.speaker}`} key={line.key}><span>{line.speaker === 'you' ? 'You' : 'Master Mrunmay'}</span><p>{line.text}</p></div>)}<div ref={transcriptEnd}/></div></section><aside className="capture-pane mrunmay-capture"><div className="pane-heading"><div><span>Future-student radar</span><small>Only what you choose to share</small></div><b>{capturedCount}/3</b></div><div className="mrunmay-progress" aria-label={`${capturedCount} of 3 lead details captured`}><i style={{ width: `${(capturedCount / 3) * 100}%` }}/></div><p className="mrunmay-progress-copy">{capturedCount === 3 ? 'Nice. The human counselor has a useful handoff.' : 'No rush — details appear here when they come up naturally.'}</p><div className="capture-fields"><Field label="Name" value={lead.name} icon="✦"/><Field label="Phone" value={lead.phone} icon="⌁"/><Field label="Course interest" value={lead.courseInterest} icon="↗"/><Field label="Callback" value={lead.callback ? `${lead.callback.date} · ${lead.callback.time}` : ''} icon="◷"/></div><div className="privacy-note mrunmay-privacy"><span>◇</span> Shared details stay with the admissions team. No mystery side quests.</div></aside></div></section></div>;
}

function Field({ label, value, icon }) {
  return <div className={value ? 'captured-field complete' : 'captured-field'}><i>{icon}</i><div><span>{label}</span><b>{value || 'Waiting for the plot twist'}</b></div></div>;
}
