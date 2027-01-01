using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Hotel.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class BookingsController : ControllerBase
{
    private readonly HotelContext _context;
    private readonly IPayouts _payouts;

    public BookingsController(HotelContext context, IPayouts payouts)
    {
        _context = context;
        _payouts = payouts;
    }

    [HttpPost]
    public async Task<ActionResult<Booking>> BookRoom(BookingRequest request)
    {
        bool taken = await _context.Bookings.AnyAsync(b => b.RoomId == request.RoomId && b.Night == request.Night);
        if (taken)
        {
            return Conflict();
        }
        var booking = new Booking(request.RoomId, request.Night);
        await _context.Bookings.AddAsync(booking);
        await _context.SaveChangesAsync();
        return CreatedAtAction(nameof(BookRoom), booking);
    }

    [HttpPost("{id}/settle")]
    public async Task<IActionResult> SettleBooking(int id)
    {
        var booking = await _context.Bookings.FindAsync(id);
        if (booking == null)
        {
            return NotFound();
        }
        booking.Status = BookingStatus.Settled;
        await _context.SaveChangesAsync();
        await _payouts.TransferAsync(booking.OwnerId, booking.Total);
        return NoContent();
    }

    [HttpPost("vouchers/{code}/redeem")]
    public async Task<IActionResult> RedeemVoucher(string code)
    {
        var voucher = await _context.Vouchers.FirstAsync(v => v.Code == code);
        voucher.UsesLeft = voucher.UsesLeft - 1;
        await _context.SaveChangesAsync();
        return Ok(voucher);
    }

    [HttpPut("{id}/notes")]
    public async Task<IActionResult> UpdateNotes(int id, string notes)
    {
        var booking = await _context.Bookings.FindAsync(id);
        if (booking == null)
        {
            return NotFound();
        }
        booking.Notes = notes;
        await _context.SaveChangesAsync();
        return NoContent();
    }

    [HttpPost("{id}/guests")]
    public async Task<IActionResult> AddGuest(int id, string name)
    {
        var booking = await _context.Bookings.FindAsync(id);
        if (booking == null)
        {
            return NotFound();
        }
        _context.Guests.Add(new Guest(id, name));
        await _context.SaveChangesAsync();
        return Ok();
    }
}
