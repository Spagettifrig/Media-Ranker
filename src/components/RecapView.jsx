import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import BinIcon from './BinIcon.jsx';
import { Cover, scenesFor } from './RecapScenes.jsx';
import { createScore } from '../lib/recap-music.js';
import { renderRecapPoster } from '../lib/recap-poster.js';
import '../recap-font.css';
import '../recap.css';

const songsKey = (accountId) => `recapSongs:${accountId ?? 'local'}`;
function loadSongs(accountId) {
  try { return JSON.parse(localStorage.getItem(songsKey(accountId))) ?? {}; } catch { return {}; }
}

/**
 * The year recap: a run of full-window scenes that play themselves, with a
 * score that follows along. Everything on screen comes from `buildRecap`.
 */
export default function RecapView({ recap, accountId, onClose }) {
  const [at, setAt] = useState(0);
  const [run, setRun] = useState(0); // bumped to replay a scene from the top
  const [leaving, setLeaving] = useState(null);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [showSongs, setShowSongs] = useState(false);
  const [songs, setSongs] = useState(() => loadSongs(accountId));

  const root = useRef(null);
  const audio = useRef(null); // { ctx, score }
  const decoded = useRef(new Map());
  const atRef = useRef(0);
  atRef.current = at;

  const go = useCallback((to) => {
    setLeaving(atRef.current);
    setAt(to);
    setRun((value) => value + 1);
    setPaused(false);
  }, []);

  const scenesRef = useRef([]);
  const next = useCallback(() => { if (atRef.current < scenesRef.current.length - 1) go(atRef.current + 1); }, [go]);
  const back = useCallback(() => { if (atRef.current > 0) go(atRef.current - 1); }, [go]);

  /** Sound can only start from a click, which is what the first scene is for. */
  const wakeAudio = useCallback(() => {
    if (audio.current) return;
    try {
      const ctx = new AudioContext();
      const score = createScore(ctx);
      score.start();
      audio.current = { ctx, score };
    } catch { /* no sound device: the recap is complete without it */ }
  }, []);

  const tools = useMemo(() => ({
    next,
    begin: () => { wakeAudio(); next(); },
    replay: () => { wakeAudio(); go(1); },
    openSongs: () => setShowSongs(true),
    hit: () => audio.current?.score.hit(),
    savePoster: async () => {
      try {
        const blob = await renderRecapPoster(recap);
        const saved = await window.api.saveExport({ bytes: new Uint8Array(await blob.arrayBuffer()), ext: 'png', fileName: `my-${recap.year}-recap.png` });
        if (saved?.error) return `Could not save it: ${saved.error}`;
        return saved?.saved ? 'Saved.' : '';
      } catch (error) { return `Could not save it: ${error.message}`; }
    },
  }), [next, go, wakeAudio, recap]);

  const scenes = useMemo(() => scenesFor(recap, tools), [recap, tools]);
  scenesRef.current = scenes;
  const scene = scenes[Math.min(at, scenes.length - 1)];
  const gone = leaving !== null && leaving !== at ? scenes[leaving] : null;

  /* ---- moving on by itself ------------------------------------------- *
   * The progress bar's own animation is the clock, so what it shows and when
   * the scene changes can never drift apart, and pausing pauses both. */
  const onClock = useCallback((event) => { if (event.animationName === 'rc-fill') next(); }, [next]);

  useEffect(() => {
    if (leaving === null) return undefined;
    const timer = setTimeout(() => setLeaving(null), 950);
    return () => clearTimeout(timer);
  }, [leaving, run]);

  /* ---- music --------------------------------------------------------- */
  useEffect(() => {
    const sound = audio.current;
    if (!sound) return undefined;
    let current = true;
    const { score, ctx } = sound;
    score.setMood(scene.mood);
    const file = scene.song ? songs[scene.song]?.file : null;
    if (!file) score.dropSong();
    else {
      (async () => {
        try {
          if (!decoded.current.has(file)) {
            const bytes = await window.api.readSong(file);
            if (!bytes) throw new Error('missing');
            const copy = new Uint8Array(bytes);
            decoded.current.set(file, await ctx.decodeAudioData(copy.buffer));
          }
          if (current) score.playSong(decoded.current.get(file));
        } catch { if (current) score.dropSong(); }
      })();
    }
    const reveal = scene.reveal ? setTimeout(() => score.hit(), scene.reveal) : null;
    return () => { current = false; clearTimeout(reveal); };
  }, [scene, run, songs]);

  useEffect(() => { audio.current?.score.mute(muted); }, [muted, run]);
  useEffect(() => {
    const ctx = audio.current?.ctx;
    if (!ctx) return;
    if (paused) ctx.suspend(); else ctx.resume();
  }, [paused]);
  useEffect(() => () => {
    const sound = audio.current;
    audio.current = null;
    if (!sound) return;
    sound.ctx.resume();
    sound.score.stop();
    setTimeout(() => sound.ctx.close(), 700);
  }, []);

  /* Things marked as such breathe with whatever is playing. */
  useEffect(() => {
    let frame;
    let eased = 0;
    const tick = () => {
      eased += ((audio.current?.score.level() ?? 0) - eased) * 0.25;
      root.current?.style.setProperty('--beat', eased.toFixed(3));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  /* ---- keys, focus --------------------------------------------------- */
  useEffect(() => {
    const previous = document.activeElement;
    root.current?.focus();
    return () => previous?.focus?.();
  }, []);
  useEffect(() => {
    const onKey = (event) => {
      event.stopPropagation();
      if (event.key === 'Escape') { event.preventDefault(); if (showSongs) setShowSongs(false); else onClose(); return; }
      if (event.key === 'Tab') {
        const controls = [...root.current.querySelectorAll('button:not(:disabled)')].filter((node) => !node.closest('[inert]') && node.getClientRects().length);
        const edge = event.shiftKey ? controls[0] : controls.at(-1);
        if (document.activeElement === edge || !root.current.contains(document.activeElement)) { event.preventDefault(); (event.shiftKey ? controls.at(-1) : controls[0])?.focus(); }
        return;
      }
      if (showSongs) return;
      if (event.key === 'ArrowRight') { event.preventDefault(); if (atRef.current === 0) tools.begin(); else next(); }
      else if (event.key === 'ArrowLeft') { event.preventDefault(); back(); }
      else if (event.key === ' ' && event.target.tagName !== 'BUTTON') { event.preventDefault(); if (atRef.current === 0) tools.begin(); else setPaused((value) => !value); }
      else if (event.key.toLowerCase() === 'm') setMuted((value) => !value);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [next, back, onClose, showSongs, tools]);

  function saveSongs(value) {
    setSongs(value);
    try { localStorage.setItem(songsKey(accountId), JSON.stringify(value)); } catch { /* they still play this time */ }
  }

  // Clicking the picture moves along it: the left third goes back.
  function onStage(event) {
    if (at === 0 || event.target.closest('button')) return;
    const box = event.currentTarget.getBoundingClientRect();
    if (event.clientX - box.left < box.width / 3) back(); else next();
  }

  const waiting = scene.time === 0;
  return createPortal(
    <div ref={root} className={`recap${paused || showSongs ? ' is-paused' : ''}`} role="dialog" aria-modal="true" aria-label={`Your ${recap.year} recap`} tabIndex={-1}>
      <div className="rc-stage" onClick={onStage}>
        {gone ? <div key={`gone-${leaving}`} className={`rc-layer rc-tone-${gone.tone} is-gone`} aria-hidden="true" inert>{gone.body}</div> : null}
        <div key={`${scene.id}-${run}`} className={`rc-layer rc-tone-${scene.tone}${gone ? ' is-arriving' : ''}`} aria-live="polite">{scene.body}</div>
      </div>

      <div className={`rc-chrome rc-tone-${scene.tone}`}>
        <div className="rc-progress">
          {scenes.map((entry, index) => (
            <button key={entry.id} type="button" className={index < at ? 'is-done' : ''} title={entry.name} aria-label={`Go to ${entry.name}`} aria-current={index === at ? 'step' : undefined}
              onClick={() => { if (index > 0) wakeAudio(); go(index); }}>
              <span>{index === at ? <i key={run} style={{ animationDuration: `${scene.time || 1}ms` }} className={waiting ? 'is-waiting' : ''} onAnimationEnd={onClock} /> : null}</span>
            </button>
          ))}
        </div>
        <div className="rc-controls">
          {at > 0 ? <>
            <button type="button" onClick={back} aria-label="Back" title="Back (←)"><Icon d="M10 3 5 8l5 5" /></button>
            {!waiting ? <button type="button" onClick={() => setPaused((value) => !value)} aria-label={paused ? 'Play' : 'Pause'} title="Pause (space)"><Icon d={paused ? 'M5 3v10l8-5z' : 'M5.5 3v10M10.5 3v10'} /></button> : null}
            {at < scenes.length - 1 ? <button type="button" onClick={next} aria-label="Next" title="Next (→)"><Icon d="m6 3 5 5-5 5" /></button> : null}
            <button type="button" onClick={() => setMuted((value) => !value)} aria-label={muted ? 'Turn sound on' : 'Turn sound off'} aria-pressed={muted} title="Sound (M)">
              <Icon d={muted ? 'M2.5 6v4H5l3.5 3V3L5 6zM11 6l3.5 4M14.5 6 11 10' : 'M2.5 6v4H5l3.5 3V3L5 6zM11 5.5a3.5 3.5 0 0 1 0 5M12.8 3.5a6.2 6.2 0 0 1 0 9'} />
            </button>
          </> : null}
          <button type="button" onClick={onClose} aria-label="Close recap" title="Close (Esc)"><Icon d="m4 4 8 8M12 4l-8 8" /></button>
        </div>
      </div>

      {showSongs ? <SongPicker items={songItems(recap)} songs={songs} onChange={saveSongs} onClose={() => setShowSongs(false)} /> : null}
    </div>,
    document.body,
  );
}

function Icon({ d }) {
  return <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}

/** Only the ones that have a scene to play over, number one first. */
function songItems(recap) {
  const featured = [[recap.top[0], 'Number one'], [recap.quote?.item, 'In your words'], [recap.longest, 'Hours'], [recap.gem, 'Short and great'], [recap.release?.oldest, 'Time travel']];
  const rows = new Map();
  for (const [item, scene] of featured) {
    if (!item) continue;
    if (rows.has(item.id)) rows.get(item.id).scenes.push(scene); else rows.set(item.id, { item, scenes: [scene] });
  }
  return [...rows.values()];
}

function SongPicker({ items, songs, onChange, onClose }) {
  const [error, setError] = useState('');
  async function pick(id) {
    const chosen = await window.api.pickSong();
    if (!chosen) return;
    if (!chosen.ok) { setError(chosen.error ?? 'That song could not be used.'); return; }
    setError('');
    if (songs[id]) window.api.removeSong(songs[id].file);
    onChange({ ...songs, [id]: { file: chosen.file, name: chosen.name } });
  }
  function remove(id) {
    window.api.removeSong(songs[id].file);
    const { [id]: _gone, ...rest } = songs;
    onChange(rest);
  }
  return (
    <div className="rc-songs" onPointerDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-label="Add songs from your games">
        <h2>Add songs from your games</h2>
        <p>Pick music files from your PC and each one plays while its game is on screen, starting at the loudest part. Everything else has music written for the recap.</p>
        <ul>
          {items.map(({ item, scenes }) => (
            <li key={item.id}>
              <Cover item={item} />
              <span><strong>{item.title}</strong><small>{songs[item.id] ? songs[item.id].name : `Plays during: ${scenes.join(', ')}`}</small></span>
              {songs[item.id] ? <button type="button" className="rc-btn rc-btn--quiet" onClick={() => remove(item.id)} aria-label={`Remove song from ${item.title}`} title="Remove song"><BinIcon /></button> : null}
              <button type="button" className="rc-btn" onClick={() => pick(item.id)}>{songs[item.id] ? 'Change' : 'Choose song'}</button>
            </li>
          ))}
        </ul>
        {error ? <p role="alert">{error}</p> : null}
        <button type="button" className="rc-btn rc-btn--big" onClick={onClose}>Done</button>
      </section>
    </div>
  );
}
