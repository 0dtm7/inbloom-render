import { ensureSchema, getMonthBounds, json, requireAdmin, safeDatabaseError, sanitize, validateSlotPayload } from '../../_lib/utils.js';

function dateRange(start, end) {
  const out = [];
  const current = new Date(`${start}T00:00:00.000Z`);
  const last = new Date(`${end}T00:00:00.000Z`);
  while (current <= last) {
    out.push(current.toISOString().slice(0, 10));
    current.setUTCDate(current.getUTCDate() + 1);
  }
  return out;
}

function weekdayIso(dateIso) {
  const d = new Date(`${dateIso}T00:00:00.000Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

function parseTimes(value) {
  return String(value || '')
    .split(/[\s,;]+/g)
    .map((item) => item.trim())
    .filter(Boolean)
    .filter((item, index, array) => /^\d{2}:\d{2}$/.test(item) && array.indexOf(item) === index)
    .sort();
}

export async function onRequestGet(context) {
  const adminError = requireAdmin(context);
  if (adminError) return adminError;

  try {
    await ensureSchema(context.env.DB);
    const url = new URL(context.request.url);
    const { month, start, end } = getMonthBounds(url.searchParams.get('month'));

    const { results } = await context.env.DB.prepare(`
      SELECT
        s.id,
        s.date,
        s.time,
        s.status,
        s.note,
        b.id AS bookingId,
        b.name AS bookingName,
        b.phone AS bookingPhone,
        b.service_title AS serviceTitle,
        b.source AS source,
        b.status AS bookingStatus
      FROM slots s
      LEFT JOIN bookings b ON b.slot_id = s.id AND b.status != 'cancelled'
      WHERE s.date >= ? AND s.date < ?
      ORDER BY s.date ASC, s.time ASC, s.id ASC
    `).bind(start, end).all();

    return json({ ok: true, month, slots: results || [] });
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
    try { payload = await context.request.json(); } catch { return json({ ok: false, error: 'Некорректные данные.' }, 400); }

    const mode = sanitize(payload.mode || 'single', 20);
    const now = new Date().toISOString();

    if (mode === 'bulk') {
      const startDate = sanitize(payload.startDate, 20);
      const endDate = sanitize(payload.endDate, 20);
      const times = parseTimes(payload.times);
      const weekdays = Array.isArray(payload.weekdays) ? payload.weekdays.map(Number) : [1, 2, 3, 4, 5, 6, 7];
      const note = sanitize(payload.note, 220);

      if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
        return json({ ok: false, error: 'Укажите период расписания.' }, 400);
      }
      if (!times.length) return json({ ok: false, error: 'Укажите хотя бы одно время.' }, 400);

      let created = 0;
      let skipped = 0;
      for (const date of dateRange(startDate, endDate)) {
        if (!weekdays.includes(weekdayIso(date))) continue;
        for (const time of times) {
          const result = await context.env.DB.prepare(`
            INSERT OR IGNORE INTO slots (date, time, status, note, created_at, updated_at)
            VALUES (?, ?, 'available', ?, ?, ?)
          `).bind(date, time, note, now, now).run();
          if (result.meta?.changes) created += 1;
          else skipped += 1;
        }
      }
      return json({ ok: true, created, skipped });
    }

    const validated = validateSlotPayload(payload);
    if (validated.error) return json({ ok: false, error: validated.error }, 400);
    const slot = validated.value;

    const result = await context.env.DB.prepare(`
      INSERT INTO slots (date, time, status, note, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(date, time) DO UPDATE SET status = excluded.status, note = excluded.note, updated_at = excluded.updated_at
    `).bind(slot.date, slot.time, slot.status, slot.note, now, now).run();

    return json({ ok: true, changes: result.meta?.changes ?? 0 });
  } catch (error) {
    return safeDatabaseError(error);
  }
}
