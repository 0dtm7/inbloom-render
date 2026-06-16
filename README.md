# INBLOOM — Render + Neon

Новая версия INBLOOM без Cloudflare: сайт и backend работают на Render, база — Neon PostgreSQL, уведомления — Telegram Bot.

## Что сохранено

- Главная, прайс, фото мастера, студии и работ.
- Скрытая админка: `/bloom-room-20`.
- Расписание на месяц и свободные слоты.
- Ручное добавление клиентки с Авито/вручную.
- Telegram уведомления при записи с сайта и при ручном добавлении.
- Автоматические напоминания за день до записи через встроенный cron в Node.js.
- Health endpoint для UptimeRobot: `/health`.

## Переменные окружения на Render

```txt
DATABASE_URL=строка подключения Neon
ADMIN_PASSWORD=inbloom2026
TELEGRAM_BOT_TOKEN=токен бота
TELEGRAM_CHAT_ID=chat_id девушки
NODE_ENV=production
```

## Render

Build Command:

```bash
pnpm install && pnpm build
```

Start Command:

```bash
pnpm start
```

## UptimeRobot

URL для проверки:

```txt
https://ваш-сайт.onrender.com/health
```

Интервал: 5 минут.

## Локальный запуск

```bash
npm install -g pnpm
pnpm install
pnpm dev
```
