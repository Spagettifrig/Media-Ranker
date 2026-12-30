'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  /**
   * Read the persisted library for one account (null = signed out, the
   * device's own library). Resolves to { version, libraries, settings }.
   */
  load: (accountId = null) => ipcRenderer.invoke('data:load', accountId),

  /** Persist the whole library for one account. Called on every change (autosave). */
  save: (accountId, state) => ipcRenderer.invoke('data:save', accountId, state),

  /**
   * The window is closing and wants one last save before it goes. Run the
   * callback, then call `flushed()` - the window stays open until you do (or
   * until the main process gives up waiting).
   */
  onFlush: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('data:flush', handler);
    return () => ipcRenderer.removeListener('data:flush', handler);
  },

  /** Tell the main process the final save has been handed over. */
  flushed: () => ipcRenderer.send('data:flushed'),

  /**
   * Open the native file picker and copy the chosen images into the app's
   * own images folder. Resolves to [{ file, sourceName }].
   */
  pickImages: () => ipcRenderer.invoke('images:pick'),

  /** Remove stored image files that are no longer referenced. */
  deleteImages: (names) => ipcRenderer.invoke('images:delete', names),

  /** Read a stored image as a data: URL, for canvas work that reads pixels. */
  readImage: (name) => ipcRenderer.invoke('images:read', name),

  /**
   * Write an exported ranking image to a path the user picks.
   * Resolves to { saved, filePath?, error? }.
   */
  saveExport: (payload) => ipcRenderer.invoke('export:save', payload),

  /** Songs for the year recap, copied in from the user's own files. */
  pickSong: () => ipcRenderer.invoke('songs:pick'),
  readSong: (file) => ipcRenderer.invoke('songs:read', file),
  removeSong: (file) => ipcRenderer.invoke('songs:remove', file),

  /** Open a saved file's folder in the OS file manager. */
  showItemInFolder: (filePath) => ipcRenderer.invoke('shell:showItem', filePath),

  /**
   * Open a link in the user's real browser. Resolves to false for anything
   * not on the main process's allowlist - see EXTERNAL_HOSTS in main.js.
   * Nothing in the app should ever build one of these from remote data.
   */
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),

  /**
   * Which online catalog backs a library, and whether its credentials are set.
   * Resolves to { supported, provider, ready, missing }.
   */
  catalogStatus: (libraryKey) => ipcRenderer.invoke('catalog:status', libraryKey),
  /** Steam accounts signed in on this PC, read from the local Steam install. */
  steamAccounts: () => ipcRenderer.invoke('steam:accounts'),
  previewSteam: (profile, key, local) => ipcRenderer.invoke('steam:preview', profile, key, local),
  matchSteam: (sessionId, ids) => ipcRenderer.invoke('steam:match', sessionId, ids),
  importSteam: (sessionId, ids) => ipcRenderer.invoke('steam:import', sessionId, ids),
  /** 'psn' | 'xbox'. Opens the platform's sign-in window; resolves to { ok, sessionId, games } or { ok: false, error }. */
  loadConsoleLibrary: (store, npsso) => ipcRenderer.invoke('consoles:load', store, npsso),
  importConsoleGames: (sessionId, ids) => ipcRenderer.invoke('consoles:import', sessionId, ids),
  /** Pick and read a watch-history file. Resolves to { ok, sessionId, source, titles }, { ok: false, error }, or null if cancelled. */
  pickWatchHistory: () => ipcRenderer.invoke('watched:pick'),
  matchWatched: (sessionId, keys) => ipcRenderer.invoke('watched:match', sessionId, keys),
  importWatched: (sessionId, keys) => ipcRenderer.invoke('watched:import', sessionId, keys),

  /**
   * Search the library's online catalog. Resolves to { ok, results } or
   * { ok: false, error } - a lookup failure is reported, never thrown.
   */
  searchCatalog: (libraryKey, query) => ipcRenderer.invoke('catalog:search', libraryKey, query),

  /**
   * Pull one catalog entry in full and download its cover into the app's
   * images folder. Resolves to { ok, entry } where `entry.file` is a stored
   * image name (or null if the cover could not be fetched).
   */
  importFromCatalog: (libraryKey, remoteId) =>
    ipcRenderer.invoke('catalog:import', libraryKey, remoteId),

  /**
   * Release years for catalog ids already on the board, as { remoteId: year }.
   * Backfills the field for items added before it existed - without it they
   * can never be nominated for Game of the Year.
   */
  catalogReleaseYears: (libraryKey, remoteIds) =>
    ipcRenderer.invoke('catalog:releaseYears', libraryKey, remoteIds),

  /** Build a renderer-safe URL for a stored image file name. */
  imageUrl: (name) => (name ? `gameimg://img/${encodeURIComponent(name)}` : null),

  /**
   * Build a renderer-safe URL for catalog art that has not been downloaded
   * yet (search results). The main process does the actual fetching, and only
   * for the providers' own image hosts - see CATALOG_IMAGE_HOSTS in main.js.
   */
  catalogImageUrl: (url) => {
    if (typeof url !== 'string' || !url) return null;
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:') return null;
      return `catalogimg://${parsed.hostname}${parsed.pathname}${parsed.search}`;
    } catch {
      return null;
    }
  },

  /** Create a new account. Resolves to { ok, user } or { ok: false, error }. */
  signUp: (email, password) => ipcRenderer.invoke('auth:signUp', { email, password }),

  /** Sign in to an existing account. Resolves to { ok, user } or { ok: false, error }. */
  signIn: (email, password) => ipcRenderer.invoke('auth:signIn', { email, password }),

  /** Email a link for choosing a new password. Resolves to { ok } or { ok: false, error }. */
  requestPasswordReset: (email) => ipcRenderer.invoke('auth:requestPasswordReset', email),

  /** Sign out. Purely a cloud session change - local data is never touched. */
  signOut: () => ipcRenderer.invoke('auth:signOut'),

  /** The currently signed-in user, or null. Checked once on startup. */
  getCurrentUser: () => ipcRenderer.invoke('auth:getUser'),

  /** Fires whenever the signed-in user changes (sign in, sign out, token refresh). */
  onAuthChange: (callback) => {
    const handler = (_event, user) => callback(user);
    ipcRenderer.on('auth:changed', handler);
    return () => ipcRenderer.removeListener('auth:changed', handler);
  },

  /**
   * Resolves to { ok, profile } or { ok: false, error }. The profile carries
   * `isSupporter`, which is read fresh from the database on every call - the
   * app never stores it, so revoking a badge takes effect on the next sign-in
   * rather than never.
   */
  getProfile: () => ipcRenderer.invoke('sync:getProfile'),

  /** Sets the profile-wide default visibility for new/inherited reviews. */
  updateProfile: (defaultVisibility) =>
    ipcRenderer.invoke('sync:updateProfile', { defaultVisibility }),

  /** Upserts one item to the cloud as a review. No-ops server-side if it has no catalog identity. */
  pushReview: (libraryKey, item) => ipcRenderer.invoke('sync:pushReview', libraryKey, item),

  /** Upserts a whole library in bulk. Used once after the awards upgrade, never on a normal edit. */
  pushReviews: (libraryKey, items) => ipcRenderer.invoke('sync:pushReviews', libraryKey, items),

  /** Soft-deletes a pushed review so it drops out of everyone's feed. */
  deleteReview: (id) => ipcRenderer.invoke('sync:deleteReview', id),

  /** Your own reviews from the cloud, covers already downloaded. For rebuilding a library on a new machine. */
  pullLibrary: () => ipcRenderer.invoke('sync:pullLibrary'),

  /** Your unrated and "play next" titles. Private to you, unlike reviews. */
  pullUnrated: (have) => ipcRenderer.invoke('sync:pullUnrated', have),
  pushUnrated: (entries) => ipcRenderer.invoke('sync:pushUnrated', entries),
  removeUnrated: (ids) => ipcRenderer.invoke('sync:removeUnrated', ids),

  /** Other users' reviews of one catalog item. Resolves to { ok, reviews } or { ok: false, error }. */
  fetchPublicReviews: (provider, providerId) =>
    ipcRenderer.invoke('sync:fetchPublicReviews', provider, providerId),

  /** One user's visible-to-you reviews. Resolves to { ok, displayName, username, reviews } or { ok: false, error }. */
  fetchProfileReviews: (userId) => ipcRenderer.invoke('sync:fetchProfileReviews', userId),

  /* ---- friends --------------------------------------------------------
   * Search and the request flow are SECURITY DEFINER RPCs for the same
   * reason the awards are: finding someone you have never met means
   * reading a profile row you are not otherwise allowed to read, so the
   * rule about who may see what has to live in the database, not here.
   * ------------------------------------------------------------------- */

  /** Change your own username. Resolves to { ok, username } or { ok: false, error }. */
  updateUsername: (username) => ipcRenderer.invoke('sync:updateUsername', username),

  /** Find users by username or display name. Resolves to { ok, results } - each carries its own friendStatus. */
  searchProfiles: (query) => ipcRenderer.invoke('sync:searchProfiles', query),

  /** Ask to be someone's friend. Resolves to { ok, status } - 'pending_out' or 'friends'. */
  sendFriendRequest: (targetId) => ipcRenderer.invoke('sync:sendFriendRequest', targetId),

  /** Accept (`true`) or decline (`false`) a request someone sent you. */
  respondFriendRequest: (requesterId, accept) =>
    ipcRenderer.invoke('sync:respondFriendRequest', requesterId, accept),

  /** Unfriend, decline, or cancel a request you sent - all the same removal. */
  removeFriend: (otherId) => ipcRenderer.invoke('sync:removeFriend', otherId),

  /** Your friends and both directions of pending request. Resolves to { ok, friends, incoming, outgoing }. */
  fetchFriends: () => ipcRenderer.invoke('sync:fetchFriends'),

  /* ---- hidden titles --------------------------------------------------
   * Hiding is a database rule, not a drawing decision: the restrictive
   * policy in blocks.sql is what actually stops the row being returned, so
   * a renderer that forgets to filter still cannot leak one.
   * ------------------------------------------------------------------- */

  /** Stop one friend seeing your review of one title. Resolves to { ok } or { ok: false, error }. */
  hideReviewFrom: (blockedId, provider, providerId) =>
    ipcRenderer.invoke('sync:hideReviewFrom', blockedId, provider, providerId),

  /** Undo that. Works even if you are no longer friends. */
  unhideReviewFrom: (blockedId, provider, providerId) =>
    ipcRenderer.invoke('sync:unhideReviewFrom', blockedId, provider, providerId),

  /** Everything you have hidden, from anyone. Resolves to { ok, blocks }. */
  fetchReviewBlocks: () => ipcRenderer.invoke('sync:fetchReviewBlocks'),

  /* ---- awards ---------------------------------------------------------
   * Every one of these is an RPC into a SECURITY DEFINER function. None of
   * them can be talked into skipping a rule by a renderer that lies, which
   * is the whole reason the awards go through functions and not tables.
   * ------------------------------------------------------------------- */

  /** The season, its phase, and how this user stands against the entry rules. */
  awardSeason: (libraryKey) => ipcRenderer.invoke('awards:season', libraryKey),

  /** What this user is allowed to put forward in one category. */
  awardEligible: (seasonId, categoryKey) =>
    ipcRenderer.invoke('awards:eligible', seasonId, categoryKey),

  /** This user's own ballots. The only tally readable before the reveal. */
  awardMyBallots: (seasonId) => ipcRenderer.invoke('awards:myBallots', seasonId),

  /** Nominate or vote. Resolves to { ok } or { ok: false, error } with the server's reason. */
  awardCast: (payload) => ipcRenderer.invoke('awards:cast', payload),

  /** Take a pick back. Allowed right up to that round's deadline. */
  awardWithdraw: (payload) => ipcRenderer.invoke('awards:withdraw', payload),

  /** The nominees, once voting has opened. */
  awardShortlist: (seasonId) => ipcRenderer.invoke('awards:shortlist', seasonId),

  /** The winners, once the reveal instant has passed. Computes them if nobody has yet. */
  awardResults: (seasonId) => ipcRenderer.invoke('awards:results', seasonId),

  /** Who nominated and voted for what. Unsealed with the results. */
  awardBallotLog: (seasonId) => ipcRenderer.invoke('awards:ballotLog', seasonId),

  /** Every win ever, for stamping trophies onto boards. */
  awardTrophies: () => ipcRenderer.invoke('awards:trophies'),

  /** Every finished season, newest first - the Hall of Fame. */
  awardHistory: (libraryKey) => ipcRenderer.invoke('awards:history', libraryKey),

  /** The installed app's own version string, e.g. "1.4.0". Same in dev and packaged. */
  getAppVersion: () => ipcRenderer.invoke('app:version'),

  /**
   * Ask right now instead of waiting for the next automatic check. Resolves
   * once the check has started - the outcome (checking / downloading / not
   * available / ready / error) arrives separately over `onUpdateStatus`.
   * No-ops with an explanatory error in a dev build, which has no update feed.
   */
  checkForUpdates: () => ipcRenderer.invoke('update:check'),

  /**
   * Fires for every step of a manual check (checking, downloading, not
   * available, error) and for a background download finishing on its own
   * (ready) - that last one is the only kind the app surfaces unprompted.
   */
  onUpdateStatus: (callback) => {
    const handler = (_event, status) => callback(status);
    ipcRenderer.on('update:status', handler);
    return () => ipcRenderer.removeListener('update:status', handler);
  },

  /** Quit and install the update that's already been downloaded. */
  installUpdate: () => ipcRenderer.invoke('update:install'),
});
