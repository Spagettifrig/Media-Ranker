'use strict';

/**
 * Creates and pushes the git tag for the version in package.json, so that
 * scripts/publish-release.js has a tag to publish onto.
 *
 * GitHub would otherwise create the tag itself when the release goes public,
 * at whatever the default branch points to - not the code that was built.
 *
 * Idempotent: re-running for a version that is already tagged and pushed is a
 * no-op, so a failed release can simply be retried.
 */

const { execFileSync } = require('node:child_process');
const { version } = require('../package.json');

const tag = `v${version}`;

/** git, captured. Throws on non-zero exit, which is what we want everywhere below. */
function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8' }).trim();
}

/** Same, but a non-zero exit is an answer rather than a failure. */
function gitOk(...args) {
  try {
    git(...args);
    return true;
  } catch {
    return false;
  }
}

function fail(message) {
  console.error(`\n[tag-release] ${message}\n`);
  process.exit(1);
}

// A tag is a promise about what the code was at that moment; tagging a dirty
// tree makes it a lie, and the built installer would not match the tag.
if (git('status', '--porcelain')) {
  fail(
    `Working tree has uncommitted changes. Commit or stash them before releasing ${tag}.\n` +
      `Release builds must come from committed code - see RELEASING.md.`,
  );
}

const head = git('rev-parse', 'HEAD');

if (gitOk('rev-parse', '--verify', `refs/tags/${tag}`)) {
  // Already tagged locally. Fine if it points at HEAD - otherwise the version
  // in package.json was almost certainly not bumped for this release.
  const tagged = git('rev-list', '-n', '1', tag);
  if (tagged !== head) {
    fail(
      `Tag ${tag} already exists but points at ${tagged.slice(0, 7)}, not HEAD (${head.slice(0, 7)}).\n` +
        `Bump "version" in package.json - you are re-releasing a version that is already out.`,
    );
  }
  console.log(`[tag-release] ${tag} already exists at HEAD.`);
} else {
  git('tag', '-a', tag, '-m', `Release ${tag}`);
  console.log(`[tag-release] created ${tag} at ${head.slice(0, 7)}`);
}

// Push is not optional: the release is attached to GitHub's copy of the tag, so a tag that
// exists only on this machine helps nobody.
git('push', 'origin', tag);
console.log(`[tag-release] pushed ${tag} to origin.`);
