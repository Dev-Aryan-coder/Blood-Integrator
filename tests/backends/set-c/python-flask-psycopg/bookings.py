from flask import Blueprint, abort, jsonify, request

from .db import connection

bp = Blueprint("bookings", __name__)


@bp.post("/rooms/<int:room_id>/book")
def book_room(room_id):
    with connection() as conn, conn.cursor() as cur:
        cur.execute("SELECT id FROM bookings WHERE room_id = %s AND night = %s", (room_id, request.json["night"]))
        if cur.fetchone():
            abort(409)
        cur.execute(
            "INSERT INTO bookings (room_id, night, guest_id) VALUES (%s, %s, %s)",
            (room_id, request.json["night"], request.json["guest_id"]),
        )
    return jsonify(ok=True), 201


def settle_booking(conn, booking_id):
    with conn.cursor() as cur:
        cur.execute("UPDATE bookings SET status = 'SETTLED' WHERE id = %s RETURNING owner_id, total", (booking_id,))
        owner_id, total = cur.fetchone()
    transfer_payout(owner_id, total)


def redeem_voucher(conn, code):
    with conn.cursor() as cur:
        cur.execute("SELECT uses_left FROM vouchers WHERE code = %s", (code,))
        uses_left = cur.fetchone()[0]
        cur.execute("UPDATE vouchers SET uses_left = %s WHERE code = %s", (uses_left - 1, code))


def update_notes(conn, booking_id, notes):
    with conn.cursor() as cur:
        cur.execute("UPDATE bookings SET notes = %s WHERE id = %s", (notes, booking_id))


def add_guest(conn, booking_id, name):
    with conn.cursor() as cur:
        cur.execute("SELECT id FROM bookings WHERE id = %s", (booking_id,))
        if cur.fetchone() is None:
            abort(404)
        cur.execute("INSERT INTO guests (booking_id, name) VALUES (%s, %s)", (booking_id, name))


def redeem_safely(conn, code):
    with conn.cursor() as cur:
        cur.execute("UPDATE vouchers SET uses_left = uses_left - 1 WHERE code = %s AND uses_left > 0", (code,))
        if cur.rowcount == 0:
            abort(409)
