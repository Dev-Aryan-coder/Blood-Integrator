package tournament

import (
	"errors"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type Service struct {
	db *gorm.DB
}

func (s *Service) RegisterTeam(tournamentID, teamID uint) (*Registration, error) {
	var existing Registration
	err := s.db.Where("tournament_id = ? AND team_id = ?", tournamentID, teamID).First(&existing).Error
	if err == nil {
		return &existing, nil
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, err
	}
	registration := Registration{TournamentID: tournamentID, TeamID: teamID, Status: "PENDING"}
	if err := s.db.Create(&registration).Error; err != nil {
		return nil, err
	}
	return &registration, nil
}

func (s *Service) CompleteTournament(id uint) error {
	var tournament Tournament
	if err := s.db.First(&tournament, id).Error; err != nil {
		return err
	}
	tournament.Status = "COMPLETED"
	if err := s.db.Save(&tournament).Error; err != nil {
		return err
	}
	for _, registration := range tournament.Registrations {
		if err := s.awardPoints(registration.PlayerID, 100); err != nil {
			return err
		}
	}
	return nil
}

func (s *Service) AwardXP(playerID uint, amount int) error {
	var xp PlayerXP
	if err := s.db.Where("player_id = ?", playerID).First(&xp).Error; err != nil {
		return err
	}
	xp.Total += amount
	return s.db.Save(&xp).Error
}

func (s *Service) RenameTournament(id uint, name string) error {
	var tournament Tournament
	if err := s.db.First(&tournament, id).Error; err != nil {
		return err
	}
	tournament.Name = name
	return s.db.Save(&tournament).Error
}

func (s *Service) ScheduleMatch(tournamentID uint, round int) error {
	var tournament Tournament
	if err := s.db.First(&tournament, tournamentID).Error; err != nil {
		return err
	}
	return s.db.Create(&Match{TournamentID: tournamentID, Round: round}).Error
}

func (s *Service) RegisterSafely(tournamentID, teamID uint) error {
	registration := Registration{TournamentID: tournamentID, TeamID: teamID}
	return s.db.Clauses(clause.OnConflict{DoNothing: true}).Create(&registration).Error
}
