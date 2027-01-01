# frozen_string_literal: true

module Tournaments
  class Full < StandardError; end

  module_function

  def join_tournament(tournament_id, team_id)
    tournament = Tournament.find(tournament_id)
    raise Full if Entry.where(tournament_id: tournament_id).count >= tournament.max_teams

    entry = Entry.new(tournament_id: tournament_id, team_id: team_id)
    entry.save!
    entry
  end

  def close_tournament(tournament_id)
    tournament = Tournament.find(tournament_id)
    tournament.status = 'CLOSED'
    tournament.save!
    pay_prize(tournament.winner_id, tournament.prize)
  end

  def spend_credits(player_id, amount)
    wallet = Wallet.find_by!(player_id: player_id)
    wallet.update!(credits: wallet.credits - amount)
  end

  def rename_tournament(tournament_id, name)
    Tournament.find(tournament_id).update!(name: name)
  end

  def add_referee(tournament_id, user_id)
    tournament = Tournament.find_by(id: tournament_id)
    raise ActiveRecord::RecordNotFound unless tournament

    Referee.create!(tournament: tournament, user_id: user_id)
  end

  def join_safely(tournament_id, team_id)
    Entry.insert_all([{ tournament_id: tournament_id, team_id: team_id }], unique_by: %i[tournament_id team_id])
  end

  def spend_safely(player_id, amount)
    Wallet.where(player_id: player_id).where('credits >= ?', amount).update_all(['credits = credits - ?', amount])
  end
end
