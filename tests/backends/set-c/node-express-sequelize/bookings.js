const { Op } = require('sequelize');
const { Booking, Guest, Room, Voucher } = require('./models');

const router = require('express').Router();

async function bookRoom(roomId, guestId, from, to) {
  const clash = await Booking.findOne({
    where: { roomId, from: { [Op.lt]: to }, to: { [Op.gt]: from } },
  });
  if (clash !== null) {
    throw new Error('Room is taken');
  }
  return Booking.create({ roomId, guestId, from, to });
}

async function settleBooking(bookingId) {
  const booking = await Booking.findByPk(bookingId, { include: Room });
  booking.status = 'settled';
  await booking.save();
  await payOwner(booking.Room.ownerId, booking.total);
}

const redeemVoucher = async (code) => {
  const voucher = await Voucher.findOne({ where: { code } });
  voucher.usesLeft = voucher.usesLeft - 1;
  await voucher.save();
  return voucher;
};

async function updateNotes(bookingId, notes) {
  const booking = await Booking.findByPk(bookingId);
  if (!booking) throw new Error('Not found');
  booking.notes = notes;
  await booking.save();
}

async function addGuest(bookingId, name) {
  const booking = await Booking.findByPk(bookingId);
  if (!booking) {
    throw new Error('Not found');
  }
  return Guest.create({ bookingId, name });
}

async function redeemSafely(code) {
  const [, changed] = await Voucher.decrement('usesLeft', { where: { code, usesLeft: { [Op.gt]: 0 } } });
  if (!changed) throw new Error('Voucher used up');
}

module.exports = { router, bookRoom, settleBooking, redeemVoucher, updateNotes, addGuest, redeemSafely };
