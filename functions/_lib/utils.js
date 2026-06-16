export const SERVICES = {
  correction: { title: 'Коррекция бровей', price: 600 },
  tinting: { title: 'Окрашивание бровей', price: 800 },
  correction_tinting: { title: 'Коррекция + окрашивание', price: 900 },
  full_complex: { title: 'Коррекция + окрашивание + ламинирование', price: 1000 }
};

export const STATUSES = new Set(['new', 'confirmed', 'cancelled', 'done']);
export const SOURCES = new Set(['site', 'avito', 'manual']);
export const SLOT_STATUSES = new Set(['available', 'booked', 'closed']);

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store'
    }
  });
}

export function sanitize(value, max = 500) {
  return String(value ?? '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export function getAdminPassword(env) {
  return String(env.ADMIN_PASSWORD || 'inbloom2026');
}

export function isAdmin(context) {
  const password = getAdminPassword(context.env);
  const received = context.request.headers.get('x-admin-password') || '';
  return received === password;
}

export function requireAdmin(context) {
  if (!isAdmin(context)) return json({ ok: false, error: 'Неверный пароль администратора.' }, 401);
  return null;
}

async function ensureColumn(db, sql) {
  try {
    await db.prepare(sql).run();
  } catch (error) {
    const message = String(error?.message || '');
    if (!message.includes('duplicate column name')) throw error;
  }
}

export async function ensureSchema(db) {
  if (!db) throw new Error('D1 database binding DB is not connected');

  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS slots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      time TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'available',
      note TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(date, time)
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slot_id INTEGER,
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
      reminder_sent_at TEXT DEFAULT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY(slot_id) REFERENCES slots(id)
    )`),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_slots_date_time ON slots(date, time)'),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_slots_status ON slots(status)'),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_bookings_date_time ON bookings(date, time)'),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status)'),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_bookings_created_at ON bookings(created_at)')
  ]);

  await ensureColumn(db, 'ALTER TABLE bookings ADD COLUMN source TEXT NOT NULL DEFAULT \'site\'');
  await ensureColumn(db, 'ALTER TABLE bookings ADD COLUMN slot_id INTEGER');
  await ensureColumn(db, 'ALTER TABLE bookings ADD COLUMN reminder_sent_at TEXT DEFAULT NULL');

  await db.batch([
    db.prepare('CREATE INDEX IF NOT EXISTS idx_bookings_slot_id ON bookings(slot_id)'),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_bookings_reminder ON bookings(date, reminder_sent_at)')
  ]);
}

export function todayIsoInSurgut() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Yekaterinburg',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

export function addDaysIso(dateIso, days) {
  const date = new Date(`${dateIso}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function getMonthBounds(month) {
  const raw = sanitize(month, 7);
  const match = /^\d{4}-\d{2}$/.test(raw) ? raw : todayIsoInSurgut().slice(0, 7);
  const start = `${match}-01`;
  const date = new Date(`${start}T00:00:00.000Z`);
  date.setUTCMonth(date.getUTCMonth() + 1);
  const end = date.toISOString().slice(0, 10);
  return { month: match, start, end };
}

export function validateSlotPayload(payload) {
  const date = sanitize(payload.date, 20);
  const time = sanitize(payload.time, 20);
  const status = sanitize(payload.status || 'available', 20);
  const note = sanitize(payload.note, 220);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: 'Укажите дату слота.' };
  if (!/^\d{2}:\d{2}$/.test(time)) return { error: 'Укажите время слота.' };
  if (!SLOT_STATUSES.has(status)) return { error: 'Некорректный статус слота.' };

  return { value: { date, time, status, note } };
}

export function validateBookingPayload(payload, options = {}) {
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

export async function getSlotById(db, slotId) {
  return db.prepare('SELECT id, date, time, status, note FROM slots WHERE id = ?').bind(slotId).first();
}

export async function createOrGetSlot(db, date, time, status = 'booked') {
  const now = new Date().toISOString();
  const existing = await db.prepare('SELECT id, date, time, status FROM slots WHERE date = ? AND time = ?')
    .bind(date, time)
    .first();

  if (existing?.status === 'booked') {
    return { error: 'booked', ...existing };
  }

  if (!existing) {
    await db.prepare(`
      INSERT INTO slots (date, time, status, note, created_at, updated_at)
      VALUES (?, ?, ?, '', ?, ?)
    `).bind(date, time, status, now, now).run();
    return db.prepare('SELECT id, date, time, status FROM slots WHERE date = ? AND time = ?').bind(date, time).first();
  }

  await db.prepare('UPDATE slots SET status = ?, updated_at = ? WHERE id = ?').bind(status, now, existing.id).run();
  return { ...existing, status };
}

export function safeDatabaseError(error) {
  console.error(error);
  return json({ ok: false, error: 'Ошибка базы данных. Проверь, что D1 подключена к Pages с binding name DB.' }, 500);
}
