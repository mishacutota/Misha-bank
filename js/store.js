/* Общая база MISHA BANK: своя валюта «@» (собаки). Все игроки читают и пишут одну общую базу,
   поэтому переводы идут между разными людьми и разными браузерами. Сервис textdb.online
   не требует регистрации и отдаёт CORS для GitHub Pages. */
(function () {
  'use strict';

  const STORAGE_KEY = 'misha-bank-v3';
  const SHARED_KEY = 'misha-bank-shared-v3-7a2c9e1d';
  const WRITE_URL = 'https://textdb.online/update';
  const READ_URL = 'https://textdb.online/' + SHARED_KEY;
  const STARTER_BALANCE = 1000;
  const DAILY_BONUS = 500;
  const DAY_MS = 24 * 60 * 60 * 1000;
  // Потолки: цена лота на рынке и уровень «бесконечных» прокачек.
  const MAX_MARKET_PRICE = 200000000000; // 200 млрд @
  const UPGRADE_CAP = 1000000; // практически бесконечная прокачка, но без переполнения чисел
  const MAX_MONEY = 1e15;

  function createEmptyDb() {
    return { version: 3, rev: 0, users: {}, history: [], devices: {}, marketListings: [], shopDate: '', shopStock: {} };
  }

  function normalizeNick(nick) {
    return String(nick || '').trim().toLowerCase();
  }
  const PROFILE_DEFAULTS = { balance: true, cards: true, since: true, deposit: true, stats: true, achievements: true };
  function normalizeProfile(value) {
    const out = Object.assign({}, PROFILE_DEFAULTS);
    if (value && typeof value === 'object') {
      for (const key of Object.keys(PROFILE_DEFAULTS)) {
        if (typeof value[key] === 'boolean') out[key] = value[key];
      }
    }
    return out;
  }
  function normalizeCards(cards) {
    const out = {};
    if (!cards || typeof cards !== 'object') return out;
    for (const [k, v] of Object.entries(cards)) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0) out[String(k)] = Math.floor(n);
    }
    return out;
  }

  function normalizeUser(user, fallbackNick) {
    const nick = (user && typeof user.nick === 'string' && user.nick.trim()) ? user.nick.trim() : (fallbackNick || '');
    const key = normalizeNick(nick);
    if (!key) return null;
    const balance = Number(user && user.balance);
    return {
      nick: nick,
      pin: typeof user.pin === 'string' ? user.pin : '',
      createdAt: Number.isFinite(user && user.createdAt) ? user.createdAt : Date.now(),
      balance: Number.isFinite(balance) && balance >= 0 ? Math.floor(balance) : 0,
      lastDailyAt: Number.isFinite(user && user.lastDailyAt) ? user.lastDailyAt : 0,
      dailyEnabled: (user && typeof user.dailyEnabled === 'boolean') ? user.dailyEnabled : true,
      avatar: (user && typeof user.avatar === 'string' && !user.avatar.toLowerCase().startsWith('data')) ? [...user.avatar.trim()].slice(0, 4).join('') : '',
      lastWorkEarnAt: Number.isFinite(user && user.lastWorkEarnAt) ? user.lastWorkEarnAt : 0,
      workEarnHourStart: Number.isFinite(user && user.workEarnHourStart) ? user.workEarnHourStart : 0,
       workEarnedThisHour: Number.isFinite(user && user.workEarnedThisHour) ? user.workEarnedThisHour : 0,
        workHourlyLevel: (Number.isFinite(user && user.workHourlyLevel) && user.workHourlyLevel >= 0) ? Math.min(UPGRADE_CAP, Math.floor(user.workHourlyLevel)) : 0,
        workLevel: (Number.isFinite(user && user.workLevel) && user.workLevel >= 1) ? Math.min(UPGRADE_CAP, Math.floor(user.workLevel)) : 1,
      totalEarned: Number.isFinite(user && user.totalEarned) && user.totalEarned >= 0 ? Math.floor(user.totalEarned) : 0,
      totalTaps: Number.isFinite(user && user.totalTaps) && user.totalTaps >= 0 ? Math.floor(user.totalTaps) : 0,
      gamesPlayed: Number.isFinite(user && user.gamesPlayed) && user.gamesPlayed >= 0 ? Math.floor(user.gamesPlayed) : 0,
      gamesWon: Number.isFinite(user && user.gamesWon) && user.gamesWon >= 0 ? Math.floor(user.gamesWon) : 0,
      totalGambled: Number.isFinite(user && user.totalGambled) && user.totalGambled >= 0 ? Math.floor(user.totalGambled) : 0,
      biggestWin: Number.isFinite(user && user.biggestWin) && user.biggestWin >= 0 ? Math.floor(user.biggestWin) : 0,
      dailyCount: Number.isFinite(user && user.dailyCount) && user.dailyCount >= 0 ? Math.floor(user.dailyCount) : 0,
      achievements: Array.isArray(user && user.achievements) ? user.achievements.filter(v => typeof v === 'string').slice(0, 100) : [],
      questsDate: Number.isFinite(user && user.questsDate) ? user.questsDate : 0,
      questsProgress: (user && user.questsProgress && typeof user.questsProgress === 'object') ? {
        taps: Number.isFinite(user.questsProgress.taps) ? user.questsProgress.taps : 0,
        earned: Number.isFinite(user.questsProgress.earned) ? user.questsProgress.earned : 0,
        games: Number.isFinite(user.questsProgress.games) ? user.questsProgress.games : 0,
        wins: Number.isFinite(user.questsProgress.wins) ? user.questsProgress.wins : 0,
        upgrades: Number.isFinite(user.questsProgress.upgrades) ? user.questsProgress.upgrades : 0,
        daily: Number.isFinite(user.questsProgress.daily) ? user.questsProgress.daily : 0
      } : { taps:0, earned:0, games:0, wins:0, upgrades:0, daily:0 },
      questsClaimed: Array.isArray(user && user.questsClaimed) ? user.questsClaimed.filter(v => typeof v === 'string').slice(0, 20) : [],
       recentRecipients: Array.isArray(user && user.recentRecipients) ? user.recentRecipients.filter(v => typeof v === 'string').slice(0, 3) : [],
       deposit: Number.isFinite(user && user.deposit) && user.deposit >= 0 ? Math.floor(user.deposit) : 0,
       depositLastAccrual: Number.isFinite(user && user.depositLastAccrual) ? user.depositLastAccrual : 0,
        hourlyLevel: (Number.isFinite(user && user.hourlyLevel) && user.hourlyLevel >= 0) ? Math.min(UPGRADE_CAP, Math.floor(user.hourlyLevel)) : 0,
       hourlyRate: Number.isFinite(user && user.hourlyRate) && user.hourlyRate >= 0 ? Math.floor(user.hourlyRate) : 0,
       hourlyLastAccrual: Number.isFinite(user && user.hourlyLastAccrual) ? user.hourlyLastAccrual : 0,
       cards: (user && user.cards && typeof user.cards === 'object') ? normalizeCards(user.cards) : {},
       profile: normalizeProfile(user && user.profile)
    };
  }

  function normalizeDb(value) {
    const raw = (value && typeof value === 'object' && value.data && typeof value.data === 'object') ? value.data : value;
    if (!raw || typeof raw !== 'object') return createEmptyDb();
    const db = createEmptyDb();
    db.rev = Number.isFinite(raw.rev) ? raw.rev : 0;
    if (!raw.users || typeof raw.users !== 'object') raw.users = {};
    for (const [, user] of Object.entries(raw.users)) {
      if (!user || typeof user !== 'object' || typeof user.nick !== 'string') continue;
      const normalizedKey = normalizeNick(user.nick);
      if (!normalizedKey) continue;
      // Мягкая миграция старых данных: если есть inventory, считаем искорки как @.
      let migratedUser = user;
      if (!Number.isFinite(user.balance) && user.inventory && typeof user.inventory === 'object') {
        // старые карточки: приблизительная конвертация не нужна — новая база пустая по ключу
      }
      const normalized = normalizeUser(migratedUser, user.nick);
      if (normalized) db.users[normalizedKey] = normalized;
    }
    db.history = Array.isArray(raw.history)
      ? raw.history.filter(item => item && typeof item === 'object').slice(-500).map((item, index) => {
          const amt = Number(item.amount);
          const at = Number.isFinite(item.at) ? item.at : Date.now();
          // старый формат мог хранить cards; игнорируем, берём amount
          return {
            id: (typeof item.id === 'string' && item.id) ? item.id : ('h' + at.toString(36) + '-' + index),
            at: at,
            type: ['in', 'out', 'daily', 'mint'].includes(item.type) ? item.type : 'in',
            userKey: String(item.userKey || ''),
            peer: String(item.peer || ''),
            amount: Number.isFinite(amt) && amt > 0 ? Math.floor(amt) : 0,
            memo: typeof item.memo === 'string' ? item.memo.slice(0, 80) : '',
            message: typeof item.message === 'string' ? item.message.slice(0, 200) : ''
          };
        })
       : [];
     if (raw.devices && typeof raw.devices === 'object') {
      for (const [dev, nicks] of Object.entries(raw.devices)) {
        if (Array.isArray(nicks)) db.devices[dev] = nicks.filter(v => typeof v === 'string').slice(0, 10);
      }
    }
    // market listings
    db.marketListings = Array.isArray(raw.marketListings) ? raw.marketListings.filter(l => l && typeof l === 'object' && typeof l.id === 'string' && typeof l.skinId === 'string').slice(-200).map(l => ({
      id: l.id,
      sellerKey: String(l.sellerKey || ''),
      sellerNick: String(l.sellerNick || ''),
      skinId: l.skinId,
      price: Number.isFinite(l.price) && l.price > 0 ? Math.min(Math.floor(l.price), MAX_MARKET_PRICE) : 0,
      createdAt: Number.isFinite(l.createdAt) ? l.createdAt : Date.now(),
      status: ['active','sold','cancelled'].includes(l.status) ? l.status : 'active',
      buyerKey: typeof l.buyerKey === 'string' ? l.buyerKey : '',
      buyerNick: typeof l.buyerNick === 'string' ? l.buyerNick : ''
    }))
      // Лоты удалённых аккаунтов снимаем сразу: их уже никто не может отменить.
      .filter(l => l.status !== 'active' || Boolean(db.users[l.sellerKey])) : [];
    // shop stock (daily)
    db.shopDate = typeof raw.shopDate === 'string' ? raw.shopDate : '';
    db.shopStock = (raw.shopStock && typeof raw.shopStock === 'object') ? raw.shopStock : {};
    return db;
  }

  let db = createEmptyDb();
  let online = false;
  let lastError = '';

  // Локальный снимок не заменяет общую базу: он нужен только, чтобы краткий
  // сбой сети не превращал уже загруженный профиль в «пустой».
  function saveLocal() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(db)); } catch (_) { /* private mode / quota */ }
  }
  function loadLocal() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? normalizeDb(JSON.parse(raw)) : null;
    } catch (_) {
      return null;
    }
  }

  // ---- Быстрая синхронизация -------------------------------------------------
  // Раньше каждое действие стоило двух запросов подряд: GET всей базы + POST.
  // Теперь база, скачанная меньше PULL_TTL мс назад, считается свежей и повторно
  // не качается — серии действий (тапы, покупки, игры, переводы подряд) идут
  // ровно в два раза быстрее. Параллельные запросы склеиваются в один.
  const PULL_TTL = 800;
  let lastPullAt = 0;
  let pullInFlight = null;

  async function pullRemote() {
    try {
      const res = await fetch(READ_URL + '?t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const text = await res.text();
       if (!text || !text.trim()) {
         if ((db.rev || 0) > 0) { online = true; lastError = ''; return true; }
         db = createEmptyDb();
         online = true;
         lastError = '';
         return true;
       }
       let json;
       try { json = JSON.parse(text); } catch (_) { throw new Error('Общая база вернула не JSON'); }
       const remote = normalizeDb(json);
       // Не затираем локальные изменения устаревшими данными (защита от кэша/гонок)
       if ((remote.rev || 0) < (db.rev || 0)) {
         online = true;
         lastError = '';
         return true;
       }
       db = remote;
       online = true;
       lastError = '';
       return true;
    } catch (e) {
      online = false;
      lastError = String(e && e.message || e);
      // Не сбрасываем данные в памяти: иначе временная ошибка сети могла бы
      // разлогинить игрока и уничтожить контекст текущего сеанса.
      if (!Object.keys(db.users || {}).length) {
        const cached = loadLocal();
        if (cached) db = cached;
      }
      return false;
    }
  }

  function pull(force) {
    if (pullInFlight) return pullInFlight;
    const fresh = lastPullAt && (Date.now() - lastPullAt) < PULL_TTL;
    if (!force && fresh && Object.keys(db.users || {}).length) return Promise.resolve(true);
    pullInFlight = pullRemote().then(ok => {
      lastPullAt = ok ? Date.now() : 0;
      return ok;
    }, err => {
      lastPullAt = 0;
      throw err;
    }).finally(() => { pullInFlight = null; });
    return pullInFlight;
  }

  async function push() {
    try {
      const body = new URLSearchParams();
      body.set('key', SHARED_KEY);
      body.set('value', JSON.stringify(db));
      const res = await fetch(WRITE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString()
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const json = await res.json();
      if (!json || json.status !== 1) {
        throw new Error((json && (json.error || json.message)) || 'Сервис отклонил запись');
      }
      online = true;
      lastError = '';
      // Локальная копия теперь совпадает с общей базой: следующему действию
      // не нужен ещё один GET, оно сразу пишет.
      lastPullAt = Date.now();
      saveLocal();
      return true;
    } catch (e) {
      online = false;
      lastError = String(e && e.message || e);
      lastPullAt = 0;
      saveLocal();
      return false;
    }
  }

  async function verifyWrite(expectedRev, tries) {
    tries = tries || 2;
    for (let i = 0; i < tries; i++) {
      await new Promise(resolve => setTimeout(resolve, 400 + i * 400));
      try {
        const res = await fetch(READ_URL + '?t=' + Date.now(), { cache: 'no-store' });
        if (!res.ok) continue;
        const text = await res.text();
        if (!text || !text.trim()) {
          if ((db.rev || 0) >= expectedRev) return true;
          continue;
        }
        const remote = normalizeDb(JSON.parse(text));
        if ((remote.rev || 0) < (db.rev || 0)) continue; // stale, ignore
        if (remote.rev >= expectedRev) {
          db = remote;
          online = true;
          lastError = '';
          saveLocal();
          return true;
        }
      } catch (_) { /* пробуем ещё раз */ }
    }
    return false;
  }

  // Сериализация всех записей: операции не перекрываются, нет потерянных обновлений.
  let writeQueue = Promise.resolve();
  async function withLatest(mutator, attempts) {
    // ждём предыдущую операцию
    const prev = writeQueue;
    let resolveQueue;
    writeQueue = new Promise(r => { resolveQueue = r; });
    await prev;
    try {
       attempts = attempts || 2;
       for (let i = 0; i < attempts; i++) {
         // Первая попытка берёт свежий кэш (быстро), повтор — всегда с сервера.
         await pull(i > 0);
         let result;
         try { result = mutator(); } catch (e) { result = { ok: false, error: String(e && e.message || e) }; }
         if (!result || result.ok === false) {
           if (result && result.error) return result;
           return { ok: false, error: 'Не удалось выполнить действие.' };
         }
         if (result.skipPush) return result;
         db.rev = (db.rev || 0) + 1;
         const pushed = await push();
         if (pushed) return result;
         // push не прошёл — повторяем со свежими данными
       }
      // Все попытки не прошли: возвращаем локальную копию к серверной правде,
      // чтобы интерфейс не показывал деньги, которые не сохранились.
      await pull(true);
      return { ok: false, error: 'Общая база не ответила. Проверь интернет и попробуй снова.' };
    } finally {
      resolveQueue();
    }
  }

  function total(value) {
    if (typeof value === 'number') return value;
    if (value && typeof value.balance === 'number') return value.balance;
    return 0;
  }

  function countCards(value) {
    // совместимость: количество «единиц» = сумма
    return total(value);
  }

  function addHistory(entry) {
    const at = Date.now();
    db.history.push({ ...entry, id: 'h' + at.toString(36) + Math.random().toString(36).slice(2, 7), at: at });
    if (db.history.length > 200) db.history = db.history.slice(-200);
  }

  function publicUser(user) {
    return {
      nick: user.nick,
      createdAt: user.createdAt,
      balance: user.balance,
      lastDailyAt: user.lastDailyAt || 0,
      dailyEnabled: (typeof user.dailyEnabled === 'boolean') ? user.dailyEnabled : true,
      avatar: typeof user.avatar === 'string' ? user.avatar : '',
      workLevel: user.workLevel || 1,
      totalEarned: user.totalEarned || 0,
      totalTaps: user.totalTaps || 0,
      gamesPlayed: user.gamesPlayed || 0,
      gamesWon: user.gamesWon || 0,
      totalGambled: user.totalGambled || 0,
      biggestWin: user.biggestWin || 0,
      dailyCount: user.dailyCount || 0,
      achievements: Array.isArray(user.achievements) ? user.achievements.slice() : [],
      questsDate: user.questsDate || 0,
      questsProgress: user.questsProgress || { taps:0, earned:0, games:0, wins:0, upgrades:0, daily:0 },
      questsClaimed: Array.isArray(user.questsClaimed) ? user.questsClaimed.slice() : [],
       recentRecipients: Array.isArray(user.recentRecipients) ? user.recentRecipients.slice(0, 3) : [],
       profile: normalizeProfile(user.profile),
       workHourlyLevel: user.workHourlyLevel || 0,
       workEarnHourStart: user.workEarnHourStart || 0,
       workEarnedThisHour: user.workEarnedThisHour || 0,
       deposit: user.deposit || 0,
       depositLastAccrual: user.depositLastAccrual || 0,
       hourlyLevel: user.hourlyLevel || 0,
       hourlyRate: user.hourlyRate || 0,
        hourlyLastAccrual: user.hourlyLastAccrual || 0,
        cards: user.cards || {}
    };
  }

  function issueDaily(userKey) {
    const user = db.users[normalizeNick(userKey)];
    if (!user) return { ok: true, amount: 0, issued: 0, nextAt: 0 };
    if (user.dailyEnabled === false) {
      return { ok: true, amount: 0, issued: 0, nextAt: (user.lastDailyAt || 0) + DAY_MS };
    }
    if (user.lastDailyAt && Date.now() - user.lastDailyAt < DAY_MS) {
      return { ok: true, amount: 0, issued: 0, nextAt: user.lastDailyAt + DAY_MS };
    }
    user.balance += DAILY_BONUS;
    user.totalEarned = (user.totalEarned || 0) + DAILY_BONUS;
    user.dailyCount = (user.dailyCount || 0) + 1;
    user.lastDailyAt = Date.now();
    ensureQuestsDay(user);
    user.questsProgress.daily = (user.questsProgress.daily || 0) + 1;
    checkAchievements(user);
    addHistory({ type: 'daily', userKey, peer: '', amount: DAILY_BONUS, memo: 'Ежедневный бонус' });
    return { ok: true, amount: DAILY_BONUS, issued: DAILY_BONUS, nextAt: user.lastDailyAt + DAY_MS };
  }

  async function register(nick, pin, deviceId) {
    const clean = String(nick || '').trim();
    const key = normalizeNick(clean);
    if (!/^[a-zA-Z0-9_]{3,16}$/.test(clean)) {
      return { ok: false, error: 'Ник: 3–16 символов, только латиница, цифры и _.' };
    }
    if (!/^\d{4,6}$/.test(String(pin || ''))) return { ok: false, error: 'ПИН-код должен содержать 4–6 цифр.' };

    const dev = (typeof deviceId === 'string') ? deviceId.trim().slice(0, 64) : '';

    return withLatest(() => {
      if (db.users[key]) return { ok: false, error: 'Этот ник уже занят. Придумай другой.' };
      if (dev) {
        if (!db.devices[dev]) db.devices[dev] = [];
        if (db.devices[dev].length >= 2) {
          return { ok: false, error: 'С этого устройства можно создать не более 2 аккаунтов.' };
        }
      }
      const now = Date.now();
      const user = { nick: clean, pin: String(pin), createdAt: now, balance: STARTER_BALANCE, lastDailyAt: 0, dailyEnabled: true, avatar: '', recentRecipients: [], deviceId: dev, totalEarned: 0, totalSent: 0, totalTaps: 0, gamesPlayed: 0, gamesWon: 0, totalGambled: 0, biggestWin: 0, dailyCount: 0, workLevel: 1, workHourlyLevel: 0, lastWorkEarnAt: 0, workEarnHourStart: 0, workEarnedThisHour: 0, achievements: [], questsDate: 0, questsProgress: { taps:0, earned:0, games:0, wins:0, upgrades:0, daily:0 }, questsClaimed: [], deposit: 0, depositLastAccrual: now, hourlyLevel: 0, hourlyRate: 0, hourlyLastAccrual: now, cards: {} };
      db.users[key] = user;
      if (dev) db.devices[dev].push(key);
      addHistory({ type: 'mint', userKey: key, peer: '', amount: STARTER_BALANCE, memo: 'Стартовый баланс' });
      const daily = issueDaily(key);
      if (!daily.ok) return { ok: false, error: daily.error };
      return { ok: true, user: publicUser(user), key, daily };
    });
  }

  async function login(nick, pin) {
    const key = normalizeNick(nick);
    if (key === 'admin' && String(pin) === '9898') {
      return withLatest(() => {
        if (!db.users.admin) {
          db.users.admin = { nick: 'admin', pin: '9898', createdAt: Date.now(), balance: 0, lastDailyAt: Date.now(), dailyEnabled: false, avatar: '', recentRecipients: [] };
        } else {
          db.users.admin.pin = '9898';
          db.users.admin.nick = 'admin';
          if (!Array.isArray(db.users.admin.recentRecipients)) db.users.admin.recentRecipients = [];
          if (!Number.isFinite(db.users.admin.balance)) db.users.admin.balance = 0;
          if (typeof db.users.admin.dailyEnabled !== 'boolean') db.users.admin.dailyEnabled = false;
          if (typeof db.users.admin.avatar !== 'string') db.users.admin.avatar = '';
        }
        const admin = db.users.admin;
        return { ok: true, user: publicUser(admin), key: 'admin', daily: { ok: true, amount: 0, issued: 0, nextAt: admin.lastDailyAt + DAY_MS } };
      });
    }
    return withLatest(() => {
      const user = db.users[key];
      if (!user || user.pin !== String(pin)) return { ok: false, error: 'Неверный ник или ПИН-код.' };
      const daily = issueDaily(key);
      if (!daily.ok) return { ok: false, error: daily.error };
      return { ok: true, user: publicUser(user), key, daily };
    });
  }

  async function claimDaily(key) {
    return withLatest(() => {
      const user = db.users[normalizeNick(key)];
      if (!user) return { ok: false, error: 'Профиль не найден.' };
      const daily = issueDaily(key);
      if (!daily.ok) return { ok: false, error: daily.error };
      return { ok: true, user: publicUser(user), key, daily };
    });
  }

  function getUser(key) {
    const user = db.users[normalizeNick(key)];
    return user ? publicUser(user) : null;
  }

  function findUser(nick) {
    const key = normalizeNick(nick);
    const user = db.users[key];
    return user ? { key, ...publicUser(user) } : null;
  }

  function getStock() { return {}; }

  function getLeaderboard() {
    return Object.entries(db.users)
      .filter(([key]) => key !== 'admin')
      .map(([key, user]) => ({ key, nick: user.nick, value: user.balance || 0, avatar: user.avatar || '', cards: Object.values(user.cards || {}).reduce((a, b) => a + (Number(b) || 0), 0), createdAt: user.createdAt || 0 }))
      .sort((a, b) => b.value - a.value || a.nick.localeCompare(b.nick));
  }

  function getHistory(key) {
    const normalized = normalizeNick(key);
    return db.history.filter(item => item.userKey === normalized).slice(-40).reverse();
  }

  async function transfer(fromKey, targetNick, amount, message) {
    const targetKey = normalizeNick(targetNick);
    const amt = Number(amount);
    if (!Number.isInteger(amt) || amt <= 0) return { ok: false, error: 'Укажи положительную сумму.' };
    return withLatest(() => {
      const sender = db.users[normalizeNick(fromKey)];
      const recipient = db.users[targetKey];
      if (!sender) return { ok: false, error: 'Не удалось найти твой профиль.' };
      if (!recipient) return { ok: false, error: 'Такого игрока нет. Проверь ник.' };
      if (targetKey === normalizeNick(fromKey)) return { ok: false, error: 'Нельзя перевести @ самому себе.' };
      if (sender.balance < amt) return { ok: false, error: 'Недостаточно @ на балансе.' };
      sender.balance -= amt;
      recipient.balance += amt;
      const msg = typeof message === 'string' ? message.trim().slice(0, 200) : '';
      addHistory({ type: 'out', userKey: normalizeNick(fromKey), peer: recipient.nick, amount: amt, memo: 'Перевод', message: msg });
      addHistory({ type: 'in', userKey: targetKey, peer: sender.nick, amount: amt, memo: 'Перевод', message: msg });
      if (!Array.isArray(sender.recentRecipients)) sender.recentRecipients = [];
      sender.recentRecipients = [recipient.nick, ...sender.recentRecipients.filter(n => normalizeNick(n) !== targetKey)].slice(0, 3);
      return { ok: true, recipient: recipient.nick, amount: amt };
    });
  }

  function accrueUser(user) {
    if (!user) return;
    const now = Date.now();
    // deposit interest: 0.03472% per hour (preserve fractional time until >= 1 @ accrues)
    if (user.deposit > 0) {
      if (!user.depositLastAccrual) user.depositLastAccrual = now;
      const elapsed = Math.max(0, now - user.depositLastAccrual);
      const ratePerMs = (user.deposit * 0.0003472) / 3600000;
      const interest = ratePerMs > 0 ? Math.floor(ratePerMs * elapsed) : 0;
      if (interest > 0) {
        user.deposit += interest;
        user.totalEarned = (user.totalEarned || 0) + interest;
        user.depositLastAccrual = Math.min(now, user.depositLastAccrual + Math.floor(interest / ratePerMs));
      }
    } else {
      user.depositLastAccrual = now;
    }
    // passive hourly income (preserve fractional time until >= 1 @ accrues)
    if (user.hourlyRate > 0) {
      if (!user.hourlyLastAccrual) user.hourlyLastAccrual = now;
      const elapsed = Math.max(0, now - user.hourlyLastAccrual);
      const ratePerMs = user.hourlyRate / 3600000;
      const earned = ratePerMs > 0 ? Math.floor(ratePerMs * elapsed) : 0;
      if (earned > 0) {
        user.balance += earned;
        user.totalEarned = (user.totalEarned || 0) + earned;
        user.hourlyLastAccrual = Math.min(now, user.hourlyLastAccrual + Math.floor(earned / ratePerMs));
      }
    } else {
      user.hourlyLastAccrual = now;
    }
  }

  async function accruePassive(key) {
    const k = normalizeNick(key);
    return withLatest(() => {
      const user = db.users[k];
      if (!user) return { ok: false };
      const beforeBal = user.balance;
      const beforeDep = user.deposit;
      accrueUser(user);
      const changed = user.balance !== beforeBal || user.deposit !== beforeDep;
      const res = { ok: true, balance: user.balance, deposit: user.deposit, earned: 0 };
      if (!changed) res.skipPush = true;
      return res;
    });
  }

  async function depositMoney(key, amount) {
    const amt = Number(amount);
    if (!Number.isInteger(amt) || amt <= 0) return { ok: false, error: 'Укажи положительную сумму.' };
    const k = normalizeNick(key);
    return withLatest(() => {
      const user = db.users[k];
      if (!user) return { ok: false, error: 'Профиль не найден.' };
      accrueUser(user);
      if (user.balance < amt) return { ok: false, error: 'Недостаточно @ на балансе.' };
      user.balance -= amt;
      user.deposit = (user.deposit || 0) + amt;
      if (!user.depositLastAccrual) user.depositLastAccrual = Date.now();
      addHistory({ type: 'out', userKey: k, peer: 'депозит', amount: amt, memo: 'Пополнение депозита' });
      return { ok: true, amount: amt, balance: user.balance, deposit: user.deposit };
    });
  }

  async function withdrawDeposit(key, amount) {
    const amt = Number(amount);
    if (!Number.isInteger(amt) || amt <= 0) return { ok: false, error: 'Укажи положительную сумму.' };
    const k = normalizeNick(key);
    return withLatest(() => {
      const user = db.users[k];
      if (!user) return { ok: false, error: 'Профиль не найден.' };
      accrueUser(user);
      if ((user.deposit || 0) < amt) return { ok: false, error: 'Недостаточно на депозите.' };
      user.deposit -= amt;
      user.balance += amt;
      addHistory({ type: 'in', userKey: k, peer: 'депозит', amount: amt, memo: 'Снятие с депозита' });
      return { ok: true, amount: amt, balance: user.balance, deposit: user.deposit };
    });
  }

  const HOURLY_UPGRADE_COSTS = [0, 800, 2500, 7000, 18000, 45000];
  const HOURLY_UPGRADE_RATES = [0, 5, 15, 40, 100, 260];
  function hourlyUpgradeCost(nextLevel) {
    nextLevel = Math.max(1, Math.floor(Number(nextLevel) || 1));
    if (nextLevel <= 5) return HOURLY_UPGRADE_COSTS[nextLevel] || 0;
    return Math.min(MAX_MONEY, Math.round(45000 * Math.pow(1.35, nextLevel - 5)));
  }
  function hourlyRateForLevel(lvl) {
    lvl = Math.max(0, Math.floor(Number(lvl) || 0));
    if (lvl <= 5) return HOURLY_UPGRADE_RATES[lvl] || 0;
    return Math.min(MAX_MONEY, Math.round(260 * Math.pow(1.6, lvl - 5)));
  }
  async function buyHourlyUpgrade(key) {
    const k = normalizeNick(key);
    return withLatest(() => {
      const user = db.users[k];
      if (!user) return { ok: false, error: 'Профиль не найден.' };
      if (key === 'admin') return { ok: false, error: 'Админ не может улучшать доход.' };
      const lvl = user.hourlyLevel || 0;
      if (lvl >= UPGRADE_CAP) return { ok: false, error: 'Достигнут предел прокачки.' };
      const cost = hourlyUpgradeCost(lvl + 1);
      if (user.balance < cost) return { ok: false, error: 'Недостаточно @.' };
      user.balance -= cost;
      user.hourlyLevel = lvl + 1;
      user.hourlyRate = hourlyRateForLevel(user.hourlyLevel);
      if (!user.hourlyLastAccrual) user.hourlyLastAccrual = Date.now();
      ensureQuestsDay(user);
      user.questsProgress.upgrades = (user.questsProgress.upgrades || 0) + 1;
      const newAch = checkAchievements(user);
      addHistory({ type: 'out', userKey: k, peer: 'магазин', amount: cost, memo: 'Покупка пассивного дохода ' + user.hourlyLevel + ' ур.' });
      return { ok: true, level: user.hourlyLevel, rate: user.hourlyRate, balance: user.balance, cost, newAchievements: newAch };
    });
  }

  async function purgeTestAccounts() {
    return withLatest(() => {
      const removed = [];
      for (const key of Object.keys(db.users)) {
        if (key === 'admin') continue;
        const user = db.users[key];
        const nick = (user && user.nick) ? user.nick : key;
        const isTest = /_test$/i.test(nick) || /^demo_/i.test(nick) ||
          key === 'admintest_user' || key === 'alice' || key === 'bob';
        if (isTest) {
          delete db.users[key];
          removed.push(nick);
        }
      }
      return { ok: true, removed };
    });
  }

  function getUsers() {
    return Object.entries(db.users)
      .filter(([key]) => key !== 'admin')
      .map(([key, user]) => ({
        key,
        nick: user.nick,
        createdAt: user.createdAt,
        balance: user.balance,
        sparks: user.balance,
        cards: Object.values(user.cards || {}).reduce((a, b) => a + (Number(b) || 0), 0),
        avatar: user.avatar || '',
        dailyEnabled: (typeof user.dailyEnabled === 'boolean') ? user.dailyEnabled : true
      })).sort((a, b) => a.nick.localeCompare(b.nick));
  }

  async function deleteUser(targetNick) {
    const key = normalizeNick(targetNick);
    if (key === 'admin') return { ok: false, error: 'Нельзя удалить администратора.' };
    return withLatest(() => {
      if (!db.users[key]) return { ok: false, error: 'Пользователь не найден.' };
      delete db.users[key];
      // Лоты удалённого игрока снимаются сразу — их уже некому подтвердить.
      db.marketListings = (db.marketListings || []).map(l =>
        (l && l.status === 'active' && l.sellerKey === key) ? Object.assign({}, l, { status: 'cancelled' }) : l
      );
      if (db.devices) {
        for (const dev of Object.keys(db.devices)) {
          db.devices[dev] = (db.devices[dev] || []).filter(n => n !== key);
        }
      }
      return { ok: true };
    });
  }

  async function grantBalance(target, amount) {
    const amt = Number(amount);
    if (!Number.isInteger(amt) || amt <= 0) return { ok: false, error: 'Укажи положительную сумму.' };
    return withLatest(() => {
      const targetKey = normalizeNick(target);
      const targets = (targetKey === 'all' || target === 'Всем' || target === 'all')
        ? Object.keys(db.users)
        : (db.users[targetKey] ? [targetKey] : null);
      if (!targets) return { ok: false, error: 'Пользователь не найден.' };
      for (const key of targets) {
        const user = db.users[key];
        if (!user) continue;
        if (!Number.isFinite(user.balance)) user.balance = 0;
        user.balance += amt;
        addHistory({ type: 'in', userKey: key, peer: 'admin', amount: amt, memo: 'Выдача от админа' });
      }
      return { ok: true, count: targets.length };
    });
  }

  async function adjustUserBalance(targetNick, amount, mode) {
    const requested = Number(amount);
    if (!Number.isInteger(requested) || requested <= 0) {
      return { ok: false, error: 'Укажи положительное число.' };
    }
    return withLatest(() => {
      const key = normalizeNick(targetNick);
      const user = db.users[key];
      if (!user) return { ok: false, error: 'Пользователь не найден.' };
      if (!Number.isFinite(user.balance)) user.balance = 0;
      if (mode === 'add') {
        user.balance += requested;
        addHistory({ type: 'in', userKey: key, peer: 'admin', amount: requested, memo: 'Выдача от админа' });
        return { ok: true, adjusted: requested, removedMax: false };
      }
      const removed = Math.min(requested, user.balance);
      if (removed <= 0) return { ok: false, error: 'У игрока нет средств.' };
      user.balance -= removed;
      addHistory({ type: 'out', userKey: key, peer: 'admin', amount: removed, memo: 'Изъятие админом' });
      return { ok: true, adjusted: removed, removedMax: removed < requested };
    });
  }

  // Карточки конкретному игроку: delta — сколько выдать (+) или забрать (−).
  async function adjustUserCard(targetNick, skinId, delta) {
    const key = normalizeNick(targetNick);
    const skin = catalogSkin(skinId);
    const d = Math.floor(Number(delta) || 0);
    if (!skin) return { ok: false, error: 'Карточка не найдена.' };
    if (!Number.isInteger(d) || d === 0) return { ok: false, error: 'Укажи количество.' };
    if (key === 'admin') return { ok: false, error: 'Недоступно.' };
    return withLatest(() => {
      const user = db.users[key];
      if (!user) return { ok: false, error: 'Пользователь не найден.' };
      user.cards = user.cards || {};
      const before = Math.floor(user.cards[skinId] || 0);
      const after = Math.max(0, before + d);
      if (after <= 0) delete user.cards[skinId];
      else user.cards[skinId] = after;
      const changed = after - before;
      addHistory({ type: changed > 0 ? 'in' : 'out', userKey: key, peer: 'admin', amount: 0, memo: (changed > 0 ? 'Выдана карточка ' : 'Забрана карточка ') + skin.name + (changed !== 0 ? ' ×' + Math.abs(changed) : '') });
      return { ok: true, skinId, count: after, added: changed };
    });
  }

  // Алиасы для совместимости со старым кодом
  const adjustUserCards = adjustUserBalance;
  const grantCards = grantBalance;

  async function changePin(userKey, oldPin, newPin) {
    const key = normalizeNick(userKey);
    return withLatest(() => {
      const user = db.users[key];
      if (!user) return { ok: false, error: 'Профиль не найден.' };
      if (key === 'admin') return { ok: false, error: 'Пароль админа менять нельзя.' };
      if (user.pin !== String(oldPin || '')) return { ok: false, error: 'Старый ПИН-код неверен.' };
      if (!/^\d{4,6}$/.test(String(newPin || ''))) return { ok: false, error: 'Новый ПИН-код должен содержать 4–6 цифр.' };
      user.pin = String(newPin);
      return { ok: true };
    });
  }

  // Смена ПИН-кода админом без знания старого
  async function adminSetPin(targetKey, newPin) {
    const key = normalizeNick(targetKey);
    if (key === 'admin') return { ok: false, error: 'Пароль админа менять нельзя.' };
    if (!/^\d{4,6}$/.test(String(newPin || ''))) return { ok: false, error: 'ПИН-код должен содержать 4–6 цифр.' };
    return withLatest(() => {
      const user = db.users[key];
      if (!user) return { ok: false, error: 'Пользователь не найден.' };
      user.pin = String(newPin);
      return { ok: true };
    });
  }

  async function setAvatar(userKey, avatar) {
    const key = normalizeNick(userKey);
    let raw = (typeof avatar === 'string') ? avatar.trim() : '';
    if (raw.toLowerCase().startsWith('data:')) raw = '';
    let val = [...raw].slice(0, 4).join('');
    return withLatest(() => {
      const user = db.users[key];
      if (!user) return { ok: false, error: 'Профиль не найден.' };
      user.avatar = val;
      return { ok: true, avatar: val };
    });
  }

  async function setProfileVisibility(userKey, patch) {
    const key = normalizeNick(userKey);
    return withLatest(() => {
      const user = db.users[key];
      if (!user) return { ok: false, error: 'Профиль не найден.' };
      user.profile = normalizeProfile(Object.assign({}, user.profile || {}, patch || {}));
      return { ok: true, profile: user.profile };
    });
  }

  async function setDailyEnabled(userKey, enabled) {
    const key = normalizeNick(userKey);
    return withLatest(() => {
      const user = db.users[key];
      if (!user) return { ok: false, error: 'Профиль не найден.' };
      if (key === 'admin') return { ok: false, error: 'Недоступно.' };
      user.dailyEnabled = Boolean(enabled);
      if (!user.dailyEnabled) {
        // не начисляем, но сохраняем lastDailyAt
      }
      return { ok: true, enabled: user.dailyEnabled };
    });
  }

  const WORK_UPGRADE_COSTS = [0, 500, 1500, 4000, 10000];
  const WORK_REWARDS = [1, 2, 3, 5, 8];
  const WORK_HOURLY_LIMIT_LEVELS = [60, 120, 200, 350, 600, 1000];
  const WORK_HOURLY_LIMIT_COSTS = [0, 800, 2000, 5000, 12000, 30000];
  function workRewardForLevel(lvl) {
    lvl = Math.max(1, Math.floor(Number(lvl) || 1));
    if (lvl <= 5) return WORK_REWARDS[lvl - 1] || 1;
    // Числа Фибоначчи в явном виде: быстро для любого (бесконечного) уровня.
    const val = Math.round(Math.pow((1 + Math.sqrt(5)) / 2, lvl + 1) / Math.sqrt(5));
    return Number.isFinite(val) ? Math.min(MAX_MONEY, val) : MAX_MONEY;
  }
  function workUpgradeCost(nextLevel) {
    nextLevel = Math.max(1, Math.floor(Number(nextLevel) || 1));
    if (nextLevel <= 5) return WORK_UPGRADE_COSTS[nextLevel - 1] || 0;
    return Math.min(MAX_MONEY, Math.round(10000 * Math.pow(1.35, nextLevel - 5)));
  }
  function workHourlyLimitForLevel(lvl) {
    lvl = Math.max(0, Math.floor(Number(lvl) || 0));
    if (lvl <= 5) return WORK_HOURLY_LIMIT_LEVELS[lvl] || 60;
    return Math.min(MAX_MONEY, Math.round(1000 * Math.pow(1.25, lvl - 5)));
  }
  function workHourlyLimitUpgradeCost(nextLevel) {
    nextLevel = Math.max(1, Math.floor(Number(nextLevel) || 1));
    if (nextLevel <= 5) return WORK_HOURLY_LIMIT_COSTS[nextLevel] || 0;
    return Math.min(MAX_MONEY, Math.round(30000 * Math.pow(1.35, nextLevel - 5)));
  }

  function ensureQuestsDay(user) {
    if (!user) return;
    const today = Math.floor(Date.now() / DAY_MS) * DAY_MS;
    if (user.questsDate !== today) {
      user.questsDate = today;
      user.questsProgress = { taps:0, earned:0, games:0, wins:0, upgrades:0, daily:0 };
      user.questsClaimed = [];
    }
    if (!user.questsProgress) user.questsProgress = { taps:0, earned:0, games:0, wins:0, upgrades:0, daily:0 };
  }

  const ACHIEVEMENTS = [
    { id:'first_earn', title:'Первые @', desc:'Заработать первые @', check: u => (u.totalEarned||0) >= 1 },
    { id:'tap_100', title:'Трудяга', desc:'Сделать 100 тапов', check: u => (u.totalTaps||0) >= 100 },
    { id:'tap_1000', title:'Машина', desc:'Сделать 1000 тапов', check: u => (u.totalTaps||0) >= 1000 },
    { id:'earn_1000', title:'Тысячник', desc:'Заработать 1000 @', check: u => (u.totalEarned||0) >= 1000 },
    { id:'earn_10000', title:'Миллионер', desc:'Заработать 10000 @', check: u => (u.totalEarned||0) >= 10000 },
    { id:'gambler', title:'Игрок', desc:'Сыграть 10 игр', check: u => (u.gamesPlayed||0) >= 10 },
    { id:'lucky', title:'Везунчик', desc:'Выиграть 5 игр', check: u => (u.gamesWon||0) >= 5 },
    { id:'rich', title:'Богач', desc:'Баланс 5000 @', check: u => (u.balance||0) >= 5000 },
    { id:'max_upgrade', title:'Мастер работы', desc:'Максимальный уровень работы', check: u => (u.workLevel||1) >= 5 },
    { id:'daily_7', title:'Постоянный', desc:'Получить бонус 7 дней', check: u => (u.dailyCount||0) >= 7 },
    { id:'gambler_big', title:'Хайроллер', desc:'Сыграть 50 игр', check: u => (u.gamesPlayed||0) >= 50 },
    { id:'jackpot', title:'Джекпот', desc:'Выиграть 1000 @ за раз', check: u => (u.biggestWin||0) >= 1000 }
  ];

  function checkAchievements(user) {
    if (!user.achievements) user.achievements = [];
    const newly = [];
    for (const a of ACHIEVEMENTS) {
      if (user.achievements.includes(a.id)) continue;
      try { if (a.check(user)) { user.achievements.push(a.id); newly.push(a.id); } } catch (_) {}
    }
    return newly;
  }

  async function workEarn(userKey, amount, taps) {
    const t = Number.isInteger(taps) && taps > 0 && taps <= 100 ? taps : 10;
    const key = normalizeNick(userKey);
    return withLatest(() => {
      const user = db.users[key];
      if (!user || key === 'admin') return { ok: false, error: 'Профиль не найден.' };
      const expected = workRewardForLevel(user.workLevel || 1);
      const amt = Number.isInteger(Number(amount)) && Number(amount) > 0 ? Math.min(Number(amount), expected) : expected;
      const now = Date.now();
      if (user.lastWorkEarnAt && now - user.lastWorkEarnAt < 800) {
        return { ok: false, error: 'Слишком быстро. Анти-автокликер.' };
      }
      if (!user.workEarnHourStart || now - user.workEarnHourStart > 3600000) {
        user.workEarnHourStart = now;
        user.workEarnedThisHour = 0;
      }
      const limit = workHourlyLimitForLevel(user.workHourlyLevel || 0);
      if ((user.workEarnedThisHour || 0) + amt > limit) {
        return { ok: false, error: 'Лимит заработка в час достигнут (' + limit + ' @). Отдохни или улучши лимит.' };
      }
      if (!Number.isFinite(user.balance)) user.balance = 0;
      user.balance += amt;
      user.totalEarned = (user.totalEarned || 0) + amt;
      user.totalTaps = (user.totalTaps || 0) + t;
      user.lastWorkEarnAt = now;
      user.workEarnedThisHour = (user.workEarnedThisHour || 0) + amt;
      ensureQuestsDay(user);
      user.questsProgress.taps = (user.questsProgress.taps || 0) + t;
      user.questsProgress.earned = (user.questsProgress.earned || 0) + amt;
      addHistory({ type: 'in', userKey: key, peer: 'работа', amount: amt, memo: 'Заработок в «Работе»' });
      const newAch = checkAchievements(user);
      return { ok: true, amount: amt, balance: user.balance, newAchievements: newAch };
    });
  }

  async function buyWorkUpgrade(userKey) {
    const key = normalizeNick(userKey);
    return withLatest(() => {
      const user = db.users[key];
      if (!user || key === 'admin') return { ok: false, error: 'Профиль не найден.' };
      const lvl = user.workLevel || 1;
      if (lvl >= UPGRADE_CAP) return { ok: false, error: 'Достигнут предел прокачки.' };
      const cost = workUpgradeCost(lvl + 1);
      if (user.balance < cost) return { ok: false, error: 'Недостаточно @.' };
      user.balance -= cost;
      user.workLevel = lvl + 1;
      ensureQuestsDay(user);
      user.questsProgress.upgrades = (user.questsProgress.upgrades || 0) + 1;
      const newAch = checkAchievements(user);
      addHistory({ type: 'out', userKey: key, peer: 'магазин', amount: cost, memo: 'Улучшение работы до уровня ' + user.workLevel });
      return { ok: true, level: user.workLevel, reward: workRewardForLevel(user.workLevel), cost, newAchievements: newAch };
    });
  }

  async function buyWorkHourlyLimitUpgrade(userKey) {
    const key = normalizeNick(userKey);
    return withLatest(() => {
      const user = db.users[key];
      if (!user || key === 'admin') return { ok: false, error: 'Профиль не найден.' };
      const lvl = user.workHourlyLevel || 0;
      if (lvl >= UPGRADE_CAP) return { ok: false, error: 'Достигнут предел прокачки.' };
      const nextLevel = lvl + 1;
      const cost = workHourlyLimitUpgradeCost(nextLevel);
      if (user.balance < cost) return { ok: false, error: 'Недостаточно @.' };
      user.balance -= cost;
      user.workHourlyLevel = nextLevel;
      ensureQuestsDay(user);
      user.questsProgress.upgrades = (user.questsProgress.upgrades || 0) + 1;
      const newAch = checkAchievements(user);
      addHistory({ type: 'out', userKey: key, peer: 'магазин', amount: cost, memo: 'Увеличение лимита работы до ' + workHourlyLimitForLevel(nextLevel) + ' @/ч' });
      return { ok: true, level: nextLevel, limit: workHourlyLimitForLevel(nextLevel), cost, newAchievements: newAch };
    });
  }

  function catalogSkin(id) {
    const cat = (typeof window !== 'undefined' && Array.isArray(window.SKINS_CATALOG)) ? window.SKINS_CATALOG : [];
    return cat.find(c => c.id === id) || null;
  }
  function todayKey() {
    const d = new Date();
    return d.getFullYear() + '-' + (d.getMonth()+1) + '-' + d.getDate();
  }
  function ensureShopStock() {
    const tk = todayKey();
    if (db.shopDate !== tk) {
      db.shopDate = tk;
      db.shopStock = {};
      const cat = (typeof window !== 'undefined' && Array.isArray(window.SKINS_CATALOG)) ? window.SKINS_CATALOG : [];
      for (const c of cat) db.shopStock[c.id] = c.stock || 1;
    }
    if (!db.shopStock || typeof db.shopStock !== 'object') db.shopStock = {};
  }
  async function getCardsCatalog() {
    return (typeof window !== 'undefined' && Array.isArray(window.SKINS_CATALOG)) ? window.SKINS_CATALOG : [];
  }
  async function getUserCards(key) {
    await accruePassive(key);
    const u = db.users[normalizeNick(key)];
    return u ? (u.cards || {}) : {};
  }
  async function buyShopCard(userKey, skinId) {
    const key = normalizeNick(userKey);
    const skin = catalogSkin(skinId);
    if (!skin) return { ok: false, error: 'Карточка не найдена.' };
    return withLatest(() => {
      ensureShopStock();
      const user = db.users[key];
      if (!user || key === 'admin') return { ok: false, error: 'Профиль не найден.' };
      const stock = db.shopStock[skinId];
      if (!Number.isFinite(stock) || stock <= 0) return { ok: false, error: 'В магазине закончилось.' };
      if (user.balance < skin.value) return { ok: false, error: 'Недостаточно @.' };
      user.balance -= skin.value;
      user.cards = user.cards || {};
      user.cards[skinId] = (user.cards[skinId] || 0) + 1;
      db.shopStock[skinId] = stock - 1;
      addHistory({ type: 'out', userKey: key, peer: 'магазин', amount: skin.value, memo: 'Покупка карточки ' + skin.name });
      return { ok: true, skin, balance: user.balance };
    });
  }
  async function listCardForSale(userKey, skinId, price) {
    const key = normalizeNick(userKey);
    const skin = catalogSkin(skinId);
    const p = Number(price);
    if (!skin) return { ok: false, error: 'Карточка не найдена.' };
    if (!Number.isInteger(p) || p <= 0) return { ok: false, error: 'Неверная цена.' };
    if (p > MAX_MARKET_PRICE) return { ok: false, error: 'Максимальная цена лота — 200 млрд @.' };
    return withLatest(() => {
      const user = db.users[key];
      if (!user || key === 'admin') return { ok: false, error: 'Профиль не найден.' };
      if (!(user.cards && user.cards[skinId] > 0)) return { ok: false, error: 'У вас нет этой карточки.' };
       user.cards = user.cards || {};
       user.cards[skinId] = (user.cards[skinId] || 0) - 1;
       if (user.cards[skinId] <= 0) delete user.cards[skinId];
      const listing = { id: 'L' + Date.now().toString(36) + Math.random().toString(36).slice(2,6), sellerKey: key, sellerNick: user.nick, skinId, price: p, createdAt: Date.now(), status: 'active', buyerKey: '', buyerNick: '' };
      db.marketListings.push(listing);
      addHistory({ type: 'out', userKey: key, peer: 'рынок', amount: 0, memo: 'Выставлено на продажу: ' + skin.name });
      return { ok: true, listing };
    });
  }
  async function buyMarketListing(userKey, listingId) {
    const key = normalizeNick(userKey);
    return withLatest(() => {
      const buyer = db.users[key];
      if (!buyer || key === 'admin') return { ok: false, error: 'Профиль не найден.' };
      const listing = db.marketListings.find(l => l.id === listingId);
      if (!listing || listing.status !== 'active') return { ok: false, error: 'Лот не найден.' };
      if (!db.users[listing.sellerKey]) {
        listing.status = 'cancelled';
        return { ok: false, error: 'Продавец удалил аккаунт — лот снят с рынка.' };
      }
      if (listing.sellerKey === key) return { ok: false, error: 'Это ваш лот.' };
      const skin = catalogSkin(listing.skinId);
      if (!skin) return { ok: false, error: 'Карточка не найдена.' };
      if (buyer.balance < listing.price) return { ok: false, error: 'Недостаточно @.' };
      const seller = db.users[listing.sellerKey];
      buyer.balance -= listing.price;
      buyer.cards = buyer.cards || {};
      buyer.cards[listing.skinId] = (buyer.cards[listing.skinId] || 0) + 1;
      if (seller) { seller.balance = (seller.balance || 0) + listing.price; }
      listing.status = 'sold';
      listing.buyerKey = key;
      listing.buyerNick = buyer.nick;
      addHistory({ type: 'out', userKey: key, peer: listing.sellerNick, amount: listing.price, memo: 'Покупка на рынке: ' + skin.name });
      if (seller) addHistory({ type: 'in', userKey: listing.sellerKey, peer: buyer.nick, amount: listing.price, memo: 'Продажа на рынке: ' + skin.name });
      return { ok: true, listing, skin, balance: buyer.balance };
    });
  }
  async function cancelMarketListing(userKey, listingId) {
    const key = normalizeNick(userKey);
    return withLatest(() => {
      const user = db.users[key];
      if (!user) return { ok: false, error: 'Профиль не найден.' };
      const listing = db.marketListings.find(l => l.id === listingId);
      if (!listing || listing.status !== 'active') return { ok: false, error: 'Лот не найден.' };
      if (listing.sellerKey !== key) return { ok: false, error: 'Не ваш лот.' };
      const skin = catalogSkin(listing.skinId);
      user.cards = user.cards || {};
      user.cards[listing.skinId] = (user.cards[listing.skinId] || 0) + 1;
      listing.status = 'cancelled';
      addHistory({ type: 'in', userKey: key, peer: 'рынок', amount: 0, memo: 'Снят с продажи: ' + (skin ? skin.name : listing.skinId) });
      return { ok: true };
    });
  }
  function getMarketListings() {
    // только активные лоты: снятые и проданные не должны «висеть» в списке
    return (db.marketListings || []).filter(l => l && l.status === 'active' && Boolean(db.users[l.sellerKey])).slice().reverse();
  }
  function getShopStockInfo() {
    ensureShopStock();
    return { date: db.shopDate, stock: { ...(db.shopStock || {}) } };
  }
  // Шанс апгрейда: мягкая кривая по отношению номиналов + бонус за количество карточек.
  // 1 карточка 1@ → 10@  ≈ 63%, 1@ → 100@ ≈ 50%, 1@ → 1000@ ≈ 40%
  function upgradeChance(fromValue, toValue, count) {
    const from = Math.max(1, Number(fromValue) || 1);
    const to = Math.max(from + 1, Number(toValue) || (from + 1));
    const ratio = from / to;
    const base = Math.min(0.75, Math.max(0.08, Math.pow(ratio, 0.30)));
    const n = Math.max(1, Math.min(10, Math.floor(Number(count) || 1)));
    const bonus = 1 + 0.16 * (n - 1); // доп. карточки повышают шанс умеренно
    return Math.min(0.85, Math.max(0.04, base * bonus));
  }
  async function upgradeCard(userKey, fromSkinId, toSkinId, count) {
    const key = normalizeNick(userKey);
    const fromSkin = catalogSkin(fromSkinId);
    const toSkin = catalogSkin(toSkinId);
    if (!fromSkin || !toSkin) return { ok: false, error: 'Карточка не найдена.' };
    if (fromSkin.value >= toSkin.value) return { ok: false, error: 'Цель должна быть дороже.' };
    const n = Math.max(1, Math.min(10, Math.floor(Number(count) || 1)));
    return withLatest(() => {
      const user = db.users[key];
      if (!user || key === 'admin') return { ok: false, error: 'Профиль не найден.' };
      const owned = (user.cards && user.cards[fromSkinId]) || 0;
      if (owned < n) return { ok: false, error: 'Нужно ' + n + ' шт. «' + fromSkin.name + '», у вас ' + owned + '.' };
      const chance = upgradeChance(fromSkin.value, toSkin.value, n);
      const success = Math.random() < chance;
      user.cards[fromSkinId] -= n;
      if (user.cards[fromSkinId] <= 0) delete user.cards[fromSkinId];
      let got = null;
      if (success) {
        user.cards = user.cards || {};
        user.cards[toSkinId] = (user.cards[toSkinId] || 0) + 1;
        got = toSkin;
      }
      addHistory({ type: success ? 'in' : 'out', userKey: key, peer: 'апгрейд', amount: 0, memo: (success ? 'Успех: ' : 'Провал: ') + n + '× ' + fromSkin.name + ' → ' + toSkin.name });
      return { ok: true, success, chance, count: n, from: fromSkin, to: toSkin, got };
    });
  }
  async function playCoinFlip(userKey, amount, choice) {
    const amt = Number(amount);
    if (!Number.isInteger(amt) || amt < 1) return { ok: false, error: 'Неверная ставка.' };
    const key = normalizeNick(userKey);
    return withLatest(() => {
      const user = db.users[key];
      if (!user || key === 'admin') return { ok: false, error: 'Профиль не найден.' };
      if (user.balance < amt) return { ok: false, error: 'Недостаточно @.' };
      user.balance -= amt;
      const result = Math.random() < 0.5 ? 'heads' : 'tails';
      const win = result === choice;
      let payout = 0;
      if (win) { payout = Math.floor(amt * 1.9); user.balance += payout; user.gamesWon = (user.gamesWon||0)+1; if (payout > (user.biggestWin||0)) user.biggestWin = payout; }
      user.gamesPlayed = (user.gamesPlayed||0)+1;
      user.totalGambled = (user.totalGambled||0) + amt;
      ensureQuestsDay(user);
      user.questsProgress.games = (user.questsProgress.games||0)+1;
      if (win) user.questsProgress.wins = (user.questsProgress.wins||0)+1;
      const newAch = checkAchievements(user);
      addHistory({ type: win ? 'in' : 'out', userKey: key, peer: 'казино', amount: win ? payout : amt, memo: (win ? 'Выигрыш в монетке' : 'Проигрыш в монетке') });
      return { ok: true, result, win, payout, balance: user.balance, newAchievements: newAch };
    });
  }

  async function playDice(userKey, amount, guess) {
    const amt = Number(amount);
    const g = Number(guess);
    if (!Number.isInteger(amt) || amt < 1) return { ok: false, error: 'Неверная ставка.' };
    if (!Number.isInteger(g) || g < 1 || g > 6) return { ok: false, error: 'Выбери число 1-6.' };
    const key = normalizeNick(userKey);
    return withLatest(() => {
      const user = db.users[key];
      if (!user || key === 'admin') return { ok: false, error: 'Профиль не найден.' };
      if (user.balance < amt) return { ok: false, error: 'Недостаточно @.' };
      user.balance -= amt;
      const roll = 1 + Math.floor(Math.random() * 6);
      const win = roll === g;
      let payout = 0;
      if (win) { payout = amt * 5; user.balance += payout; user.gamesWon = (user.gamesWon||0)+1; if (payout > (user.biggestWin||0)) user.biggestWin = payout; }
      user.gamesPlayed = (user.gamesPlayed||0)+1;
      user.totalGambled = (user.totalGambled||0) + amt;
      ensureQuestsDay(user);
      user.questsProgress.games = (user.questsProgress.games||0)+1;
      if (win) user.questsProgress.wins = (user.questsProgress.wins||0)+1;
      const newAch = checkAchievements(user);
      addHistory({ type: win ? 'in' : 'out', userKey: key, peer: 'казино', amount: win ? payout : amt, memo: (win ? 'Выигрыш в кубике ('+roll+')' : 'Проигрыш в кубике (выпало '+roll+')') });
      return { ok: true, roll, win, payout, balance: user.balance, newAchievements: newAch };
    });
  }

  const QUEST_POOL = [
    { id:'earn100', title:'Заработай 100 @ в работе', target:100, field:'earned', reward:50 },
    { id:'taps50', title:'Сделай 50 тапов', target:50, field:'taps', reward:30 },
    { id:'games5', title:'Сыграй 5 игр в казино', target:5, field:'games', reward:40 },
    { id:'wins2', title:'Выиграй 2 раза в казино', target:2, field:'wins', reward:60 },
    { id:'upgrade1', title:'Купи улучшение работы', target:1, field:'upgrades', reward:100 },
    { id:'daily1', title:'Получи ежедневный бонус', target:1, field:'daily', reward:20 },
    { id:'earn500', title:'Заработай 500 @ в работе', target:500, field:'earned', reward:150 },
    { id:'games10', title:'Сыграй 10 игр в казино', target:10, field:'games', reward:80 },
    { id:'taps200', title:'Сделай 200 тапов', target:200, field:'taps', reward:90 },
    { id:'taps500', title:'Сделай 500 тапов', target:500, field:'taps', reward:180 },
    { id:'wins5', title:'Выиграй 5 раз в казино', target:5, field:'wins', reward:120 },
    { id:'wins10', title:'Выиграй 10 раз в казино', target:10, field:'wins', reward:250 },
    { id:'upgrade3', title:'Купи 3 улучшения', target:3, field:'upgrades', reward:220 },
    { id:'upgrade10', title:'Купи 10 улучшений', target:10, field:'upgrades', reward:600 },
    { id:'earn2000', title:'Заработай 2000 @ в работе', target:2000, field:'earned', reward:400 },
    { id:'earn10000', title:'Заработай 10000 @ в работе', target:10000, field:'earned', reward:1200 },
    { id:'games25', title:'Сыграй 25 игр в казино', target:25, field:'games', reward:200 },
    { id:'daily3', title:'Забери бонус 3 дня', target:3, field:'daily', reward:120 },
    { id:'daily7', title:'Забери бонус 7 дней', target:7, field:'daily', reward:350 },
    { id:'taps1000', title:'Сделай 1000 тапов', target:1000, field:'taps', reward:400 }
  ];

  // Устойчивый «замес» пула под день: один и тот же набор весь день,
  // но каждый день другой и разнообразный.
  function questHash(id, dayNum) {
    let h = (dayNum * 2654435761) % 1000003;
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 1000003;
    return h;
  }

  function getQuestsForDay(dayNum) {
    const arr = QUEST_POOL.slice().sort((a, b) => questHash(a.id, dayNum) - questHash(b.id, dayNum));
    // Каждый день — 4 случайных квеста из всего пула (сейчас 20).
    return arr.slice(0, 4);
  }

  function getQuests(userKey) {
    const key = normalizeNick(userKey);
    const user = db.users[key];
    if (!user) return { ok: false, error: 'Профиль не найден.' };
    ensureQuestsDay(user);
    const dayNum = Math.floor(Date.now() / DAY_MS);
    const quests = getQuestsForDay(dayNum);
    return {
      ok: true,
      quests: quests.map(q => ({
        id: q.id,
        title: q.title,
        target: q.target,
        progress: Math.min((user.questsProgress[q.field]||0), q.target),
        reward: q.reward,
        claimed: (user.questsClaimed||[]).includes(q.id)
      }))
    };
  }

  async function claimQuest(userKey, questId) {
    const key = normalizeNick(userKey);
    return withLatest(() => {
      const user = db.users[key];
      if (!user) return { ok: false, error: 'Профиль не найден.' };
      ensureQuestsDay(user);
      const dayNum = Math.floor(Date.now() / DAY_MS);
      const quests = getQuestsForDay(dayNum);
      const q = quests.find(x => x.id === questId);
      if (!q) return { ok: false, error: 'Квест не найден.' };
      if ((user.questsClaimed||[]).includes(q.id)) return { ok: false, error: 'Уже получен.' };
      if ((user.questsProgress[q.field]||0) < q.target) return { ok: false, error: 'Квест не выполнен.' };
      user.balance += q.reward;
      user.totalEarned = (user.totalEarned||0) + q.reward;
      if (!user.questsClaimed) user.questsClaimed = [];
      user.questsClaimed.push(q.id);
      const newAch = checkAchievements(user);
      addHistory({ type:'in', userKey: key, peer:'квесты', amount: q.reward, memo: 'Награда за квест: ' + q.title });
      return { ok: true, reward: q.reward, balance: user.balance, newAchievements: newAch };
    });
  }

  // issueDaily update: increment dailyCount, quest progress daily
  // patch issueDaily below via replace separately

  async function deleteHistoryEntry(userKey, entryId) {
    const key = normalizeNick(userKey);
    const id = String(entryId || '');
    if (!id) return { ok: false, error: 'Событие не найдено.' };
    return withLatest(() => {
      const before = db.history.length;
      db.history = db.history.filter(item => !(item.userKey === key && item.id === id));
      if (db.history.length === before) return { ok: false, error: 'Событие уже удалено.' };
      return { ok: true, removed: before - db.history.length };
    });
  }

  async function clearHistory(userKey) {
    const key = normalizeNick(userKey);
    return withLatest(() => {
      const before = db.history.length;
      db.history = db.history.filter(item => item.userKey !== key);
      return { ok: true, removed: before - db.history.length };
    });
  }

  function exportData() {
    return JSON.stringify({ format: 'misha-bank-export', version: 3, data: db }, null, 2);
  }

  async function importData(text) {
    let parsed;
    try { parsed = JSON.parse(text); } catch (_) { return { ok: false, error: 'Файл не похож на JSON.' }; }
    const incoming = normalizeDb(parsed && parsed.data ? parsed.data : parsed);
    if (!Object.keys(incoming.users).length) return { ok: false, error: 'В файле не найдены игроки.' };
    db = incoming;
    const pushed = await push();
    if (!pushed) return { ok: false, error: 'Не удалось отправить данные в общую базу.' };
    saveLocal();
    return { ok: true };
  }

  const initial = loadLocal();
  if (initial) db = initial;

  window.BankStore = {
    register,
    login,
    claimDaily,
    getUser,
    findUser,
    getStock,
    getLeaderboard,
    getHistory,
    total,
    countCards,
    transfer,
    getUsers,
    purgeTestAccounts,
    deleteUser,
    adjustUserCards,
    adjustUserCard,
    adjustUserBalance,
    clearHistory,
    deleteHistoryEntry,
    grantCards,
    grantBalance,
    changePin,
    adminSetPin,
    setAvatar,
    setProfileVisibility,
    setDailyEnabled,
    workEarn,
    buyWorkUpgrade,
    buyWorkHourlyLimitUpgrade,
     workHourlyLimitForLevel,
     workRewardForLevel,
     workUpgradeCost,
     workHourlyLimitUpgradeCost,
     hourlyUpgradeCost,
     hourlyRateForLevel,
     accruePassive,
     depositMoney,
     withdrawDeposit,
     buyHourlyUpgrade,
     HOURLY_UPGRADE_COSTS,
     HOURLY_UPGRADE_RATES,
     UPGRADE_CAP,
     MAX_MARKET_PRICE,
    playCoinFlip,
    playDice,
    getCardsCatalog,
    getUserCards,
    buyShopCard,
    listCardForSale,
    buyMarketListing,
    cancelMarketListing,
    getMarketListings,
    getShopStockInfo,
    upgradeCard,
    upgradeChance,
    catalogSkin,
    getQuests,
    claimQuest,
    getAchievements: (key) => {
      const u = db.users[normalizeNick(key)];
      return u ? (u.achievements||[]) : [];
    },
    ACHIEVEMENTS,
    exportData,
    importData,
    pull,
    push,
    isOnline: () => online,
    lastError: () => lastError
  };
})();
