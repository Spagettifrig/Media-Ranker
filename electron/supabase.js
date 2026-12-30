'use strict';

const { createClient } = require('@supabase/supabase-js');
const { SUPABASE_URL, SUPABASE_ANON_KEY } = require('./supabase-config.js');
// Swapped for a localStorage-backed one in the web build (see vite.web.config.mjs).
const { storage, pendingWrites } = require('./auth-storage.js');

/* ------------------------------------------------------------------ *
 * Client
 * ------------------------------------------------------------------ */
let client = null;

function getClient() {
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storage,
      },
    });
  }
  return client;
}

/** Strip a session down to what the renderer is allowed to see - never the tokens. */
function toPublicUser(session) {
  const user = session?.user;
  return user ? { id: user.id, email: user.email } : null;
}

/* ------------------------------------------------------------------ *
 * Profiles.
 *
 * A public.profiles row is what makes a user visible to anyone else at
 * all - the reviews RLS policy's "inherit" case joins against it. Nothing
 * creates one automatically on sign-up, so this does it explicitly.
 * `display_name` is derived from the email, never the email itself: other
 * users should never see a reviewer's raw address.
 * ------------------------------------------------------------------ */
function usernameFromEmail(email) {
  const local = String(email || '').split('@')[0].toLowerCase();
  const cleaned = local.replace(/[^a-z0-9_]/g, '_').replace(/^_+/, '');
  return (cleaned || 'player').slice(0, 24);
}

function randomSuffix() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

/** Postgres' unique_violation code - what a username collision looks like. */
const UNIQUE_VIOLATION = '23505';

/** Idempotent: safe to call on every sign-in, not just the first one. */
async function ensureProfile(user) {
  if (!user) return { ok: false, error: 'Not signed in.' };
  try {
    const client = getClient();
    const { data: existing, error: selectError } = await client
      .from('profiles')
      .select('id')
      .eq('id', user.id)
      .maybeSingle();
    if (selectError) return { ok: false, error: selectError.message };
    if (existing) return { ok: true };

    const base = usernameFromEmail(user.email);
    for (let attempt = 0; attempt < 6; attempt++) {
      const candidate = attempt === 0 ? base : `${base}${randomSuffix()}`;
      const { error } = await client.from('profiles').insert({
        id: user.id,
        username: candidate,
        display_name: candidate,
        default_visibility: 'private',
      });
      if (!error) return { ok: true };
      if (error.code !== UNIQUE_VIOLATION) return { ok: false, error: error.message };
    }
    return { ok: false, error: 'Could not generate a unique username.' };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

async function getProfile() {
  try {
    const session = await getSession();
    const userId = session?.user?.id;
    if (!userId) return { ok: false, error: 'Not signed in.' };
    const { data, error } = await getClient()
      .from('profiles')
      .select('username, display_name, default_visibility')
      .eq('id', userId)
      .maybeSingle();
    if (error) return { ok: false, error: error.message };
    if (!data) return { ok: false, error: 'Profile not ready yet.' };
    const supporters = await supporterIds([userId]);
    return {
      ok: true,
      profile: {
        username: data.username,
        displayName: data.display_name,
        defaultVisibility: data.default_visibility,
        isSupporter: supporters.has(userId),
      },
    };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

async function updateProfile({ defaultVisibility }) {
  try {
    const session = await getSession();
    const userId = session?.user?.id;
    if (!userId) return { ok: false, error: 'Not signed in.' };
    const { error } = await getClient()
      .from('profiles')
      .update({ default_visibility: defaultVisibility, updated_at: new Date().toISOString() })
      .eq('id', userId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

/**
 * The same shape social.sql's `profiles_username_format` check enforces.
 * Validated here too so a typo comes back as a sentence rather than as a
 * constraint-violation string from Postgres.
 */
const USERNAME_PATTERN = /^[a-z0-9_]{3,24}$/;

function usernameProblem(username) {
  if (username.length < 3) return 'Usernames need at least 3 characters.';
  if (username.length > 24) return 'Usernames can be at most 24 characters.';
  return 'Usernames can only use lowercase letters, numbers and underscores.';
}

/**
 * Change your own username. Lowercased on the way in rather than rejected,
 * because "Alex" and "alex" are the same name to everyone except a database
 * - and the unique index is on lower(username) for the same reason.
 */
async function updateUsername(username) {
  try {
    const session = await getSession();
    const userId = session?.user?.id;
    if (!userId) return { ok: false, error: 'Not signed in.' };

    const cleaned = String(username ?? '').trim().toLowerCase();
    if (!USERNAME_PATTERN.test(cleaned)) return { ok: false, error: usernameProblem(cleaned) };

    const { error } = await getClient()
      .from('profiles')
      .update({ username: cleaned, updated_at: new Date().toISOString() })
      .eq('id', userId);
    if (error) {
      if (error.code === UNIQUE_VIOLATION) return { ok: false, error: 'That username is taken.' };
      return { ok: false, error: error.message };
    }
    return { ok: true, username: cleaned };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

/* ------------------------------------------------------------------ *
 * Supporters.
 *
 * Whether someone has bought the developer a coffee. It is drawn as a gold
 * ring and buys nothing else - see supabase/supporters.sql, which is also
 * where the reason it cannot be a column on `profiles` is written down.
 *
 * Read as a second query rather than joined into the calls below, because
 * most of those are SECURITY DEFINER RPCs whose return type would have to be
 * dropped and recreated to gain a column - a migration with real downtime on
 * a live database, in exchange for saving a round trip on decoration.
 * ------------------------------------------------------------------ */

/** Matches the array cap inside supporter_ids(); past it the server returns nothing. */
const SUPPORTER_LOOKUP_LIMIT = 200;

/**
 * Which of these user ids are supporters, as a Set. Never throws and never
 * reports failure upwards: the badge is decoration and the reviews it sits
 * next to are not, so a database that has not had supporters.sql run against
 * it yet renders a profile with no ring rather than an error.
 */
async function supporterIds(ids) {
  try {
    const unique = [...new Set((ids ?? []).filter(Boolean))].slice(0, SUPPORTER_LOOKUP_LIMIT);
    if (unique.length === 0) return new Set();
    const { data, error } = await getClient().rpc('supporter_ids', { p_ids: unique });
    if (error) {
      console.warn('[supporters]', error.message);
      return new Set();
    }
    return new Set((data ?? []).map((row) => row.id));
  } catch (err) {
    console.warn('[supporters]', err.message);
    return new Set();
  }
}

/* ------------------------------------------------------------------ *
 * Friends.
 *
 * Every one of these is a SECURITY DEFINER function in social.sql rather
 * than a table query, because each of them has to cross the profiles
 * visibility boundary by definition - you cannot search for someone you
 * have never met, or see who asked to be your friend, using only the rows
 * you were already allowed to read. The functions return nothing but
 * (id, username, display_name), so that boundary is crossed by exactly the
 * width of a profile card and no further.
 * ------------------------------------------------------------------ */

/** A search hit or list entry, in the shape the renderer speaks. */
function toPerson(row) {
  return {
    id: row.id,
    username: row.username ?? '',
    displayName: row.display_name || row.username || 'Anonymous',
  };
}

/**
 * `.map(toPerson)` with the supporter ring folded in. Curried rather than a
 * second argument to toPerson, because `.map` passes an index as the second
 * argument and would otherwise hand it a number where a Set belongs.
 */
function toPersonWith(supporters) {
  return (row) => ({ ...toPerson(row), isSupporter: supporters.has(row.id) });
}

async function searchProfiles(query) {
  try {
    const session = await getSession();
    if (!session?.user?.id) return { ok: false, error: 'Not signed in.' };

    const trimmed = String(query ?? '').trim();
    // Matches the function's own guard - no point spending a round trip on
    // a query the server will refuse to run.
    if (trimmed.length < 2) return { ok: true, results: [] };

    const { data, error } = await getClient().rpc('search_profiles', { p_query: trimmed });
    if (error) return { ok: false, error: error.message };

    const rows = data ?? [];
    const supporters = await supporterIds(rows.map((row) => row.id));
    const person = toPersonWith(supporters);
    return {
      ok: true,
      results: rows.map((row) => ({ ...person(row), friendStatus: row.friend_status })),
    };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

async function sendFriendRequest(targetId) {
  try {
    const session = await getSession();
    if (!session?.user?.id) return { ok: false, error: 'Not signed in.' };
    const { data, error } = await getClient().rpc('send_friend_request', { p_target: targetId });
    if (error) return { ok: false, error: error.message };
    return { ok: true, status: data };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

async function respondFriendRequest(requesterId, accept) {
  try {
    const session = await getSession();
    if (!session?.user?.id) return { ok: false, error: 'Not signed in.' };
    const { data, error } = await getClient().rpc('respond_friend_request', {
      p_requester: requesterId,
      p_accept: Boolean(accept),
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true, status: data };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

/**
 * Unfriend, decline, or cancel a request you sent - all the same act, and
 * all covered by the "leave a friendship" delete policy, so this one is a
 * plain table write rather than an RPC. The pair is stored in one row under
 * whichever ordering it was created with, so both orderings are deleted.
 */
async function removeFriend(otherId) {
  try {
    const session = await getSession();
    const userId = session?.user?.id;
    if (!userId) return { ok: false, error: 'Not signed in.' };

    const { error } = await getClient()
      .from('friendships')
      .delete()
      .or(
        `and(requester_id.eq.${userId},addressee_id.eq.${otherId}),` +
          `and(requester_id.eq.${otherId},addressee_id.eq.${userId})`,
      );
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

/** Accepted friends and both directions of pending request, in one call. */
async function fetchFriends() {
  try {
    const session = await getSession();
    if (!session?.user?.id) return { ok: false, error: 'Not signed in.' };

    const [friendsResult, requestsResult] = await Promise.all([
      getClient().rpc('list_friends'),
      getClient().rpc('list_friend_requests'),
    ]);
    if (friendsResult.error) return { ok: false, error: friendsResult.error.message };
    if (requestsResult.error) return { ok: false, error: requestsResult.error.message };

    const requests = requestsResult.data ?? [];
    const friends = friendsResult.data ?? [];
    // One lookup for all three lists - they are drawn on the same screen and
    // a person can legitimately appear in only one of them.
    const supporters = await supporterIds([...friends, ...requests].map((row) => row.id));
    const person = toPersonWith(supporters);
    return {
      ok: true,
      friends: friends.map(person),
      incoming: requests.filter((row) => row.direction === 'incoming').map(person),
      outgoing: requests.filter((row) => row.direction === 'outgoing').map(person),
    };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

/* ------------------------------------------------------------------ *
 * Auth. Every call follows the same convention as catalog.js: never throw
 * at the caller, report failure as { ok: false, error } instead.
 * ------------------------------------------------------------------ */
async function signUp({ email, password }) {
  try {
    const { data, error } = await getClient().auth.signUp({ email, password });
    if (error) return { ok: false, error: error.message };
    const user = toPublicUser(data.session);
    if (user) await ensureProfile(user);
    return { ok: true, user };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

async function signIn({ email, password }) {
  try {
    const { data, error } = await getClient().auth.signInWithPassword({ email, password });
    if (error) return { ok: false, error: error.message };
    const user = toPublicUser(data.session);
    if (user) await ensureProfile(user);
    return { ok: true, user };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

async function signOut() {
  try {
    const { error } = await getClient().auth.signOut();
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

/**
 * Emails a link that opens the website on its "new password" form. The website
 * passes its own address; the desktop app has none to give, and the link then
 * goes to the project's Site URL.
 */
async function requestPasswordReset(email, redirectTo) {
  try {
    const { error } = await getClient().auth.resetPasswordForEmail(email, redirectTo ? { redirectTo } : undefined);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

/** The other half: `tokens` came in with that link, and leave the user signed in. */
async function setNewPassword(tokens, password) {
  try {
    const { auth } = getClient();
    const opened = await auth.setSession(tokens);
    if (opened.error) return { ok: false, error: 'This link has expired. Ask for a new one.' };
    const { error } = await auth.updateUser({ password });
    if (error) return { ok: false, error: error.message };
    return { ok: true, user: toPublicUser(opened.data.session) };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

async function getSession() {
  try {
    const { data } = await getClient().auth.getSession();
    return data?.session ?? null;
  } catch {
    return null;
  }
}

/** Pushes every auth change (sign in, sign out, token refresh) to `callback(event, session)`. Returns an unsubscribe function. */
function onAuthStateChange(callback) {
  const { data } = getClient().auth.onAuthStateChange(callback);
  return () => data?.subscription?.unsubscribe();
}

/* ------------------------------------------------------------------ *
 * Reviews: one-directional push sync (local -> cloud) plus the two read
 * queries the social feed needs. Nothing here pulls another device's data
 * back into this app - only items with a catalog identity ever go up, and
 * only what RLS already allows ever comes back down.
 * ------------------------------------------------------------------ */
/** One local item as a `reviews` row. Shared so a single push and a bulk one can never drift. */
function reviewRow(libraryKey, item, userId) {
  return {
    id: item.id,
    user_id: userId,
    library_key: libraryKey,
    provider: item.provider,
    provider_id: String(item.providerId),
    title: item.title,
    overall_score: item.overallScore,
    category_scores: item.categoryScores ?? {},
    // Needed so an N/A category cannot drag a Critics' Choice average
    // around - a score of 50 that the user explicitly disowned is not
    // an opinion about the game.
    disabled_categories: item.disabledCategories ?? [],
    notes: item.descriptions ?? {},
    genres: item.genres ?? [],
    modes: item.modes ?? [],
    hours_played: item.hoursPlayed,
    // Both of these are what awards eligibility is decided on, so they
    // have to be the same on every device and on the server. `''` is
    // the app's "no date", which Postgres wants as NULL.
    first_played: item.firstPlayed || null,
    release_year: item.releaseYear ?? null,
    cover_image_url: item.coverImageUrl ?? null,
    visibility: item.visibility ?? 'inherit',
    deleted_at: null,
    updated_at: item.updatedAt ?? new Date().toISOString(),
  };
}

/* ------------------------------------------------------------------ *
 * Hiding a title from one person
 *
 * All three go through SECURITY DEFINER functions in supabase/blocks.sql.
 * The rules that matter - you may only hide from a friend, you may never
 * see a block aimed at you - are enforced there, because the renderer is
 * not a place a rule can be enforced.
 * ------------------------------------------------------------------ */
async function hideReviewFrom(blockedId, provider, providerId) {
  try {
    const session = await getSession();
    if (!session?.user?.id) return { ok: false, error: 'Not signed in.' };
    const { error } = await getClient().rpc('hide_review_from', {
      p_blocked: blockedId,
      p_provider: provider,
      p_provider_id: String(providerId),
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

async function unhideReviewFrom(blockedId, provider, providerId) {
  try {
    const session = await getSession();
    if (!session?.user?.id) return { ok: false, error: 'Not signed in.' };
    const { error } = await getClient().rpc('unhide_review_from', {
      p_blocked: blockedId,
      p_provider: provider,
      p_provider_id: String(providerId),
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

/** Every block this user owns. One call feeds both the item control and Settings. */
async function fetchReviewBlocks() {
  try {
    const session = await getSession();
    if (!session?.user?.id) return { ok: false, error: 'Not signed in.' };
    const { data, error } = await getClient().rpc('list_review_blocks');
    if (error) return { ok: false, error: error.message };
    return {
      ok: true,
      blocks: (data ?? []).map((row) => ({
        blockedId: row.blocked_id,
        username: row.username,
        displayName: row.display_name,
        provider: row.provider,
        providerId: row.provider_id,
        // Null when the item has since been deleted locally - the block
        // outlives the row, so the UI needs something to show either way.
        title: row.title ?? 'Removed from your library',
        libraryKey: row.library_key,
      })),
    };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

async function pushReview(libraryKey, item) {
  if (item?.unrated) return { ok: true, skipped: true };
  if (!item?.provider || !item?.providerId) return { ok: false, error: 'No catalog identity.' };
  try {
    const session = await getSession();
    const userId = session?.user?.id;
    if (!userId) return { ok: false, error: 'Not signed in.' };

    const { error } = await getClient()
      .from('reviews')
      .upsert(reviewRow(libraryKey, item, userId), { onConflict: 'id' });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

/** How many rows go up per request. Big enough to be one round trip for most boards. */
const PUSH_CHUNK = 100;

/**
 * Push a whole library at once.
 *
 * Used for the one-time backfill after the awards upgrade: `first_played`
 * never used to leave the device, so every row already in the cloud has it
 * null - and six of the nine game categories are decided on it. Pushing one
 * item at a time would mean hundreds of parallel requests, so this is a
 * handful of bulk upserts instead.
 */
async function pushReviews(libraryKey, items) {
  try {
    const session = await getSession();
    const userId = session?.user?.id;
    if (!userId) return { ok: false, error: 'Not signed in.' };

    const rows = (items ?? [])
      .filter((item) => !item?.unrated && item?.provider && item?.providerId)
      .map((item) => reviewRow(libraryKey, item, userId));
    if (rows.length === 0) return { ok: true, pushed: 0 };

    for (let i = 0; i < rows.length; i += PUSH_CHUNK) {
      const { error } = await getClient()
        .from('reviews')
        .upsert(rows.slice(i, i + PUSH_CHUNK), { onConflict: 'id' });
      if (error) return { ok: false, error: error.message };
    }
    return { ok: true, pushed: rows.length };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

/* ------------------------------------------------------------------ *
 * Unrated and "play next" titles: private, in their own table. See
 * supabase/unrated.sql for why they are not reviews without a score.
 * ------------------------------------------------------------------ */
async function asUser(task) {
  try {
    const session = await getSession();
    const userId = session?.user?.id;
    if (!userId) return { ok: false, error: 'Not signed in.' };
    return { ok: true, ...(await task(userId)) };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

/** Supabase answers with at most 1000 rows at a time, and a Steam library can be bigger. */
const PULL_PAGE = 1000;

/** Every row including removed ones, which carry the removal to other devices. */
async function fetchUnrated() {
  return asUser(async (userId) => {
    const rows = [];
    for (;;) {
      const { data, error } = await getClient()
        .from('unrated_items')
        .select('id, library_key, item, deleted_at')
        .eq('user_id', userId)
        .order('id')
        .range(rows.length, rows.length + PULL_PAGE - 1);
      if (error) throw new Error(error.message);
      rows.push(...data.map((row) => ({ id: row.id, libraryKey: row.library_key, item: row.item ?? {}, deletedAt: row.deleted_at })));
      if (data.length < PULL_PAGE) return { rows };
    }
  });
}

async function pushUnrated(entries) {
  return asUser(async (userId) => {
    const rows = (entries ?? []).map(({ libraryKey, item }) => {
      const { mainImage, galleryImages, rank, overallScore, unrated, ...rest } = item;
      return {
        user_id: userId, id: item.id, library_key: libraryKey, item: rest,
        updated_at: item.updatedAt ?? new Date().toISOString(), deleted_at: null,
      };
    });
    for (let i = 0; i < rows.length; i += PUSH_CHUNK) {
      const { error } = await getClient().from('unrated_items').upsert(rows.slice(i, i + PUSH_CHUNK), { onConflict: 'user_id,id' });
      if (error) throw new Error(error.message);
    }
    return {};
  });
}

async function removeUnrated(ids) {
  return asUser(async (userId) => {
    const now = new Date().toISOString();
    for (let i = 0; i < (ids ?? []).length; i += PUSH_CHUNK) {
      const { error } = await getClient().from('unrated_items')
        .update({ item: {}, deleted_at: now, updated_at: now })
        .eq('user_id', userId).in('id', ids.slice(i, i + PUSH_CHUNK));
      if (error) throw new Error(error.message);
    }
    return {};
  });
}

/** Soft delete - matches the `deleted_at is null` clause every read query relies on. */
async function deleteReview(id) {
  try {
    const session = await getSession();
    const userId = session?.user?.id;
    if (!userId) return { ok: false, error: 'Not signed in.' };
    const { error } = await getClient()
      .from('reviews')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', userId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

/**
 * Other users' reviews of one specific game. `reviews.user_id` and
 * `profiles.id` both reference `auth.users(id)` independently - there's no
 * FK between them, so PostgREST can't embed the join. Two queries, merged
 * here instead.
 */
async function fetchPublicReviews(provider, providerId) {
  try {
    const session = await getSession();
    const userId = session?.user?.id ?? null;

    let query = getClient()
      .from('reviews')
      .select(
        'id, user_id, library_key, overall_score, category_scores, disabled_categories, notes, updated_at',
      )
      .eq('provider', provider)
      .eq('provider_id', String(providerId))
      .is('deleted_at', null)
      .order('updated_at', { ascending: false });
    if (userId) query = query.neq('user_id', userId);

    const { data: reviews, error } = await query;
    if (error) return { ok: false, error: error.message };
    if (!reviews || reviews.length === 0) return { ok: true, reviews: [] };

    const userIds = [...new Set(reviews.map((r) => r.user_id))];
    const { data: profiles, error: profilesError } = await getClient()
      .from('profiles')
      .select('id, display_name, username')
      .in('id', userIds);
    if (profilesError) return { ok: false, error: profilesError.message };

    const byId = new Map((profiles ?? []).map((p) => [p.id, p]));
    const supporters = await supporterIds(userIds);
    return {
      ok: true,
      reviews: reviews.map((r) => ({
        id: r.id,
        userId: r.user_id,
        displayName: byId.get(r.user_id)?.display_name ?? byId.get(r.user_id)?.username ?? 'Anonymous',
        isSupporter: supporters.has(r.user_id),
        libraryKey: r.library_key,
        overallScore: r.overall_score,
        overallNote: r.notes?.overall ?? '',
        categoryScores: r.category_scores ?? {},
        disabledCategories: r.disabled_categories ?? [],
        notes: r.notes ?? {},
      })),
    };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

/**
 * The signed-in user's own reviews, for rebuilding a library on a new machine.
 *
 * The `user_id` filter is not optional: the SELECT policy also exposes other
 * people's public rows, so without it a pull would drag half the community
 * into your own board.
 */
async function fetchMyReviews() {
  try {
    const session = await getSession();
    const userId = session?.user?.id;
    if (!userId) return { ok: false, error: 'Not signed in.' };

    const { data, error } = await getClient()
      .from('reviews')
      .select(
        'id, library_key, provider, provider_id, title, overall_score, category_scores, disabled_categories, notes, genres, modes, hours_played, first_played, release_year, cover_image_url, visibility, updated_at, created_at',
      )
      .eq('user_id', userId)
      .is('deleted_at', null);
    if (error) return { ok: false, error: error.message };

    return {
      ok: true,
      reviews: (data ?? []).map((row) => ({
        id: row.id,
        libraryKey: row.library_key,
        provider: row.provider,
        providerId: row.provider_id,
        title: row.title,
        overallScore: row.overall_score,
        categoryScores: row.category_scores ?? {},
        disabledCategories: row.disabled_categories ?? [],
        descriptions: row.notes ?? {},
        genres: row.genres ?? [],
        modes: row.modes ?? [],
        hoursPlayed: row.hours_played,
        firstPlayed: row.first_played ?? '',
        releaseYear: row.release_year,
        coverImageUrl: row.cover_image_url,
        visibility: row.visibility,
        updatedAt: row.updated_at,
        addedAt: row.created_at,
      })),
    };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

/** Every review by one user that RLS lets the current viewer see - including a private profile's one public exception. */
async function fetchProfileReviews(userId) {
  try {
    const { data: profile, error: profileError } = await getClient()
      .from('profiles')
      .select('id, display_name, username')
      .eq('id', userId)
      .maybeSingle();
    if (profileError) return { ok: false, error: profileError.message };

    const { data: reviews, error } = await getClient()
      .from('reviews')
      .select(
        'id, library_key, title, overall_score, category_scores, disabled_categories, notes, cover_image_url, updated_at',
      )
      .eq('user_id', userId)
      .is('deleted_at', null)
      .order('updated_at', { ascending: false });
    if (error) return { ok: false, error: error.message };

    const supporters = await supporterIds([userId]);
    return {
      ok: true,
      displayName: profile?.display_name ?? profile?.username ?? 'Anonymous',
      username: profile?.username ?? '',
      isSupporter: supporters.has(userId),
      reviews: (reviews ?? []).map((r) => ({
        id: r.id,
        libraryKey: r.library_key,
        title: r.title,
        overallScore: r.overall_score,
        overallNote: r.notes?.overall ?? '',
        // The per-category half of the review - what they thought of the
        // story, the gameplay, and so on. Same shape the local item uses,
        // so the breakdown renders from one component either way.
        categoryScores: r.category_scores ?? {},
        disabledCategories: r.disabled_categories ?? [],
        notes: r.notes ?? {},
        // The viewer has no local copy of someone else's cover, so this
        // stays the provider's own URL and is proxied for display (see
        // catalogImageUrl in preload.js).
        coverImageUrl: r.cover_image_url ?? null,
      })),
    };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

module.exports = {
  // Exported for awards.js, which needs the same authenticated client - a
  // second createClient() would mean a second session and a second token
  // refresh racing this one over the same auth.json.
  getClient,
  signUp,
  signIn,
  signOut,
  requestPasswordReset,
  setNewPassword,
  getSession,
  onAuthStateChange,
  toPublicUser,
  pendingWrites,
  ensureProfile,
  getProfile,
  updateProfile,
  updateUsername,
  searchProfiles,
  sendFriendRequest,
  respondFriendRequest,
  removeFriend,
  fetchFriends,
  hideReviewFrom,
  unhideReviewFrom,
  fetchReviewBlocks,
  pushReview,
  pushReviews,
  deleteReview,
  fetchMyReviews,
  fetchUnrated,
  pushUnrated,
  removeUnrated,
  fetchPublicReviews,
  fetchProfileReviews,
};
