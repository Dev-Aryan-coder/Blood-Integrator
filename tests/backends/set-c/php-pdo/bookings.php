<?php

function book_room(PDO $db, int $roomId, string $night, int $guestId): int
{
    $stmt = $db->prepare('SELECT COUNT(*) FROM bookings WHERE room_id = ? AND night = ?');
    $stmt->execute([$roomId, $night]);
    if ($stmt->fetchColumn() > 0) {
        throw new RuntimeException('Room is taken');
    }
    $insert = $db->prepare('INSERT INTO bookings (room_id, night, guest_id) VALUES (?, ?, ?)');
    $insert->execute([$roomId, $night, $guestId]);
    return (int) $db->lastInsertId();
}

function settle_booking(PDO $db, array $booking): void
{
    $db->prepare("UPDATE bookings SET status = 'SETTLED' WHERE id = ?")->execute([$booking['id']]);
    transfer_payout($booking['owner_id'], $booking['total']);
}

function redeem_voucher(PDO $db, string $code): void
{
    $stmt = $db->prepare('SELECT uses_left FROM vouchers WHERE code = ?');
    $stmt->execute([$code]);
    $usesLeft = $stmt->fetchColumn();
    $db->prepare('UPDATE vouchers SET uses_left = ? WHERE code = ?')->execute([$usesLeft - 1, $code]);
}

function update_notes(PDO $db, int $id, string $notes): void
{
    $db->prepare('UPDATE bookings SET notes = ? WHERE id = ?')->execute([$notes, $id]);
}

function add_guest(PDO $db, int $bookingId, string $name): void
{
    $stmt = $db->prepare('SELECT id FROM bookings WHERE id = ?');
    $stmt->execute([$bookingId]);
    if (!$stmt->fetch()) {
        throw new RuntimeException('Not found');
    }
    $db->prepare('INSERT INTO guests (booking_id, name) VALUES (?, ?)')->execute([$bookingId, $name]);
}

function redeem_safely(PDO $db, string $code): void
{
    $stmt = $db->prepare('UPDATE vouchers SET uses_left = uses_left - 1 WHERE code = ? AND uses_left > 0');
    $stmt->execute([$code]);
    if ($stmt->rowCount() === 0) {
        throw new RuntimeException('Voucher used up');
    }
}
