function escapeTelegramHtml(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function formatDate(dateString) {
  const [year, month, day] = String(dateString || '').split('-');
  if (!year || !month || !day) return dateString || 'не указана';
  return `${day}.${month}.${year}`;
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

async function ensureSchema(db) {
  await db.prepare("ALTER TABLE bookings ADD COLUMN source TEXT NOT NULL DEFAULT 'site'").run().catch(() => {});
  await db.prepare('ALTER TABLE bookings ADD COLUMN reminder_sent_at TEXT DEFAULT NULL').run().catch(() => {});
}

function buildReminderMessage(booking) {
  const sourceLabel = { site: 'Сайт', avito: 'Авито', manual: 'Вручную' }[booking.source] || booking.source || 'Сайт';
  const lines = [
    '<b>⏰ Напоминание INBLOOM: запись завтра</b>',
    '',
    `👤 <b>Имя:</b> ${escapeTelegramHtml(booking.name)}`,
    `📞 <b>Телефон:</b> ${escapeTelegramHtml(booking.phone)}`,
    `💜 <b>Услуга:</b> ${escapeTelegramHtml(booking.serviceTitle)}`,
    `💸 <b>Цена:</b> ${escapeTelegramHtml(booking.price)} ₽`,
    `📅 <b>Дата:</b> ${escapeTelegramHtml(formatDate(booking.date))}`,
    `🕒 <b>Время:</b> ${escapeTelegramHtml(booking.time)}`,
    '📍 <b>Адрес:</b> Сургут, ул. Энергетиков, 20',
    '🚪 <b>Кабинет:</b> 119',
    `📌 <b>Источник:</b> ${escapeTelegramHtml(sourceLabel)}`
  ];
  if (booking.comment) lines.push(`💬 <b>Комментарий:</b> ${escapeTelegramHtml(booking.comment)}`);
  return lines.join('\n');
}

async function sendTelegramMessage(env, text) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
    console.log('Telegram secrets are not configured');
    return false;
  }

  const response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      chat_id: env.TELEGRAM_CHAT_ID,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ok === false) {
    console.log('Telegram error', JSON.stringify(data));
    return false;
  }
  return true;
}

async function sendTomorrowReminders(env) {
  await ensureSchema(env.DB);
  const tomorrow = addDaysIso(todayIsoInSurgut(), 1);
  const { results } = await env.DB.prepare(`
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
    const ok = await sendTelegramMessage(env, buildReminderMessage(booking));
    if (ok) {
      await env.DB.prepare('UPDATE bookings SET reminder_sent_at = ?, updated_at = ? WHERE id = ?')
        .bind(now, now, booking.id)
        .run();
      sent += 1;
    }
  }
  console.log(`INBLOOM reminders for ${tomorrow}: ${sent}/${bookings.length}`);
  return { date: tomorrow, sent, total: bookings.length };
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(sendTomorrowReminders(env));
  },

  async fetch(request, env) {
    if (request.method !== 'POST') {
      return new Response('INBLOOM reminders worker', { status: 200 });
    }
    const result = await sendTomorrowReminders(env);
    return new Response(JSON.stringify({ ok: true, ...result }), {
      headers: { 'content-type': 'application/json; charset=utf-8' }
    });
  }
};
