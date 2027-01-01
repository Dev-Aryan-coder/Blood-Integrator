import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';

@Injectable()
export class TournamentService {
  constructor(
    @InjectRepository(Registration) private readonly registrations: Repository<Registration>,
    @InjectRepository(Tournament) private readonly tournaments: Repository<Tournament>,
    @InjectRepository(PlayerXp) private readonly playerXp: Repository<PlayerXp>,
    @InjectRepository(Match) private readonly matches: Repository<Match>,
    private readonly dataSource: DataSource,
  ) {}

  async registerTeam(tournamentId: number, teamId: number): Promise<Registration> {
    const existing = await this.registrations.findOne({ where: { tournamentId, teamId } });
    if (existing) {
      throw new ConflictException('Team is already registered');
    }
    const registration = this.registrations.create({ tournamentId, teamId, status: 'PENDING' });
    return this.registrations.save(registration);
  }

  async completeTournament(id: number): Promise<void> {
    const tournament = await this.tournaments.findOneByOrFail({ id });
    tournament.status = TournamentStatus.COMPLETED;
    await this.tournaments.save(tournament);
    const approved = await this.registrations.findBy({ tournamentId: id, status: 'APPROVED' });
    for (const registration of approved) {
      await this.awardPoints(registration.playerId, 100);
    }
  }

  async awardXp(playerId: number, amount: number): Promise<void> {
    const xp = await this.playerXp.findOneBy({ playerId });
    xp.total = xp.total + amount;
    await this.playerXp.save(xp);
  }

  async renameTournament(id: number, name: string): Promise<Tournament> {
    const tournament = await this.tournaments.findOneBy({ id });
    if (!tournament) {
      throw new NotFoundException();
    }
    tournament.name = name;
    return this.tournaments.save(tournament);
  }

  async scheduleMatch(tournamentId: number, round: number): Promise<Match> {
    const tournament = await this.tournaments.findOneBy({ id: tournamentId });
    if (!tournament) {
      throw new NotFoundException();
    }
    return this.matches.save(this.matches.create({ tournamentId, round }));
  }

  async registerSafely(tournamentId: number, teamId: number): Promise<void> {
    await this.registrations.upsert({ tournamentId, teamId, status: 'PENDING' }, ['tournamentId', 'teamId']);
  }
}
