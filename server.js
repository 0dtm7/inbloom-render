import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cron from 'node-cron';
import pg from 'pg';

const { Pool } = pg;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'inbloom2026';
const CABINET = '119';
const ADDRESS = 'Сургут, ул. Энергетиков, 20';

const SERVICES = {
  correction: { title: 'Коррекция бровей', price: 600 },
  tinting: { title: 'Окрашивание бровей', price: 800 },
  correction_tinting: { title: 'Коррекция + окрашивание', price: 900 },
  full_complex: { title: 'Коррекция + окрашивание + ламинирование', price: 1000 }
};

const STATUSES = new Set(['new', 'confirmed', 'cancelled', 'done']);
const SOURCES = new Set(['site', 'avito', 'manual']);
const SLOT_STATUSES = new Set(['available', 'booked', 'closed']);

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL ? { rejectUnauthorized: false } : false
});

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

function jsonError(res, message, status = 400) {
  return res.status(status).json({ ok: false, error: message });
}

function sanitize(value, max = 500) {
  return String(value ?? '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function isAdmin(req) {
  return (req.header('x-admin-password') || '') === ADMIN_PASSWORD;
}

function requireAdmin(req, res, next) {
  if (!isAdmin(req)) return jsonError(res, 'Неверный пароль администратора.', 401);
  return next();
}

function todayIsoInSurgut() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Yekaterinburg',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

function addDaysIso(dateIso, days) {
  const date = new Date(`${dateIso}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function getMonthBounds(month) {
  const raw = sanitize(month, 7);
  const match = /^\d{4}-\d{2}$/.test(raw) ? raw : todayIsoInSurgut().slice(0, 7);
  const start = `${match}-01`;
  const date = new Date(`${start}T00:00:00.000Z`);
  date.setUTCMonth(date.getUTCMonth() + 1);
  return { month: match, start, end: date.toISOString().slice(0, 10) };
}

function validateBookingPayload(payload, options = {}) {
  const { allowManual = false, requireSlot = false } = options;
  const name = sanitize(payload.name, 80);
  const phone = sanitize(payload.phone, 40);
  const serviceKey = sanitize(payload.service, 60);
  const comment = sanitize(payload.comment, 600);
  const source = allowManual ? sanitize(payload.source || 'manual', 20) : 'site';
  const status = allowManual ? sanitize(payload.status || 'confirmed', 20) : 'new';
  const slotIdRaw = payload.slotId ?? payload.slot_id ?? null;
  const slotId = slotIdRaw === null || slotIdRaw === '' ? null : Number.parseInt(String(slotIdRaw), 10);
  const date = sanitize(payload.date, 20);
  const time = sanitize(payload.time, 20);

  if (name.length < 2) return { error: 'Введите имя клиента.' };
  if (phone.length < 5) return { error: 'Введите номер телефона.' };
  if (!SERVICES[serviceKey]) return { error: 'Выберите услугу из списка.' };
  if (!SOURCES.has(source)) return { error: 'Некорректный источник записи.' };
  if (!STATUSES.has(status)) return { error: 'Некорректный статус записи.' };
  if (requireSlot && (!Number.isInteger(slotId) || slotId <= 0)) return { error: 'Выберите свободное время из расписания.' };

  if (!slotId) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: 'Выберите дату записи.' };
    if (!/^\d{2}:\d{2}$/.test(time)) return { error: 'Выберите время записи.' };
  }

  const service = SERVICES[serviceKey];
  return {
    value: {
      slotId: Number.isInteger(slotId) && slotId > 0 ? slotId : null,
      name,
      phone,
      serviceKey,
      serviceTitle: service.title,
      price: service.price,
      date,
      time,
      comment,
      source,
      status
    }
  };
}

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

function escapeTelegramHtml(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function formatDate(dateString) {
  const [year, month, day] = String(dateString || '').split('-');
  if (!year || !month || !day) return dateString || 'не указана';
  return `${day}.${month}.${year}`;
}

function buildTelegramMessage(booking, options = {}) {
  const source = options.source || booking.source || 'site';
  const title = options.title || (source === 'site' ? '🌸 Новая заявка INBLOOM' : '🌸 Новая запись INBLOOM');
  const sourceLabel = { site: 'Сайт', avito: 'Авито', manual: 'Вручную' }[source] || source;
  const lines = [
    `<b>${title}</b>`,
    '',
    `👤 <b>Имя:</b> ${escapeTelegramHtml(booking.name)}`,
    `📞 <b>Телефон:</b> ${escapeTelegramHtml(booking.phone)}`,
    `💜 <b>Услуга:</b> ${escapeTelegramHtml(booking.serviceTitle)}`,
    `💸 <b>Цена:</b> ${escapeTelegramHtml(booking.price)} ₽`,
    `📅 <b>Дата:</b> ${escapeTelegramHtml(formatDate(booking.date))}`,
    `🕒 <b>Время:</b> ${escapeTelegramHtml(booking.time)}`,
    `📍 <b>Адрес:</b> ${escapeTelegramHtml(ADDRESS)}`,
    `🚪 <b>Кабинет:</b> ${CABINET}`,
    `📌 <b>Источник:</b> ${escapeTelegramHtml(sourceLabel)}`
  ];
  if (booking.comment) lines.push(`💬 <b>Комментарий:</b> ${escapeTelegramHtml(booking.comment)}`);
  return lines.join('\n');
}

async function sendTelegramMessage(text) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return { ok: false, skipped: true, error: 'Telegram не настроен.' };

  const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ok === false) return { ok: false, error: data.description || 'Telegram error' };
  return { ok: true };
}

async function ensureSchema() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not configured');
  await pool.query(`
    CREATE TABLE IF NOT EXISTS slots (
      id SERIAL PRIMARY KEY,
      date TEXT NOT NULL,
      time TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'available',
      note TEXT DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(date, time)
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id SERIAL PRIMARY KEY,
      slot_id INTEGER REFERENCES slots(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      service_key TEXT NOT NULL,
      service_title TEXT NOT NULL,
      price INTEGER NOT NULL,
      date TEXT NOT NULL,
      time TEXT NOT NULL,
      comment TEXT DEFAULT '',
      source TEXT NOT NULL DEFAULT 'site',
      status TEXT NOT NULL DEFAULT 'new',
      reminder_sent_at TIMESTAMPTZ DEFAULT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    ALTER TABLE bookings ADD COLUMN IF NOT EXISTS slot_id INTEGER REFERENCES slots(id) ON DELETE SET NULL;
    ALTER TABLE bookings ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'site';
    ALTER TABLE bookings ADD COLUMN IF NOT EXISTS reminder_sent_at TIMESTAMPTZ DEFAULT NULL;

    CREATE INDEX IF NOT EXISTS idx_slots_date_time ON slots(date, time);
    CREATE INDEX IF NOT EXISTS idx_slots_status ON slots(status);
    CREATE INDEX IF NOT EXISTS idx_bookings_date_time ON bookings(date, time);
    CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);
    CREATE INDEX IF NOT EXISTS idx_bookings_created_at ON bookings(created_at);
    CREATE INDEX IF NOT EXISTS idx_bookings_slot_id ON bookings(slot_id);
    CREATE INDEX IF NOT EXISTS idx_bookings_reminder ON bookings(date, reminder_sent_at);
  `);
}

async function withDb(res, fn) {
  try {
    await ensureSchema();
    return await fn();
  } catch (error) {
    console.error(error);
    return jsonError(res, 'Ошибка базы данных. Проверь DATABASE_URL в Render и Neon.', 500);
  }
}

app.get('/health', (req, res) => res.json({ ok: true, service: 'inbloom', time: new Date().toISOString() }));

app.get('/api/bookings', (req, res) => {
  res.json({ ok: true, services: Object.entries(SERVICES).map(([key, value]) => ({ key, ...value })) });
});

app.get('/api/slots', async (req, res) => withDb(res, async () => {
  const { month, start, end } = getMonthBounds(req.query.month);
  const today = todayIsoInSurgut();
  const effectiveStart = start < today ? today : start;
  const { rows } = await pool.query(
    `SELECT id, date, time, status FROM slots WHERE date >= $1 AND date < $2 AND status = 'available' ORDER BY date ASC, time ASC`,
    [effectiveStart, end]
  );
  return res.json({ ok: true, month, slots: rows });
}));

app.post('/api/bookings', async (req, res) => withDb(res, async () => {
  const validated = validateBookingPayload(req.body, { requireSlot: true });
  if (validated.error) return jsonError(res, validated.error, 400);
  const booking = validated.value;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const slotResult = await client.query(
      `UPDATE slots SET status = 'booked', updated_at = NOW() WHERE id = $1 AND status = 'available' RETURNING id, date, time`,
      [booking.slotId]
    );
    if (!slotResult.rowCount) {
      await client.query('ROLLBACK');
      return jsonError(res, 'Это время уже занято. Выберите другой слот.', 409);
    }
    const slot = slotResult.rows[0];
    const insert = await client.query(
      `INSERT INTO bookings (slot_id, name, phone, service_key, service_title, price, date, time, comment, source, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'site','new') RETURNING id`,
      [slot.id, booking.name, booking.phone, booking.serviceKey, booking.serviceTitle, booking.price, slot.date, slot.time, booking.comment]
    );
    await client.query('COMMIT');
    const id = insert.rows[0].id;
    sendTelegramMessage(buildTelegramMessage({ ...booking, id, date: slot.date, time: slot.time, source: 'site' }, { source: 'site' })).catch(console.error);
    return res.json({ ok: true, bookingId: id, message: 'Заявка отправлена. Адрес записи: ул. Энергетиков, 20, 119 кабинет. Скоро с вами свяжутся для подтверждения.' });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}));

app.get('/api/admin/bookings', requireAdmin, async (req, res) => withDb(res, async () => {
  const { rows } = await pool.query(`
    SELECT id, slot_id AS "slotId", name, phone, service_key AS "serviceKey", service_title AS "serviceTitle", price, date, time, comment, source, status, reminder_sent_at AS "reminderSentAt", created_at AS "createdAt", updated_at AS "updatedAt"
    FROM bookings
    ORDER BY date ASC, time ASC, id DESC
  `);
  return res.json({ ok: true, bookings: rows });
}));

app.post('/api/admin/bookings', requireAdmin, async (req, res) => withDb(res, async () => {
  const validated = validateBookingPayload(req.body, { allowManual: true });
  if (validated.error) return jsonError(res, validated.error, 400);
  const booking = validated.value;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let slot;
    if (booking.slotId) {
      const slotResult = await client.query(
        `UPDATE slots SET status = 'booked', updated_at = NOW() WHERE id = $1 AND status = 'available' RETURNING id, date, time`,
        [booking.slotId]
      );
      if (!slotResult.rowCount) {
        await client.query('ROLLBACK');
        return jsonError(res, 'Это время уже занято. Выберите другой слот.', 409);
      }
      slot = slotResult.rows[0];
    } else {
      const existing = await client.query(`SELECT id, date, time, status FROM slots WHERE date = $1 AND time = $2 FOR UPDATE`, [booking.date, booking.time]);
      if (existing.rowCount && existing.rows[0].status === 'booked') {
        await client.query('ROLLBACK');
        return jsonError(res, 'На это время уже есть запись. Выберите другой слот.', 409);
      }
      if (!existing.rowCount) {
        const created = await client.query(
          `INSERT INTO slots (date, time, status, note) VALUES ($1,$2,'booked','ручная запись') RETURNING id, date, time`,
          [booking.date, booking.time]
        );
        slot = created.rows[0];
      } else {
        const updated = await client.query(`UPDATE slots SET status = 'booked', updated_at = NOW() WHERE id = $1 RETURNING id, date, time`, [existing.rows[0].id]);
        slot = updated.rows[0];
      }
    }
    const insert = await client.query(
      `INSERT INTO bookings (slot_id, name, phone, service_key, service_title, price, date, time, comment, source, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [slot.id, booking.name, booking.phone, booking.serviceKey, booking.serviceTitle, booking.price, slot.date, slot.time, booking.comment, booking.source, booking.status]
    );
    await client.query('COMMIT');
    const id = insert.rows[0].id;
    sendTelegramMessage(buildTelegramMessage({ ...booking, id, date: slot.date, time: slot.time }, { source: booking.source, title: '🌸 Запись добавлена в INBLOOM' })).catch(console.error);
    return res.json({ ok: true, id });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}));

app.patch('/api/admin/bookings/:id', requireAdmin, async (req, res) => withDb(res, async () => {
  const id = Number.parseInt(req.params.id, 10);
  const status = sanitize(req.body.status, 30);
  if (!Number.isInteger(id) || id <= 0) return jsonError(res, 'Некорректный id заявки.', 400);
  if (!STATUSES.has(status)) return jsonError(res, 'Некорректный статус заявки.', 400);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existing = await client.query('SELECT id, slot_id AS "slotId" FROM bookings WHERE id = $1', [id]);
    if (!existing.rowCount) {
      await client.query('ROLLBACK');
      return jsonError(res, 'Заявка не найдена.', 404);
    }
    await client.query('UPDATE bookings SET status = $1, updated_at = NOW() WHERE id = $2', [status, id]);
    if (existing.rows[0].slotId) {
      await client.query('UPDATE slots SET status = $1, updated_at = NOW() WHERE id = $2', [status === 'cancelled' ? 'available' : 'booked', existing.rows[0].slotId]);
    }
    await client.query('COMMIT');
    return res.json({ ok: true });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}));

app.delete('/api/admin/bookings/:id', requireAdmin, async (req, res) => withDb(res, async () => {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id <= 0) return jsonError(res, 'Некорректный id заявки.', 400);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existing = await client.query('SELECT id, slot_id AS "slotId" FROM bookings WHERE id = $1', [id]);
    if (!existing.rowCount) {
      await client.query('ROLLBACK');
      return jsonError(res, 'Заявка не найдена.', 404);
    }
    await client.query('DELETE FROM bookings WHERE id = $1', [id]);
    if (existing.rows[0].slotId) await client.query(`UPDATE slots SET status = 'available', updated_at = NOW() WHERE id = $1`, [existing.rows[0].slotId]);
    await client.query('COMMIT');
    return res.json({ ok: true });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}));

app.get('/api/admin/slots', requireAdmin, async (req, res) => withDb(res, async () => {
  const { month, start, end } = getMonthBounds(req.query.month);
  const { rows } = await pool.query(`
    SELECT s.id, s.date, s.time, s.status, s.note, b.id AS "bookingId", b.name AS "bookingName", b.phone AS "bookingPhone", b.service_title AS "serviceTitle", b.source, b.status AS "bookingStatus"
    FROM slots s
    LEFT JOIN bookings b ON b.slot_id = s.id AND b.status != 'cancelled'
    WHERE s.date >= $1 AND s.date < $2
    ORDER BY s.date ASC, s.time ASC, s.id ASC
  `, [start, end]);
  return res.json({ ok: true, month, slots: rows });
}));

app.post('/api/admin/slots', requireAdmin, async (req, res) => withDb(res, async () => {
  const mode = sanitize(req.body.mode || 'single', 20);
  if (mode === 'bulk') {
    const startDate = sanitize(req.body.startDate, 20);
    const endDate = sanitize(req.body.endDate, 20);
    const times = parseTimes(req.body.times);
    const weekdays = Array.isArray(req.body.weekdays) ? req.body.weekdays.map(Number) : [1, 2, 3, 4, 5, 6, 7];
    const note = sanitize(req.body.note, 220);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) return jsonError(res, 'Укажите период расписания.', 400);
    if (!times.length) return jsonError(res, 'Укажите хотя бы одно время.', 400);
    let created = 0;
    let skipped = 0;
    for (const date of dateRange(startDate, endDate)) {
      if (!weekdays.includes(weekdayIso(date))) continue;
      for (const time of times) {
        const result = await pool.query(
          `INSERT INTO slots (date, time, status, note) VALUES ($1,$2,'available',$3) ON CONFLICT(date,time) DO NOTHING`,
          [date, time, note]
        );
        if (result.rowCount) created += 1;
        else skipped += 1;
      }
    }
    return res.json({ ok: true, created, skipped });
  }
  return jsonError(res, 'Используй создание графика через период и время.', 400);
}));

app.patch('/api/admin/slots/:id', requireAdmin, async (req, res) => withDb(res, async () => {
  const id = Number.parseInt(req.params.id, 10);
  const status = sanitize(req.body.status, 20);
  const note = sanitize(req.body.note, 220);
  if (!Number.isInteger(id) || id <= 0) return jsonError(res, 'Некорректный id слота.', 400);
  if (!SLOT_STATUSES.has(status)) return jsonError(res, 'Некорректный статус слота.', 400);
  const result = await pool.query('UPDATE slots SET status = $1, note = $2, updated_at = NOW() WHERE id = $3 RETURNING id', [status, note, id]);
  if (!result.rowCount) return jsonError(res, 'Слот не найден.', 404);
  return res.json({ ok: true });
}));

app.delete('/api/admin/slots/:id', requireAdmin, async (req, res) => withDb(res, async () => {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id <= 0) return jsonError(res, 'Некорректный id слота.', 400);
  const active = await pool.query(`SELECT id FROM bookings WHERE slot_id = $1 AND status != 'cancelled' LIMIT 1`, [id]);
  if (active.rowCount) return jsonError(res, 'Нельзя удалить слот с активной записью. Сначала отмените заявку.', 409);
  const result = await pool.query('DELETE FROM slots WHERE id = $1', [id]);
  if (!result.rowCount) return jsonError(res, 'Слот не найден.', 404);
  return res.json({ ok: true });
}));

app.post('/api/admin/test-telegram', requireAdmin, async (req, res) => {
  const result = await sendTelegramMessage('<b>🌸 INBLOOM</b>\n\nТестовое уведомление работает. Новые заявки, ручные записи и напоминания будут приходить в Telegram.');
  if (!result.ok) return jsonError(res, result.error || 'Не удалось отправить сообщение в Telegram.', 500);
  return res.json({ ok: true, message: 'Тестовое сообщение отправлено в Telegram.' });
});

async function sendTomorrowReminders() {
  await ensureSchema();
  const tomorrow = addDaysIso(todayIsoInSurgut(), 1);
  const { rows } = await pool.query(`
    SELECT id, name, phone, service_title AS "serviceTitle", price, date, time, comment, source
    FROM bookings
    WHERE date = $1 AND status IN ('new', 'confirmed') AND reminder_sent_at IS NULL
    ORDER BY time ASC
  `, [tomorrow]);
  let sent = 0;
  for (const booking of rows) {
    const ok = await sendTelegramMessage(buildTelegramMessage(booking, { source: booking.source, title: '⏰ Напоминание INBLOOM: запись завтра' }));
    if (ok.ok) {
      await pool.query('UPDATE bookings SET reminder_sent_at = NOW(), updated_at = NOW() WHERE id = $1', [booking.id]);
      sent += 1;
    }
  }
  return { date: tomorrow, sent, total: rows.length };
}

app.post('/api/admin/send-reminders', requireAdmin, async (req, res) => withDb(res, async () => {
  const result = await sendTomorrowReminders();
  return res.json({ ok: true, ...result });
}));

cron.schedule('0 10 * * *', () => {
  sendTomorrowReminders().catch((error) => console.error('Reminder cron error', error));
}, { timezone: 'Asia/Yekaterinburg' });

app.use(express.static(path.join(__dirname, 'dist')));
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'dist', 'index.html'));
});

ensureSchema()
  .then(() => {
    app.listen(PORT, () => console.log(`INBLOOM Render server started on port ${PORT}`));
  })
  .catch((error) => {
    console.error('Failed to start INBLOOM server:', error);
    process.exit(1);
  });
