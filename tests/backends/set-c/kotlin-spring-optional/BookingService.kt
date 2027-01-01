package com.example.hotel

import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

@Service
class BookingService(private val bookingRepo: BookingRepo, private val voucherRepo: VoucherRepo, private val guestRepo: GuestRepo) {

    @Transactional
    fun bookRoom(roomId: Long, night: LocalDate, guestId: Long): Booking {
        if (bookingRepo.countByRoomIdAndNight(roomId, night) > 0) throw RoomTaken()
        return bookingRepo.save(Booking(roomId, night, guestId))
    }

    fun settleBooking(id: Long) {
        val booking = bookingRepo.findById(id).get()
        booking.status = BookingStatus.SETTLED
        bookingRepo.save(booking)
        transferPayout(booking.ownerId, booking.total)
    }

    fun redeemVoucher(code: String) {
        val voucher = voucherRepo.findByCode(code) ?: throw NotFound()
        voucher.usesLeft = voucher.usesLeft - 1
        voucherRepo.save(voucher)
    }

    fun updateNotes(id: Long, notes: String) {
        val booking = bookingRepo.findById(id).get()
        booking.notes = notes
        bookingRepo.save(booking)
    }

    fun addGuest(bookingId: Long, name: String): Guest {
        val booking = bookingRepo.findById(bookingId)
        if (booking.isEmpty) {
            throw NotFound()
        }
        return guestRepo.save(Guest(bookingId, name))
    }
}
