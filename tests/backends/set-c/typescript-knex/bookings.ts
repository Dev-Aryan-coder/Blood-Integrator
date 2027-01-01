import type { Knex } from 'knex';

export class BookingStore {
  constructor(private readonly db: Knex) {}

  async bookRoom(roomId: number, guestId: number, night: string): Promise<number> {
    const taken = await this.db('bookings').where({ room_id: roomId, night }).first();
    if (taken) {
      throw new Error('Room is taken');
    }
    const [id] = await this.db('bookings').insert({ room_id: roomId, guest_id: guestId, night }).returning('id');
    return id;
  }

  async settleBooking(id: number): Promise<void> {
    const booking = await this.db('bookings').where({ id }).first();
    await this.db('bookings').where({ id }).update({ status: 'SETTLED' });
    await this.transferPayout(booking.owner_id, booking.total);
  }

  async redeemVoucher(code: string): Promise<void> {
    const voucher = await this.db('vouchers').where({ code }).first();
    await this.db('vouchers').where({ code }).update({ uses_left: voucher.uses_left - 1 });
  }

  async updateNotes(id: number, notes: string): Promise<void> {
    await this.db('bookings').where({ id }).update({ notes });
  }

  async addGuest(bookingId: number, name: string): Promise<void> {
    const booking = await this.db('bookings').where({ id: bookingId }).first();
    if (!booking) {
      throw new Error('Not found');
    }
    await this.db('guests').insert({ booking_id: bookingId, name });
  }

  async bookSafely(roomId: number, guestId: number, night: string): Promise<void> {
    await this.db('bookings').insert({ room_id: roomId, guest_id: guestId, night }).onConflict(['room_id', 'night']).ignore();
  }
}
