import { json, requireAdmin } from '../../_lib/utils.js';
import { isTelegramConfigured, sendTelegramMessage } from '../../_lib/telegram.js';

export async function onRequestPost(context) {
  const adminError = requireAdmin(context);
  if (adminError) return adminError;

  if (!isTelegramConfigured(context.env)) {
    return json({
      ok: false,
      error: 'Telegram не настроен. Добавь TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID в Cloudflare Pages secrets.'
    }, 400);
  }

  const result = await sendTelegramMessage(
    context.env,
    '<b>🌸 INBLOOM</b>\n\nТестовое уведомление работает. Новые заявки, ручные записи и напоминания будут приходить в Telegram.'
  );

  if (!result.ok) {
    return json({ ok: false, error: result.error || 'Не удалось отправить сообщение в Telegram.' }, 500);
  }

  return json({ ok: true, message: 'Тестовое сообщение отправлено в Telegram.' });
}
