import { useEffect, useRef, useState } from 'react';
import ScoreBadge from './ScoreBadge.jsx';
import { libraryConfig } from '../lib/media.js';
import { ordinal, scoreBand } from '../lib/score.js';
import { formatHours } from '../lib/stats.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const day = (date) => {
  const [, month, dayOf] = date.split('-').map(Number);
  return `${dayOf} ${MONTHS[month - 1]}`;
};
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const some = (n, one, many) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/* ---- pieces ------------------------------------------------------------ */

export function Cover({ item, className = '', style }) {
  const src = item.mainImage ? window.api.imageUrl(item.mainImage) : null;
  return (
    <span className={`rc-cover ${className}`} style={style}>
      {src ? <img src={src} alt="" draggable="false" /> : <span>{item.title}</span>}
    </span>
  );
}

/** Counts up, and the figure widens as it climbs: the type has a width axis, so use it. */
function Count({ to, decimals = 0, time = 1500, className = '' }) {
  const [at, setAt] = useState(() => (still() ? 1 : 0));
  useEffect(() => {
    if (still()) return undefined;
    let frame;
    let from = null;
    const tick = (now) => {
      from ??= now;
      const t = Math.min(1, (now - from) / time);
      setAt(1 - (1 - t) ** 4);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [to, time]);
  const value = to * at;
  return (
    <span className={`rc-count ${className}`} style={{ fontStretch: `${50 + at * 75}%` }} aria-label={to.toLocaleString()}>
      {(decimals ? Math.round(value * 10) / 10 : Math.round(value)).toLocaleString()}
    </span>
  );
}

const Head = ({ children, small = false, style }) => <h2 className={`rc-head${small ? ' rc-head--small' : ''}`} style={style}>{children}</h2>;

/** A title's size, in units of --u: as large as its longest word and its length allow in `width` units. */
function titleSize(title, width, most) {
  const longest = Math.max(...title.split(/[\s-]+/).map((word) => word.length));
  const size = Math.min(most, width / (longest * 0.76), Math.max(3.2, (width * 4.6) / title.length));
  return { fontSize: `calc(${size.toFixed(2)} * var(--u))` };
}
const Line = ({ children, i = 2 }) => <p className="rc-line" style={{ '--i': i }}>{children}</p>;

/* ---- scenes ------------------------------------------------------------ *
 * Each: { id, name, tone, mood, time, song?, body }. `time` is how long it
 * holds before moving on; 0 waits for the viewer. A scene whose numbers are
 * missing is left out, never shown empty.
 * ----------------------------------------------------------------------- */
export function scenesFor(recap, tools) {
  const config = libraryConfig(recap.main);
  const noun = (n) => (n === 1 ? config.item : config.items);
  const scenes = [];
  const add = (scene) => scenes.push(scene);
  const { items, top, year } = recap;

  add({
    id: 'open', name: 'Start', tone: 'night', mood: 'open', time: 0,
    body: <Opening recap={recap} config={config} tools={tools} />,
  });

  add({
    id: 'count', name: `New ${config.items}`, tone: 'green', mood: 'drive', time: 7500,
    body: (
      <div className="rc-scene rc-tally">
        <div className="rc-tally__text">
          <Count to={items.length} className="rc-huge" />
          <Head>new {noun(items.length)} this year</Head>
          {recap.lastYear ? (
            <Line>
              {items.length === recap.lastYear.count
                ? `Exactly as many as in ${year - 1}.`
                : `${Math.abs(items.length - recap.lastYear.count)} ${items.length > recap.lastYear.count ? 'more' : 'fewer'} than in ${year - 1}.`}
            </Line>
          ) : <Line>Every one of them is below.</Line>}
        </div>
        <Belt items={items} />
      </div>
    ),
  });

  if (recap.hours >= 1) {
    const biggest = [...items].filter((item) => item.hoursPlayed > 0).sort((a, b) => b.hoursPlayed - a.hoursPlayed).slice(0, 6);
    const rest = recap.hours - biggest.reduce((sum, item) => sum + item.hoursPlayed, 0);
    const days = recap.hours / 24;
    add({
      id: 'hours', name: 'Hours', tone: 'purple', mood: 'drive', time: 9000, song: recap.longest?.id,
      body: (
        <div className="rc-scene rc-hours">
          <div>
            <Count to={recap.hours} decimals={recap.hours < 100 ? 1 : 0} className="rc-huge" />
            <Head>hours inside them</Head>
            <Line>
              {days >= 1.5 ? `That is ${days >= 10 ? Math.round(days) : Math.round(days * 10) / 10} days without sleeping. ` : ''}
              {recap.longest.title} took the most, at {formatHours(recap.longest.hoursPlayed).replace('h', ' hours')}
              {recap.hours > 0 && recap.longest.hoursPlayed / recap.hours >= 0.15 ? `, ${Math.round((recap.longest.hoursPlayed / recap.hours) * 100)}% of it all` : ''}.
            </Line>
          </div>
          <div className="rc-share" aria-hidden="true">
            {biggest.map((item, i) => (
              <span key={item.id} className="rc-share__part" style={{ flexGrow: item.hoursPlayed, '--i': i }}>
                <Cover item={item} />
                <b>{formatHours(item.hoursPlayed)}</b>
              </span>
            ))}
            {rest > 0.5 ? <span className="rc-share__part rc-share__part--rest" style={{ flexGrow: rest, '--i': biggest.length }}><b>the rest</b></span> : null}
          </div>
        </div>
      ),
    });
  }

  if (recap.busiest.items.length > 1) {
    const most = Math.max(...recap.months.map((entry) => entry.items.length));
    add({
      id: 'months', name: 'Month by month', tone: 'yellow', mood: 'stroll', time: 9500,
      body: (
        <div className="rc-scene rc-months">
          <div>
            <Head>
              {recap.peaks.length === 1 ? `${MONTHS[recap.busiest.month]} was your month`
                : recap.peaks.length === 2 ? `${MONTHS[recap.peaks[0].month]} and ${MONTHS[recap.peaks[1].month]} were your months`
                  : 'You kept a steady pace'}
            </Head>
            <Line>
              {recap.peaks.length === 1 ? `${recap.busiest.items.length} new ones in a single month.`
                : recap.peaks.length === 2 ? `${recap.busiest.items.length} new ones in each.`
                  : `Never more than ${recap.busiest.items.length} new ones in a month.`}
              {recap.quiet > 0 ? ` In ${some(recap.quiet, 'month', 'months')} you started nothing at all.` : ' And not one month went by without something new.'}
            </Line>
          </div>
          <ol className="rc-months__grid" style={{ '--rows': most }}>
            {recap.months.map((entry) => (
              <li key={entry.month} className={recap.peaks.includes(entry) && recap.peaks.length < 3 ? 'is-busiest' : ''} style={{ '--i': entry.month }}>
                <span className="rc-months__stack">{entry.items.map((item) => <Cover key={item.id} item={item} />)}</span>
                <b>{MONTHS[entry.month].slice(0, 3)}</b>
              </li>
            ))}
          </ol>
        </div>
      ),
    });
  }

  if (recap.first !== recap.last && daysBetween(recap.first.firstPlayed, recap.last.firstPlayed) > 20) {
    add({
      id: 'ends', name: 'First and last', tone: 'night', mood: 'calm', time: 8000,
      body: (
        <div className="rc-scene rc-ends">
          <figure style={{ '--i': 0 }}><Cover item={recap.first} /><figcaption>It began with <strong>{recap.first.title}</strong><span>{day(recap.first.firstPlayed)}</span></figcaption></figure>
          <span className="rc-ends__gap" style={{ '--i': 3 }}><b>{daysBetween(recap.first.firstPlayed, recap.last.firstPlayed)}</b> days</span>
          <figure style={{ '--i': 5 }}><Cover item={recap.last} /><figcaption>The latest is <strong>{recap.last.title}</strong><span>{day(recap.last.firstPlayed)}</span></figcaption></figure>
        </div>
      ),
    });
  }

  if (recap.genres.length > 1) {
    const [first] = recap.genres;
    const before = recap.lastYear?.genre;
    add({
      id: 'genres', name: 'Genres', tone: 'orange', mood: first.key === 'horror' ? 'dark' : 'drive', time: 8500,
      body: (
        <div className="rc-scene rc-genres">
          <Line i={0}>{first.count} of your {items.length} {config.items} had this in them</Line>
          <h2 className="rc-genres__first" style={{ '--letters': first.label.length }}>{first.label}</h2>
          <ol>
            {recap.genres.slice(1, 6).map((genre, i) => (
              <li key={genre.key} style={{ '--i': i + 3, '--size': genre.count / first.count }}><span>{genre.label}</span><b>{genre.count}</b></li>
            ))}
          </ol>
          {before ? <Line i={9}>{before.key === first.key ? `Same as ${year - 1}. Some things do not change.` : `In ${year - 1} it was ${before.label}.`}</Line> : null}
        </div>
      ),
    });
  }

  if (recap.release) {
    const { release } = recap;
    const tallest = Math.max(...release.years.map((entry) => entry.items.length));
    add({
      id: 'release', name: 'Time travel', tone: 'forest', mood: 'stroll', time: 9500, song: release.oldest.id,
      body: (
        <div className="rc-scene rc-release">
          <div>
            <Head>{release.average === year ? `You lived right here in ${year}` : `Your ${year} was really ${release.average}`}</Head>
            <Line>
              That is when your {config.items} came out, on average. The oldest was {release.oldest.title}, from {release.oldest.releaseYear}.{' '}
              {release.fresh ? `${some(release.fresh, 'was', 'were')} brand new.` : 'Not one was brand new.'}
            </Line>
          </div>
          <ol className="rc-release__axis" style={{ '--rows': tallest }}>
            {release.years.map((entry, i) => (
              <li key={entry.year} className={entry.year === release.average ? 'is-average' : ''} style={{ '--i': i }}>
                <span>{entry.items.map((item) => <Cover key={item.id} item={item} />)}</span>
                <b>{entry.year}</b>
              </li>
            ))}
          </ol>
        </div>
      ),
    });
  }

  add({
    id: 'type', name: 'Your type', tone: 'red', mood: 'build', time: 9500, reveal: 1100,
    body: (
      <div className="rc-scene rc-type">
        <Line i={0}>Add it all up and {year} makes you</Line>
        <h2 className="rc-type__name">{recap.type.name}</h2>
        <Line i={7}>{recap.type.line}</Line>
        <ul>{recap.type.proofs.map((proof, i) => <li key={proof} style={{ '--i': 9 + i * 2 }}>{proof}</li>)}</ul>
        <p className="rc-type__streak" style={{ '--i': 16 }}>With a streak of {recap.type.streak.name}</p>
      </div>
    ),
  });

  if (recap.strongest) {
    const usual = recap.profile.every((entry) => entry.usual !== null);
    const jump = usual ? [...recap.profile].sort((a, b) => Math.abs(b.value - b.usual) - Math.abs(a.value - a.usual))[0] : null;
    add({
      id: 'profile', name: 'Your scores', tone: 'amber', mood: 'stroll', time: 9500,
      body: (
        <div className="rc-scene rc-profile">
          <div>
            <Head>{recap.strongest.label} carried the year</Head>
            <Line>
              You gave it {recap.strongest.value} on average.
              {jump && Math.abs(jump.value - jump.usual) >= 2 ? ` ${jump.label} moved the most: ${jump.value} this year, against your usual ${jump.usual}.` : ''}
            </Line>
          </div>
          <ol>
            {recap.profile.map((entry, i) => (
              <li key={entry.key} style={{ '--i': i, '--value': entry.value, '--usual': entry.usual ?? 0 }}>
                <span className="rc-profile__bar"><b>{entry.value}</b></span>
                {entry.usual !== null ? <i title={`Usually ${entry.usual}`} /> : null}
                <span>{entry.label}</span>
              </li>
            ))}
          </ol>
          {usual ? <p className="rc-note">The line on each bar is your usual score.</p> : null}
        </div>
      ),
    });
  }

  if (recap.awards.length) {
    add({
      id: 'awards', name: 'Best of the year', tone: 'night', mood: 'build', time: 11000,
      body: (
        <div className="rc-scene rc-awards">
          <Head>Best in every category</Head>
          <ol>
            {recap.awards.map((award, i) => (
              <li key={award.key} style={{ '--i': i }}>
                <h3>{award.label}</h3>
                <span className="rc-awards__cover"><Cover item={award.item} /><ScoreBadge value={award.score} size="lg" /></span>
                <p>{award.item.title}</p>
              </li>
            ))}
          </ol>
        </div>
      ),
    });
  }

  if (recap.gem) {
    add({
      id: 'gem', name: 'Short and great', tone: 'green', mood: 'calm', time: 8000, song: recap.gem.id,
      body: (
        <div className="rc-scene rc-one">
          <Cover item={recap.gem} />
          <div>
            <Line i={0}>Not everything good takes long</Line>
            <Head style={titleSize(recap.gem.title, 47, 6.4)}>{recap.gem.title}</Head>
            <Line>{formatHours(recap.gem.hoursPlayed).replace(/h$/, recap.gem.hoursPlayed === 1 ? ' hour' : ' hours')} of your year, and a score of {recap.gem.overallScore}.</Line>
          </div>
        </div>
      ),
    });
  }

  if (recap.lowest) {
    add({
      id: 'lowest', name: 'Not for you', tone: 'purple', mood: 'dark', time: 7000,
      body: (
        <div className="rc-scene rc-one rc-one--low">
          <Cover item={recap.lowest} />
          <div>
            <Line i={0}>And then there was</Line>
            <Head style={titleSize(recap.lowest.title, 47, 6.4)}>{recap.lowest.title}</Head>
            <Line>{recap.lowest.overallScore}. Your lowest score of the year. We do not have to talk about it.</Line>
          </div>
        </div>
      ),
    });
  }

  if (recap.quiz) {
    add({
      id: 'quiz', name: 'Quiz', tone: 'yellow', mood: 'tense', time: 0,
      body: <Quiz recap={recap} tools={tools} noun={config.item} />,
    });
  }

  if (top.length > 1) {
    const order = top.slice(1).reverse();
    add({
      id: 'countdown', name: 'Countdown', tone: 'night', mood: 'build', time: 3200 + order.length * 2100,
      body: (
        <div className="rc-scene rc-countdown">
          <Head small>Your best {config.items} of {year}</Head>
          <ol>
            {order.map((item, i) => (
              <li key={item.id} style={{ '--i': i, '--tone': scoreBand(item.overallScore).color, '--tone-ink': scoreBand(item.overallScore).ink }}>
                <b>{top.indexOf(item) + 1}</b>
                <Cover item={item} />
                <span><strong>{item.title}</strong><small>{item.overallScore} points</small></span>
              </li>
            ))}
          </ol>
        </div>
      ),
    });
  }

  if (top.length) {
    const [best] = top;
    const { landed } = recap;
    add({
      id: 'best', name: 'Number one', tone: 'gold', mood: 'triumph', time: 14000, song: best.id, reveal: 500,
      body: (
        <div className="rc-scene rc-best">
          <span className="rc-best__burst" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ '--i': i }} />)}</span>
          <span className="rc-best__cover"><Cover item={best} /><ScoreBadge value={best.overallScore} size="lg" /></span>
          <div>
            <Line i={2}>Your number one of {year}</Line>
            <h2 className="rc-best__title" style={titleSize(best.title, 43, 8.4)}>{best.title}</h2>
            {landed ? (
              <Line i={6}>
                It went in {ordinal(landed.place)} of {landed.of} on your board{landed.above ? `, right behind ${landed.above.title}` : ', ahead of everything you have ever ranked'}.
              </Line>
            ) : null}
            <button type="button" className="rc-link" style={{ '--i': 9 }} onClick={() => window.api.openExternal(`https://www.youtube.com/results?search_query=${encodeURIComponent(`${best.title} soundtrack`)}`)}>
              Hear its soundtrack on YouTube
            </button>
          </div>
        </div>
      ),
    });
  }

  if (recap.quote) {
    add({
      id: 'quote', name: 'In your words', tone: 'forest', mood: 'calm', time: 11000, song: recap.quote.item.id,
      body: (
        <div className="rc-scene rc-quote">
          <blockquote>{recap.quote.text}</blockquote>
          <Line i={6}>You, on {recap.quote.item.title}.{recap.words > 150 ? ` One of ${recap.words.toLocaleString()} words you wrote about this year’s ${config.items}.` : ''}</Line>
        </div>
      ),
    });
  }

  if (recap.others.length) {
    add({
      id: 'others', name: 'Also this year', tone: 'red', mood: 'stroll', time: 8000,
      body: (
        <div className="rc-scene rc-others">
          <Head small>It was not all {config.items}</Head>
          {recap.others.map((other, i) => {
            const theirs = libraryConfig(other.key);
            return (
              <section key={other.key} style={{ '--i': i * 3 + 1 }}>
                <p><b>{other.items.length}</b> {other.items.length === 1 ? theirs.item : theirs.items}</p>
                <span>{other.items.slice(0, 8).map((item) => <Cover key={item.id} item={item} />)}</span>
                {other.best ? <small>Best of them: {other.best.title}, {other.best.overallScore}</small> : null}
              </section>
            );
          })}
        </div>
      ),
    });
  }

  if (recap.next.length) {
    add({
      id: 'next', name: 'Next', tone: 'green', mood: 'drive', time: 7500,
      body: (
        <div className="rc-scene rc-nextup">
          <div><Head>{year + 1} is already waiting</Head><Line>Straight from your lists.</Line></div>
          <ol>{recap.next.map(({ item }, i) => <li key={item.id} style={{ '--i': i + 2 }}><Cover item={item} /><strong>{item.title}</strong></li>)}</ol>
        </div>
      ),
    });
  }

  add({
    id: 'end', name: 'Your picture', tone: 'night', mood: 'open', time: 0,
    body: <Ending recap={recap} config={config} tools={tools} />,
  });
  return scenes;
}

/** Every cover of the year on a loop. Doubled, so the end runs into the start. */
function Belt({ items }) {
  const row = items.length < 14 ? Array.from({ length: Math.ceil(14 / items.length) }, () => items).flat() : items;
  return (
    <div className="rc-belt" aria-hidden="true">
      <div style={{ '--count': row.length }}>{[...row, ...row].map((item, i) => <Cover key={i} item={item} />)}</div>
    </div>
  );
}

function Opening({ recap, config, tools }) {
  return (
    <div className="rc-scene rc-open">
      <Belt items={recap.items} />
      <h1><span>{recap.year}</span></h1>
      <div className="rc-open__foot">
        <p>Your year in {config.items}</p>
        <div>
          <button type="button" className="rc-btn rc-btn--big" onClick={tools.begin}>Play</button>
          {recap.top.length ? <button type="button" className="rc-btn rc-btn--quiet" onClick={tools.openSongs}>Add songs from your games</button> : null}
        </div>
      </div>
    </div>
  );
}

function Quiz({ recap, tools, noun }) {
  const [picked, setPicked] = useState(null);
  const answer = recap.top[0].id;
  const advance = useRef(null);
  useEffect(() => () => clearTimeout(advance.current), []);
  function pick(item) {
    if (picked) return;
    setPicked(item.id);
    tools.hit();
    advance.current = setTimeout(tools.next, 2600);
  }
  return (
    <div className="rc-scene rc-quiz">
      <Head>{picked ? (picked === answer ? 'You know yourself' : 'Not quite') : `Which ${noun} did you score highest?`}</Head>
      <Line>{picked ? (picked === answer ? 'Now see how it got there.' : 'You will want to see this countdown, then.') : 'Pick one. Your scores already know.'}</Line>
      <ol>
        {recap.quiz.map((item, i) => (
          <li key={item.id} style={{ '--i': i + 2 }}>
            <button type="button" onClick={() => pick(item)} disabled={Boolean(picked) && picked !== item.id}
              className={picked ? (item.id === answer ? 'is-right' : item.id === picked ? 'is-wrong' : 'is-out') : ''}>
              <Cover item={item} /><strong>{item.title}</strong>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Ending({ recap, config, tools }) {
  const [state, setState] = useState('');
  async function save() {
    setState('Drawing…');
    setState(await tools.savePoster());
  }
  const top = recap.top.length ? recap.top : recap.items.slice(-5).reverse();
  return (
    <div className="rc-scene rc-end">
      <div className="rc-end__card">
        <span className="rc-end__disc" aria-hidden="true" />
        <h2>{recap.year}</h2>
        <ol>{top.map((item, i) => <li key={item.id}><Cover item={item} /><strong>{item.title}</strong>{item.overallScore !== null ? <b>{item.overallScore}</b> : <b>{i + 1}</b>}</li>)}</ol>
        <p><b>{recap.items.length}</b> {config.items}{recap.hours > 0 ? <> · <b>{formatHours(recap.hours)}</b></> : null}{recap.genres[0] ? <> · <b>{recap.genres[0].label}</b></> : null}</p>
        <p className="rc-end__type">{recap.type.name}</p>
      </div>
      <div className="rc-end__side">
        <Head>That was {recap.year}</Head>
        <Line>Keep the picture, or send it to someone who will argue with it.</Line>
        <div>
          <button type="button" className="rc-btn rc-btn--big" onClick={save} disabled={state === 'Drawing…'}>Save picture</button>
          <button type="button" className="rc-btn rc-btn--quiet" onClick={tools.replay}>Watch again</button>
        </div>
        {recap.unscored ? <p className="rc-note">{some(recap.unscored, `${config.item} from this year has`, `${config.items} from this year have`)} no score yet. Rate {recap.unscored === 1 ? 'it' : 'them'} and this recap fills in.</p> : null}
        <p className="rc-note" role="status">{state}</p>
      </div>
    </div>
  );
}
