class Room < ApplicationRecord
  has_many :bookings

  def book_room(guest, night)
    raise Taken if bookings.exists?(night: night)

    bookings.create!(guest: guest, night: night)
  end

  def self.settle_booking(booking_id)
    booking = Booking.find(booking_id)
    booking.status = :settled
    booking.save!
    transfer_payout(booking.owner_id, booking.total)
  end

  def self.redeem_voucher(code)
    voucher = Voucher.find_by!(code: code)
    voucher.uses_left = voucher.uses_left - 1
    voucher.save!
  end

  def self.update_notes(booking_id, notes)
    booking = Booking.find(booking_id)
    booking.notes = notes
    booking.save!
  end

  def self.add_guest(booking_id, name)
    booking = Booking.find_by(id: booking_id)
    return if booking.nil?

    Guest.create!(booking: booking, name: name)
  end

  def self.redeem_safely(code)
    Voucher.where(code: code).where('uses_left > 0').update_all('uses_left = uses_left - 1')
  end
end
