package com.example.arena

import org.jetbrains.exposed.sql.*
import org.jetbrains.exposed.sql.transactions.transaction

object TournamentStore {
    fun joinTournament(tournamentId: Int, teamId: Int, maxTeams: Int) = transaction {
        val taken = Entries.select { Entries.tournamentId eq tournamentId }.count()
        if (taken >= maxTeams) {
            throw IllegalStateException("Tournament is full")
        }
        Entries.insert {
            it[Entries.tournamentId] = tournamentId
            it[Entries.teamId] = teamId
        }
    }

    fun closeTournament(id: Int) {
        val tournament = transaction { TournamentEntity.findById(id) ?: error("not found") }
        transaction { tournament.status = "CLOSED" }
        payPrize(tournament.winnerId, tournament.prize)
    }

    fun spendCredits(playerId: Int, amount: Int) = transaction {
        val wallet = Wallet.findById(playerId) ?: error("no wallet")
        wallet.credits -= amount
    }

    fun renameTournament(id: Int, name: String) = transaction {
        TournamentEntity.findById(id)?.name = name
    }

    fun addReferee(tournamentId: Int, userId: Int) = transaction {
        val tournament = TournamentEntity.findById(tournamentId)
        if (tournament == null) {
            throw NoSuchElementException()
        }
        Referees.insert {
            it[Referees.tournamentId] = tournamentId
            it[Referees.userId] = userId
        }
    }

    fun joinSafely(tournamentId: Int, teamId: Int) = transaction {
        Entries.insertIgnore {
            it[Entries.tournamentId] = tournamentId
            it[Entries.teamId] = teamId
        }
    }

    fun spendSafely(playerId: Int, amount: Int) = transaction {
        val wallet = Wallet.find { Wallets.id eq playerId }.forUpdate().single()
        wallet.credits -= amount
    }
}
