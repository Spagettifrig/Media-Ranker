import { useMemo, useState, useSyncExternalStore } from 'react';
import { scoreBand, scoreTextColor } from '../lib/score.js';
import { ACCENT, formatHours, summarize } from '../lib/stats.js';
import { tasteOf } from '../lib/taste.js';

/**
 * A read-only look at the board: how the scores spread out, where the time
 * went, and when things were played. Every chart is derived from the same
 * items array the board renders, so the two can never disagree.
 */
export default function StatsView({ items, config, onOpen, onAdd }) {
  const stats = useMemo(() => summarize(items, config), [items, config]);
  const taste = useMemo(() => tasteOf(items, config), [items, config]);

  if (stats.count === 0) {
    return (
      <div className="empty">
        <h2>No stats yet</h2>
        <button type="button" className="btn btn--primary btn--lg" onClick={onAdd}>Add {config.Item}</button>
      </div>
    );
  }

  return (
    <div className="stats">
      <section className="tiles" aria-label="Summary">
        <Tile label={`${config.items} ranked`} value={stats.count} />
        <Tile
          label="Average score"
          value={stats.averageScore}
          accent={scoreTextColor(stats.averageScore)}
        />
        <Tile
          label={config.hours.totalLabel}
          value={stats.totalHours === null ? '--' : formatHours(stats.totalHours)}
        />
      </section>

      {taste ? <Taste taste={taste} config={config} /> : null}

      <Chart title="Score distribution">
        <Columns
          items={stats.bands.map((band) => ({
            key: band.key,
            label: band.label,
            value: band.count,
            color: band.color,
            title: `${band.name} (${band.label}): ${band.count} ${band.count === 1 ? config.item : config.items}`,
          }))}
          format={(n) => n || ''}
        />
      </Chart>

      <Chart title="Category averages">
        <div className="bars">
          {stats.categoryAverages.map((category) => (
            <Bar
              key={category.key}
              label={category.label}
              value={category.value}
              max={100}
              color={scoreBand(category.value).color}
              display={String(category.value)}
            />
          ))}
        </div>
      </Chart>

      {stats.genreBreakdown.length > 0 ? (
        <Chart title="Genres">
          <div className="bars">
            {stats.genreBreakdown.map((genre) => (
              <Bar
                key={genre.key}
                label={genre.label}
                value={genre.count}
                max={stats.genreBreakdown[0].count}
                /* The bar measures the count, so it is the neutral accent.
                   Tinting it by the average made every row a shade of the
                   same colour whenever someone's scores clustered - a wall
                   of orange that told you nothing. The average gets its own
                   chip instead, where the colour still means something. */
                color={ACCENT}
                display={<Chip count={genre.count} average={genre.average} />}
                titleText={`${genre.label}: ${genre.count}, averaging ${genre.average}`}
              />
            ))}
          </div>
        </Chart>
      ) : (
        <Chart title="Genres">
          <p className="chart__empty">
            Open a {config.item} and pick its{' '}
            <strong>genres</strong> to break the library down here.
          </p>
        </Chart>
      )}

      {stats.modeBreakdown.length > 0 ? (
        <Chart title={config.modesLabel}>
          <div className="bars">
            {stats.modeBreakdown.map((mode) => (
              <Bar
                key={mode.key}
                label={mode.label}
                value={mode.count}
                max={Math.max(...stats.modeBreakdown.map((entry) => entry.count))}
                color={ACCENT}
                display={<Chip count={mode.count} average={mode.average} />}
                titleText={`${mode.label}: ${mode.count}, averaging ${mode.average}`}
              />
            ))}
          </div>
        </Chart>
      ) : null}

      {stats.hoursRanking.length > 0 ? (
        <Chart title={config.hours.chartTitle}>
          <div className="bars">
            {stats.hoursRanking.map((entry) => (
              <Bar
                key={entry.id}
                label={entry.title}
                value={entry.hours}
                max={stats.hoursRanking[0].hours}
                color={scoreBand(entry.score).color}
                display={`${formatHours(entry.hours)} · ${entry.score}`}
                onSelect={() => onOpen(entry.id)}
              />
            ))}
          </div>
        </Chart>
      ) : (
        <Chart title={config.hours.chartTitle}>
          <p className="chart__empty">
            Open one and fill in <strong>{config.hours.label}</strong> to see it charted here.
          </p>
        </Chart>
      )}

      {stats.scatter.length > 1 ? (
        <Chart title={config.hours.scatterTitle}>
          <Scatter points={stats.scatter} onOpen={onOpen} />
        </Chart>
      ) : null}

      {stats.yearCounts.length > 0 ? (
        <Chart title={config.date.chartTitle}>
          <Columns
            items={stats.yearCounts.map((entry) => ({
              key: entry.year,
              label: String(entry.year),
              value: entry.count,
              color: ACCENT,
              title: `${entry.year}: ${entry.count} ${entry.count === 1 ? config.item : config.items}`,
            }))}
            format={(n) => n || ''}
          />
        </Chart>
      ) : (
        <Chart title={config.date.chartTitle}>
          <p className="chart__empty">
            Open one and set <strong>{config.date.label}</strong> to build a timeline here.
          </p>
        </Chart>
      )}

    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Pieces
 * ------------------------------------------------------------------ */
/** What the scores add up to, in sentences. Lines without enough behind them are left out. */
function Taste({ taste, config }) {
  const score = (value) => <strong style={{ color: scoreTextColor(value) }}>{value}</strong>;
  const { favourites, leastFavourite, lift, strict, length, players } = taste;
  const verb = config.key === 'games' ? 'play' : 'watch';
  return (
    <Chart title="Your taste">
      <div className={`taste${favourites.length > 0 ? '' : ' taste--lines'}`}>
        {favourites.length > 0 ? (
          <div className="taste__genres">
            <h3>Your best genres</h3>
            <ol>
              {favourites.map((genre) => (
                <li key={genre.label}>
                  <span className="taste__score" style={{ color: scoreTextColor(genre.average) }}>{genre.average}</span>
                  <span><strong>{genre.label}</strong><small>{genre.count} {config.items}</small></span>
                </li>
              ))}
            </ol>
            {leastFavourite ? <p className="taste__more">{leastFavourite.label} is hardest to win you over with, at {score(leastFavourite.average)}.</p> : null}
          </div>
        ) : null}
        <ul className="taste__lines">
          {lift ? (
            <li><h3>What wins you over</h3><p><strong>{lift.label}.</strong><span className="taste__more"> Your top {lift.count} score {lift.gap} points higher on it than the rest, the widest gap of any category.</span></p></li>
          ) : null}
          {strict ? (
            <li><h3>Where you are strictest</h3><p><strong>{strict.low.label}</strong> averages {score(strict.low.average)}.<span className="taste__more"> You are kindest to {strict.high.label}, at {score(strict.high.average)}.</span></p></li>
          ) : null}
          {length ? (
            <li><h3>Your ideal length</h3><p><strong>{length.label}.</strong><span className="taste__more"> The {length.count} {config.items} you {verb} at that length average {score(length.average)}.</span></p></li>
          ) : null}
          {players ? (
            <li><h3>Alone or together</h3><p>{players.solo === players.shared ? <>You score both the same, at {score(players.solo)}.</> : <><strong>{players.solo > players.shared ? 'Alone.' : 'Together.'}</strong><span className="taste__more"> Solo-only games average {score(players.solo)}, multiplayer-only ones {score(players.shared)}.</span></>}</p></li>
          ) : null}
        </ul>
      </div>
    </Chart>
  );
}

function Tile({ label, value, accent }) {
  return (
    <div className="tile">
      <span className="tile__label">{label}</span>
      <span className="tile__value" style={accent ? { color: accent } : undefined}>
        {value ?? '--'}
      </span>
    </div>
  );
}

/** A count, plus that group's mean score in the colour the scale gives it. */
function Chip({ count, average }) {
  return (
    <>
      {count}
      {average === null ? null : (
        <em className="bar__chip" style={{ color: scoreTextColor(average) }}>
          {average}
        </em>
      )}
    </>
  );
}

function Chart({ title, children }) {
  return (
    <section className="chart" aria-label={title}>
      <div className="chart__head">
        <h2 className="chart__title">{title}</h2>
      </div>
      {children}
    </section>
  );
}

/** Vertical bars. Heights are exact; the value floats above the bar. */
function Columns({ items, format }) {
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <div className="cols">
      {items.map((item) => (
        <div className="col" key={item.key}>
          <div className="col__plot">
            <div
              className="col__bar"
              style={{ height: `${(item.value / max) * 100}%`, background: item.color }}
              title={item.title}
            >
              <span className="col__value">{format(item.value)}</span>
            </div>
          </div>
          <span className="col__label">
            {/* "40-49" is cut to "40" where nine of them do not fit side by side. */}
            {item.label.split('-')[0]}
            {item.label.includes('-') ? <span className="col__label-end">-{item.label.split('-')[1]}</span> : null}
          </span>
        </div>
      ))}
    </div>
  );
}

/** One horizontal bar. Clickable rows jump to that item's detail page. */
function Bar({ label, value, max, color, display, titleText = null, onSelect }) {
  const width = max > 0 ? Math.max(1.5, (value / max) * 100) : 0;
  const Row = onSelect ? 'button' : 'div';
  return (
    <Row
      className={`bar${onSelect ? ' bar--action' : ''}`}
      type={onSelect ? 'button' : undefined}
      onClick={onSelect}
      title={titleText ?? `${label}: ${display}`}
    >
      <span className="bar__label">{label}</span>
      <span className="bar__track">
        <span className="bar__fill" style={{ width: `${width}%`, background: color }} />
      </span>
      <span className="bar__value">{display}</span>
    </Row>
  );
}

const WIDE_PLOT = { w: 720, h: 320, left: 44, right: 16, top: 16, bottom: 34 };
/** Drawn at about the size a phone shows it, so its text is not shrunk to nothing. */
const PHONE_PLOT = { w: 330, h: 250, left: 32, right: 12, top: 12, bottom: 30 };

const phone = window.matchMedia('(max-width: 720px)');
const watchPhone = (changed) => {
  phone.addEventListener('change', changed);
  return () => phone.removeEventListener('change', changed);
};

/**
 * Past this ratio between the longest and shortest entry, a linear axis is
 * useless: one 3000-hour game pins everything played for an evening into a
 * single column of dots against the left edge. Hours naturally span orders
 * of magnitude, so the axis switches to log and the spread comes back.
 */
const WIDE_SPREAD_RATIO = 50;

/** Powers of ten inside [lo, hi] - 1h, 10h, 100h, 1000h. */
function decadeTicks(lo, hi) {
  const ticks = [];
  for (let power = Math.floor(Math.log10(lo)); power <= Math.ceil(Math.log10(hi)); power += 1) {
    const tick = 10 ** power;
    if (tick >= lo && tick <= hi) ticks.push(tick);
  }
  return ticks;
}

function Scatter({ points, onOpen }) {
  const PLOT = useSyncExternalStore(watchPhone, () => phone.matches) ? PHONE_PLOT : WIDE_PLOT;
  const hours = points.map((point) => point.hours);
  const maxHours = Math.max(...hours);
  const minHours = Math.min(...hours);
  const wide = minHours > 0 && maxHours / minHours >= WIDE_SPREAD_RATIO;
  // Wide libraries open on the log axis because the linear one shows them
  // nothing - but the toggle is right there, and linear is still the honest
  // default for a library where everything took about as long.
  const [log, setLog] = useState(wide);
  const [hover, setHover] = useState(null);

  const innerW = PLOT.w - PLOT.left - PLOT.right;
  const innerH = PLOT.h - PLOT.top - PLOT.bottom;

  // Floor at 0.1h so a half-hour entry can't send log10 to negative infinity.
  const lo = Math.max(0.1, minHours);
  const hi = Math.max(lo * 10, maxHours);
  const logLo = Math.log10(lo);
  const logSpan = Math.log10(hi) - logLo;

  const x = (value) => {
    if (log) {
      const clamped = Math.max(value, lo);
      return PLOT.left + ((Math.log10(clamped) - logLo) / logSpan) * innerW;
    }
    return PLOT.left + (maxHours > 0 ? (value / maxHours) * innerW : 0);
  };
  const y = (score) => PLOT.top + innerH - (score / 100) * innerH;

  const yTicks = [0, 25, 50, 75, 100];
  const xTicks = log
    ? decadeTicks(lo, hi)
    : [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(maxHours * f));

  return (
    <div className="scatter__wrap">
      <div className="scatter__tools">
        <div className="segmented segmented--sm" role="group" aria-label="Hours axis scale">
          <button
            type="button"
            className={`segmented__item${log ? '' : ' is-on'}`}
            aria-pressed={!log}
            onClick={() => setLog(false)}
          >
            Linear
          </button>
          <button
            type="button"
            className={`segmented__item${log ? ' is-on' : ''}`}
            aria-pressed={log}
            onClick={() => setLog(true)}
          >
            Log
          </button>
        </div>
        {wide && !log ? (
          <p className="scatter__warn">
            {formatHours(maxHours)} against {formatHours(minHours)} — log spreads these out.
          </p>
        ) : null}
      </div>

    <div className="scatter__plot">
    <svg
      className="scatter"
      viewBox={`0 0 ${PLOT.w} ${PLOT.h}`}
      role="img"
      aria-label={`Hours against score for ${points.length} entries`}
      onMouseLeave={() => setHover(null)}
    >
      {yTicks.map((tick) => (
        <g key={`y${tick}`}>
          <line
            x1={PLOT.left}
            x2={PLOT.w - PLOT.right}
            y1={y(tick)}
            y2={y(tick)}
            className="scatter__grid"
          />
          <text x={PLOT.left - 10} y={y(tick) + 4} className="scatter__tick" textAnchor="end">
            {tick}
          </text>
        </g>
      ))}

      {xTicks.map((tick, i) => (
        <text
          key={`x${i}`}
          x={x(tick)}
          y={PLOT.h - 12}
          className="scatter__tick"
          textAnchor={i === 0 ? 'start' : i === xTicks.length - 1 ? 'end' : 'middle'}
        >
          {formatHours(tick)}
        </text>
      ))}

      {points.map((point) => {
        const cx = x(point.hours);
        const cy = y(point.score);
        return (
          <circle
            key={point.id}
            cx={cx}
            cy={cy}
            r="6"
            fill={point.color}
            className={`scatter__dot${hover?.id === point.id ? ' is-hovered' : ''}`}
            onClick={() => onOpen(point.id)}
            // The viewBox scales uniformly to the container, so a fraction of
            // the plot box is a fraction of the rendered box - no measuring.
            onMouseEnter={() => setHover({ ...point, fx: cx / PLOT.w, fy: cy / PLOT.h })}
          />
        );
      })}
    </svg>

    {hover ? (
      <div
        className={`scatter__tip scatter__tip--${
          hover.fx < 0.15 ? 'start' : hover.fx > 0.85 ? 'end' : 'mid'
        }`}
        style={{ left: `${hover.fx * 100}%`, top: `${hover.fy * 100}%` }}
        aria-hidden="true"
      >
        <span className="scatter__tip-title">{hover.title}</span>
        <span className="scatter__tip-meta">
          <span className="scatter__tip-score" style={{ color: hover.color }}>
            {hover.score}
          </span>
          <span className="scatter__tip-sep" />
          {formatHours(hover.hours)}
        </span>
      </div>
    ) : null}
    </div>
    </div>
  );
}
