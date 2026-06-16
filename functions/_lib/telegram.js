function escapeTelegramHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatDate(dateString) {
  const [year, month, day] = String(dateString || '').split('-');
  if (!year || !month || !day) return dateString || 'не указана';
  return `${day}.${month}.${year}`;
}

export function isTelegramConfigured(env) {
  return Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID);
}

export function buildBookingTelegramMessage(booking, options = {}) {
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
    `📍 <b>Адрес:</b> Сургут, ул. Энергетиков, 20`,
    `🚪 <b>Кабинет:</b> 119`,
    `📌 <b>Источник:</b> ${escapeTelegramHtml(sourceLabel)}`
  ];

  if (booking.comment) lines.push(`💬 <b>Комментарий:</b> ${escapeTelegramHtml(booking.comment)}`);
  return lines.join('\n');
}

export function buildReminderTelegramMessage(booking) {
  return buildBookingTelegramMessage(booking, {
    source: booking.source || 'site',
    title: '⏰ Напоминание INBLOOM: запись завтра'
  });
}

export async function sendTelegramMessage(env, message) {
  if (!isTelegramConfigured(env)) {
    return { ok: false, skipped: true, reason: 'TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID is not configured' };
  }

  const response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      chat_id: env.TELEGRAM_CHAT_ID,
      text: message,
      parse_mode: 'HTML',
      disable_web_page_preview: true
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ok === false) {
    console.error('Telegram notification error', data);
    return { ok: false, error: data.description || 'Telegram notification failed' };
  }

  return { ok: true };
}

export async function notifyBookingInTelegram(env, booking, options = {}) {
  const message = buildBookingTelegramMessage(booking, options);
  return sendTelegramMessage(env, message);
}

export async function notifyReminderInTelegram(env, booking) {
  return sendTelegramMessage(env, buildReminderTelegramMessage(booking));
}
