/**
 * The icons in the sidebar, which is also the bottom bar on a phone.
 *
 * One set: a 24-unit grid, one stroke width, round ends. Each is an outline
 * until its tab is the open one, then solid - styles.css does that by filling
 * `.nav-icon__body` and drawing `.nav-icon__detail` in the colour behind it.
 */
function NavIcon({ children }) {
  return (
    <svg className="nav-icon" viewBox="0 0 24 24" aria-hidden="true">
      {children}
    </svg>
  );
}

export function ControllerIcon() {
  return (
    <NavIcon>
      <path
        className="nav-icon__body"
        d="M7.6 5.8h8.8a5 5 0 0 1 4.9 4.1l1 5.4a3 3 0 0 1-5.3 2.4l-1.5-1.9h-7L7 17.7a3 3 0 0 1-5.3-2.4l1-5.4a5 5 0 0 1 4.9-4.1Z"
      />
      <path className="nav-icon__detail" d="M8.4 8.9v4M6.4 10.9h4M14.4 12.2h.01M17 9.6h.01" />
    </NavIcon>
  );
}

export function FilmIcon() {
  return (
    <NavIcon>
      <path className="nav-icon__body" d="M3 10.6h18v7.2a2.7 2.7 0 0 1-2.7 2.7H5.7A2.7 2.7 0 0 1 3 17.8v-7.2Z" />
      <path className="nav-icon__body" d="M3 10.6 2.5 8.3a2 2 0 0 1 1.5-2.4l13.3-2.8a2 2 0 0 1 2.4 1.5l.4 2.3L3 10.6Z" />
      <path className="nav-icon__detail" d="m7.4 5.3 2.7 3.6M12.6 4.2l2.7 3.6" />
    </NavIcon>
  );
}

export function TvIcon() {
  return (
    <NavIcon>
      <rect className="nav-icon__body" x="2.5" y="4" width="19" height="13" rx="3" />
      <path className="nav-icon__line" d="M8 20.5h8" />
    </NavIcon>
  );
}

export function RecapIcon() {
  return (
    <NavIcon>
      <circle className="nav-icon__body" cx="12" cy="12" r="9" />
      <path className="nav-icon__solid" d="M10.2 8.6v6.8l5.4-3.4-5.4-3.4Z" />
    </NavIcon>
  );
}

export function AccountIcon() {
  return (
    <NavIcon>
      <circle className="nav-icon__body" cx="12" cy="7.8" r="4.3" />
      <path className="nav-icon__body" d="M3.8 20.5a8.2 6.6 0 0 1 16.4 0Z" />
    </NavIcon>
  );
}

export function FriendsIcon() {
  return (
    <NavIcon>
      <circle className="nav-icon__body" cx="8.8" cy="8.2" r="3.8" />
      <path className="nav-icon__body" d="M1.9 19.8a6.9 5.9 0 0 1 13.8 0Z" />
      <path className="nav-icon__line" d="M15.8 4.6a3.8 3.8 0 0 1 0 7.2M18.6 14.6a5.9 5.9 0 0 1 3.5 5.2" />
    </NavIcon>
  );
}

export function GearIcon() {
  return (
    <NavIcon>
      <path className="nav-icon__body" d="M10.22 5.13L10.55 2.81L13.45 2.81L13.78 5.13L15.60 5.88L17.47 4.48L19.52 6.53L18.12 8.40L18.87 10.22L21.19 10.55L21.19 13.45L18.87 13.78L18.12 15.60L19.52 17.47L17.47 19.52L15.60 18.12L13.78 18.87L13.45 21.19L10.55 21.19L10.22 18.87L8.40 18.12L6.53 19.52L4.48 17.47L5.88 15.60L5.13 13.78L2.81 13.45L2.81 10.55L5.13 10.22L5.88 8.40L4.48 6.53L6.53 4.48L8.40 5.88Z" />
      <circle className="nav-icon__detail" cx="12" cy="12" r="2.9" />
    </NavIcon>
  );
}
