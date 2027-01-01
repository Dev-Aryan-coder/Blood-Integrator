package store

import (
	"context"
	"database/sql"
	"errors"
)

var ErrFull = errors.New("tournament is full")

type Store struct{ db *sql.DB }

func (s *Store) JoinTournament(ctx context.Context, tournamentID, teamID int64, maxTeams int) error {
	var taken int
	row := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM entries WHERE tournament_id = $1`, tournamentID)
	if err := row.Scan(&taken); err != nil {
		return err
	}
	if taken >= maxTeams {
		return ErrFull
	}
	_, err := s.db.ExecContext(ctx, `INSERT INTO entries (tournament_id, team_id) VALUES ($1, $2)`, tournamentID, teamID)
	return err
}

func (s *Store) CloseTournament(ctx context.Context, id int64) error {
	if _, err := s.db.ExecContext(ctx, `UPDATE tournaments SET status = 'CLOSED' WHERE id = $1`, id); err != nil {
		return err
	}
	return s.payPrize(ctx, id)
}

func (s *Store) SpendCredits(ctx context.Context, playerID int64, amount int) error {
	var credits int
	if err := s.db.QueryRowContext(ctx, `SELECT credits FROM wallets WHERE player_id = $1`, playerID).Scan(&credits); err != nil {
		return err
	}
	credits -= amount
	_, err := s.db.ExecContext(ctx, `UPDATE wallets SET credits = $1 WHERE player_id = $2`, credits, playerID)
	return err
}

func (s *Store) RenameTournament(ctx context.Context, id int64, name string) error {
	_, err := s.db.ExecContext(ctx, `UPDATE tournaments SET name = $1 WHERE id = $2`, name, id)
	return err
}

func (s *Store) AddReferee(ctx context.Context, tournamentID, userID int64) error {
	var found bool
	if err := s.db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM tournaments WHERE id = $1)`, tournamentID).Scan(&found); err != nil {
		return err
	}
	if !found {
		return sql.ErrNoRows
	}
	_, err := s.db.ExecContext(ctx, `INSERT INTO referees (tournament_id, user_id) VALUES ($1, $2)`, tournamentID, userID)
	return err
}

func (s *Store) JoinSafely(ctx context.Context, tournamentID, teamID int64) error {
	_, err := s.db.ExecContext(ctx, `INSERT INTO entries (tournament_id, team_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, tournamentID, teamID)
	return err
}

func (s *Store) SpendSafely(ctx context.Context, playerID int64, amount int) error {
	_, err := s.db.ExecContext(ctx, `UPDATE wallets SET credits = credits - $1 WHERE player_id = $2 AND credits >= $1`, amount, playerID)
	return err
}
