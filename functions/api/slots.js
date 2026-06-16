import { ensureSchema, getMonthBounds, json, safeDatabaseError } from '../_lib/utils.js';

export async function onRequestGet(context) {
  try {
    await ensureSchema(context.env.DB);
    const url = new URL(context.request.url);
    const { start, end, month } = getMonthBounds(url.searchParams.get('month'));
    const today = new Date().toISOString().slice(0, 10);
    const effectiveStart = start < today ? today : start;

    const { results } = await context.env.DB.prepare(`
      SELECT id, date, time, status
      FROM slots
      WHERE date >= ? AND date < ? AND status = 'available'
      ORDER BY date ASC, time ASC
    `).bind(effectiveStart, end).all();

    return json({ ok: true, month, slots: results || [] });
  } catch (error) {
    return safeDatabaseError(error);
  }
}
