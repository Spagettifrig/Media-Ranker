'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { createClient, checkAccess, publish, readFiles } = require('../scripts/publish-release.js');

const VERSION = '9.9.9';
const EXE = `Game-Ranker-Setup-${VERSION}.exe`;
const NAMES = [EXE, `${EXE}.blockmap`, 'latest.yml'];
const sha = (data, algorithm, encoding) => createHash(algorithm).update(data).digest(encoding);

function buildFolder(t, { ymlVersion = VERSION } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'publish-release-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const exe = Buffer.from('installer');
  fs.writeFileSync(path.join(dir, EXE), exe);
  fs.writeFileSync(path.join(dir, `${EXE}.blockmap`), 'blocks');
  fs.writeFileSync(path.join(dir, 'latest.yml'), `version: ${ymlVersion}\npath: ${EXE}\nsha512: ${sha(exe, 'sha512', 'base64')}\n`);
  return dir;
}

/** Just enough of GitHub: one repo, its releases, and an optional failing upload. */
async function fakeGitHub(t, { releases = [], failUpload = null, push = true } = {}) {
  const state = { releases, failUpload, writes: [], assetsWhenPublic: null };
  let nextId = 100;
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    const url = new URL(req.url, 'http://x');
    const send = (status, value) => res.writeHead(status).end(value === undefined ? '' : JSON.stringify(value));
    if (req.headers.authorization !== 'Bearer good') return send(401, { message: 'Bad credentials' });
    if (req.method !== 'GET') state.writes.push(`${req.method} ${url.pathname}`);

    const id = Number(url.pathname.split('/').pop());
    if (url.pathname === '/repos/o/r') return send(200, { permissions: { push } });
    if (url.pathname === '/repos/o/r/releases' && req.method === 'GET') return send(200, state.releases);
    if (url.pathname === '/repos/o/r/releases') {
      const release = { id: nextId++, assets: [], ...JSON.parse(body) };
      release.upload_url = `http://127.0.0.1:${server.address().port}/upload/${release.id}{?name,label}`;
      state.releases.push(release);
      return send(201, release);
    }
    const release = state.releases.find((r) => r.id === id);
    if (url.pathname.startsWith('/upload/')) {
      const name = url.searchParams.get('name');
      if (name === state.failUpload) return send(502, { message: 'try later' });
      if (release.assets.some((a) => a.name === name)) return send(422, { message: 'already_exists' });
      release.assets.push({ id: nextId++, name, state: 'uploaded', digest: `sha256:${sha(body, 'sha256', 'hex')}` });
      return send(201, {});
    }
    if (url.pathname.includes('/assets/')) {
      for (const r of state.releases) r.assets = r.assets.filter((a) => a.id !== id);
      return send(204);
    }
    if (req.method === 'PATCH') {
      Object.assign(release, JSON.parse(body));
      state.assetsWhenPublic = release.assets.map((a) => a.name);
    }
    return send(200, release);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  state.client = (token = 'good') =>
    createClient({ token, repo: 'o/r', api: `http://127.0.0.1:${server.address().port}` });
  return state;
}

const run = (github, dir) =>
  publish({ call: github.client(), version: VERSION, readRelease: () => readFiles(dir, VERSION), log: () => {} });

test('a release becomes public only once all three files are up', async (t) => {
  const github = await fakeGitHub(t);
  assert.equal(await run(github, buildFolder(t)), 'published');
  assert.equal(github.releases.length, 1);
  assert.equal(github.releases[0].draft, false);
  assert.deepEqual(github.assetsWhenPublic, NAMES);
});

test('a failed upload stays hidden, and running again finishes the same draft', async (t) => {
  const github = await fakeGitHub(t, { failUpload: 'latest.yml' });
  const dir = buildFolder(t);
  await assert.rejects(run(github, dir), /502/);
  assert.equal(github.releases[0].draft, true);

  github.failUpload = null;
  github.writes.length = 0;
  assert.equal(await run(github, dir), 'published');
  assert.equal(github.releases.length, 1);
  assert.equal(github.writes.filter((write) => write.includes('/upload/')).length, 1);
});

test('a rebuilt installer replaces the one on the draft', async (t) => {
  const github = await fakeGitHub(t, { failUpload: 'latest.yml' });
  await assert.rejects(run(github, buildFolder(t)));
  github.releases[0].assets[0].digest = 'sha256:older-build';
  github.failUpload = null;
  await run(github, buildFolder(t));
  assert.deepEqual([...github.assetsWhenPublic].sort(), [...NAMES].sort());
  assert.notEqual(github.releases[0].assets.find((a) => a.name === EXE).digest, 'sha256:older-build');
});

test('a public release is never changed', async (t) => {
  const assets = NAMES.map((name, id) => ({ id, name, state: 'uploaded', digest: 'sha256:x' }));
  const github = await fakeGitHub(t, { releases: [{ id: 1, tag_name: `v${VERSION}`, draft: false, assets }] });
  assert.equal(await run(github, buildFolder(t)), 'already-public');
  github.releases[0].assets.pop();
  await assert.rejects(run(github, buildFolder(t)), /has no latest\.yml/);
  assert.deepEqual(github.writes, []);
});

test('two releases for one version are reported, not guessed between', async (t) => {
  const twin = (id) => ({ id, tag_name: `v${VERSION}`, draft: true, assets: [] });
  const github = await fakeGitHub(t, { releases: [twin(1), twin(2)] });
  await assert.rejects(run(github, buildFolder(t)), /2 releases/);
  assert.deepEqual(github.writes, []);
});

test('an update file from another build is refused before anything is uploaded', async (t) => {
  const github = await fakeGitHub(t);
  await assert.rejects(run(github, buildFolder(t, { ymlVersion: '9.9.8' })), /different build/);
  assert.deepEqual(github.writes, []);
});

test('a missing, rejected or read-only token is caught by the first check', async (t) => {
  const github = await fakeGitHub(t);
  assert.throws(() => github.client(''), /not set/);
  await assert.rejects(checkAccess(github.client('old')), /rejected GH_TOKEN/);
  await checkAccess(github.client());
  const readOnly = await fakeGitHub(t, { push: false });
  await assert.rejects(checkAccess(readOnly.client()), /cannot publish/);
});
