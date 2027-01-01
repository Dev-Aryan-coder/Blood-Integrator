<?php

namespace App\Http\Controllers;

use App\Models\{Game, PlayerXp, Registration, Tournament};
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class TournamentController extends Controller
{
    public function registerTeam(Request $request, Tournament $tournament)
    {
        $exists = Registration::where('tournament_id', $tournament->id)
            ->where('team_id', $request->team_id)
            ->exists();
        if ($exists) {
            return response()->json(['message' => 'Already registered'], 409);
        }

        $registration = Registration::create([
            'tournament_id' => $tournament->id,
            'team_id' => $request->team_id,
            'status' => 'PENDING',
        ]);

        return response()->json($registration, 201);
    }

    public function completeTournament(Tournament $tournament)
    {
        $tournament->status = 'COMPLETED';
        $tournament->save();

        foreach ($tournament->registrations()->where('status', 'APPROVED')->get() as $registration) {
            $this->awardPoints($registration->player_id, 100);
        }

        return response()->json(['status' => 'COMPLETED']);
    }

    private function awardXp(int $playerId, int $amount): void
    {
        $xp = PlayerXp::where('player_id', $playerId)->firstOrFail();
        $xp->total += $amount;
        $xp->save();
    }

    public function renameTournament(Request $request, int $id)
    {
        $tournament = Tournament::findOrFail($id);
        $tournament->name = $request->name;
        $tournament->save();

        return response()->json($tournament);
    }

    public function scheduleMatch(Request $request, int $id)
    {
        $tournament = Tournament::find($id);
        if (!$tournament) {
            abort(404);
        }

        return Game::create(['tournament_id' => $tournament->id, 'round' => $request->round]);
    }

    public function registerSafely(Request $request, Tournament $tournament)
    {
        return Registration::firstOrCreate(['tournament_id' => $tournament->id, 'team_id' => $request->team_id]);
    }

    private function awardXpSafely(int $playerId, int $amount): void
    {
        DB::transaction(function () use ($playerId, $amount) {
            $xp = PlayerXp::where('player_id', $playerId)->lockForUpdate()->first();
            $xp->total += $amount;
            $xp->save();
        });
    }
}
