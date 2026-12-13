import { useEffect, useRef, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import api, { API_URL } from '../api/client.js';
import './ChatAssistant.css';

// Streaming endpoint: words appear as the assistant writes them, so the
// driver never waits for the whole answer. Falls back to the plain endpoint.
const CHAT_ENDPOINT = '/assistant/chat';
const STREAM_ENDPOINT = '/assistant/chat/stream';

// How many previous messages are sent so the assistant understands follow-ups.
const HISTORY_LIMIT = 10;

const SUGGESTIONS = [
  'Guide me, I am new',
  'Which slots are free?',
  'Which slot is best?',
  'Which slot is cheapest?',
  'How much per hour?',
  'Where is my vehicle?',
  'How do I book?',
  'Where is the parking location?',
  'When is the parking busiest?',
];

export default function ChatAssistant({ userName = '' }) {
  const [open, setOpen] = useState(true);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [chips, setChips] = useState(SUGGESTIONS);
  const [messages, setMessages] = useState([
    {
      role: 'bot',
      text: `Hi${userName ? ` ${userName}` : ''}! I am your PARQCO parking assistant. I can guide you step by step: free slots, best and cheapest slot, price, booking, payment, parking location, and where your vehicle is parked. If you are new, tap "Guide me, I am new" below.`,
    },
  ]);
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open, busy]);

  async function send(text) {
    const question = text.trim();
    if (!question || busy) return;

    // Take the history BEFORE adding the new question (the backend gets the question separately).
    const history = messages
      .slice(-HISTORY_LIMIT)
      .map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', text: m.text }));

    setMessages((list) => [...list, { role: 'user', text: question }]);
    setInput('');
    setBusy(true);

    try {
      const reply = await askStreaming(question, history);
      if (!reply) throw new Error('empty answer');
    } catch (streamErr) {
      try {
        const { data } = await api.post(CHAT_ENDPOINT, { question, history });
        const reply = data.answer || data.reply || data.message || 'I could not find an answer.';
        setMessages((list) => [...list, { role: 'bot', text: reply }]);
      } catch (err) {
        const reason = err.response?.data?.message || err.message;
        setMessages((list) => [...list, { role: 'bot', text: `Sorry, I could not answer that. ${reason}` }]);
      }
    } finally {
      setBusy(false);
    }
  }

  // Reads the streaming answer piece by piece and grows the bot message live.
  async function askStreaming(question, history) {
    const token = localStorage.getItem('parqco_token');
    const res = await fetch(`${API_URL}/api${STREAM_ENDPOINT}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ question, history }),
    });
    if (!res.ok || !res.body) throw new Error(`stream failed (${res.status})`);

    setMessages((list) => [...list, { role: 'bot', text: '' }]);
    const append = (piece) =>
      setMessages((list) => {
        const next = [...list];
        next[next.length - 1] = { role: 'bot', text: next[next.length - 1].text + piece };
        return next;
      });

    // Typewriter: reveal the answer word by word, line by line, never all at
    // once. A big backlog reveals faster, so the total wait stays short.
    let pending = '';
    let streamDone = false;
    const typewriter = new Promise((resolve) => {
      const tick = () => {
        if (pending) {
          const words = pending.match(/\S+\s*/g) || [pending];
          const take = pending.length > 240 ? 6 : pending.length > 90 ? 3 : 1;
          const piece = words.slice(0, take).join('');
          pending = pending.slice(piece.length);
          append(piece);
          setTimeout(tick, 28);
        } else if (!streamDone) {
          setTimeout(tick, 28);
        } else {
          resolve();
        }
      };
      tick();
    });

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let full = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        let event;
        try { event = JSON.parse(line); } catch { continue; }
        if (event.type === 'delta' && event.text) { full += event.text; pending += event.text; }
        if (event.type === 'done' && Array.isArray(event.suggestions) && event.suggestions.length) {
          setChips(event.suggestions);
        }
        if (event.type === 'error') throw new Error(event.message || 'assistant unavailable');
      }
    }
    streamDone = true;
    await typewriter;
    if (!full.trim()) {
      setMessages((list) => list.slice(0, -1));
      return '';
    }
    return full;
  }

  return (
    <div className="chat">
      {open && (
        <section className="chat__panel" aria-label="Parking Assistant">
          <header className="chat__head">
            <div className="chat__brand">
              <span className="chat__logo">P</span>
              Parking Assistant
            </div>
            <button type="button" className="chat__close" onClick={() => setOpen(false)} aria-label="Close assistant">
              &times;
            </button>
          </header>

          <div className="chat__body">
            {messages.map((m, i) => (
              <div key={i} className={`chat__msg chat__msg--${m.role}`}>
                {m.role === 'user' ? m.text : <ReactMarkdown>{m.text}</ReactMarkdown>}
              </div>
            ))}
            {busy && <p className="chat__hint">Checking the lot...</p>}
            <div ref={endRef} />
          </div>

          {messages.length === 1 && (
            <div className="chat__chips">
              {chips.map((s) => (
                <button key={s} type="button" className="chat__chip" onClick={() => send(s)}>
                  {s}
                </button>
              ))}
            </div>
          )}

          <div className="chat__form">
            <input
              className="chat__input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && send(input)}
              placeholder="Ask about slots, prices, or your vehicle..."
            />
            <button type="button" className="chat__send" disabled={busy || !input.trim()} onClick={() => send(input)}>
              Send
            </button>
          </div>
        </section>
      )}

      <button
        type="button"
        className="chat__fab"
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? 'Hide assistant' : 'Open assistant'}
      >
        <MessageCircle size={28} />
      </button>
    </div>
  );
}