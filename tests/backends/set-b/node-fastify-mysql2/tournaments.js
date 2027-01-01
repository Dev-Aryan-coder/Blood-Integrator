import { pool } from './db.js';

export async function joinTournament(tournamentId, teamId, maxTeams) {
  const [rows] = await pool.query('SELECT COUNT(*) AS n FROM entries WHERE tournament_id = ?', [tournamentId]);
  if (rows[0].n >= maxTeams) {
    throw new Error('Tournament is full');
  }
  await pool.query('INSERT INTO entries (tournament_id, team_id) VALUES (?, ?)', [tournamentId, teamId]);
}

export async function closeTournament(tournamentId) {
  const [[winner]] = await pool.query('SELECT player_id, prize FROM results WHERE tournament_id = ? AND place = 1', [tournamentId]);
  await pool.query("UPDATE tournaments SET status = 'CLOSED' WHERE id = ?", [tournamentId]);
  await payPrize(winner.player_id, winner.prize);
}

export async function spendCredits(playerId, amount) {
  const [[wallet]] = await pool.query('SELECT credits FROM wallets WHERE player_id = ?', [playerId]);
  const credits = wallet.credits - amount;
  await pool.query('UPDATE wallets SET credits = ? WHERE player_id = ?', [credits, playerId]);
}

export async function renameTournament(id, name) {
  await pool.query('UPDATE tournaments SET name = ? WHERE id = ?', [name, id]);
}

export async function addReferee(tournamentId, userId) {
  const [rows] = await pool.query('SELECT id FROM tournaments WHERE id = ?', [tournamentId]);
  if (rows.length === 0) {
    throw new Error('Tournament not found');
  }
  await pool.query('INSERT INTO referees (tournament_id, user_id) VALUES (?, ?)', [tournamentId, userId]);
}

export async function joinSafely(tournamentId, teamId) {
  await pool.query('INSERT IGNORE INTO entries (tournament_id, team_id) VALUES (?, ?)', [tournamentId, teamId]);
}

export async function spendSafely(playerId, amount) {
  const [result] = await pool.query(
    'UPDATE wallets SET credits = credits - ? WHERE player_id = ? AND credits >= ?',
    [amount, playerId, amount],
  );
  if (result.affectedRows === 0) throw new Error('Not enough credits');
}
