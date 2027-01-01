class TournamentsController < ApplicationController
  def register_team
    existing = Registration.find_by(tournament_id: params[:id], team_id: params[:team_id])
    if existing
      render json: existing
      return
    end

    registration = Registration.create!(tournament_id: params[:id], team_id: params[:team_id], status: 'PENDING')
    render json: registration, status: :created
  end

  def complete_tournament
    tournament = Tournament.find(params[:id])
    tournament.update!(status: 'COMPLETED')
    tournament.registrations.where(status: 'APPROVED').each do |registration|
      award_points(registration.player_id, 100)
    end
    head :ok
  end

  def rename_tournament
    tournament = Tournament.find(params[:id])
    tournament.name = params[:name]
    tournament.save!
    render json: tournament
  end

  def schedule_match
    tournament = Tournament.find_by(id: params[:id])
    return head :not_found if tournament.nil?

    render json: Match.create!(tournament: tournament, round: params[:round]), status: :created
  end

  def register_safely
    registration = Registration.create_or_find_by!(tournament_id: params[:id], team_id: params[:team_id])
    render json: registration
  end

  private

  def award_xp(player_id, amount)
    xp = PlayerXp.find_by!(player_id: player_id)
    xp.total += amount
    xp.save!
  end

  def award_xp_safely(player_id, amount)
    PlayerXp.find_by!(player_id: player_id).with_lock do |xp|
      xp.total += amount
      xp.save!
    end
  end
end
