# Avenza: how to use it

Live at **https://avenza-seats.vercel.app**

## For moviegoers

### Book seats in the 3D cinema (`/movies`)
1. Choose a showtime from the bar at the top.
2. Tap seats on the map. Red seats are free, dark seats are taken, and green seats are yours. You can pick up to 8.
3. Tap **View from seat**. The camera flies into your seat so you can see the screen from there. You can switch between your seats.
4. Your seats are now **held for 5 minutes**. Nobody else can take them while the countdown runs.
5. Enter your name and phone number and tap **Book**.
6. You get a ticket with a **booking code** (for example `AV-7K4QX2`) and a **QR code**. Tap **Open your ticket page** and bookmark it.

If someone else books a seat while you're choosing, it greys out within a few seconds. If you go back or the hold runs out, your held seats are released.

### Book on the classic seat map (`/`, then choose a show)
- Use **Find best seats**: choose how many people, and Avenza picks the best block of seats together.
- Keyboard: use the arrow keys to move, Enter or Space to select and Escape to clear. Screen readers announce every seat and change.

### Find your tickets (`/tickets`)
- **One ticket:** type its booking code.
- **Booked on this device:** tickets you booked in this browser are listed automatically.
- **All bookings on your number:** enter your phone number and any one of your booking codes.

If SMS is switched on, you also get a text with your booking code and ticket link.

At the venue, show the QR code. Each ticket admits you once.

## For organizers (`/admin`)

Sign in with the admin key, which is set as `ADMIN_KEY` in the hosting settings.

- **Dashboard:** tickets sold, revenue and seats left for every show.
- **Add a hall:** set the rows, seats per row and aisle positions, premium and recliner rows, and blocked and wheelchair seats.
- **Add a show:** set the title, hall, time (IST) and base price. Premium seats cost 1.4× the base price and recliners 1.8×.
- **Hide or publish** a show.
- **Check in:** type or scan a booking code at the door. The result is **ADMIT**, **ALREADY USED** or **NOT VALID**.
- **Cancel** a booking. Only organizers can do this, and the seats become free right away.

## Turning on SMS confirmations (organizer)
1. Create a free account at twilio.com. On a trial account, verify each phone number you want to text under Verified Caller IDs.
2. Get a Twilio phone number, then copy the **Account SID** and **Auth Token** from Twilio Console → Account info.
3. In Vercel → Settings → Environment Variables, add `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_FROM` (your Twilio number, like `+15551234567`). Optionally add `APP_URL` = `https://avenza-seats.vercel.app`.
4. Redeploy. `/admin` shows "SMS confirmations: on".

## Coming next
Online payment (Razorpay).
