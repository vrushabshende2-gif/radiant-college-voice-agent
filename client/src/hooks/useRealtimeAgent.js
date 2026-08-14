import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib.js';

const INPUT_SAMPLE_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;
const initialLead = { name: '', phone: '', courseInterest: '', callback: null };
const unsupportedTranscriptScript = /[\u3040-\u30ff\u3100-\u312f\u31a0-\u31bf\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/u;

function transcriptForDisplay(text) {
  const value = String(text || '').trim();
  return unsupportedTranscriptScript.test(value) ? 'Please repeat that in English or Hindi.' : value;
}

function joinTranscript(existing, incoming) {
  const previous = existing.trim();
  const next = incoming.trim();
  if (!previous) return next;
  if (!next || previous.endsWith(next)) return previous;
  if (next.startsWith(previous)) return next;
  return /^[,.;:!?]/.test(next) ? `${previous}${next}` : `${previous} ${next}`;
}

const GEMINI_TOOLS = [{
  functionDeclarations: [
    {
      name: 'capture_lead',
      description: "Save the caller's name, phone number, and course of interest once all three are known.",
      parameters: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          phone: { type: 'STRING' },
          courseInterest: { type: 'STRING' }
        },
        required: ['name', 'phone', 'courseInterest']
      }
    },
    {
      name: 'schedule_callback',
      description: 'Book a human counselor callback after the caller agrees to a date and time.',
      parameters: {
        type: 'OBJECT',
        properties: {
          date: { type: 'STRING', description: "For example: 'tomorrow' or '18 August'." },
          time: { type: 'STRING', description: "For example: '4pm' or 'morning'." },
          reason: { type: 'STRING' }
        },
        required: ['date', 'time']
      }
    },
    {
      name: 'get_website_content',
      description: 'Retrieve current public website information. Use resource programs with an optional query for a named course, or use admissions, campus, or contact.',
      parameters: {
        type: 'OBJECT',
        properties: {
          resource: { type: 'STRING', description: 'One of: programs, admissions, campus, contact.' },
          query: { type: 'STRING', description: 'Optional program name or keyword when resource is programs.' }
        },
        required: ['resource']
      }
    },
    {
      name: 'navigate_website',
      description: 'Navigate the visitor to a public website section after they ask to view it. Never use this for the staff console.',
      parameters: {
        type: 'OBJECT',
        properties: {
          section: { type: 'STRING', description: 'One of: home, programs, admissions, campus, contact.' }
        },
        required: ['section']
      }
    },
    {
      name: 'begin_application',
      description: 'Start a secure admission application only after the visitor explicitly asks to apply and has provided their name, phone number, and course interest.',
      parameters: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          phone: { type: 'STRING' },
          email: { type: 'STRING' },
          courseInterest: { type: 'STRING' }
        },
        required: ['name', 'phone', 'courseInterest']
      }
    }
  ]
}];

function bytesToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, Math.min(index + chunkSize, bytes.length)));
  }
  return btoa(binary);
}

function pcm16Base64(samples, sourceRate) {
  const ratio = sourceRate / INPUT_SAMPLE_RATE;
  const targetLength = Math.max(1, Math.round(samples.length / ratio));
  const buffer = new ArrayBuffer(targetLength * 2);
  const view = new DataView(buffer);

  for (let index = 0; index < targetLength; index += 1) {
    const sourceIndex = index * ratio;
    const low = Math.floor(sourceIndex);
    const high = Math.min(low + 1, samples.length - 1);
    const blend = sourceIndex - low;
    const value = Math.max(-1, Math.min(1, samples[low] * (1 - blend) + samples[high] * blend));
    view.setInt16(index * 2, value < 0 ? value * 0x8000 : value * 0x7fff, true);
  }

  return bytesToBase64(new Uint8Array(buffer));
}

function pcm24kFromBase64(data) {
  const binary = atob(data);
  const result = new Float32Array(Math.floor(binary.length / 2));
  for (let index = 0; index < result.length; index += 1) {
    const sample = (binary.charCodeAt(index * 2) | (binary.charCodeAt(index * 2 + 1) << 8));
    result[index] = (sample >= 0x8000 ? sample - 0x10000 : sample) / 0x8000;
  }
  return result;
}

export function useRealtimeAgent() {
  const [status, setStatus] = useState('idle');
  const [transcript, setTranscript] = useState([]);
  const [lead, setLead] = useState(initialLead);
  const [error, setError] = useState('');
  const [voiceState, setVoiceState] = useState('idle');
  const socketRef = useRef(null);
  const streamRef = useRef(null);
  const audioContextRef = useRef(null);
  const inputSourceRef = useRef(null);
  const processorRef = useRef(null);
  const silenceGainRef = useRef(null);
  const playbackSourcesRef = useRef(new Set());
  const nextPlaybackTimeRef = useRef(0);
  const manualCloseRef = useRef(false);
  const callRef = useRef(null);
  const transcriptRef = useRef([]);
  const leadRef = useRef(initialLead);
  const activeTranscriptRef = useRef({ you: null, aanya: null });

  const addLine = useCallback((speaker, text, streaming = false) => {
    if (!text?.trim()) return;
    setTranscript((previous) => {
      const activeKey = streaming ? activeTranscriptRef.current[speaker] : null;
      const activeIndex = activeKey ? previous.findIndex((line) => line.key === activeKey) : -1;
      const next = activeIndex >= 0
        ? previous.map((line, index) => index === activeIndex ? { ...line, text: joinTranscript(line.text, text) } : line)
        : [...previous, { speaker, text: text.trim(), key: `${speaker}-${Date.now()}-${Math.random()}` }];
      if (streaming && activeIndex < 0) activeTranscriptRef.current[speaker] = next.at(-1).key;
      transcriptRef.current = next;
      return next;
    });
  }, []);

  const finishTranscript = useCallback((speaker) => {
    activeTranscriptRef.current[speaker] = null;
  }, []);

  const endCallLog = useCallback(async (outcome) => {
    if (!callRef.current) return;
    const call = callRef.current;
    callRef.current = null;
    try {
      await api('/api/calls/end', {
        method: 'POST',
        body: JSON.stringify({
          id: call.id,
          outcome,
          transcript: transcriptRef.current,
          leadCaptured: Boolean(leadRef.current.name && leadRef.current.phone)
        })
      });
    } catch (err) {
      console.warn('Could not finish call log:', err.message);
    }
  }, []);

  const clearPlayback = useCallback(() => {
    playbackSourcesRef.current.forEach((source) => {
      try { source.stop(); } catch { /* source may have already finished */ }
    });
    playbackSourcesRef.current.clear();
    if (audioContextRef.current) nextPlaybackTimeRef.current = audioContextRef.current.currentTime;
  }, []);

  const releaseAudio = useCallback(() => {
    clearPlayback();
    if (processorRef.current?.port) processorRef.current.port.onmessage = null;
    processorRef.current?.disconnect();
    inputSourceRef.current?.disconnect();
    silenceGainRef.current?.disconnect();
    processorRef.current = null;
    inputSourceRef.current = null;
    silenceGainRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    const context = audioContextRef.current;
    audioContextRef.current = null;
    if (context && context.state !== 'closed') context.close().catch(() => {});
  }, [clearPlayback]);

  const stop = useCallback(async (outcome = 'completed') => {
    manualCloseRef.current = true;
    const socket = socketRef.current;
    socketRef.current = null;
    if (socket && socket.readyState < WebSocket.CLOSING) socket.close(1000, 'Call ended');
    releaseAudio();
    await endCallLog(outcome);
    setStatus('idle');
    setVoiceState('idle');
  }, [endCallLog, releaseAudio]);

  const saveTool = useCallback(async (name, args, mode) => {
    try {
      if (name === 'capture_lead') {
        const saved = await api('/api/leads', {
          method: 'POST',
          body: JSON.stringify({ ...args, mode, callId: callRef.current?.id })
        });
        const next = { ...leadRef.current, ...saved };
        leadRef.current = next;
        setLead(next);
        return 'Lead saved successfully. Thank the caller and offer a human callback if useful.';
      }
      if (name === 'schedule_callback') {
        const saved = await api('/api/leads/callbacks', {
          method: 'POST',
          body: JSON.stringify({ ...args, name: leadRef.current.name, phone: leadRef.current.phone, leadId: leadRef.current.id, callId: callRef.current?.id })
        });
        const next = { ...leadRef.current, ...saved, callback: saved.callback };
        leadRef.current = next;
        setLead(next);
        return 'Callback booked successfully. Confirm the requested date and time warmly.';
      }
      if (name === 'get_website_content') {
        const resource = String(args.resource || '').toLowerCase();
        const endpoints = { programs: '/api/website/programs', admissions: '/api/website/admissions', campus: '/api/website/campus', contact: '/api/website/contact' };
        const endpoint = endpoints[resource];
        if (!endpoint) return 'That website resource is not available. Offer the public sections: programs, admissions, campus, or contact.';
        const query = resource === 'programs' && args.query?.trim() ? `?q=${encodeURIComponent(args.query.trim())}` : '';
        const content = await api(`${endpoint}${query}`);
        return JSON.stringify(content);
      }
      if (name === 'navigate_website') {
        const aliases = { home: 'home', programs: 'programs', admissions: 'admissions', campus: 'campus', 'campus life': 'campus', contact: 'contact' };
        const requested = String(args.section || '').trim().toLowerCase();
        const sectionId = aliases[requested];
        const target = sectionId ? document.getElementById(sectionId) : null;
        if (!target) return 'That section is not available. Offer home, programs, admissions, campus, or contact.';
        window.history.replaceState(null, '', `#${sectionId}`);
        target.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
        return `Navigation completed. The visitor is now at the ${sectionId} section.`;
      }
      if (name === 'begin_application') {
        const draft = await api('/api/applications/draft', {
          method: 'POST',
          body: JSON.stringify({ ...args, source: 'web_voice', callSid: callRef.current?.id || null })
        });
        setTimeout(() => window.location.assign(draft.uploadUrl), 700);
        return 'The secure application form is ready. Tell the visitor it is opening now and that they can upload their documents there.';
      }
    } catch (err) {
      setError(`We could not save that detail: ${err.message}`);
      return 'There was a temporary issue saving that detail. Continue the conversation and say a counselor will confirm it.';
    }
    return 'Tool completed.';
  }, []);

  const playAudio = useCallback((base64Audio) => {
    const context = audioContextRef.current;
    if (!context || !base64Audio) return;
    const samples = pcm24kFromBase64(base64Audio);
    const buffer = context.createBuffer(1, samples.length, OUTPUT_SAMPLE_RATE);
    buffer.copyToChannel(samples, 0);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    const startAt = Math.max(context.currentTime + 0.03, nextPlaybackTimeRef.current);
    source.start(startAt);
    nextPlaybackTimeRef.current = startAt + buffer.duration;
    playbackSourcesRef.current.add(source);
    source.onended = () => playbackSourcesRef.current.delete(source);
    setVoiceState('speaking');
  }, []);

  const connect = useCallback(async (mode = 'inbound') => {
    await stop('abandoned');
    manualCloseRef.current = false;
    setStatus('connecting');
    setError('');
    setTranscript([]);
    transcriptRef.current = [];
    activeTranscriptRef.current = { you: null, aanya: null };
    setLead(initialLead);
    leadRef.current = initialLead;

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('This browser does not support microphone access. Use a current Chrome, Edge, or Safari browser.');
      }
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) throw new Error('This browser does not support live audio playback. Use a current Chrome, Edge, or Safari browser.');

      const session = await api(`/api/session?mode=${mode}`);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      streamRef.current = stream;
      if (!session?.token || !session?.model || !session?.instructions) throw new Error('The server did not return a usable Gemini voice session.');

      const context = new AudioContextClass();
      audioContextRef.current = context;
      await context.resume();
      const input = context.createMediaStreamSource(stream);
      const silent = context.createGain();
      silent.gain.value = 0;
      inputSourceRef.current = input;
      silenceGainRef.current = silent;

      const url = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(session.token)}`;
      const socket = new WebSocket(url);
      socketRef.current = socket;
      let setupReady = false;
      const sendMicrophoneAudio = (samples) => {
        if (!setupReady || socket.readyState !== WebSocket.OPEN || !samples?.length) return;
        try {
          socket.send(JSON.stringify({
            realtimeInput: {
              audio: { data: pcm16Base64(samples, context.sampleRate), mimeType: 'audio/pcm;rate=16000' }
            }
          }));
        } catch (err) {
          console.warn('Could not send microphone audio:', err);
        }
      };

      let microphoneNode;
      try {
        if (!context.audioWorklet || typeof AudioWorkletNode === 'undefined') throw new Error('AudioWorklet is unavailable.');
        await context.audioWorklet.addModule(new URL('../audio/microphone-processor.js', import.meta.url));
        microphoneNode = new AudioWorkletNode(context, 'radiant-microphone-processor', { channelCount: 1, channelCountMode: 'explicit' });
        microphoneNode.port.onmessage = ({ data }) => sendMicrophoneAudio(new Float32Array(data));
      } catch (err) {
        console.warn('Using compatibility microphone capture:', err.message);
        microphoneNode = context.createScriptProcessor(4096, 1, 1);
        microphoneNode.onaudioprocess = ({ inputBuffer }) => sendMicrophoneAudio(inputBuffer.getChannelData(0));
      }
      processorRef.current = microphoneNode;
      input.connect(microphoneNode);
      microphoneNode.connect(silent);
      silent.connect(context.destination);

      socket.onopen = () => {
        socket.send(JSON.stringify({
          setup: {
            model: `models/${session.model}`,
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } } }
            },
            systemInstruction: { parts: [{ text: session.instructions }] },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            tools: GEMINI_TOOLS
          }
        }));
      };

      socket.onmessage = async ({ data }) => {
        try {
          const rawMessage = typeof data === 'string' ? data : await data.text();
          const message = JSON.parse(rawMessage);
          if (message.error) {
            setError(message.error.message || 'Gemini reported a voice-session problem. Please reconnect.');
            return;
          }
          if (message.setupComplete) {
            setupReady = true;
            setStatus('connected');
            setVoiceState('listening');
            api('/api/calls/start', { method: 'POST', body: JSON.stringify({ mode }) })
              .then((call) => { callRef.current = call; })
              .catch((err) => setError(`Voice connected, but call logging is unavailable: ${err.message}`));
            if (socket.readyState === WebSocket.OPEN) {
              socket.send(JSON.stringify({
                clientContent: {
                  turns: [{ role: 'user', parts: [{ text: 'Start the call now using the required opening line, then wait warmly for the caller.' }] }],
                  turnComplete: true
                }
              }));
            }
            return;
          }
          const content = message.serverContent;
          if (content?.interrupted) {
            clearPlayback();
            finishTranscript('aanya');
            setVoiceState('listening');
          }
          if (content?.inputTranscription?.text) {
            finishTranscript('aanya');
            addLine('you', transcriptForDisplay(content.inputTranscription.text), true);
          }
          content?.modelTurn?.parts?.forEach((part) => {
            finishTranscript('you');
            if (part.inlineData?.data) playAudio(part.inlineData.data);
          });
          if (content?.outputTranscription?.text) {
            finishTranscript('you');
            addLine('aanya', content.outputTranscription.text, true);
          }
          if (content?.turnComplete) {
            finishTranscript('aanya');
            setVoiceState('listening');
          }

          if (message.toolCall?.functionCalls?.length) {
            const functionResponses = await Promise.all(message.toolCall.functionCalls.map(async (call) => ({
              name: call.name,
              id: call.id,
              response: { result: await saveTool(call.name, call.args || {}, mode) }
            })));
            if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ toolResponse: { functionResponses } }));
          }
        } catch (err) {
          console.warn('Gemini Live event could not be processed:', err);
        }
      };

      socket.onerror = () => {
        setError('The Gemini Live connection had a problem. Check your connection and API access, then reconnect.');
      };
      socket.onclose = (event) => {
        if (manualCloseRef.current) return;
        socketRef.current = null;
        setStatus('disconnected');
        setVoiceState('idle');
        setError(event.reason || 'Connection lost. Your saved details remain safe — reconnect to continue.');
        releaseAudio();
        endCallLog('failed');
      };
    } catch (err) {
      await stop('failed');
      const denied = err.name === 'NotAllowedError' || /permission/i.test(err.message);
        setError(denied ? 'Microphone access was denied. Enable microphone permission in your browser site settings, then click Reconnect.' : (err.message || 'Could not connect to Master Mrunmay.'));
      setStatus('disconnected');
      setVoiceState('idle');
    }
  }, [addLine, clearPlayback, endCallLog, finishTranscript, playAudio, releaseAudio, saveTool, stop]);

  useEffect(() => () => { stop('abandoned'); }, [stop]);
  return { status, transcript, lead, error, voiceState, connect, stop };
}
