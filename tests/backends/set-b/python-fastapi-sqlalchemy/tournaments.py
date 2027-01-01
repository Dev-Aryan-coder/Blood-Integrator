from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from .db import get_session
from .models import Entry, Referee, Tournament, Wallet

router = APIRouter()


@router.post("/tournaments/{tournament_id}/join", status_code=201)
def join_tournament(tournament_id: int, team_id: int, session: Session = Depends(get_session)):
    tournament = session.get(Tournament, tournament_id)
    taken = session.scalar(select(func.count()).select_from(Entry).where(Entry.tournament_id == tournament_id))
    if taken >= tournament.max_teams:
        raise HTTPException(409, "Tournament is full")
    entry = Entry(tournament_id=tournament_id, team_id=team_id)
    session.add(entry)
    session.commit()
    return entry


@router.post("/tournaments/{tournament_id}/close")
def close_tournament(tournament_id: int, session: Session = Depends(get_session)):
    tournament = session.get(Tournament, tournament_id)
    tournament.status = "CLOSED"
    session.commit()
    pay_prize(tournament.winner_id, tournament.prize)


def spend_credits(session: Session, player_id: int, amount: int) -> None:
    wallet = session.execute(select(Wallet).where(Wallet.player_id == player_id)).scalar_one()
    wallet.credits -= amount
    session.commit()


def rename_tournament(session: Session, tournament_id: int, name: str) -> None:
    tournament = session.get(Tournament, tournament_id)
    tournament.name = name
    session.commit()


def add_referee(session: Session, tournament_id: int, user_id: int) -> Referee:
    tournament = session.get(Tournament, tournament_id)
    if not tournament:
        raise HTTPException(404, "Tournament not found")
    referee = Referee(tournament_id=tournament_id, user_id=user_id)
    session.add(referee)
    session.commit()
    return referee


def join_safely(session: Session, tournament_id: int, team_id: int) -> None:
    statement = insert(Entry).values(tournament_id=tournament_id, team_id=team_id)
    session.execute(statement.on_conflict_do_nothing(index_elements=["tournament_id", "team_id"]))
    session.commit()


def spend_safely(session: Session, player_id: int, amount: int) -> None:
    wallet = session.execute(select(Wallet).where(Wallet.player_id == player_id).with_for_update()).scalar_one()
    wallet.credits -= amount
    session.commit()
