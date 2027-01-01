// A small tournament backend: node server.mjs. Three handlers have a race, and each has a safe twin.
import { createServer } from 'node:http';
import { open } from './db.mjs';

const db = open(`
  CREATE TABLE tournaments (id INTEGER PRIMARY KEY, status TEXT NOT NULL);
  CREATE TABLE registrations (id INTEGER PRIMARY KEY, tournament_id INTEGER, team_id INTEGER);
  CREATE TABLE registrations_safe (id INTEGER PRIMARY KEY, tournament_id INTEGER, team_id INTEGER, UNIQUE (tournament_id, team_id));
  CREATE TABLE player_xp (player_id INTEGER PRIMARY KEY, total INTEGER NOT NULL);
  INSERT INTO tournaments VALUES (1, 'ONGOING'), (2, 'ONGOING');
  INSERT INTO player_xp VALUES (1, 0), (2, 0), (3, 0), (4, 0);
`);

async function registerTeam(tournamentId, teamId) {
  const [existing] = await db.query('SELECT id FROM registrations WHERE tournament_id = ? AND team_id = ?', [tournamentId, teamId]);
  if (existing) {
    return existing;
  }
  return db.query('INSERT INTO registrations (tournament_id, team_id) VALUES (?, ?)', [tournamentId, teamId]);
}

async function registerSafely(tournamentId, teamId) {
  return db.query('INSERT INTO registrations_safe (tournament_id, team_id) VALUES (?, ?) ON CONFLICT DO NOTHING', [tournamentId, teamId]);
}

async function awardXp(playerId, amount) {
  const [xp] = await db.query('SELECT total FROM player_xp WHERE player_id = ?', [playerId]);
  const total = xp.total + amount;
  await db.query('UPDATE player_xp SET total = ? WHERE player_id = ?', [total, playerId]);
}

async function awardXpSafely(playerId, amount) {
  await db.query('UPDATE player_xp SET total = total + ? WHERE player_id = ?', [amount, playerId]);
}

async function completeTournament(id) {
  await db.query("UPDATE tournaments SET status = 'COMPLETED' WHERE id = ?", [id]);
  await awardPoints(3, 100);
}

async function completeSafely(id) {
  const { changes } = await db.query("UPDATE tournaments SET status = 'COMPLETED' WHERE id = ? AND status <> 'COMPLETED'", [id]);
  if (changes === 0) return;
  await awardPoints(4, 100);
}

const awardPoints = awardXpSafely;

const routes = {
  '/register': (q) => registerTeam(1, q.team),
  '/register-safe': (q) => registerSafely(1, q.team),
  '/xp': (q) => awardXp(1, q.amount),
  '/xp-safe': (q) => awardXpSafely(2, q.amount),
  '/complete': () => completeTournament(1),
  '/complete-safe': () => completeSafely(2),
  '/report': async () => {
    const twice = (table) => db.query(`SELECT COUNT(*) AS n FROM (SELECT team_id FROM ${table} GROUP BY team_id HAVING COUNT(*) > 1)`);
    const xp = await db.query('SELECT player_id, total FROM player_xp ORDER BY player_id');
    return { twice: (await twice('registrations'))[0].n, twiceSafe: (await twice('registrations_safe'))[0].n, xp: xp.map((row) => row.total) };
  },
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const query = Object.fromEntries([...url.searchParams].map(([key, value]) => [key, Number(value)]));
  try {
    res.end(JSON.stringify((await routes[url.pathname](query)) ?? {}));
  } catch (err) {
    res.statusCode = 500;
    res.end(JSON.stringify({ error: err.message }));
  }
});
server.listen(0, '127.0.0.1', () => console.log(server.address().port));
