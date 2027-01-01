package com.example.arena

import org.springframework.stereotype.Service

@Service
class TournamentService(
    private val tournamentRepository: TournamentRepository,
    private val registrationRepository: RegistrationRepository,
    private val playerXpRepository: PlayerXpRepository,
    private val matchRepository: MatchRepository,
) {
    fun registerTeam(tournamentId: Long, teamId: Long): Registration {
        val existing = registrationRepository.findByTournamentIdAndTeamId(tournamentId, teamId)
        if (existing != null) {
            return existing
        }
        val registration = Registration(tournamentId = tournamentId, teamId = teamId)
        return registrationRepository.save(registration)
    }

    fun completeTournament(id: Long) {
        val tournament = tournamentRepository.findById(id).orElseThrow()
        tournament.status = TournamentStatus.COMPLETED
        tournamentRepository.save(tournament)
        registrationRepository.findByTournamentIdAndStatus(id, "APPROVED").forEach {
            awardPoints(it.playerId, 100)
        }
    }

    fun awardXp(playerId: Long, amount: Int) {
        val xp = playerXpRepository.findByPlayerId(playerId)
        xp.total += amount
        playerXpRepository.save(xp)
    }

    fun renameTournament(id: Long, name: String): Tournament {
        val tournament = tournamentRepository.findById(id).orElseThrow()
        tournament.name = name
        return tournamentRepository.save(tournament)
    }

    fun scheduleMatch(tournamentId: Long, round: Int): Match {
        if (!tournamentRepository.existsById(tournamentId)) {
            throw NoSuchElementException("Tournament not found")
        }
        return matchRepository.save(Match(tournamentId = tournamentId, round = round))
    }

    @Synchronized
    fun registerSafely(tournamentId: Long, teamId: Long): Registration {
        val existing = registrationRepository.findByTournamentIdAndTeamId(tournamentId, teamId)
        if (existing != null) return existing
        return registrationRepository.save(Registration(tournamentId = tournamentId, teamId = teamId))
    }
}
