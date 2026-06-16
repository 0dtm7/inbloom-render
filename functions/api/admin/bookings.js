import { createOrGetSlot, ensureSchema, getSlotById, json, requireAdmin, safeDatabaseError, validateBookingPayload } from '../../_lib/utils.js';
import { notifyBookingInTelegram } from '../../_lib/telegram.js';

export async function onRequestGet(context) {
  const adminError = requireAdmin(context);
  if (adminError) return adminError;

  try {
    await ensureSchema(context.env.DB);
    const { results } = await context.env.DB.prepare(`
      SELECT
        id,
        slot_id AS slotId,
        name,
        phone,
        service_key AS serviceKey,
        service_title AS serviceTitle,
        price,
        date,
        time,
        comment,
        source,
        status,
        reminder_sent_at AS reminderSentAt,
        created_at AS createdAt,
        updated_at AS updatedAt
      FROM bookings
      ORDER BY date ASC, time ASC, id DESC
    `).all();

    return json({ ok: true, bookings: results || [] });
  } catch (error) {
    return safeDatabaseError(error);
  }
}

export async function onRequestPost(context) {
  const adminError = requireAdmin(context);
  if (adminError) return adminError;

  try {
    await ensureSchema(context.env.DB);
    let payload;
    try { payload = await context.request.json(); } catch { return json({ ok: false, error: 'Некорректные данные формы.' }, 400); }

    const validated = validateBookingPayload(payload, { allowManual: true });
    if (validated.error) return json({ ok: false, error: validated.error }, 400);

    const booking = validated.value;
    let slot;

    if (booking.slotId) {
      slot = await getSlotById(context.env.DB, booking.slotId);
      if (!slot) return json({ ok: false, error: 'Выбранное время не найдено.' }, 404);
      if (slot.status !== 'available') return json({ ok: false, error: 'Это время уже занято. Выберите другой слот.' }, 409);

      const reserve = await context.env.DB.prepare(`
        UPDATE slots SET status = 'booked', updated_at = ?
        WHERE id = ? AND status = 'available'
      `).bind(new Date().toISOString(), slot.id).run();
      if (!reserve.meta?.changes) return json({ ok: false, error: 'Это время уже занято.' }, 409);
    } else {
      slot = await createOrGetSlot(context.env.DB, booking.date, booking.time, 'booked');
      if (slot?.error === 'booked') return json({ ok: false, error: 'На это время уже есть запись. Выберите другой слот.' }, 409);
      if (!slot) return json({ ok: false, error: 'Не удалось создать слот для записи.' }, 500);
    }

    const now = new Date().toISOString();
    const result = await context.env.DB.prepare(`
      INSERT INTO bookings
        (slot_id, name, phone, service_key, service_title, price, date, time, comment, source, status, reminder_sent_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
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
        booking.source,
        booking.status,
        now,
        now
      )
      .run();

    const id = result.meta?.last_row_id ?? null;
    context.waitUntil(notifyBookingInTelegram(context.env, {
      ...booking,
      id,
      date: slot.date,
      time: slot.time
    }, { source: booking.source, title: '🌸 Запись добавлена в INBLOOM' }));

    return json({ ok: true, id });
  } catch (error) {
    return safeDatabaseError(error);
  }
}
