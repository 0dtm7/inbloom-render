import { ensureSchema, json, requireAdmin, safeDatabaseError, sanitize, STATUSES } from '../../../_lib/utils.js';

function getId(context) {
  const raw = context.params?.id;
  const id = Number.parseInt(raw, 10);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function onRequestPatch(context) {
  const adminError = requireAdmin(context);
  if (adminError) return adminError;
  const id = getId(context);
  if (!id) return json({ ok: false, error: 'Некорректный id заявки.' }, 400);

  let payload;
  try { payload = await context.request.json(); } catch { return json({ ok: false, error: 'Некорректные данные.' }, 400); }

  const status = sanitize(payload.status, 30);
  if (!STATUSES.has(status)) return json({ ok: false, error: 'Некорректный статус заявки.' }, 400);

  try {
    await ensureSchema(context.env.DB);
    const existing = await context.env.DB.prepare('SELECT id, slot_id AS slotId FROM bookings WHERE id = ?').bind(id).first();
    if (!existing) return json({ ok: false, error: 'Заявка не найдена.' }, 404);

    const now = new Date().toISOString();
    await context.env.DB.prepare('UPDATE bookings SET status = ?, updated_at = ? WHERE id = ?').bind(status, now, id).run();

    if (existing.slotId) {
      const slotStatus = status === 'cancelled' ? 'available' : 'booked';
      await context.env.DB.prepare('UPDATE slots SET status = ?, updated_at = ? WHERE id = ?').bind(slotStatus, now, existing.slotId).run();
    }

    return json({ ok: true });
  } catch (error) {
    return safeDatabaseError(error);
  }
}

export async function onRequestDelete(context) {
  const adminError = requireAdmin(context);
  if (adminError) return adminError;
  const id = getId(context);
  if (!id) return json({ ok: false, error: 'Некорректный id заявки.' }, 400);

  try {
    await ensureSchema(context.env.DB);
    const existing = await context.env.DB.prepare('SELECT id, slot_id AS slotId FROM bookings WHERE id = ?').bind(id).first();
    if (!existing) return json({ ok: false, error: 'Заявка не найдена.' }, 404);

    await context.env.DB.prepare('DELETE FROM bookings WHERE id = ?').bind(id).run();
    if (existing.slotId) {
      await context.env.DB.prepare('UPDATE slots SET status = \'available\', updated_at = ? WHERE id = ?').bind(new Date().toISOString(), existing.slotId).run();
    }
    return json({ ok: true });
  } catch (error) {
    return safeDatabaseError(error);
  }
}
