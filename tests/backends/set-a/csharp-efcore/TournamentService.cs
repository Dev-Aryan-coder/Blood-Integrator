using Microsoft.EntityFrameworkCore;

namespace Arena.Services;

public class TournamentService(ArenaDbContext db)
{
    public async Task<Registration> RegisterTeamAsync(int tournamentId, int teamId)
    {
        var existing = await db.Registrations
            .FirstOrDefaultAsync(r => r.TournamentId == tournamentId && r.TeamId == teamId);
        if (existing is not null)
        {
            return existing;
        }

        var registration = new Registration { TournamentId = tournamentId, TeamId = teamId, Status = "PENDING" };
        db.Registrations.Add(registration);
        await db.SaveChangesAsync();
        return registration;
    }

    public async Task CompleteTournamentAsync(int id)
    {
        var tournament = await db.Tournaments.FindAsync(id) ?? throw new KeyNotFoundException();
        tournament.Status = TournamentStatus.Completed;
        await db.SaveChangesAsync();

        var approved = await db.Registrations.Where(r => r.TournamentId == id && r.Status == "APPROVED").ToListAsync();
        foreach (var registration in approved)
        {
            await AwardPointsAsync(registration.PlayerId, 100);
        }
    }

    public async Task AwardXpAsync(int playerId, int amount)
    {
        var xp = await db.PlayerXp.SingleAsync(x => x.PlayerId == playerId);
        xp.Total += amount;
        await db.SaveChangesAsync();
    }

    public async Task RenameTournamentAsync(int id, string name)
    {
        var tournament = await db.Tournaments.FindAsync(id);
        if (tournament is null)
        {
            throw new KeyNotFoundException();
        }
        tournament.Name = name;
        await db.SaveChangesAsync();
    }

    public async Task<Match> ScheduleMatchAsync(int tournamentId, int round)
    {
        if (!await db.Tournaments.AnyAsync(t => t.Id == tournamentId))
        {
            throw new KeyNotFoundException();
        }
        var match = new Match { TournamentId = tournamentId, Round = round };
        db.Matches.Add(match);
        await db.SaveChangesAsync();
        return match;
    }

    public async Task RegisterSafelyAsync(int tournamentId, int teamId)
    {
        db.Registrations.Add(new Registration { TournamentId = tournamentId, TeamId = teamId });
        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException)
        {
            // The unique index says this team is already registered.
        }
    }
}
