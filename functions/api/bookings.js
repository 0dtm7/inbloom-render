import { ensureSchema, getSlotById, json, safeDatabaseError, validateBookingPayload } from '../_lib/utils.js';
import { notifyBookingInTelegram } from '../_lib/telegram.js';

export async function onRequestOptions() {
  return json({ ok: true });
}

export async function onRequestPost(context) {
  try {
    await ensureSchema(context.env.DB);

    let payload;
    try {
      payload = await context.request.json();
    } catch {
      return json({ ok: false, error: 'Некорректные данные формы.' }, 400);
    }

    const validated = validateBookingPayload(payload, { requireSlot: true });
    if (validated.error) return json({ ok: false, error: validated.error }, 400);

    const booking = validated.value;
    const slot = await getSlotById(context.env.DB, booking.slotId);
    if (!slot) return json({ ok: false, error: 'Выбранное время не найдено.' }, 404);
    if (slot.status !== 'available') return json({ ok: false, error: 'Это время уже занято. Выберите другой слот.' }, 409);

    const now = new Date().toISOString();
    const reserve = await context.env.DB.prepare(`
      UPDATE slots SET status = 'booked', updated_at = ?
      WHERE id = ? AND status = 'available'
    `).bind(now, slot.id).run();

    if (!reserve.meta?.changes) {
      return json({ ok: false, error: 'Это время уже занято. Выберите другой слот.' }, 409);
    }

    const result = await context.env.DB.prepare(`
      INSERT INTO bookings
        (slot_id, name, phone, service_key, service_title, price, date, time, comment, source, status, reminder_sent_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'site', 'new', NULL, ?, ?)
    `)
      .bind(
        slot.id,
        booking.name,
        booking.phone,
        booking.serviceKey,
        booking.serviceTitle,
        booking.price,
        slot.date,
        slot.time,
        booking.comment,
        now,
        now
      )
      .run();

    const bookingId = result.meta?.last_row_id ?? null;
    context.waitUntil(notifyBookingInTelegram(context.env, {
      ...booking,
      id: bookingId,
      source: 'site',
      date: slot.date,
      time: slot.time
    }, { source: 'site' }));

    return json({
      ok: true,
      message: 'Заявка отправлена. Адрес записи: ул. Энергетиков, 20, 119 кабинет. Скоро с вами свяжутся для подтверждения.',
      bookingId
    });
  } catch (error) {
    return safeDatabaseError(error);
  }
}

export async function onRequestGet() {
  return json({
    ok: true,
    services: [
      { key: 'correction', title: 'Коррекция бровей', price: 600 },
      { key: 'tinting', title: 'Окрашивание бровей', price: 800 },
      { key: 'correction_tinting', title: 'Коррекция + окрашивание', price: 900 },
      { key: 'full_complex', title: 'Коррекция + окрашивание + ламинирование', price: 1000 }
    ]
  });
}
