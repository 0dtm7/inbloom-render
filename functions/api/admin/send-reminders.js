import { addDaysIso, ensureSchema, json, requireAdmin, safeDatabaseError, todayIsoInSurgut } from '../../_lib/utils.js';
import { notifyReminderInTelegram } from '../../_lib/telegram.js';

export async function onRequestPost(context) {
  const adminError = requireAdmin(context);
  if (adminError) return adminError;

  try {
    await ensureSchema(context.env.DB);
    const tomorrow = addDaysIso(todayIsoInSurgut(), 1);
    const { results } = await context.env.DB.prepare(`
      SELECT
        id,
        name,
        phone,
        service_title AS serviceTitle,
        price,
        date,
        time,
        comment,
        source
      FROM bookings
      WHERE date = ?
        AND status IN ('new', 'confirmed')
        AND reminder_sent_at IS NULL
      ORDER BY time ASC
    `).bind(tomorrow).all();

    const bookings = results || [];
    const now = new Date().toISOString();
    let sent = 0;
    for (const booking of bookings) {
      const result = await notifyReminderInTelegram(context.env, booking);
      if (result.ok) {
        await context.env.DB.prepare('UPDATE bookings SET reminder_sent_at = ?, updated_at = ? WHERE id = ?')
          .bind(now, now, booking.id)
          .run();
        sent += 1;
      }
    }

    return json({ ok: true, date: tomorrow, sent, total: bookings.length });
  } catch (error) {
    return safeDatabaseError(error);
  }
}
