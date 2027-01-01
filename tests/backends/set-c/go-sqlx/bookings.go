package hotel

import (
	"database/sql"
	"errors"

	"github.com/jmoiron/sqlx"
)

var ErrTaken = errors.New("room is taken")

func BookRoom(db *sqlx.DB, roomID int, night string, guestID int) error {
	var id int
	err := db.Get(&id, "SELECT id FROM bookings WHERE room_id = $1 AND night = $2", roomID, night)
	if err == nil {
		return ErrTaken
	}
	if err != sql.ErrNoRows {
		return err
	}
	_, err = db.Exec("INSERT INTO bookings (room_id, night, guest_id) VALUES ($1, $2, $3)", roomID, night, guestID)
	return err
}

func SettleBooking(db *sqlx.DB, booking *Booking) error {
	booking.Status = "SETTLED"
	if _, err := db.NamedExec("UPDATE bookings SET status = :status WHERE id = :id", booking); err != nil {
		return err
	}
	return transferPayout(booking.OwnerID, booking.Total)
}

func RedeemVoucher(db *sqlx.DB, code string) error {
	var voucher Voucher
	if err := db.Get(&voucher, "SELECT * FROM vouchers WHERE code = $1", code); err != nil {
		return err
	}
	_, err := db.Exec("UPDATE vouchers SET uses_left = $1 WHERE code = $2", voucher.UsesLeft-1, code)
	return err
}

func UpdateNotes(db *sqlx.DB, id int, notes string) error {
	_, err := db.Exec("UPDATE bookings SET notes = $1 WHERE id = $2", notes, id)
	return err
}

func AddGuest(db *sqlx.DB, bookingID int, name string) error {
	var booking Booking
	if err := db.Get(&booking, "SELECT * FROM bookings WHERE id = $1", bookingID); err != nil {
		return err
	}
	_, err := db.Exec("INSERT INTO guests (booking_id, name) VALUES ($1, $2)", bookingID, name)
	return err
}

func RedeemSafely(db *sqlx.DB, code string) error {
	_, err := db.Exec("UPDATE vouchers SET uses_left = uses_left - 1 WHERE code = $1 AND uses_left > 0", code)
	return err
}
