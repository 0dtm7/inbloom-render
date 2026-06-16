import { ensureSchema, json, requireAdmin, safeDatabaseError, sanitize, SLOT_STATUSES } from '../../../_lib/utils.js';

function getId(context) {
  const id = Number.parseInt(context.params?.id, 10);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function onRequestPatch(context) {
  const adminError = requireAdmin(context);
  if (adminError) return adminError;
  const id = getId(context);
  if (!id) return json({ ok: false, error: 'Некорректный id слота.' }, 400);

  try {
    await ensureSchema(context.env.DB);
    const payload = await context.request.json().catch(() => ({}));
    const status = sanitize(payload.status, 20);
    const note = sanitize(payload.note, 220);
    if (!SLOT_STATUSES.has(status)) return json({ ok: false, error: 'Некорректный статус слота.' }, 400);

    const now = new Date().toISOString();
    const result = await context.env.DB.prepare('UPDATE slots SET status = ?, note = ?, updated_at = ? WHERE id = ?')
      .bind(status, note, now, id)
      .run();
    if (!result.meta?.changes) return json({ ok: false, error: 'Слот не найден.' }, 404);
    return json({ ok: true });
  } catch (error) {
    return safeDatabaseError(error);
  }
}

export async function onRequestDelete(context) {
  const adminError = requireAdmin(context);
  if (adminError) return adminError;
  const id = getId(context);
  if (!id) return json({ ok: false, error: 'Некорректный id слота.' }, 400);

  try {
    await ensureSchema(context.env.DB);
    const hasBooking = await context.env.DB.prepare('SELECT id FROM bookings WHERE slot_id = ? AND status != \'cancelled\' LIMIT 1').bind(id).first();
    if (hasBooking) return json({ ok: false, error: 'Нельзя удалить слот с активной записью. Сначала отмените заявку.' }, 409);

    const result = await context.env.DB.prepare('DELETE FROM slots WHERE id = ?').bind(id).run();
    if (!result.meta?.changes) return json({ ok: false, error: 'Слот не найден.' }, 404);
    return json({ ok: true });
  } catch (error) {
    return safeDatabaseError(error);
  }
}
