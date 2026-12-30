'use strict';

/**
 * Publishes the installer that electron-builder just built to GitHub Releases.
 *
 * electron-builder's own `--publish always` runs its publisher twice at once.
 * Both see "release doesn't exist", both create it, and GitHub refuses the
 * second - which aborted 1.7.0 with a public release holding only the .exe.
 * Without latest.yml, every installed copy's update check got a 404.
 *
 * So electron-builder only builds, and this does the upload: everything goes
 * onto a draft, which nobody can see, and the draft is made public only once
 * GitHub holds every file with the right contents. If it stops halfway, nobody
 * is affected, and running `npm run release` again picks the draft back up.
 *
 *   node scripts/publish-release.js --check   is the token usable? (run first)
 *   node scripts/publish-release.js           upload and publish
 */

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const hash = (data, algorithm, encoding) => createHash(algorithm).update(data).digest(encoding);

/** The three files an update needs, read from disk and checked against each other. */
function readFiles(dir, version) {
  const exe = `Game-Ranker-Setup-${version}.exe`;
  const files = [exe, `${exe}.blockmap`, 'latest.yml'].map((name) => {
    const file = path.join(dir, name);
    if (!fs.existsSync(file)) throw new Error(`${name} is missing from ${dir} - the build did not finish.`);
    const data = fs.readFileSync(file);
    return { name, data, digest: `sha256:${hash(data, 'sha256', 'hex')}` };
  });

  // A latest.yml left over from another build would send people to a file that
  // does not exist, or one the updater rejects.
  const lines = files[2].data.toString('utf8').split(/\r?\n/);
  if (!lines.includes(`version: ${version}`) || !lines.includes(`sha512: ${hash(files[0].data, 'sha512', 'base64')}`)) {
    throw new Error(`latest.yml does not describe ${exe} - it is from a different build.`);
  }
  return files;
}

function createClient({ token, repo, api = 'https://api.github.com' }) {
  if (!token) throw new Error('GH_TOKEN is not set - see "One-time setup" in RELEASING.md.');

  async function call(method, url, { json, data } = {}) {
    const response = await fetch(url.startsWith('http') ? url : `${api}/repos/${repo}${url}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/vnd.github+json',
        'user-agent': 'game-ranker-release',
        ...(data ? { 'content-type': 'application/octet-stream' } : {}),
      },
      body: data ?? (json ? JSON.stringify(json) : undefined),
    });
    const text = await response.text();
    if (response.status === 401) {
      throw new Error('GitHub rejected GH_TOKEN. Replace it (see RELEASING.md), then open a new terminal.');
    }
    if (!response.ok) throw new Error(`GitHub answered ${response.status} to ${method} ${url}: ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : null;
  }
  return call;
}

async function checkAccess(call) {
  const repo = await call('GET', '');
  if (!repo.permissions?.push) throw new Error('GH_TOKEN cannot publish to this repository - it needs the "repo" scope.');
}

const isUploaded = (asset, file) =>
  asset.name === file.name && asset.state === 'uploaded' && asset.digest === file.digest;

async function publish({ call, version, readRelease, log = console.log }) {
  const tag = `v${version}`;
  // By list, not /releases/tags/<tag>: that endpoint cannot see drafts.
  const found = (await call('GET', '/releases?per_page=100')).filter((release) => release.tag_name === tag);
  if (found.length > 1) {
    throw new Error(`GitHub has ${found.length} releases for ${tag}. Delete the extra one on the releases page, then try again.`);
  }

  // Never touch a release people may already be downloading.
  if (found[0] && !found[0].draft) {
    const names = found[0].assets.filter((asset) => asset.state === 'uploaded').map((asset) => asset.name);
    const exe = `Game-Ranker-Setup-${version}.exe`;
    const missing = [exe, `${exe}.blockmap`, 'latest.yml'].filter((name) => !names.includes(name));
    if (missing.length > 0) {
      throw new Error(`${tag} is already public but has no ${missing.join(' or ')}. Installed apps may not be able to update.`);
    }
    log(`[publish-release] ${tag} is already public and complete - nothing to do.`);
    return 'already-public';
  }

  const files = readRelease();
  const draft = found[0]
    ?? await call('POST', '/releases', { json: { tag_name: tag, name: version, draft: true } });
  const uploadUrl = draft.upload_url.replace(/\{.*$/, '');

  for (const file of files) {
    const existing = draft.assets.find((asset) => asset.name === file.name);
    if (existing && isUploaded(existing, file)) {
      log(`[publish-release] ${file.name} is already uploaded.`);
      continue;
    }
    if (existing) await call('DELETE', `/releases/assets/${existing.id}`);
    log(`[publish-release] uploading ${file.name}...`);
    await call('POST', `${uploadUrl}?name=${encodeURIComponent(file.name)}`, { data: file.data });
  }

  const { assets } = await call('GET', `/releases/${draft.id}`);
  const bad = files.filter((file) => !assets.some((asset) => isUploaded(asset, file)));
  if (bad.length > 0) {
    throw new Error(`${bad.map((file) => file.name).join(', ')} did not upload correctly. ${tag} is still a hidden draft; run this again.`);
  }

  await call('PATCH', `/releases/${draft.id}`, { json: { draft: false, make_latest: 'true' } });
  log(`[publish-release] ${tag} is public. Installed apps will pick it up within four hours.`);
  return 'published';
}

async function main() {
  const { version, build } = require('../package.json');
  const { owner, repo } = build.publish[0];
  const call = createClient({ token: process.env.GH_TOKEN, repo: `${owner}/${repo}` });

  await checkAccess(call);
  if (process.argv.includes('--check')) return;
  const dir = path.join(__dirname, '..', build.directories.output);
  await publish({ call, version, readRelease: () => readFiles(dir, version) });
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`\n[publish-release] ${err.message}\n`);
    process.exitCode = 1;
  });
}

module.exports = { createClient, checkAccess, publish, readFiles };
