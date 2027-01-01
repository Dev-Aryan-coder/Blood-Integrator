using Dapper;
using System.Data;

namespace Arena.Data
{
    public class TournamentRepository
    {
        private readonly IDbConnection _db;

        public TournamentRepository(IDbConnection db)
        {
            _db = db;
        }

        public void JoinTournament(int tournamentId, int teamId, int maxTeams)
        {
            var taken = _db.ExecuteScalar<int>(
                "SELECT COUNT(*) FROM Entries WHERE TournamentId = @tournamentId", new { tournamentId });
            if (taken >= maxTeams)
            {
                throw new InvalidOperationException("Tournament is full");
            }
            _db.Execute("INSERT INTO Entries (TournamentId, TeamId) VALUES (@tournamentId, @teamId)", new { tournamentId, teamId });
        }

        public void CloseTournament(int id)
        {
            var winner = _db.QuerySingle<Winner>("SELECT PlayerId, Prize FROM Results WHERE TournamentId = @id AND Place = 1", new { id });
            _db.Execute("UPDATE Tournaments SET Status = 'CLOSED' WHERE Id = @id", new { id });
            PayPrize(winner.PlayerId, winner.Prize);
        }

        public void SpendCredits(int playerId, int amount)
        {
            var credits = _db.ExecuteScalar<int>("SELECT Credits FROM Wallets WHERE PlayerId = @playerId", new { playerId });
            _db.Execute("UPDATE Wallets SET Credits = @credits WHERE PlayerId = @playerId", new { credits = credits - amount, playerId });
        }

        public void RenameTournament(int id, string name)
        {
            _db.Execute("UPDATE Tournaments SET Name = @name WHERE Id = @id", new { id, name });
        }

        public void AddReferee(int tournamentId, int userId)
        {
            var found = _db.ExecuteScalar<int>("SELECT COUNT(*) FROM Tournaments WHERE Id = @tournamentId", new { tournamentId });
            if (found == 0)
            {
                throw new KeyNotFoundException();
            }
            _db.Execute("INSERT INTO Referees (TournamentId, UserId) VALUES (@tournamentId, @userId)", new { tournamentId, userId });
        }

        public void SpendSafely(int playerId, int amount)
        {
            var changed = _db.Execute(
                "UPDATE Wallets SET Credits = Credits - @amount WHERE PlayerId = @playerId AND Credits >= @amount", new { playerId, amount });
            if (changed == 0)
            {
                throw new InvalidOperationException("Not enough credits");
            }
        }
    }
}
