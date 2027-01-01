'use strict';

// Small tournament and hotel backends in eight languages, each with three races and several safe functions.
// The live ones are really started and called with two requests at once.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const { RACE_LANGUAGES, findRaces } = require('../lib/races.cjs');
const { languageOf } = require('../lib/stacks.cjs');

const ROOT = path.join(__dirname, 'backends');
const SETS = {
  'set-a': ['awardxp', 'completetournament', 'registerteam'],
  'set-b': ['closetournament', 'jointournament', 'spendcredits'],
  'set-c': ['bookroom', 'redeemvoucher', 'settlebooking'],
};
const plain = (name) => name.toLowerCase().replace(/_|async$|[!?]/g, '');
const racesIn = (file) => findRaces(fs.readFileSync(file, 'utf8'), languageOf(path.basename(file))).map((r) => plain(r.name)).sort();

for (const [set, expected] of Object.entries(SETS)) {
  const seen = new Set();
  for (const backend of fs.readdirSync(path.join(ROOT, set))) {
    test(`finds the three races and nothing else: ${set}/${backend}`, () => {
      for (const file of fs.readdirSync(path.join(ROOT, set, backend))) assert.deepEqual(racesIn(path.join(ROOT, set, backend, file)), expected);
    });
    for (const file of fs.readdirSync(path.join(ROOT, set, backend))) seen.add(languageOf(file));
  }
  test(`${set} covers every language except Java, which is tuned on real projects`, () => {
    assert.deepEqual([...seen, 'Java'].sort(), [...RACE_LANGUAGES].sort());
  });
}

const LIVE = {
  node: {
    file: 'server.mjs',
    missing: () => spawnSync(process.execPath, ['-e', 'require("node:sqlite")']).status !== 0 && 'this Node.js has no built-in SQLite',
    start: (dir) => spawn(process.execPath, [path.join(dir, 'server.mjs')]),
  },
  python: {
    file: 'server.py',
    missing: () => spawnSync('python', ['-c', 'import sqlite3']).status !== 0 && 'python not available',
    start: (dir, temp) => spawn('python', ['-B', path.join(dir, 'server.py'), path.join(temp, 'live.db')]),
  },
};
const TEAMS = 100;
const AWARDS = 50;

for (const [name, live] of Object.entries(LIVE)) {
  test(`live ${name} backend: the races the scanner finds really happen, and the safe versions hold`, async (t) => {
    const why = live.missing();
    if (why) {
      t.skip(why);
      return;
    }
    const dir = path.join(ROOT, 'live', name);
    assert.deepEqual(racesIn(path.join(dir, live.file)), ['awardxp', 'completetournament', 'registerteam']);

    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'bloody-code-live-'));
    const server = live.start(dir, temp);
    const closed = new Promise((resolve) => { server.on('close', resolve); });
    try {
      let errors = '';
      server.stderr.on('data', (chunk) => { errors += chunk; });
      const port = await new Promise((resolve, reject) => {
        server.stdout.once('data', (chunk) => resolve(Number(chunk)));
        server.once('exit', () => reject(new Error(`server stopped: ${errors}`)));
      });
      const call = async (route) => {
        const res = await fetch(`http://127.0.0.1:${port}${route}`);
        const body = await res.json();
        assert.equal(res.status, 200, `${route}: ${JSON.stringify(body)}`);
        return body;
      };
      const twoAtOnce = (route) => Promise.all([call(route), call(route)]);

      for (let team = 1; team <= TEAMS; team += 1) {
        await twoAtOnce(`/register?team=${team}`);
        await twoAtOnce(`/register-safe?team=${team}`);
      }
      for (let i = 0; i < AWARDS; i += 1) {
        await twoAtOnce('/xp?amount=10');
        await twoAtOnce('/xp-safe?amount=10');
      }
      for (const route of ['/complete', '/complete', '/complete-safe', '/complete-safe']) await call(route);

      const { twice, twiceSafe, xp } = await call('/report');
      const due = AWARDS * 2 * 10;
      t.diagnostic(`${name}: ${twice} of ${TEAMS} teams registered twice (safe: ${twiceSafe}); XP ${xp[0]} of ${due} (safe: ${xp[1]}); XP after completing twice ${xp[2]} (safe: ${xp[3]})`);
      assert.ok(twice > 0, 'the double registration should happen at least once');
      assert.ok(xp[0] < due, 'some XP should be lost');
      assert.equal(xp[2], 200, 'completing twice should pay twice');
      assert.deepEqual([twiceSafe, xp[1], xp[3]], [0, due, 100], 'the safe versions must hold');
    } finally {
      server.kill();
      await closed;
      fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  });
}
