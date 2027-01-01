from django.db import transaction
from django.shortcuts import get_object_or_404

from .models import Match, PlayerXP, Registration, Tournament


def register_team(tournament_id, team_id):
    existing = Registration.objects.filter(tournament_id=tournament_id, team_id=team_id).first()
    if existing is not None:
        return existing
    registration = Registration(tournament_id=tournament_id, team_id=team_id, status="PENDING")
    registration.save()
    return registration


def complete_tournament(tournament_id):
    tournament = get_object_or_404(Tournament, pk=tournament_id)
    tournament.status = Tournament.Status.COMPLETED
    tournament.save()
    for registration in tournament.registrations.filter(status="APPROVED"):
        award_points(registration.player_id, 100)


def award_xp(player_id, amount):
    xp = PlayerXP.objects.get(player_id=player_id)
    xp.total += amount
    xp.save()


def rename_tournament(tournament_id, name):
    tournament = get_object_or_404(Tournament, pk=tournament_id)
    tournament.name = name
    tournament.save()
    return tournament


def schedule_match(tournament_id, round_number):
    tournament = Tournament.objects.filter(pk=tournament_id).first()
    if tournament is None:
        raise Tournament.DoesNotExist
    return Match.objects.create(tournament=tournament, round_number=round_number)


def register_safely(tournament_id, team_id):
    registration, _ = Registration.objects.get_or_create(
        tournament_id=tournament_id, team_id=team_id, defaults={"status": "PENDING"}
    )
    return registration


@transaction.atomic
def award_xp_safely(player_id, amount):
    xp = PlayerXP.objects.select_for_update().get(player_id=player_id)
    xp.total += amount
    xp.save()
