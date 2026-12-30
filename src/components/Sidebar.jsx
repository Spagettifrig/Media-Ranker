import { LIBRARIES } from '../lib/media.js';
import { AccountIcon, ControllerIcon, FilmIcon, FriendsIcon, GearIcon, RecapIcon, TvIcon } from './NavIcons.jsx';

/**
 * The rail down the left: which library you are ranking, plus the settings
 * that apply to the whole app.
 */
export default function Sidebar({
  library,
  counts,
  onLibraryChange,
  onOpenSettings,
  onOpenAccount,
  onOpenFriends,
  friendRequestCount = 0,
  recapYear = null,
  onOpenRecap,
  user,
  sheet = null,
}) {
  function handleKeyDown(event) {
    const delta = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (delta === 0) return;
    event.preventDefault();
    const index = LIBRARIES.findIndex((item) => item.key === library);
    onLibraryChange(LIBRARIES[(index + delta + LIBRARIES.length) % LIBRARIES.length].key);
  }

  return (
    <nav className="sidebar" aria-label="Libraries">
      <div className="sidebar__brand">
        <span className="sidebar__mark" aria-hidden="true">
          <RankIcon />
        </span>
        <span className="sidebar__brand-text">Ranker</span>
      </div>

      <ul className="sidebar__list" role="tablist" aria-orientation="vertical" onKeyDown={handleKeyDown}>
        {LIBRARIES.map((item, index) => (
          <li key={item.key}>
            <button
              type="button"
              role="tab"
              aria-selected={library === item.key}
              tabIndex={library === item.key ? 0 : -1}
              className={`sidebar__item${library === item.key && !sheet ? ' is-active' : ''}`}
              onClick={() => onLibraryChange(item.key)}
              title={`${item.label} (Alt+${index + 1})`}
            >
              <span className="sidebar__icon" aria-hidden="true">
                <LibraryIcon libraryKey={item.key} />
              </span>
              <span className="sidebar__label">{item.label}</span>
              <span className="sidebar__count">{counts[item.key] ?? 0}</span>
            </button>
          </li>
        ))}
      </ul>

      <div className="sidebar__foot">
        {recapYear ? (
          <button type="button" className="sidebar__tool sidebar__tool--recap" onClick={onOpenRecap} title={`Your ${recapYear} recap`}>
            <span className="sidebar__icon" aria-hidden="true"><RecapIcon /></span>
            <span className="sidebar__label">{recapYear} recap</span>
          </button>
        ) : null}
        <button
          type="button"
          className={`sidebar__tool${sheet === 'account' ? ' is-active' : ''}`}
          onClick={onOpenAccount}
          title={user ? `Signed in as ${user.email}` : 'Sign in or create an account'}
        >
          <span className={`sidebar__icon${user ? ' sidebar__icon--online' : ''}`} aria-hidden="true">
            <AccountIcon />
          </span>
          <span className="sidebar__label">{user ? user.email : 'Not signed in'}</span>
        </button>
        {/* Signed out there is nobody to be friends with, and the sheet
            would only be able to say so - so it isn't offered at all. */}
        {user ? (
          <button
            type="button"
            className={`sidebar__tool${sheet === 'friends' ? ' is-active' : ''}`}
            onClick={onOpenFriends}
            title="Friends"
          >
            <span className="sidebar__icon" aria-hidden="true">
              <FriendsIcon />
            </span>
            <span className="sidebar__label">Friends</span>
            {friendRequestCount > 0 ? (
              <span className="sidebar__count sidebar__count--alert">{friendRequestCount}</span>
            ) : null}
          </button>
        ) : null}
        <button
          type="button"
          className={`sidebar__tool${sheet === 'settings' ? ' is-active' : ''}`}
          onClick={onOpenSettings}
          title="Settings (?)"
        >
          <span className="sidebar__icon" aria-hidden="true">
            <GearIcon />
          </span>
          <span className="sidebar__label">Settings</span>
        </button>
      </div>
    </nav>
  );
}

/** One icon per library. An unknown key falls back to the controller. */
function LibraryIcon({ libraryKey }) {
  if (libraryKey === 'movies') return <FilmIcon />;
  if (libraryKey === 'series') return <TvIcon />;
  return <ControllerIcon />;
}

function RankIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="2" y="7" width="3.4" height="7" rx="1.2" fill="currentColor" />
      <rect x="6.3" y="2.5" width="3.4" height="11.5" rx="1.2" fill="currentColor" />
      <rect x="10.6" y="5" width="3.4" height="9" rx="1.2" fill="currentColor" />
    </svg>
  );
}
