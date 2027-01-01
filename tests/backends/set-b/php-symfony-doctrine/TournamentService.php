<?php

declare(strict_types=1);

namespace App\Service;

use App\Entity\Entry;
use App\Entity\Referee;
use App\Repository\EntryRepository;
use App\Repository\TournamentRepository;
use App\Repository\WalletRepository;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;

final class TournamentService
{
    public function __construct(
        private EntityManagerInterface $em,
        private TournamentRepository $tournaments,
        private EntryRepository $entries,
        private WalletRepository $wallets,
    ) {
    }

    public function joinTournament(int $tournamentId, int $teamId): Entry
    {
        $tournament = $this->tournaments->find($tournamentId);
        if ($this->entries->count(['tournament' => $tournament]) >= $tournament->getMaxTeams()) {
            throw new \DomainException('Tournament is full');
        }

        $entry = new Entry($tournament, $teamId);
        $this->em->persist($entry);
        $this->em->flush();

        return $entry;
    }

    public function closeTournament(int $id): void
    {
        $tournament = $this->tournaments->find($id);
        $tournament->setStatus('CLOSED');
        $this->em->flush();
        $this->payPrize($tournament->getWinner(), $tournament->getPrize());
    }

    public function spendCredits(int $playerId, int $amount): void
    {
        $wallet = $this->wallets->findOneBy(['player' => $playerId]);
        $wallet->setCredits($wallet->getCredits() - $amount);
        $this->em->flush();
    }

    public function renameTournament(int $id, string $name): void
    {
        $tournament = $this->tournaments->find($id);
        $tournament->setName($name);
        $this->em->flush();
    }

    public function addReferee(int $tournamentId, int $userId): void
    {
        $tournament = $this->tournaments->find($tournamentId);
        if (null === $tournament) {
            throw new \DomainException('Tournament not found');
        }
        $this->em->persist(new Referee($tournament, $userId));
        $this->em->flush();
    }

    public function spendSafely(int $playerId, int $amount): void
    {
        $this->em->wrapInTransaction(function () use ($playerId, $amount): void {
            $wallet = $this->wallets->find($playerId, LockMode::PESSIMISTIC_WRITE);
            $wallet->setCredits($wallet->getCredits() - $amount);
        });
    }
}
