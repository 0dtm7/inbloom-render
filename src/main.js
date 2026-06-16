import './styles.css';

const ADMIN_PATH = '/bloom-room-20';
const MAPS_URL = 'https://yandex.ru/maps/?text=%D0%A1%D1%83%D1%80%D0%B3%D1%83%D1%82%2C%20%D1%83%D0%BB.%20%D0%AD%D0%BD%D0%B5%D1%80%D0%B3%D0%B5%D1%82%D0%B8%D0%BA%D0%BE%D0%B2%2C%2020';
const CABINET = '119 кабинет';
const POLL_INTERVAL = 30000;

const services = [
  { key: 'correction', title: 'Коррекция бровей', price: 600, description: 'Чистая форма, аккуратная архитектура и естественный результат.' },
  { key: 'tinting', title: 'Окрашивание бровей', price: 800, description: 'Мягкий оттенок, который подчёркивает природную красоту без перегруза.' },
  { key: 'correction_tinting', title: 'Коррекция + окрашивание', price: 900, description: 'Самая популярная услуга для формы и ровного цвета в одном посещении.' },
  { key: 'full_complex', title: 'Коррекция + окрашивание + ламинирование', price: 1000, description: 'Комплекс для формы, цвета и укладки бровей на каждый день.' }
];

const works = [
  { src: '/works/work-1.png', alt: 'Пример аккуратного оформления бровей INBLOOM 1' },
  { src: '/works/work-2.png', alt: 'Пример аккуратного оформления бровей INBLOOM 2' },
  { src: '/works/work-3.png', alt: 'Пример аккуратного оформления бровей INBLOOM 3' },
  { src: '/works/work-4.png', alt: 'Пример аккуратного оформления бровей INBLOOM 4' }
];

const studioPhotos = [
  { src: '/studio/studio-chair.png', alt: 'Зона ожидания INBLOOM', label: 'Зона ожидания' },
  { src: '/studio/studio-room.png', alt: 'Рабочее место INBLOOM', label: 'Рабочее место' },
  { src: '/studio/studio-materials.png', alt: 'Материалы мастера INBLOOM', label: 'Материалы' },
  { src: '/studio/master-second.png', alt: 'Мастер INBLOOM в студии', label: 'Мастер' }
];

const statusLabels = { new: 'Новая', confirmed: 'Подтверждена', cancelled: 'Отменена', done: 'Выполнена' };
const sourceLabels = { site: 'Сайт', avito: 'Авито', manual: 'Вручную' };
const slotStatusLabels = { available: 'Свободно', booked: 'Занято', closed: 'Закрыто' };
const weekdayLabels = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

const app = document.querySelector('#app');
const isAdminPage = window.location.pathname === ADMIN_PATH;
let bookingsPoll = null;
let knownIds = new Set();
let currentSlide = 0;
let publicSlots = [];
let selectedSlotId = null;
let adminSlots = [];

function money(value) {
  return new Intl.NumberFormat('ru-RU').format(value) + ' ₽';
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function formatDisplayDate(dateString) {
  if (!dateString) return '—';
  const [year, month, day] = dateString.split('-');
  if (!year || !month || !day) return dateString;
  return `${day}.${month}.${year}`;
}

function dateLabel(dateString) {
  const date = new Date(`${dateString}T00:00:00`);
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'short' });
}

function monthValue(offset = 0) {
  const date = new Date();
  date.setMonth(date.getMonth() + offset);
  return date.toISOString().slice(0, 7);
}

function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `toast toast--${type}`;
  toast.textContent = message;
  document.body.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add('is-visible'));
  setTimeout(() => {
    toast.classList.remove('is-visible');
    setTimeout(() => toast.remove(), 250);
  }, 4200);
}

function setButtonLoading(button, isLoading, loadingText = 'Отправляем...') {
  if (!button) return;
  if (isLoading) {
    button.dataset.originalText = button.textContent;
    button.textContent = loadingText;
    button.disabled = true;
  } else {
    button.textContent = button.dataset.originalText || button.textContent;
    button.disabled = false;
  }
}

function renderHeader() {
  return `
    <header class="site-header">
      <a href="/" class="logo logo--wordmark" aria-label="INBLOOM на главную">
        <img src="/logo-wordmark.png" alt="INBLOOM" />
      </a>
      <nav class="nav" aria-label="Основная навигация">
        <a href="/#price">Прайс</a>
        <a href="/#works">Работы</a>
        <a href="/#studio">Студия</a>
        <a href="/#booking">Запись</a>
        <a href="/#contacts">Контакты</a>
      </nav>
    </header>
  `;
}

function renderFooter() {
  return `
    <footer class="footer">
      <div class="footer__brand">
        <img src="/logo-icon.png" alt="" aria-hidden="true" />
        <div>
          <strong>INBLOOM</strong>
          <p>Оформление бровей в Сургуте · ул. Энергетиков, 20 · ${CABINET}</p>
        </div>
      </div>
      <a class="footer__link" href="${MAPS_URL}" target="_blank" rel="noopener noreferrer">Открыть на карте</a>
    </footer>
  `;
}

function renderHome() {
  app.innerHTML = `
    ${renderHeader()}
    <main>
      <section class="hero section">
        <div class="hero__content reveal">
          <a class="eyebrow eyebrow--link" href="${MAPS_URL}" target="_blank" rel="noopener noreferrer">Сургут · ул. Энергетиков, 20 · ${CABINET}</a>
          <h1>Брови, которые выглядят аккуратно каждый день</h1>
          <p>Коррекция, окрашивание и ламинирование с акцентом на естественную форму, мягкий оттенок и чистый результат.</p>
          <div class="hero__actions">
            <a class="btn btn--primary" href="#booking">Записаться онлайн</a>
            <a class="btn btn--ghost" href="#works">Посмотреть работы</a>
          </div>
          <div class="hero__facts">
            <div class="hero-fact"><span>Форма</span><strong>подбирается индивидуально</strong></div>
            <div class="hero-fact"><span>Расписание</span><strong>только свободные окна</strong></div>
            <div class="hero-fact"><span>Адрес</span><strong>Энергетиков, 20 · ${CABINET}</strong></div>
          </div>
        </div>
      </section>

      <section class="section compact" id="price">
        <div class="section-head reveal">
          <span class="eyebrow">Услуги</span>
          <h2>Прайс INBLOOM</h2>
          <p>Выберите услугу и свободное время из расписания. После заявки мастер подтвердит запись.</p>
        </div>
        <div class="price-grid">
          ${services.map((service, index) => `
            <article class="price-card reveal delay-${Math.min(index + 1, 4)}">
              <div><h3>${service.title}</h3><p>${service.description}</p></div>
              <strong>${money(service.price)}</strong>
            </article>
          `).join('')}
        </div>
      </section>

      <section class="section works-section" id="works">
        <div class="section-head reveal">
          <span class="eyebrow">Примеры работ</span>
          <h2>Чистая форма и мягкий результат</h2>
          <p>Листайте работы стрелками или свайпом на телефоне. Нажмите на фото, чтобы открыть крупнее.</p>
        </div>
        <div class="gallery-slider reveal delay-1" aria-label="Слайдер работ INBLOOM">
          <button class="slider-btn slider-btn--prev" type="button" data-slider-prev aria-label="Предыдущая работа">‹</button>
          <div class="slider-viewport" id="worksViewport"><div class="slider-track" id="worksTrack">
            ${works.map((work, index) => `
              <article class="slide" aria-label="Работа ${index + 1} из ${works.length}">
                <button class="slide__image" type="button" data-lightbox-src="${work.src}" data-lightbox-alt="${escapeHtml(work.alt)}"><img src="${work.src}" alt="${escapeHtml(work.alt)}" loading="lazy" /></button>
                <div class="slide__caption"><span>${String(index + 1).padStart(2, '0')}</span><strong>Оформление бровей INBLOOM</strong><p>Аккуратная форма и естественный визуальный результат.</p></div>
              </article>
            `).join('')}
          </div></div>
          <button class="slider-btn slider-btn--next" type="button" data-slider-next aria-label="Следующая работа">›</button>
        </div>
        <div class="slider-dots" id="worksDots" aria-label="Навигация по работам">${works.map((_, index) => `<button type="button" data-slide-dot="${index}" aria-label="Показать работу ${index + 1}"></button>`).join('')}</div>
      </section>

      <section class="section soft-block" id="approach">
        <div class="section-head reveal"><span class="eyebrow">Подход</span><h2>Спокойно, аккуратно и профессионально</h2><p>В INBLOOM акцент не на перегруженном эффекте, а на ухоженном и естественном результате.</p></div>
        <div class="benefits">
          <article class="benefit reveal delay-1"><span>01</span><h3>Индивидуальная форма</h3><p>Форма подбирается под черты лица, чтобы результат выглядел гармонично и естественно.</p></article>
          <article class="benefit reveal delay-2"><span>02</span><h3>Аккуратный результат</h3><p>Мягкий оттенок, чистые линии и брови, которые выглядят опрятно каждый день.</p></article>
          <article class="benefit reveal delay-3"><span>03</span><h3>Запись по графику</h3><p>Клиент выбирает только свободное время, которое мастер заранее добавила в расписание.</p></article>
        </div>
      </section>

      <section class="section studio-section" id="studio">
        <div class="section-head reveal"><span class="eyebrow">Мастер и студия</span><h2>Аккуратная работа в спокойной атмосфере</h2><p>Запись проходит по адресу: Сургут, ул. Энергетиков, 20, ${CABINET}.</p></div>
        <div class="studio-layout">
          <article class="master-card reveal delay-1">
            <button class="master-card__photo" type="button" data-lightbox-src="/studio/master-main.png" data-lightbox-alt="Мастер INBLOOM"><img src="/studio/master-main.png" alt="Мастер INBLOOM" loading="lazy" /></button>
            <div class="master-card__body"><span class="eyebrow">Мастер INBLOOM</span><h3>Форма, оттенок и уход подбираются индивидуально</h3><p>Работа строится на аккуратности, чистых линиях и естественном результате без перегруза.</p><div class="master-card__details"><p><span>Адрес</span><strong>Энергетиков, 20</strong></p><p><span>Кабинет</span><strong>${CABINET}</strong></p></div></div>
          </article>
          <div class="studio-gallery reveal delay-2">
            ${studioPhotos.map((photo) => `<button class="studio-photo" type="button" data-lightbox-src="${photo.src}" data-lightbox-alt="${escapeHtml(photo.alt)}"><img src="${photo.src}" alt="${escapeHtml(photo.alt)}" loading="lazy" /><span>${photo.label}</span></button>`).join('')}
          </div>
        </div>
      </section>

      <section class="section booking-section" id="booking">
        <div class="booking-info reveal">
          <span class="eyebrow">Онлайн-запись</span>
          <h2>Выберите свободное время</h2>
          <p>Мастер заранее добавляет расписание. На сайте показываются только свободные окна на ближайший месяц.</p>
          <div class="info-card"><span>Адрес</span><strong>Сургут, ул. Энергетиков, 20 · ${CABINET}</strong><a class="inline-link" href="${MAPS_URL}" target="_blank" rel="noopener noreferrer">Открыть карту</a></div>
        </div>
        <form class="booking-form reveal delay-1" id="bookingForm">
          <label><span>Ваше имя</span><input name="name" type="text" autocomplete="name" placeholder="Например, Алина" required minlength="2" /></label>
          <label><span>Телефон</span><input name="phone" type="tel" autocomplete="tel" placeholder="+7 999 000-00-00" required /></label>
          <label><span>Услуга</span><select name="service" required><option value="" selected disabled>Выберите услугу</option>${services.map(service => `<option value="${service.key}">${service.title} — ${money(service.price)}</option>`).join('')}</select></label>
          <div class="schedule-picker" id="publicSchedule"><div class="empty">Загружаем свободное время...</div></div>
          <input type="hidden" name="slotId" id="selectedSlotId" required />
          <label><span>Комментарий</span><textarea name="comment" rows="4" placeholder="Если нужно, можно указать пожелания"></textarea></label>
          <p class="form-note">Запись доступна только на свободные окна. Адрес: Энергетиков, 20, ${CABINET}.</p>
          <button class="btn btn--primary btn--wide" type="submit">Отправить заявку</button>
        </form>
      </section>

      <section class="section contacts" id="contacts">
        <div class="contacts__box reveal"><span class="eyebrow">Контакты</span><h2>INBLOOM в Сургуте</h2><p>Студия находится по адресу: <strong>ул. Энергетиков, 20, ${CABINET}</strong></p><div class="contacts__actions"><a class="btn btn--primary" href="${MAPS_URL}" target="_blank" rel="noopener noreferrer">Открыть в Яндекс Картах</a><a class="btn btn--ghost" href="#booking">Записаться</a></div></div>
      </section>
    </main>
    ${renderFooter()}
    ${renderLightbox()}
  `;

  setupBookingForm();
  setupPublicSchedule();
  setupSlider();
  setupLightbox();
  revealOnScroll();
}

function renderLightbox() {
  return `<div class="lightbox hidden" id="lightbox" aria-hidden="true"><button class="lightbox__backdrop" type="button" data-close-lightbox aria-label="Закрыть"></button><div class="lightbox__dialog" role="dialog" aria-modal="true"><button class="lightbox__close" type="button" data-close-lightbox aria-label="Закрыть">×</button><img id="lightboxImage" src="" alt="" /></div></div>`;
}

function setupLightbox() {
  const lightbox = document.querySelector('#lightbox');
  const image = document.querySelector('#lightboxImage');
  if (!lightbox || !image) return;
  document.querySelectorAll('[data-lightbox-src]').forEach((button) => button.addEventListener('click', () => {
    image.src = button.dataset.lightboxSrc;
    image.alt = button.dataset.lightboxAlt || '';
    lightbox.classList.remove('hidden');
    document.body.classList.add('no-scroll');
    lightbox.setAttribute('aria-hidden', 'false');
  }));
  lightbox.querySelectorAll('[data-close-lightbox]').forEach((button) => button.addEventListener('click', closeLightbox));
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && !lightbox.classList.contains('hidden')) closeLightbox(); });
  function closeLightbox() {
    lightbox.classList.add('hidden');
    lightbox.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('no-scroll');
    image.src = '';
  }
}

function setupSlider() {
  const track = document.querySelector('#worksTrack');
  const dots = [...document.querySelectorAll('[data-slide-dot]')];
  if (!track) return;
  const update = () => {
    track.style.transform = `translateX(-${currentSlide * 100}%)`;
    dots.forEach((dot, index) => dot.classList.toggle('is-active', index === currentSlide));
  };
  document.querySelector('[data-slider-prev]')?.addEventListener('click', () => { currentSlide = (currentSlide - 1 + works.length) % works.length; update(); });
  document.querySelector('[data-slider-next]')?.addEventListener('click', () => { currentSlide = (currentSlide + 1) % works.length; update(); });
  dots.forEach((dot, index) => dot.addEventListener('click', () => { currentSlide = index; update(); }));
  let startX = 0;
  track.addEventListener('touchstart', (event) => { startX = event.touches[0].clientX; }, { passive: true });
  track.addEventListener('touchend', (event) => {
    const endX = event.changedTouches[0].clientX;
    if (Math.abs(startX - endX) < 45) return;
    currentSlide = startX > endX ? (currentSlide + 1) % works.length : (currentSlide - 1 + works.length) % works.length;
    update();
  });
  update();
}

async function setupPublicSchedule() {
  const container = document.querySelector('#publicSchedule');
  if (!container) return;
  selectedSlotId = null;
  document.querySelector('#selectedSlotId').value = '';

  try {
    const response = await fetch(`/api/slots?month=${monthValue(0)}`);
    const nextResponse = await fetch(`/api/slots?month=${monthValue(1)}`);
    const data = await response.json();
    const nextData = await nextResponse.json();
    if (!response.ok || !data.ok) throw new Error(data.error || 'Не удалось загрузить расписание.');
    publicSlots = [...(data.slots || []), ...(nextData.slots || [])];
    renderPublicSchedule(container);
  } catch (error) {
    container.innerHTML = `<div class="empty empty--error">${escapeHtml(error.message)}</div>`;
  }
}

function renderPublicSchedule(container) {
  if (!publicSlots.length) {
    container.innerHTML = '<div class="empty">Свободного времени пока нет. Напишите мастеру, чтобы уточнить ближайшие окна.</div>';
    return;
  }

  const groups = publicSlots.reduce((acc, slot) => {
    acc[slot.date] ||= [];
    acc[slot.date].push(slot);
    return acc;
  }, {});

  container.innerHTML = `
    <div class="schedule-picker__head"><span>Свободное время</span><strong id="selectedSlotText">Слот не выбран</strong></div>
    <div class="slot-days">
      ${Object.entries(groups).map(([date, slots]) => `
        <article class="slot-day">
          <h3>${dateLabel(date)}</h3>
          <div class="slot-times">
            ${slots.map((slot) => `<button type="button" data-public-slot="${slot.id}">${escapeHtml(slot.time)}</button>`).join('')}
          </div>
        </article>
      `).join('')}
    </div>
  `;

  container.querySelectorAll('[data-public-slot]').forEach((button) => {
    button.addEventListener('click', () => {
      const slot = publicSlots.find((item) => String(item.id) === button.dataset.publicSlot);
      selectedSlotId = slot?.id || null;
      document.querySelector('#selectedSlotId').value = selectedSlotId || '';
      container.querySelectorAll('[data-public-slot]').forEach((item) => item.classList.remove('is-selected'));
      button.classList.add('is-selected');
      document.querySelector('#selectedSlotText').textContent = slot ? `${formatDisplayDate(slot.date)} · ${slot.time}` : 'Слот не выбран';
    });
  });
}

function setupBookingForm() {
  const form = document.querySelector('#bookingForm');
  if (!form) return;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!document.querySelector('#selectedSlotId').value) {
      showToast('Выберите свободное время из расписания.', 'error');
      return;
    }
    const submitButton = form.querySelector('button[type="submit"]');
    setButtonLoading(submitButton, true);
    const payload = Object.fromEntries(new FormData(form).entries());
    try {
      const response = await fetch('/api/bookings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || 'Не удалось отправить заявку.');
      form.reset();
      selectedSlotId = null;
      document.querySelector('#selectedSlotId').value = '';
      showToast(data.message || 'Заявка отправлена.');
      await setupPublicSchedule();
    } catch (error) {
      showToast(error.message, 'error');
    } finally {
      setButtonLoading(submitButton, false);
    }
  });
}

function renderAdmin() {
  app.innerHTML = `
    ${renderHeader()}
    <main class="admin-page">
      <section class="section admin-hero">
        <div class="section-head reveal"><span class="eyebrow">INBLOOM panel</span><h1>Рабочая панель мастера</h1><p>Здесь заявки, расписание, ручное добавление и Telegram-напоминания.</p></div>
        <div class="admin-login reveal" id="adminLogin"><h2>Вход для мастера</h2><p>Введите пароль для доступа к рабочей панели.</p><form id="loginForm"><label><span>Пароль</span><input name="password" type="password" placeholder="Введите пароль" required /></label><button class="btn btn--primary btn--wide" type="submit">Войти</button></form></div>
        <div class="admin-panel hidden" id="adminPanel">
          <div class="admin-toolbar">
            <div><h2>Панель INBLOOM</h2><p id="adminStats">Загружаем...</p></div>
            <div class="admin-actions"><button class="btn btn--ghost" id="testTelegram" type="button">Тест Telegram</button><button class="btn btn--ghost" id="sendReminders" type="button">Напомнить на завтра</button><button class="btn btn--ghost" id="refreshAll" type="button">Обновить</button><button class="btn btn--danger" id="logoutAdmin" type="button">Выйти</button></div>
          </div>
          <div class="stats-grid" id="statsGrid"></div>
          <div class="admin-tabs"><button class="is-active" type="button" data-admin-tab="bookings">Заявки</button><button type="button" data-admin-tab="schedule">Расписание</button></div>
          <section class="admin-tab-panel" id="tab-bookings">
            <div class="admin-filters"><input id="bookingSearch" type="search" placeholder="Поиск: имя, телефон, услуга" /><select id="statusFilter"><option value="all">Все статусы</option><option value="new">Новые</option><option value="confirmed">Подтверждённые</option><option value="done">Выполненные</option><option value="cancelled">Отменённые</option></select><select id="sourceFilter"><option value="all">Все источники</option><option value="site">Сайт</option><option value="avito">Авито</option><option value="manual">Вручную</option></select></div>
            <div class="admin-manual"><div class="admin-manual__head"><h3>Добавить запись вручную</h3><p>Для клиенток с Авито, сообщений или звонка. Запись тоже придёт в Telegram и займёт слот.</p></div>${renderManualForm()}</div>
            <div class="bookings-list" id="bookingsList"></div>
          </section>
          <section class="admin-tab-panel hidden" id="tab-schedule">
            <div class="admin-manual"><div class="admin-manual__head"><h3>Задать график на месяц</h3><p>Добавьте свободные окна. Клиенты на сайте увидят только эти свободные слоты.</p></div>${renderScheduleForm()}</div>
            <div class="schedule-toolbar"><label><span>Месяц</span><input type="month" id="scheduleMonth" value="${monthValue(0)}" /></label><button class="btn btn--ghost" id="loadSlots" type="button">Показать месяц</button></div>
            <div class="admin-slots" id="adminSlots"><div class="empty">Загружаем расписание...</div></div>
          </section>
        </div>
      </section>
    </main>
    ${renderFooter()}
  `;
  setupAdmin();
  revealOnScroll();
}

function renderManualForm() {
  return `
    <form class="booking-form booking-form--admin" id="manualBookingForm">
      <div class="form-row"><label><span>Имя</span><input name="name" type="text" placeholder="Например, Дарья" required /></label><label><span>Телефон</span><input name="phone" type="tel" placeholder="+7 999 000-00-00" required /></label></div>
      <div class="form-row"><label><span>Услуга</span><select name="service" required>${services.map(service => `<option value="${service.key}">${service.title} — ${money(service.price)}</option>`).join('')}</select></label><label><span>Источник</span><select name="source"><option value="avito">Авито</option><option value="manual">Вручную</option><option value="site">Сайт</option></select></label></div>
      <label><span>Свободный слот из расписания</span><select name="slotId" id="manualSlotSelect"><option value="">Можно выбрать слот или указать дату/время ниже</option></select></label>
      <div class="form-row"><label><span>Дата, если нет слота</span><input name="date" type="date" /></label><label><span>Время, если нет слота</span><input name="time" type="time" /></label></div>
      <div class="form-row"><label><span>Статус</span><select name="status"><option value="confirmed">Подтверждена</option><option value="new">Новая</option><option value="done">Выполнена</option><option value="cancelled">Отменена</option></select></label><label><span>Комментарий</span><input name="comment" type="text" placeholder="Например, запись с Авито" /></label></div>
      <button class="btn btn--primary" type="submit">Добавить клиентку</button>
    </form>
  `;
}

function renderScheduleForm() {
  return `
    <form class="booking-form booking-form--admin" id="scheduleForm">
      <div class="form-row"><label><span>С какого дня</span><input name="startDate" type="date" required /></label><label><span>По какой день</span><input name="endDate" type="date" required /></label></div>
      <label><span>Время</span><textarea name="times" rows="3" placeholder="Например: 10:00 12:00 14:00 16:00" required></textarea></label>
      <div class="weekday-grid">${weekdayLabels.map((day, index) => `<label><input type="checkbox" name="weekday" value="${index + 1}" checked /> <span>${day}</span></label>`).join('')}</div>
      <label><span>Заметка</span><input name="note" type="text" placeholder="Например, обычный рабочий день" /></label>
      <button class="btn btn--primary" type="submit">Создать график</button>
    </form>
  `;
}

function getAdminPassword() { return localStorage.getItem('inbloom_admin_password') || ''; }
function setAdminPassword(value) { localStorage.setItem('inbloom_admin_password', value); }
function clearAdminPassword() { localStorage.removeItem('inbloom_admin_password'); }

function setupAdmin() {
  const login = document.querySelector('#adminLogin');
  const panel = document.querySelector('#adminPanel');
  const loginForm = document.querySelector('#loginForm');

  if (getAdminPassword()) openAdminPanel();

  loginForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submitButton = loginForm.querySelector('button[type="submit"]');
    setButtonLoading(submitButton, true, 'Проверяем...');
    setAdminPassword(new FormData(loginForm).get('password'));
    const ok = await loadBookings(false);
    setButtonLoading(submitButton, false);
    if (ok) openAdminPanel(); else clearAdminPassword();
  });

  function openAdminPanel() {
    login.classList.add('hidden');
    panel.classList.remove('hidden');
    setupAdminControls();
    loadBookings(false).then((ok) => { if (ok) startBookingsPolling(); });
    loadAdminSlots(false);
  }
}

function setupAdminControls() {
  document.querySelector('#refreshAll')?.addEventListener('click', () => refreshAdminAll(true));
  document.querySelector('#logoutAdmin')?.addEventListener('click', () => { stopBookingsPolling(); clearAdminPassword(); location.reload(); });
  document.querySelector('#testTelegram')?.addEventListener('click', testTelegram);
  document.querySelector('#sendReminders')?.addEventListener('click', sendReminders);
  document.querySelector('#statusFilter')?.addEventListener('change', () => renderBookings(window.__inbloomBookings || []));
  document.querySelector('#sourceFilter')?.addEventListener('change', () => renderBookings(window.__inbloomBookings || []));
  document.querySelector('#bookingSearch')?.addEventListener('input', () => renderBookings(window.__inbloomBookings || []));
  document.querySelector('#manualBookingForm')?.addEventListener('submit', addManualBooking);
  document.querySelector('#scheduleForm')?.addEventListener('submit', createSchedule);
  document.querySelector('#loadSlots')?.addEventListener('click', () => loadAdminSlots());
  document.querySelector('#scheduleMonth')?.addEventListener('change', () => loadAdminSlots(false));
  document.querySelectorAll('[data-admin-tab]').forEach((button) => button.addEventListener('click', () => switchAdminTab(button.dataset.adminTab)));
}

function switchAdminTab(tab) {
  document.querySelectorAll('[data-admin-tab]').forEach((button) => button.classList.toggle('is-active', button.dataset.adminTab === tab));
  document.querySelector('#tab-bookings')?.classList.toggle('hidden', tab !== 'bookings');
  document.querySelector('#tab-schedule')?.classList.toggle('hidden', tab !== 'schedule');
  if (tab === 'schedule') loadAdminSlots(false);
}

async function refreshAdminAll(show = true) {
  await Promise.all([loadBookings(show), loadAdminSlots(false)]);
  setupAdminControls();
}

function startBookingsPolling() { stopBookingsPolling(); bookingsPoll = window.setInterval(() => loadBookings(false, true), POLL_INTERVAL); }
function stopBookingsPolling() { if (bookingsPoll) window.clearInterval(bookingsPoll); bookingsPoll = null; }

async function loadBookings(showSuccess = true, silent = false) {
  const list = document.querySelector('#bookingsList');
  const stats = document.querySelector('#adminStats');
  if (list && !silent) list.innerHTML = '<div class="empty">Загружаем заявки...</div>';
  try {
    const response = await fetch('/api/admin/bookings', { headers: { 'x-admin-password': getAdminPassword() } });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.error || 'Не удалось загрузить заявки.');
    const bookings = data.bookings || [];
    window.__inbloomBookings = bookings;
    renderBookings(bookings);
    renderStats(bookings);
    if (stats) stats.textContent = `Всего заявок: ${bookings.length}`;
    handleNewBookings(bookings, silent);
    updateManualSlotOptions();
    if (showSuccess && !silent) showToast('Заявки обновлены.');
    return true;
  } catch (error) {
    if (list && !silent) list.innerHTML = `<div class="empty empty--error">${escapeHtml(error.message)}</div>`;
    if (stats) stats.textContent = 'Не удалось загрузить заявки';
    if (!silent) showToast(error.message, 'error');
    return false;
  }
}

function renderStats(bookings) {
  const statsGrid = document.querySelector('#statsGrid');
  if (!statsGrid) return;
  const count = (fn) => bookings.filter(fn).length;
  const stats = [
    ['Всего', bookings.length],
    ['Новые', count((b) => b.status === 'new')],
    ['Подтверждено', count((b) => b.status === 'confirmed')],
    ['Выполнено', count((b) => b.status === 'done')],
    ['С Авито', count((b) => b.source === 'avito')]
  ];
  statsGrid.innerHTML = stats.map(([label, value]) => `<div class="stat-card"><span>${label}</span><strong>${value}</strong></div>`).join('');
}

function handleNewBookings(bookings, silent) {
  const ids = new Set(bookings.map((booking) => booking.id));
  if (!knownIds.size) { knownIds = ids; return; }
  const newBookings = bookings.filter((booking) => !knownIds.has(booking.id));
  knownIds = ids;
  if (!newBookings.length || !silent) return;
  const message = newBookings.length === 1 ? `Новая запись: ${newBookings[0].name}` : `Новых записей: ${newBookings.length}`;
  showToast(message);
  playNotificationSound();
  if ('Notification' in window && Notification.permission === 'granted') new Notification('INBLOOM', { body: message, icon: '/favicon-32x32.png' });
}

function renderBookings(bookings) {
  const list = document.querySelector('#bookingsList');
  if (!list) return;
  const status = document.querySelector('#statusFilter')?.value || 'all';
  const source = document.querySelector('#sourceFilter')?.value || 'all';
  const search = (document.querySelector('#bookingSearch')?.value || '').toLowerCase().trim();
  const filtered = bookings.filter((booking) => {
    if (status !== 'all' && booking.status !== status) return false;
    if (source !== 'all' && booking.source !== source) return false;
    if (!search) return true;
    return [booking.name, booking.phone, booking.serviceTitle, booking.comment, booking.date, booking.time].join(' ').toLowerCase().includes(search);
  });
  if (!filtered.length) { list.innerHTML = '<div class="empty">Заявок по таким фильтрам нет.</div>'; return; }
  list.innerHTML = filtered.map((booking) => `
    <article class="booking-card" data-id="${booking.id}">
      <div class="booking-card__top"><div><div class="booking-card__meta-line"><h3>${escapeHtml(booking.name)}</h3><span class="source-badge source-badge--${escapeHtml(booking.source || 'site')}">${sourceLabels[booking.source] || 'Сайт'}</span></div><a href="tel:${escapeHtml(booking.phone)}">${escapeHtml(booking.phone)}</a></div><span class="status status--${escapeHtml(booking.status)}">${statusLabels[booking.status] || booking.status}</span></div>
      <div class="booking-card__grid"><p><span>Услуга</span><strong>${escapeHtml(booking.serviceTitle)}</strong></p><p><span>Цена</span><strong>${money(booking.price)}</strong></p><p><span>Дата</span><strong>${formatDisplayDate(booking.date)}</strong></p><p><span>Время</span><strong>${escapeHtml(booking.time)}</strong></p></div>
      <div class="booking-card__grid booking-card__grid--secondary"><p><span>Напоминание</span><strong>${booking.reminderSentAt ? 'Отправлено' : 'Не отправлено'}</strong></p><p><span>Кабинет</span><strong>${CABINET}</strong></p></div>
      ${booking.comment ? `<p class="booking-comment">${escapeHtml(booking.comment)}</p>` : ''}
      <div class="booking-card__actions"><button type="button" data-action="status" data-status="confirmed">Подтвердить</button><button type="button" data-action="status" data-status="done">Выполнена</button><button type="button" data-action="status" data-status="cancelled">Отменить</button><button type="button" data-action="delete">Удалить</button></div>
    </article>
  `).join('');
  list.querySelectorAll('button[data-action="status"]').forEach((button) => button.addEventListener('click', () => updateBookingStatus(button.closest('.booking-card').dataset.id, button.dataset.status)));
  list.querySelectorAll('button[data-action="delete"]').forEach((button) => button.addEventListener('click', () => deleteBooking(button.closest('.booking-card').dataset.id)));
}

async function updateBookingStatus(id, status) {
  try {
    const response = await fetch(`/api/admin/bookings/${id}`, { method: 'PATCH', headers: { 'content-type': 'application/json', 'x-admin-password': getAdminPassword() }, body: JSON.stringify({ status }) });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.error || 'Не удалось обновить статус.');
    showToast('Статус обновлён.');
    await refreshAdminAll(false);
  } catch (error) { showToast(error.message, 'error'); }
}

async function deleteBooking(id) {
  if (!window.confirm('Удалить эту заявку? Слот снова станет свободным.')) return;
  try {
    const response = await fetch(`/api/admin/bookings/${id}`, { method: 'DELETE', headers: { 'x-admin-password': getAdminPassword() } });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.error || 'Не удалось удалить заявку.');
    showToast('Заявка удалена.');
    await refreshAdminAll(false);
  } catch (error) { showToast(error.message, 'error'); }
}

async function loadAdminSlots(showSuccess = true) {
  const container = document.querySelector('#adminSlots');
  const month = document.querySelector('#scheduleMonth')?.value || monthValue(0);
  if (container) container.innerHTML = '<div class="empty">Загружаем расписание...</div>';
  try {
    const response = await fetch(`/api/admin/slots?month=${month}`, { headers: { 'x-admin-password': getAdminPassword() } });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.error || 'Не удалось загрузить расписание.');
    adminSlots = data.slots || [];
    renderAdminSlots();
    updateManualSlotOptions();
    if (showSuccess) showToast('Расписание обновлено.');
  } catch (error) {
    if (container) container.innerHTML = `<div class="empty empty--error">${escapeHtml(error.message)}</div>`;
  }
}

function renderAdminSlots() {
  const container = document.querySelector('#adminSlots');
  if (!container) return;
  if (!adminSlots.length) { container.innerHTML = '<div class="empty">На этот месяц слотов пока нет.</div>'; return; }
  const groups = adminSlots.reduce((acc, slot) => { acc[slot.date] ||= []; acc[slot.date].push(slot); return acc; }, {});
  container.innerHTML = Object.entries(groups).map(([date, slots]) => `
    <article class="admin-slot-day"><h3>${dateLabel(date)}</h3><div class="admin-slot-grid">${slots.map(renderAdminSlot).join('')}</div></article>
  `).join('');
  container.querySelectorAll('[data-slot-close]').forEach((button) => button.addEventListener('click', () => patchSlot(button.dataset.slotClose, 'closed')));
  container.querySelectorAll('[data-slot-open]').forEach((button) => button.addEventListener('click', () => patchSlot(button.dataset.slotOpen, 'available')));
  container.querySelectorAll('[data-slot-delete]').forEach((button) => button.addEventListener('click', () => deleteSlot(button.dataset.slotDelete)));
}

function renderAdminSlot(slot) {
  const booked = slot.status === 'booked' || slot.bookingId;
  return `<div class="admin-slot admin-slot--${booked ? 'booked' : slot.status}"><strong>${escapeHtml(slot.time)}</strong><span>${booked ? `Занято: ${escapeHtml(slot.bookingName || '')}` : slotStatusLabels[slot.status]}</span><div>${booked ? '' : `<button type="button" data-slot-close="${slot.id}">Закрыть</button><button type="button" data-slot-open="${slot.id}">Открыть</button><button type="button" data-slot-delete="${slot.id}">Удалить</button>`}</div></div>`;
}

function updateManualSlotOptions() {
  const select = document.querySelector('#manualSlotSelect');
  if (!select) return;
  const available = adminSlots.filter((slot) => slot.status === 'available');
  select.innerHTML = '<option value="">Можно выбрать слот или указать дату/время ниже</option>' + available.map((slot) => `<option value="${slot.id}">${formatDisplayDate(slot.date)} · ${slot.time}</option>`).join('');
}

async function patchSlot(id, status) {
  try {
    const response = await fetch(`/api/admin/slots/${id}`, { method: 'PATCH', headers: { 'content-type': 'application/json', 'x-admin-password': getAdminPassword() }, body: JSON.stringify({ status }) });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.error || 'Не удалось обновить слот.');
    await loadAdminSlots(false);
  } catch (error) { showToast(error.message, 'error'); }
}

async function deleteSlot(id) {
  if (!window.confirm('Удалить этот слот?')) return;
  try {
    const response = await fetch(`/api/admin/slots/${id}`, { method: 'DELETE', headers: { 'x-admin-password': getAdminPassword() } });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.error || 'Не удалось удалить слот.');
    await loadAdminSlots(false);
    showToast('Слот удалён.');
  } catch (error) { showToast(error.message, 'error'); }
}

async function createSchedule(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  setButtonLoading(button, true, 'Создаём...');
  const formData = new FormData(form);
  const payload = {
    mode: 'bulk',
    startDate: formData.get('startDate'),
    endDate: formData.get('endDate'),
    times: formData.get('times'),
    note: formData.get('note'),
    weekdays: formData.getAll('weekday')
  };
  try {
    const response = await fetch('/api/admin/slots', { method: 'POST', headers: { 'content-type': 'application/json', 'x-admin-password': getAdminPassword() }, body: JSON.stringify(payload) });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.error || 'Не удалось создать график.');
    showToast(`График создан: ${data.created} слотов. Пропущено дублей: ${data.skipped}.`);
    await loadAdminSlots(false);
  } catch (error) { showToast(error.message, 'error'); } finally { setButtonLoading(button, false); }
}

async function addManualBooking(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  setButtonLoading(button, true, 'Сохраняем...');
  const payload = Object.fromEntries(new FormData(form).entries());
  try {
    const response = await fetch('/api/admin/bookings', { method: 'POST', headers: { 'content-type': 'application/json', 'x-admin-password': getAdminPassword() }, body: JSON.stringify(payload) });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.error || 'Не удалось сохранить запись.');
    form.reset();
    showToast('Клиентка добавлена, Telegram уведомление отправляется.');
    await refreshAdminAll(false);
  } catch (error) { showToast(error.message, 'error'); } finally { setButtonLoading(button, false); }
}

async function testTelegram() {
  try {
    const response = await fetch('/api/admin/test-telegram', { method: 'POST', headers: { 'x-admin-password': getAdminPassword() } });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.error || 'Не удалось отправить тест.');
    showToast(data.message || 'Тест отправлен.');
  } catch (error) { showToast(error.message, 'error'); }
}

async function sendReminders() {
  try {
    const response = await fetch('/api/admin/send-reminders', { method: 'POST', headers: { 'x-admin-password': getAdminPassword() } });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.error || 'Не удалось отправить напоминания.');
    showToast(`Напоминания на ${formatDisplayDate(data.date)}: отправлено ${data.sent}.`);
    await loadBookings(false);
  } catch (error) { showToast(error.message, 'error'); }
}

function playNotificationSound() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.07, ctx.currentTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
    oscillator.connect(gain); gain.connect(ctx.destination); oscillator.start(); oscillator.stop(ctx.currentTime + 0.36);
  } catch {}
}

function revealOnScroll() {
  const elements = document.querySelectorAll('.reveal');
  if (!('IntersectionObserver' in window)) { elements.forEach((element) => element.classList.add('is-visible')); return; }
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => { if (entry.isIntersecting) { entry.target.classList.add('is-visible'); observer.unobserve(entry.target); } });
  }, { threshold: 0.15 });
  elements.forEach((element) => observer.observe(element));
}

if (isAdminPage) renderAdmin();
else renderHome();
