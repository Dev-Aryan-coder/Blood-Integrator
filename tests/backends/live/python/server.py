"""A small tournament backend: python server.py <database file>. Three handlers have a race, and each has a safe twin."""

import json
import sqlite3
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qsl, urlsplit

SCHEMA = """
CREATE TABLE tournaments (id INTEGER PRIMARY KEY, status TEXT NOT NULL);
CREATE TABLE registrations (id INTEGER PRIMARY KEY, tournament_id INTEGER, team_id INTEGER);
CREATE TABLE registrations_safe (id INTEGER PRIMARY KEY, tournament_id INTEGER, team_id INTEGER, UNIQUE (tournament_id, team_id));
CREATE TABLE player_xp (player_id INTEGER PRIMARY KEY, total INTEGER NOT NULL);
INSERT INTO tournaments VALUES (1, 'ONGOING'), (2, 'ONGOING');
INSERT INTO player_xp VALUES (1, 0), (2, 0), (3, 0), (4, 0);
"""


def register_team(db, tournament_id, team_id):
    existing = db.execute("SELECT id FROM registrations WHERE tournament_id = ? AND team_id = ?", (tournament_id, team_id)).fetchone()
    if existing:
        return
    db.execute("INSERT INTO registrations (tournament_id, team_id) VALUES (?, ?)", (tournament_id, team_id))


def register_safely(db, tournament_id, team_id):
    db.execute("INSERT INTO registrations_safe (tournament_id, team_id) VALUES (?, ?) ON CONFLICT DO NOTHING", (tournament_id, team_id))


def award_xp(db, player_id, amount):
    total = db.execute("SELECT total FROM player_xp WHERE player_id = ?", (player_id,)).fetchone()[0]
    db.execute("UPDATE player_xp SET total = ? WHERE player_id = ?", (total + amount, player_id))


def award_xp_safely(db, player_id, amount):
    db.execute("UPDATE player_xp SET total = total + ? WHERE player_id = ?", (amount, player_id))


award_points = award_xp_safely


def complete_tournament(db, tournament_id):
    db.execute("UPDATE tournaments SET status = 'COMPLETED' WHERE id = ?", (tournament_id,))
    award_points(db, 3, 100)


def complete_safely(db, tournament_id):
    changed = db.execute("UPDATE tournaments SET status = 'COMPLETED' WHERE id = ? AND status <> 'COMPLETED'", (tournament_id,)).rowcount
    if changed == 0:
        return
    award_points(db, 4, 100)


def report(db):
    def twice(table):
        return db.execute(f"SELECT COUNT(*) FROM (SELECT team_id FROM {table} GROUP BY team_id HAVING COUNT(*) > 1)").fetchone()[0]

    xp = [row[0] for row in db.execute("SELECT total FROM player_xp ORDER BY player_id")]
    return {"twice": twice("registrations"), "twiceSafe": twice("registrations_safe"), "xp": xp}


ROUTES = {
    "/register": lambda db, q: register_team(db, 1, q["team"]),
    "/register-safe": lambda db, q: register_safely(db, 1, q["team"]),
    "/xp": lambda db, q: award_xp(db, 1, q["amount"]),
    "/xp-safe": lambda db, q: award_xp_safely(db, 2, q["amount"]),
    "/complete": lambda db, q: complete_tournament(db, 1),
    "/complete-safe": lambda db, q: complete_safely(db, 2),
    "/report": lambda db, q: report(db),
}


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        url = urlsplit(self.path)
        query = {key: int(value) for key, value in parse_qsl(url.query)}
        db = sqlite3.connect(sys.argv[1], timeout=30, isolation_level=None)
        try:
            status, body = 200, ROUTES[url.path](db, query) or {}
        except sqlite3.Error as error:
            status, body = 500, {"error": str(error)}
        finally:
            db.close()
        self.send_response(status)
        self.end_headers()
        self.wfile.write(json.dumps(body).encode())

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    setup = sqlite3.connect(sys.argv[1])
    setup.execute("PRAGMA journal_mode = WAL")
    setup.executescript(SCHEMA)
    setup.close()
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    print(server.server_address[1], flush=True)
    server.serve_forever()
