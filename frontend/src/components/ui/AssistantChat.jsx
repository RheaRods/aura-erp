import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, ArrowUpRight, AudioLines, Check, ChevronDown, ChevronUp, Copy, Mic, RefreshCw, SquarePen, Square, Volume2, X } from 'lucide-react';
import { askAssistant } from '@/modules/chatbot/chatbotApi';
import { lengthOf, pieces, reveal, stageAt, toBlocks } from './chatFormat';

// Questions the assistant can really answer today: suppliers and purchase orders.
const QUESTIONS = [
  'Which suppliers deliver on time?',
  'How many purchase orders are in each status?',
  'Which orders are on their way?',
  'Which suppliers have we ordered from before?',
];

const WAIT_MS = 80_000; // Laravel lets the assistant take up to 70 s

// Pages the app has in its menu. A button for anything else is ignored, whatever the server sends.
const PAGES = ['dashboard', 'inventory', 'procurement', 'sales', 'accounts'];

/** Plain words for every way the call can fail, so the chat never stays stuck on "writing". */
function sorry(err) {
  if (err?.name === 'AbortError') return 'That is taking too long. Please try again in a moment.';
  if (err?.isOffline) return "I can't reach the store system right now. Please check that it is running.";
  switch (err?.status) {
    case 401: return 'Enter the access code to use the assistant, then ask again.';
    case 403: return "Your account can't use the assistant.";
    case 429: return 'That is a lot of questions at once. Please wait a minute and try again.';
    case 502:
    case 503: return 'The assistant is busy right now. Please try again in a moment.';
    case 422: return err.message || 'I could not use that question. Try asking it another way.';
    default: return 'Something went wrong. Please try again.';
  }
}

/** Sends the question (and the chat so far) to the backend. Never throws: a failure comes back as a sentence. */
async function getAnswer(question, history) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WAIT_MS);
  try {
    const out = await askAssistant(question, { signal: controller.signal, history });
    const actions = Array.isArray(out?.actions) ? out.actions.filter((a) => a?.type === 'open_page' && PAGES.includes(a.page) && a.label) : [];
    return { text: out?.reply || 'I do not have an answer for that.', actions };
  } catch (err) {
    return { text: sorry(err), actions: [], failed: true };
  } finally {
    clearTimeout(timer);
  }
}

/** Earlier turns for the backend, without the apologies for things that went wrong. */
function toHistory(messages) {
  return messages.filter((m) => !m.failed).map((m) => ({ role: m.from === 'me' ? 'user' : 'assistant', content: m.text }));
}

// Read aloud and voice input use the browser's own speech tools: no server, no extra service.
// Voice input only exists in some browsers (Chrome, Edge), so its button is hidden elsewhere.
const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;
const Recognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

// The chosen voice and speed are remembered in this browser only. Some browsers block storage, so every use is guarded.
const VOICE_KEY = 'aura:voice';
const loadVoice = () => {
  try { return JSON.parse(window.localStorage.getItem(VOICE_KEY)) || {}; } catch { return {}; }
};
const saveVoice = (value) => {
  try { window.localStorage.setItem(VOICE_KEY, JSON.stringify(value)); } catch { /* not saved, still works for this visit */ }
};

const timeOf = (at) => (at ? new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '');

/** The bot's face. */
function Bot({ className = '' }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <path d="M24 12V7" stroke="#f2b35d" strokeWidth="3" strokeLinecap="round" />
      <circle cx="24" cy="5.5" r="3.5" fill="#f2b35d" />
      <rect x="2" y="22" width="7" height="13" rx="3.5" fill="#b3a9fb" />
      <rect x="39" y="22" width="7" height="13" rx="3.5" fill="#b3a9fb" />
      <rect x="6" y="11" width="36" height="33" rx="13" fill="#fff" />
      <rect x="11" y="18" width="26" height="18" rx="9" fill="#1a1c2f" />
      <g className="bot-eyes" fill="#b3a9fb">
        <rect x="16.5" y="23" width="4.5" height="7" rx="2.25" />
        <rect x="27" y="23" width="4.5" height="7" rx="2.25" />
      </g>
    </svg>
  );
}

const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** The answer as short lines and bullets, numbers in bold. A fresh answer types itself out; a click on it shows the rest at once. */
function Reply({ text, fresh, onDone, onTick }) {
  const all = React.useMemo(() => toBlocks(text), [text]);
  // A list of more than four things shows the first three; "Show all" opens the rest right in the answer.
  const list = React.useMemo(() => {
    const start = all.findIndex((b) => b.type === 'li');
    if (start < 0) return null;
    let end = start;
    while (end < all.length && all[end].type === 'li') end += 1;
    return end - start > 4 ? { start, end, count: end - start } : null;
  }, [all]);
  const [open, setOpen] = useState(false);
  const blocks = list && !open ? [...all.slice(0, list.start + 3), ...all.slice(list.end)] : all;
  const total = lengthOf(blocks);
  const [shown, setShown] = useState(() => (fresh && !reducedMotion() ? 0 : total));
  const typing = shown < total;

  useEffect(() => {
    if (!typing) return undefined;
    const step = Math.max(2, Math.ceil(total / 130)); // a long answer still takes only about three to four seconds
    const timer = setInterval(() => setShown((n) => Math.min(total, n + step)), 25);
    return () => clearInterval(timer);
  }, [typing, total]);

  useEffect(() => {
    onTick?.();
    if (!typing && fresh) onDone?.();
  }, [shown]); // eslint-disable-line react-hooks/exhaustive-deps

  const line = (b) => pieces(b.text).map((x, k) => (x.strong ? <strong key={k} className="font-semibold text-ink-900">{x.value}</strong> : x.value));
  const draw = (lines) => {
    const out = [];
    let toggled = false;
    for (let i = 0; i < lines.length; ) {
      if (lines[i].type === 'li') {
        const start = i;
        while (i < lines.length && lines[i].type === 'li') i += 1;
        out.push(
          <ul key={start} className="mt-2 space-y-1.5">
            {lines.slice(start, i).map((b, k) => (
              <li key={k} className="flex gap-2"><span className="mt-2 w-1.5 h-1.5 flex-shrink-0 rounded-full bg-iris-400" aria-hidden="true" /><span>{line(b)}</span></li>
            ))}
          </ul>,
        );
        if (list && !typing && !toggled) {
          toggled = true;
          out.push(
            <button
              key="toggle"
              type="button"
              aria-expanded={open}
              onClick={() => {
                setOpen(!open);
                setShown(Number.MAX_SAFE_INTEGER);
              }}
              className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-iris-700 hover:underline outline-none focus-visible:ring-2 focus-visible:ring-iris-400 rounded"
            >
              {open ? 'Show less' : `Show all ${list.count}`}
              {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>,
          );
        }
      } else {
        out.push(<p key={i} className={i > 0 ? 'mt-2' : ''}>{line(lines[i])}</p>);
        i += 1;
      }
    }
    return out;
  };
  // A click on the answer while it types shows the rest at once.
  return (
    <div onClick={typing ? () => setShown(total) : undefined}>
      {draw(reveal(blocks, shown))}
    </div>
  );
}

/** Shown while Aura works: moving dots and what it is doing, by how long it has taken. */
function Waiting() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setSeconds((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="rise self-start flex items-center gap-3 rounded-[22px] rounded-bl-md bg-page px-4 py-3.5">
      <span className="flex gap-1.5" aria-hidden="true">
        {[0, 1, 2].map((i) => <span key={i} className="w-2 h-2 rounded-full bg-iris-400 motion-safe:animate-bounce" style={{ animationDelay: `${i * 0.15}s` }} />)}
      </span>
      <span className="text-sm text-ink-600">{stageAt(seconds)}…</span>
    </div>
  );
}

/** A floating bot that opens a chat from the right. */
export function AssistantChat({ name }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]); // [{ from: 'me' | 'bot', text, actions?, failed? }]
  const [draft, setDraft] = useState('');
  const [thinking, setThinking] = useState(false);
  const [copied, setCopied] = useState(-1); // index of the message just copied
  const [speaking, setSpeaking] = useState(-1); // index of the message being read aloud
  const [listening, setListening] = useState(false);
  const [voices, setVoices] = useState([]); // the voices this browser offers
  const [voiceName, setVoiceName] = useState(() => loadVoice().name || '');
  const [rate, setRate] = useState(() => loadVoice().rate || 1);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const recognizer = useRef(null);
  const chat = useRef(0); // goes up with every new chat, so a late answer isn't added to the next one
  const opener = useRef(null);
  const input = useRef(null);
  const end = useRef(null);

  const stopSpeaking = () => {
    if (canSpeak) window.speechSynthesis.cancel();
    setSpeaking(-1);
  };

  const stopListening = () => {
    recognizer.current?.stop();
    recognizer.current = null;
    setListening(false);
  };

  // Browsers fill their voice list a moment after loading, so listen for it. English voices come first.
  useEffect(() => {
    if (!canSpeak) return undefined;
    const load = () => {
      const all = window.speechSynthesis.getVoices();
      const english = all.filter((v) => v.lang?.toLowerCase().startsWith('en'));
      setVoices(english.length ? english : all);
    };
    load();
    window.speechSynthesis.addEventListener?.('voiceschanged', load);
    return () => window.speechSynthesis.removeEventListener?.('voiceschanged', load);
  }, []);

  const chosenVoice = voices.find((v) => v.name === voiceName) || null;

  const changeVoice = (name) => {
    setVoiceName(name);
    saveVoice({ name, rate });
  };

  const changeRate = (value) => {
    setRate(value);
    saveVoice({ name: voiceName, rate: value });
  };

  // Leaving the chat or the page stops the voice and the microphone.
  useEffect(() => () => {
    if (canSpeak) window.speechSynthesis.cancel();
    recognizer.current?.abort?.();
  }, []);

  const close = () => {
    stopSpeaking();
    stopListening();
    setOpen(false);
    opener.current?.focus();
  };

  useEffect(() => {
    if (!open) return undefined;
    input.current?.focus({ preventScroll: true });
    const onKey = (e) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  // Keep the newest message in view.
  useEffect(() => {
    const list = end.current?.parentElement;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages, thinking]);

  const keepInView = () => {
    const list = end.current?.parentElement;
    if (list) list.scrollTop = list.scrollHeight;
  };
  const typed = (i) => setMessages((m) => m.map((x, j) => (j === i && x.fresh ? { ...x, fresh: false } : x)));

  // The box grows with the text.
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [draft]);

  const send = async (text) => {
    const question = text.trim();
    if (!question || thinking) return;
    const id = chat.current;
    setMessages((m) => [...m, { from: 'me', text: question, at: Date.now() }]);
    setDraft('');
    setThinking(true);
    input.current?.focus({ preventScroll: true });
    const answer = await getAnswer(question, toHistory(messages));
    if (id !== chat.current) return;
    setMessages((m) => [...m, { from: 'bot', at: Date.now(), fresh: !answer.failed, ...answer }]);
    setThinking(false);
  };

  // Ask the last question again and replace the last answer.
  const regenerate = async () => {
    const last = messages.length - 1;
    if (thinking || last < 1 || messages[last].from !== 'bot' || messages[last - 1].from !== 'me') return;
    const question = messages[last - 1].text;
    const earlier = messages.slice(0, last - 1);
    const id = chat.current;
    stopSpeaking();
    setMessages(messages.slice(0, last));
    setThinking(true);
    const answer = await getAnswer(question, toHistory(earlier));
    if (id !== chat.current) return;
    setMessages((m) => [...m, { from: 'bot', at: Date.now(), fresh: !answer.failed, ...answer }]);
    setThinking(false);
  };

  const copy = async (i, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(i);
      setTimeout(() => setCopied((c) => (c === i ? -1 : c)), 1500);
    } catch {
      /* the browser refused (for example, no permission): nothing to show */
    }
  };

  const speak = (i, text) => {
    if (!canSpeak) return;
    if (speaking === i) return stopSpeaking();
    window.speechSynthesis.cancel();
    const say = new SpeechSynthesisUtterance(text);
    if (chosenVoice) { say.voice = chosenVoice; say.lang = chosenVoice.lang; }
    say.rate = rate;
    say.onend = () => setSpeaking((s) => (s === i ? -1 : s));
    say.onerror = say.onend;
    setSpeaking(i);
    window.speechSynthesis.speak(say);
  };

  // Lets her hear the chosen voice and speed before using it on an answer.
  const tryVoice = () => {
    if (!canSpeak) return;
    stopSpeaking();
    const say = new SpeechSynthesisUtterance('Hello, I am Aura. I can look up your suppliers, orders and stock.');
    if (chosenVoice) { say.voice = chosenVoice; say.lang = chosenVoice.lang; }
    say.rate = rate;
    window.speechSynthesis.speak(say);
  };

  // Speak a question instead of typing it. The words land in the box so they can be checked before sending.
  const toggleMic = () => {
    if (!Recognition) return;
    if (listening) return stopListening();
    const r = new Recognition();
    r.lang = 'en-IN';
    r.interimResults = false;
    r.continuous = false;
    r.onresult = (e) => {
      const heard = Array.from(e.results).map((x) => x[0].transcript).join(' ').trim();
      if (heard) setDraft((d) => `${d ? `${d} ` : ''}${heard}`.slice(0, 1000));
    };
    r.onend = () => { recognizer.current = null; setListening(false); };
    r.onerror = r.onend;
    recognizer.current = r;
    try {
      r.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  // A button opens that page of the app (App.jsx listens for this) and gets the chat out of the way.
  const openPage = (action) => {
    if (!PAGES.includes(action.page)) return;
    window.dispatchEvent(new CustomEvent('aura:open-page', { detail: action.page }));
    setOpen(false);
  };

  const startAgain = () => {
    chat.current += 1;
    stopSpeaking();
    stopListening();
    setMessages([]);
    setThinking(false);
    setDraft('');
    input.current?.focus({ preventScroll: true });
  };

  return (
    <>
      <button
        ref={opener}
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Ask Aura"
        aria-expanded={open}
        title="Ask Aura"
        className={`group fixed bottom-5 right-5 md:bottom-7 md:right-7 z-30 grid place-items-center w-[4.25rem] h-[4.25rem] rounded-[26px] bg-gradient-to-br from-iris-500 to-iris-600 shadow-[0_14px_32px_-8px_rgba(69,54,196,0.65)] outline-none focus-visible:ring-4 focus-visible:ring-iris-300 transition duration-300 ${
          open ? 'scale-50 opacity-0 pointer-events-none' : 'hover:-translate-y-1'
        }`}
      >
        <Bot className="w-11 h-11" />
      </button>

      {/* The page behind goes dark. Clicking it closes the chat. */}
      <div
        onClick={close}
        aria-hidden="true"
        className={`fixed inset-0 !m-0 z-40 bg-ink-900/50 backdrop-blur-[2px] transition-opacity duration-300 motion-reduce:transition-none ${open ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Chat with Aura"
        className={`fixed inset-y-0 right-0 z-40 flex flex-col w-full sm:w-[25rem] bg-white text-[15px] text-ink-900 sm:rounded-l-[32px] overflow-hidden duration-300 ease-out motion-reduce:transition-none ${
          // Visible at once when it opens (a hidden box can't take the cursor), hidden only after it has slid away.
          open ? 'transition-transform translate-x-0 shadow-[-24px_0_60px_-20px_rgba(40,34,110,0.35)]' : 'transition-[transform,visibility] invisible translate-x-full'
        }`}
      >
        <header className="flex items-center gap-3 px-5 py-5 bg-ink-900 text-white">
          <span className="grid place-items-center w-12 h-12 flex-shrink-0 rounded-[18px] bg-gradient-to-br from-iris-500 to-iris-600"><Bot className="w-8 h-8" /></span>
          <div className="flex-1 min-w-0">
            <h2 className="text-xl font-bold tracking-tight leading-tight">Aura</h2>
            <p className="text-sm text-ink-300">Suppliers and purchase orders</p>
          </div>
          {canSpeak && voices.length > 0 && (
            <HeadButton label="Choose the voice" onClick={() => setVoiceOpen((o) => !o)}><AudioLines className="w-[18px] h-[18px]" /></HeadButton>
          )}
          {messages.length > 0 && <HeadButton label="Start a new chat" onClick={startAgain}><SquarePen className="w-[18px] h-[18px]" /></HeadButton>}
          <HeadButton label="Close the chat" onClick={close}><X className="w-5 h-5" /></HeadButton>
        </header>

        {voiceOpen && canSpeak && (
          <div className="px-5 py-4 bg-page border-b border-ink-100 space-y-3 text-sm">
            <label className="block">
              <span className="font-semibold text-ink-700">Voice</span>
              <select
                value={chosenVoice ? voiceName : ''}
                onChange={(e) => changeVoice(e.target.value)}
                className="mt-1 w-full rounded-xl border border-ink-200 bg-white px-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-iris-300"
              >
                <option value="">Default voice</option>
                {voices.map((v) => <option key={v.name} value={v.name}>{v.name} ({v.lang})</option>)}
              </select>
            </label>
            <label className="block">
              <span className="font-semibold text-ink-700">Speed: {rate.toFixed(1)}x</span>
              <input
                type="range" min="0.7" max="1.4" step="0.1" value={rate}
                onChange={(e) => changeRate(Number(e.target.value))}
                className="mt-1 w-full accent-iris-600"
              />
            </label>
            <button type="button" onClick={tryVoice} className="inline-flex items-center gap-2 rounded-xl border border-iris-300 px-3 py-1.5 font-semibold text-iris-700 hover:bg-iris-50">
              <Volume2 className="w-4 h-4" /> Try this voice
            </button>
          </div>
        )}

        <div className="flex-1 flex flex-col gap-3 overflow-y-auto overscroll-contain px-5 py-6" role="log" aria-live="polite">
          {messages.length === 0 ? (
            <div className="mt-auto">
              <p className="text-3xl font-bold tracking-tight leading-tight">Hi {name},<br />what do you want to know?</p>
              <ul className="mt-5 border-t border-ink-100">
                {QUESTIONS.map((q) => (
                  <li key={q} className="border-b border-ink-100">
                    <button type="button" onClick={() => send(q)} className="group w-full flex items-center justify-between gap-3 py-3.5 text-left font-semibold text-ink-700 hover:text-iris-700">
                      {q}
                      <ArrowUp className="w-4 h-4 flex-shrink-0 rotate-45 text-ink-400 group-hover:text-iris-600" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            messages.map((m, i) => (
              <div key={i} className={`flex flex-col gap-1 max-w-[85%] ${m.from === 'me' ? 'self-end items-end' : 'self-start items-start'}`}>
                <div
                  className={`rise px-4 py-3 break-words ${
                    m.from === 'me' ? 'whitespace-pre-wrap rounded-[22px] rounded-br-md bg-iris-600 text-white' : 'rounded-[22px] rounded-bl-md bg-page'
                  }`}
                >
                  <span className="sr-only">{m.from === 'me' ? 'You: ' : 'Aura: '}</span>
                  {m.from === 'me' ? m.text : <Reply text={m.text} fresh={!!m.fresh} onDone={() => typed(i)} onTick={keepInView} />}
                </div>
                {!m.fresh && m.actions?.length > 0 && (
                  <div className="rise flex flex-wrap gap-2">
                    {m.actions.map((a) => (
                      <button
                        key={`${a.page}-${a.tab}`}
                        type="button"
                        onClick={() => openPage(a)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-iris-300 bg-white px-4 py-2 text-sm font-semibold text-iris-700 hover:bg-page hover:border-iris-400 outline-none focus-visible:ring-2 focus-visible:ring-iris-400 transition-colors"
                      >
                        {a.label}
                        <ArrowUpRight className="w-4 h-4" />
                      </button>
                    ))}
                  </div>
                )}
                <div className={`flex items-center gap-0.5 px-1 text-xs text-ink-500 ${m.fresh ? 'invisible' : ''}`}>
                  <time>{timeOf(m.at)}</time>
                  {m.from === 'bot' && !m.failed && (
                    <>
                      <MsgButton label={copied === i ? 'Copied' : 'Copy the answer'} onClick={() => copy(i, m.text)}>
                        {copied === i ? <Check className="w-4 h-4 text-iris-600" /> : <Copy className="w-4 h-4" />}
                      </MsgButton>
                      {canSpeak && (
                        <MsgButton label={speaking === i ? 'Stop reading' : 'Read the answer aloud'} onClick={() => speak(i, m.text)}>
                          {speaking === i ? <Square className="w-4 h-4 text-iris-600" /> : <Volume2 className="w-4 h-4" />}
                        </MsgButton>
                      )}
                      {i === messages.length - 1 && !thinking && (
                        <MsgButton label="Ask again" onClick={regenerate}><RefreshCw className="w-4 h-4" /></MsgButton>
                      )}
                    </>
                  )}
                </div>
              </div>
            ))
          )}
          {thinking && <Waiting />}
          <span ref={end} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(draft);
          }}
          className="px-4 pb-4"
        >
          <div className="flex items-end gap-2 rounded-[26px] bg-page p-2 pl-4 focus-within:ring-2 focus-within:ring-iris-400">
            <textarea
              ref={input}
              rows={1}
              value={draft}
              maxLength={1000}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send(draft);
                }
              }}
              placeholder="Ask about suppliers or orders"
              aria-label="Your message"
              className="no-scrollbar flex-1 min-w-0 resize-none bg-transparent py-2.5 text-base leading-snug placeholder:text-ink-500 outline-none"
            />
            {Recognition && (
              <button
                type="button"
                onClick={toggleMic}
                aria-label={listening ? 'Stop listening' : 'Speak your question'}
                aria-pressed={listening}
                title={listening ? 'Stop listening' : 'Speak your question'}
                className={`grid place-items-center w-11 h-11 flex-shrink-0 rounded-[18px] transition-colors ${
                  listening ? 'bg-iris-100 text-iris-700 motion-safe:animate-pulse' : 'text-ink-500 hover:bg-white hover:text-iris-700'
                }`}
              >
                <Mic className="w-5 h-5" />
              </button>
            )}
            <button
              type="submit"
              aria-label="Send"
              disabled={!draft.trim() || thinking}
              className="grid place-items-center w-11 h-11 flex-shrink-0 rounded-[18px] bg-iris-600 text-white hover:bg-iris-700 disabled:bg-ink-200 disabled:text-ink-400 transition-colors"
            >
              <ArrowUp className="w-5 h-5" />
            </button>
          </div>
        </form>
      </aside>
    </>
  );
}

function MsgButton({ label, children, onClick }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="grid place-items-center w-7 h-7 rounded-lg text-ink-400 hover:text-iris-700 hover:bg-page outline-none focus-visible:ring-2 focus-visible:ring-iris-400">
      {children}
    </button>
  );
}

function HeadButton({ label, children, onClick }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="grid place-items-center w-10 h-10 flex-shrink-0 rounded-2xl text-ink-300 hover:text-white hover:bg-white/10">
      {children}
    </button>
  );
}

export default AssistantChat;
