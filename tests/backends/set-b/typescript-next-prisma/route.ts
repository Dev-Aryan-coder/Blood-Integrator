import { prisma } from '@/lib/prisma';

export async function joinTournament(tournamentId: string, teamId: string) {
  const tournament = await prisma.tournament.findUniqueOrThrow({ where: { id: tournamentId } });
  const entries = await prisma.entry.count({ where: { tournamentId } });
  if (entries >= tournament.maxTeams) {
    return Response.json({ error: 'Tournament is full' }, { status: 409 });
  }
  const entry = await prisma.entry.create({
    data: { tournamentId, teamId },
  });
  return Response.json(entry, { status: 201 });
}

export async function closeTournament(id: string) {
  const tournament = await prisma.tournament.update({
    where: { id },
    data: { status: 'CLOSED' },
    include: { winner: true },
  });
  await payPrize(tournament.winner.id, tournament.prize);
}

export const spendCredits = async (playerId: string, amount: number) => {
  const wallet = await prisma.wallet.findUniqueOrThrow({ where: { playerId } });
  await prisma.wallet.update({
    where: { playerId },
    data: { credits: wallet.credits - amount },
  });
};

export async function renameTournament(id: string, name: string) {
  return prisma.tournament.update({ where: { id }, data: { name } });
}

export async function addReferee(tournamentId: string, userId: string) {
  const tournament = await prisma.tournament.findUnique({ where: { id: tournamentId } });
  if (!tournament) {
    return Response.json({ error: 'Not found' }, { status: 404 });
  }
  return prisma.referee.create({ data: { tournamentId, userId } });
}

export async function joinSafely(tournamentId: string, teamId: string) {
  return prisma.entry.upsert({
    where: { tournamentId_teamId: { tournamentId, teamId } },
    create: { tournamentId, teamId },
    update: {},
  });
}

export async function spendSafely(playerId: string, amount: number) {
  const { count } = await prisma.wallet.updateMany({
    where: { playerId, credits: { gte: amount } },
    data: { credits: { decrement: amount } },
  });
  if (count === 0) throw new Error('Not enough credits');
}
