/* Интерфейс MISHA BANK — своя валюта «@» (собаки). */
(function () {
  'use strict';

  const SESSION_KEY = 'misha-bank-session-v1';
  const store = window.BankStore;
  const el = (id) => document.getElementById(id);
  const state = { key: null, user: null, sendAmount: 0, adminTargetKey: '', adminAmount: 0, adminCardSearch: '', mode: 'login', nextDailyAt: 0, busy: false, isAdmin: false, lastRecipient: '', netDown: false, workTaps: 0, settingsOpen: false, pendingAvatar: '', sessionEarned: 0, shopRarity: 'all', activeTab: 'profile', lbPage: 0, profileViewKey: '' };
  const UPGRADE_CAP = (store && store.UPGRADE_CAP) ? store.UPGRADE_CAP : 1000000;
  const number = (value) => new Intl.NumberFormat('ru-RU').format(value);
  let toastTimer = null;
  let dailyTimer = null;
  let accrualTimer = null;
  let syncTimer = null;
  let searchTimer = null;
  let lastSyncAt = 0;

  function toast(message, isError) {
    const node = el('toast');
    node.textContent = message;
    node.classList.toggle('error', Boolean(isError));
    node.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.classList.remove('show'), 2800);
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  function setBusy(value) {
    state.busy = value;
    const submit = el('auth-submit');
    if (submit) submit.disabled = value;
  }

  function setMode(mode) {
    state.mode = mode;
    document.querySelectorAll('.switch-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.mode === mode));
    el('auth-submit').textContent = mode === 'login' ? 'Войти' : 'Создать счёт';
    el('auth-pin').value = '';
    el('auth-error').textContent = '';
  }

  async function handleAuth(event) {
    event.preventDefault();
    if (state.busy) return;
    const nick = el('auth-nick').value.trim();
    const pin = el('auth-pin').value.trim();
    setBusy(true);
    let deviceId = '';
  try { deviceId = localStorage.getItem('misha-bank-device') || ''; } catch (_) { /* ignore */ }
  if (!deviceId) {
    deviceId = 'dev-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    try { localStorage.setItem('misha-bank-device', deviceId); } catch (_) { /* ignore */ }
  }
  const result = state.mode === 'login' ? await store.login(nick, pin) : await store.register(nick, pin, deviceId);
    setBusy(false);
    if (!result.ok) {
      el('auth-error').textContent = result.error;
      return;
    }
    try { localStorage.setItem(SESSION_KEY, result.key); } catch (_) { /* приватный режим */ }
    state.key = result.key;
    state.user = store.getUser(result.key);
    state.nextDailyAt = result.daily ? result.daily.nextAt : (state.user.lastDailyAt || 0) + 86400000;
    state.isAdmin = (result.key === 'admin');
    el('auth-pin').value = '';
    await enterGame();
    if (result.daily && result.daily.amount) {
      toast(`🎁 Ежедневный бонус: ${number(result.daily.amount)} @`);
    } else {
      toast(state.mode === 'register' ? `Добро пожаловать, ${result.user.nick}!` : `С возвращением, ${result.user.nick}!`);
    }
  }

  function logout() {
    try { localStorage.removeItem(SESSION_KEY); } catch (_) { /* ignore */ }
    clearInterval(dailyTimer);
    clearInterval(accrualTimer);
    clearInterval(syncTimer);
    document.removeEventListener('visibilitychange', handleVisibility);
    window.removeEventListener('focus', handleFocus);
    lastSyncAt = 0;
    state.key = null;
    state.user = null;
    state.sendAmount = 0;
    state.isAdmin = false;
    el('screen-bank').classList.add('hidden');
    el('screen-auth').classList.remove('hidden');
    el('auth-pin').value = '';
    el('auth-error').textContent = '';
    setMode('login');
  }

  async function enterGame() {
    el('screen-auth').classList.add('hidden');
    el('screen-bank').classList.remove('hidden');
    state.sendAmount = 0;
    state.workTaps = 0;
    state.sessionEarned = 0;
    if (workGuard && typeof workGuard.reset === 'function') workGuard.reset();
    const amountInput = el('send-amount');
    if (amountInput) amountInput.value = '';
    const toNick = el('to-nick');
    if (toNick) toNick.value = '';
    const msgInput = el('send-message');
    if (msgInput) msgInput.value = '';
    updateAdminVisibility();
    if (state.isAdmin) {
      try { await store.purgeTestAccounts(); } catch (_) { /* ignore */ }
    }
    await syncFromServer(true);
    renderAll();
    state.lbPage = 0;
    switchTab(state.isAdmin ? 'bank' : 'profile');
    // Тикаем таймер бонуса каждую секунду — «готово через…» больше не ждёт минуты.
    clearInterval(dailyTimer);
    dailyTimer = setInterval(() => { if (state.user) renderDaily(); }, 1000);
    // Начисления и авто-бонус — раз в 15 секунд (раньше раз в минуту).
    clearInterval(accrualTimer);
    accrualTimer = setInterval(() => {
      if (!state.key || state.busy || document.visibilityState !== 'visible') return;
      tryAutoDaily();
      store.accruePassive(state.key).then(() => {
        state.user = store.getUser(state.key);
        renderHeader();
        renderPanel(state.activeTab || 'profile');
      }).catch(() => { /* сеть пропала — не мешаем интерфейсу */ });
    }, 15000);
    // Мгновенное отображение «накоплено» на вкладке депозита и в работе.
    clearInterval(syncTimer);
    syncTimer = setInterval(() => { if (document.visibilityState === 'visible') syncFromServer(false); }, 4000);
    document.removeEventListener('visibilitychange', handleVisibility);
    document.addEventListener('visibilitychange', handleVisibility);
    window.removeEventListener('focus', handleFocus);
    window.addEventListener('focus', handleFocus);
  }

  function updateAdminVisibility() {
    const tabAdmin = el('tab-admin');
    if (tabAdmin) tabAdmin.classList.toggle('hidden', !state.isAdmin);
    // У админа остаются только «Топ» и «Админ панель», остальные вкладки убраны.
    const ADMIN_TABS = { bank: true, admin: true };
    document.querySelectorAll('.tab').forEach(tab => {
      const name = tab.dataset.tab;
      if (name === 'admin') return;
      const hide = state.isAdmin ? !ADMIN_TABS[name] : (name === 'work');
      tab.classList.toggle('hidden', hide);
    });
    if (state.isAdmin) {
      const active = document.querySelector('.tab.active');
      if (!active || !ADMIN_TABS[active.dataset.tab]) switchTab('bank');
    } else if (document.querySelector('.tab.active') && document.querySelector('.tab.active').dataset.tab === 'admin') {
      switchTab('profile');
    }
    const dailyBanner = el('daily-banner');
    if (dailyBanner) dailyBanner.classList.toggle('hidden', state.isAdmin || !(state.user && state.user.dailyEnabled !== false));
  }

  function handleVisibility() {
    if (document.visibilityState === 'visible' && state.key) syncFromServer(true);
  }

  function handleFocus() {
    if (state.key) syncFromServer(true);
  }

  async function tryAutoDaily() {
    if (!state.key || state.busy) return;
    const user = store.getUser(state.key);
    if (!user) return;
    if (user.dailyEnabled === false) return;
    if (Date.now() - (user.lastDailyAt || 0) < 86400000) return;
    state.busy = true;
    const result = await store.claimDaily(state.key);
    state.busy = false;
    if (result && result.ok) {
      state.user = store.getUser(state.key);
      state.nextDailyAt = result.daily ? result.daily.nextAt : (state.user.lastDailyAt || 0) + 86400000;
      renderAll();
      if (result.daily && result.daily.amount) toast(`🎁 Новый ежедневный бонус: ${number(result.daily.amount)} @`);
    }
  }

  async function syncFromServer(force) {
    if (!state.key || state.busy) return;
    const now = Date.now();
    if (!force && now - lastSyncAt < 3000) return;
    lastSyncAt = now;
    const prevBalance = state.user ? store.total(state.user) : null;
    // force: обновление «всего» всегда идёт за самыми свежими данными,
    // а не из кэша мгновенных действий.
    const ok = await store.pull(true);
    state.user = store.getUser(state.key);
    if (!ok) {
      state.netDown = true;
      updateOfflineState();
    } else {
      state.netDown = false;
      updateOfflineState();
    }
    if (state.user) {
      if (prevBalance !== null && store.total(state.user) !== prevBalance) {
        toast('✨ Баланс обновлён');
      }
      state.nextDailyAt = (state.user.lastDailyAt || 0) + 86400000;
      renderAll();
    } else {
      toast('Твой профиль удалён или не найден', true);
      logout();
    }
  }

  function switchTab(tab) {
    state.activeTab = tab;
    document.querySelectorAll('.tab').forEach(btn => btn.classList.toggle('active', btn.dataset.tab === tab));
    document.querySelectorAll('[data-panel]').forEach(panel => panel.classList.toggle('hidden', panel.dataset.panel !== tab));
    renderPanel(tab);
  }

  // Перерисовываем только активную вкладку — так интерфейс реагирует мгновенно.
  function renderPanel(tab) {
    if (!state.user) return;
    if (tab === 'profile') renderProfile();
    else if (tab === 'wallet') renderWallet();
    else if (tab === 'send') renderSend();
    else if (tab === 'work') renderWork();
    else if (tab === 'games') renderGames();
    else if (tab === 'deposit') renderDeposit();
    else if (tab === 'cards') renderCards();
    else if (tab === 'bank') renderBank();
    else if (tab === 'admin') renderAdmin();
  }

  function renderHeader() {
    if (!state.user) return;
    el('user-nick').textContent = state.user.nick;
    const avatarNode = el('user-avatar');
    if (avatarNode) {
      const av = state.user.avatar || '';
      if (av.trim()) {
        avatarNode.textContent = av;
      } else {
        avatarNode.textContent = state.user.nick.slice(0, 1).toUpperCase();
      }
    }
    el('user-since').textContent = 'с нами с ' + new Date(state.user.createdAt).toLocaleDateString('ru-RU');
    const balance = store.total(state.user);
    el('top-balance').textContent = `${number(balance)} @`;
    el('wallet-balance').textContent = number(balance);
    const countEl = el('wallet-count');
    if (countEl) countEl.textContent = number(balance);
  }

  function renderDaily() {
    if (!state.user) return;
    const remaining = Math.max(0, state.nextDailyAt - Date.now());
    const canDrop = !remaining;
    el('daily-banner').classList.toggle('daily-ready', canDrop);
    el('daily-title').textContent = canDrop ? 'Ежедневный бонус готов!' : 'Следующий бонус скоро';
    el('daily-sub').textContent = canDrop ? 'Бонус начислится автоматически' : 'Бонус начисляется автоматически раз в 24 часа';
    if (canDrop) {
      el('daily-timer').textContent = '🎁 готово';
    } else {
      const hours = Math.floor(remaining / 3600000);
      const minutes = Math.floor((remaining % 3600000) / 60000);
      const seconds = Math.floor((remaining % 60000) / 1000);
      el('daily-timer').textContent = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    }
  }

  let skinCache = null;
  function skins() {
    if (!skinCache && Array.isArray(window.SKINS_CATALOG)) skinCache = window.SKINS_CATALOG;
    return skinCache || [];
  }
  function skinMap() {
    const map = {};
    for (const c of skins()) map[c.id] = c;
    return map;
  }
  function avatarText(user) {
    const av = user && user.avatar ? String(user.avatar).trim() : '';
    if (av) return escapeHtml(av);
    const nick = (user && user.nick) ? user.nick : '?';
    return escapeHtml(nick.slice(0, 1).toUpperCase());
  }
  function ownedCardEntries(user) {
    const map = skinMap();
    const cards = (user && user.cards) || {};
    const out = [];
    for (const [id, count] of Object.entries(cards)) {
      const card = map[id];
      const n = Math.floor(Number(count) || 0);
      if (card && n > 0) out.push({ card, count: n });
    }
    out.sort((a, b) => (b.card.value * b.count) - (a.card.value * a.count));
    return out;
  }
  function cardTileHtml(card, count) {
    return `<div class="card-tile rarity-${card.rarity}">
      <div class="card-emoji">${card.emoji}</div>
      <div class="card-name">${escapeHtml(card.name)}</div>
      <div class="card-rarity">${card.rarityEmoji} ${card.rarityLabel}</div>
      <div class="card-value">${number(card.value)} @</div>
      <div class="card-count">×${number(count)}</div>
    </div>`;
  }
  function profileTile(icon, label, value, tone) {
    return `<div class="profile-stat${tone ? ' ' + tone : ''}">
      <span class="profile-stat-ico">${icon}</span>
      <span class="profile-stat-label">${label}</span>
      <strong>${value}</strong>
    </div>`;
  }

  function buildProfileHtml(user) {
    if (!user) return '';
    const vis = user.profile || {};
    const can = field => vis[field] !== false;
    const entries = ownedCardEntries(user);
    const totalCards = entries.reduce((sum, e) => sum + e.count, 0);
    const collectionValue = entries.reduce((sum, e) => sum + e.card.value * e.count, 0);
    const unlocked = new Set(user.achievements || []);
    const achAll = store.ACHIEVEMENTS || [];
    const sinceText = user.createdAt
      ? new Date(user.createdAt).toLocaleDateString('ru-RU', { day: '2-digit', month: 'long', year: 'numeric' })
      : '';

    const tiles = [];
    if (can('balance')) tiles.push(profileTile('💰', 'Баланс', `${number(user.balance || 0)} @`, 'accent'));
    if (can('deposit')) tiles.push(profileTile('🏦', 'Депозит', `${number(user.deposit || 0)} @`, ''));
    if (can('cards')) {
      tiles.push(profileTile('🃏', 'Карточек', `${number(totalCards)} шт.`, ''));
      tiles.push(profileTile('⭐', 'Уникальных', number(entries.length), ''));
      tiles.push(profileTile('💎', 'Коллекция', `${number(collectionValue)} @`, 'gold'));
    }
    if (can('stats')) {
      const played = user.gamesPlayed || 0;
      const wins = user.gamesWon || 0;
      const rate = played > 0 ? Math.round((wins / played) * 100) : 0;
      tiles.push(profileTile('🎮', 'Игр', number(played), ''));
      tiles.push(profileTile('🏅', 'Побед', `${number(wins)} · ${rate}%`, ''));
      tiles.push(profileTile('📈', 'Заработано', `${number(user.totalEarned || 0)} @`, ''));
    }

    const chips = [];
    if (can('cards')) chips.push(`<span class="profile-chip">🃏 ${number(totalCards)} карточек</span>`);
    if (can('achievements')) chips.push(`<span class="profile-chip">🏆 ${number(unlocked.size)} достижений</span>`);
    chips.push(`<span class="profile-chip">⛏️ Уровень работы ${user.workLevel || 1}</span>`);

    const cardsBlock = !can('cards') ? '' : (entries.length
      ? `<div class="profile-cards-head">
           <h4 class="section-title small">Карточки</h4>
           <span class="profile-cards-total">${number(totalCards)} шт. · ${number(collectionValue)} @</span>
         </div>
         <div class="cards-grid profile-cards">${entries.map(e => cardTileHtml(e.card, e.count)).join('')}</div>`
      : `<h4 class="section-title small">Карточки</h4>
         <p class="muted small empty-inline">Карточек пока нет — их можно купить в разделе «Карты».</p>`);

    const achBlock = (can('achievements') && achAll.length)
      ? `<h4 class="section-title small">Достижения</h4>
         <div class="achievements-list">${achAll.map(a => {
           const on = unlocked.has(a.id);
           return `<div class="ach ${on ? 'unlocked' : 'locked'}" title="${escapeHtml(a.desc)}"><span class="ach-icon">${on ? '🏆' : '🔒'}</span><span class="ach-title">${escapeHtml(a.title)}</span></div>`;
         }).join('')}</div>`
      : '';

    return `
      <div class="profile-hero">
        <div class="profile-avatar">${avatarText(user)}</div>
        <div class="profile-identity">
          <h2 class="profile-nick">${escapeHtml(user.nick || '')}</h2>
          <p class="profile-since">${can('since') && sinceText ? 'в MISHA BANK с ' + escapeHtml(sinceText) : 'игрок MISHA BANK'}</p>
          <div class="profile-chips">${chips.join('')}</div>
        </div>
      </div>
      ${tiles.length ? `<div class="profile-stats">${tiles.join('')}</div>` : ''}
      ${cardsBlock}
      ${achBlock}`;
  }

  function renderProfile() {
    const box = el('profile-view');
    if (!box || !state.user) return;
    box.innerHTML = `<div class="profile-toolbar">
        <div>
          <h3 class="section-title">Мой профиль</h3>
          <p class="muted small">Так тебя видят другие игроки в топе.</p>
        </div>
        <button id="btn-edit-profile" class="btn ghost small" type="button">⚙ Что показывать</button>
      </div>` + buildProfileHtml(state.user);
    const editBtn = el('btn-edit-profile');
    if (editBtn) editBtn.addEventListener('click', openSettings);
  }

  function openUserProfile(userKey) {
    const user = store.getUser(userKey);
    if (!user) { toast('Игрок не найден', true); return; }
    const body = el('public-profile-body');
    const modal = el('profile-modal');
    if (!body || !modal) return;
    state.profileViewKey = userKey;
    body.innerHTML = buildProfileHtml(user);
    modal.classList.remove('hidden');
  }

  function closeUserProfile() {
    state.profileViewKey = '';
    const modal = el('profile-modal');
    if (modal) modal.classList.add('hidden');
  }

  function renderWallet() {
    if (!state.user) return;
    const u = state.user;
    const grid = el('wallet-grid');
    if (grid) {
      const cardsCount = Object.values(u.cards || {}).reduce((a, b) => a + (Number(b) || 0), 0);
      grid.innerHTML = `
        <div class="mini-stat"><span class="muted small">На депозите</span><strong>${number(u.deposit || 0)} @</strong></div>
        <div class="mini-stat"><span class="muted small">Пассивный доход</span><strong>${number(u.hourlyRate || 0)} @/ч</strong></div>
        <div class="mini-stat"><span class="muted small">Карточек</span><strong>${number(cardsCount)} шт.</strong></div>
        <div class="mini-stat"><span class="muted small">Уровень работы</span><strong>${u.workLevel || 1} ур.</strong></div>
      `;
    }

    const history = store.getHistory(state.key);
    if (!history.length) {
      el('history-list').innerHTML = '<li class="hist-item"><div class="hist-main"><strong>Пока пусто</strong><small>Здесь появятся бонусы и переводы</small></div></li>';
      return;
    }
    el('history-list').innerHTML = history.map(item => {
      const amount = item.amount || 0;
      let label = item.memo;
      if (item.type === 'out' && item.memo === 'Перевод') label = `→ ${item.peer}`;
      if (item.type === 'in' && item.memo === 'Перевод') label = `← ${item.peer}`;
      if (item.type === 'daily') label = 'Ежедневный бонус';
      if (item.type === 'mint') label = 'Стартовый баланс';
      const sign = item.type === 'out' ? '−' : '+';
      const amountHtml = amount > 0
        ? `<span class="hist-amount">${sign}${number(amount)} @</span>`
        : `<span class="hist-amount hist-neutral">🃏</span>`;
      const msg = item.message ? `<div class="hist-message">💬 ${escapeHtml(item.message)}</div>` : '';
      let peerAvatar = '';
      if (item.peer) {
        const pu = store.findUser(item.peer);
        const av = (pu && pu.avatar) ? pu.avatar : '';
        if (av.trim()) peerAvatar = escapeHtml(av);
        else if (pu) peerAvatar = escapeHtml((pu.nick || '?').slice(0,1).toUpperCase());
      }
      const avatarHtml = peerAvatar ? `<span class="hist-avatar">${peerAvatar}</span>` : '';
      return `
        <li class="hist-item ${item.type === 'out' ? 'out' : 'in'}" data-hist-id="${escapeHtml(item.id || '')}">
          <button class="hist-del" type="button" data-del-hist="${escapeHtml(item.id || '')}" title="Удалить это событие" aria-label="Удалить это событие">🗑</button>
          ${avatarHtml}
          <div class="hist-main">
            <strong>${escapeHtml(label)}</strong>
            <small>${new Date(item.at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</small>
            ${msg}
          </div>
          ${amountHtml}
        </li>`;
    }).join('');
  }

  async function doDeleteHistory(entryId) {
    if (state.busy || !state.key || !entryId) return;
    setBusy(true);
    let result;
    try { result = await store.deleteHistoryEntry(state.key, entryId); }
    catch (_) { result = { ok: false, error: 'Ошибка сети. Попробуй ещё раз.' }; }
    setBusy(false);
    if (!result.ok) { toast(result.error || 'Не удалось удалить', true); return; }
    toast('🗑 Событие удалено');
    renderWallet();
  }

  function renderRecentRecipients() {
    const box = el('recent-recipients');
    if (!box) return;
    const list = (state.user && Array.isArray(state.user.recentRecipients)) ? state.user.recentRecipients : [];
    if (!list.length) { box.innerHTML = ''; box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    box.innerHTML = '<span class="recent-label">Недавние получатели:</span>' + list.map(nik =>
      `<button type="button" class="recent-chip" data-nick="${escapeHtml(nik)}">${escapeHtml(nik)}</button>`
    ).join('');
  }

  function renderNickSuggestions() {
    const box = el('nick-suggestions');
    if (!box) return;
    const raw = el('to-nick').value.trim().toLowerCase();
    if (!raw) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    const users = store.getUsers().filter(u => u.key !== state.key);
    const matches = users.filter(u => u.nick.toLowerCase().startsWith(raw) || u.nick.toLowerCase().includes(raw)).slice(0, 8);
    if (!matches.length) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    box.classList.remove('hidden');
    box.innerHTML = matches.map(u => {
      const av = u.avatar || '';
      const avHtml = av.trim() ? escapeHtml(av) : escapeHtml(u.nick.slice(0,1).toUpperCase());
      return `<li class="nick-suggestion" data-nick="${escapeHtml(u.nick)}"><span class="sug-avatar">${avHtml}</span>${escapeHtml(u.nick)}</li>`;
    }).join('');
  }

  function renderSend() {
    if (!state.user) return;
    renderRecentRecipients();
    updateSendTotals();
  }

  function renderWork() {
    if (!state.user) return;
    const remainder = state.workTaps % 10;
    const toNext = remainder === 0 ? 10 : 10 - remainder;
    const progEl = el('work-progress');
    if (progEl) progEl.textContent = toNext;
    const bar = el('work-bar-fill');
    if (bar) bar.style.width = (remainder / 10 * 100) + '%';
    const earnedEl = el('work-earned');
    if (earnedEl) earnedEl.textContent = `${number(state.sessionEarned || 0)} @`;
    const lvl = state.user.workLevel || 1;
    const reward = store.workRewardForLevel ? store.workRewardForLevel(lvl) : 1;
    const lvlEl = el('work-level-label');
    if (lvlEl) lvlEl.textContent = lvl;
    const rewardEl = el('work-reward-label');
    if (rewardEl) rewardEl.textContent = reward;
    const hintEl = el('work-reward-hint');
    if (hintEl) hintEl.textContent = number(reward);
    const costEl = el('work-upgrade-cost');
    if (costEl) {
      const nextCost = store.workUpgradeCost ? store.workUpgradeCost(lvl + 1) : 0;
      costEl.textContent = (lvl >= UPGRADE_CAP) ? 'макс' : number(nextCost);
    }
    const btnUp = el('btn-work-upgrade');
    if (btnUp) {
      const nextCost = store.workUpgradeCost ? store.workUpgradeCost(lvl + 1) : 0;
      btnUp.disabled = state.busy || lvl >= UPGRADE_CAP || (state.user.balance || 0) < nextCost;
      btnUp.textContent = lvl >= UPGRADE_CAP ? 'Макс' : 'Улучшить';
    }
    const hl = state.user.workHourlyLevel || 0;
    const hlEl = el('work-hourly-level-label');
    if (hlEl) hlEl.textContent = hl;
    const limit = store.workHourlyLimitForLevel ? store.workHourlyLimitForLevel(hl) : 60;
    const hlLimitEl = el('work-hourly-limit-label');
    if (hlLimitEl) hlLimitEl.textContent = limit;
    const now = Date.now();
    const hourExpired = !state.user.workEarnHourStart || (now - state.user.workEarnHourStart > 3600000);
    const earnedThisHour = hourExpired ? 0 : (state.user.workEarnedThisHour || 0);
    const remainingLimit = Math.max(0, limit - earnedThisHour);
    const remLimitEl = el('work-remaining-limit');
    if (remLimitEl) remLimitEl.textContent = `${number(remainingLimit)} / ${number(limit)} @`;
    const hlCostEl = el('work-hourly-upgrade-cost');
    if (hlCostEl) {
      const nextCost = store.workHourlyLimitUpgradeCost ? store.workHourlyLimitUpgradeCost(hl + 1) : 0;
      hlCostEl.textContent = (hl >= UPGRADE_CAP) ? 'макс' : number(nextCost);
    }
    const btnHl = el('btn-work-hourly-upgrade');
    if (btnHl) {
      const nextCost = store.workHourlyLimitUpgradeCost ? store.workHourlyLimitUpgradeCost(hl + 1) : 0;
      btnHl.disabled = state.busy || hl >= UPGRADE_CAP || (state.user.balance || 0) < nextCost;
      btnHl.textContent = hl >= UPGRADE_CAP ? 'Макс' : 'Улучшить';
    }
  }

  function achTitle(id) {
    const a = (store.ACHIEVEMENTS || []).find(x => x.id === id);
    return a ? a.title : id;
  }

  function renderGames() {
    if (!state.user) return;
    renderQuests();
    renderAchievements();
    renderGameStats();
  }

  function renderQuests() {
    if (!state.user) return;
    const qres = store.getQuests(state.key);
    const qlist = el('quests-list');
    if (qlist && qres && qres.ok) {
      qlist.innerHTML = qres.quests.map(q => {
        const pct = Math.min(100, Math.round((q.progress / q.target) * 100));
        const done = q.progress >= q.target;
        return `<li class="quest-item ${q.claimed ? 'claimed' : (done ? 'done' : '')}">
          <div class="quest-main">
            <strong>${escapeHtml(q.title)}</strong>
            <small>${q.progress} / ${q.target}</small>
            <div class="quest-bar"><div class="quest-bar-fill" style="width:${pct}%"></div></div>
          </div>
          <div class="quest-side">
            <span class="quest-reward">+${number(q.reward)} @</span>
            ${q.claimed ? '<span class="muted small">получено</span>' : (done ? `<button class="btn primary small quest-claim" data-qid="${escapeHtml(q.id)}" type="button">Забрать</button>` : '')}
          </div>
        </li>`;
      }).join('') || '<li class="empty">Квесты обновятся завтра</li>';
      qlist.querySelectorAll('.quest-claim').forEach(b => {
        b.addEventListener('click', async () => {
          setBusy(true);
          const r = await store.claimQuest(state.key, b.dataset.qid);
          setBusy(false);
          if (r.ok) {
            state.user = store.getUser(state.key);
            renderHeader(); renderGames(); renderAll();
            toast('📜 +' + r.reward + ' @ за квест!');
            if (r.newAchievements && r.newAchievements.length) for (const a of r.newAchievements) toast('🏆 Достижение: ' + achTitle(a));
          } else toast(r.error, true);
        });
      });
    }

  }

  function renderAchievements() {
    if (!state.user) return;
    const u = state.user;
    const alist = el('achievements-list');
    if (alist) {
      const unlocked = new Set(u.achievements || []);
      const all = store.ACHIEVEMENTS || [];
      alist.innerHTML = all.map(a => {
        const on = unlocked.has(a.id);
        return `<div class="ach ${on ? 'unlocked' : 'locked'}" title="${escapeHtml(a.desc)}">
          <span class="ach-icon">${on ? '🏆' : '🔒'}</span>
          <span class="ach-title">${escapeHtml(a.title)}</span>
        </div>`;
      }).join('');
    }

  }

  function renderGameStats() {
    if (!state.user) return;
    const u = state.user;
    const setStat = (id, val) => { const e = el(id); if (e) e.textContent = val; };
    setStat('stat-earned', number(u.totalEarned || 0));
    setStat('stat-taps', number(u.totalTaps || 0));
    setStat('stat-games', number(u.gamesPlayed || 0));
    setStat('stat-wins', number(u.gamesWon || 0));
    setStat('stat-gambled', number(u.totalGambled || 0));
    setStat('stat-best', number(u.biggestWin || 0));
    const played = u.gamesPlayed || 0;
    const rate = played > 0 ? Math.round(((u.gamesWon || 0) / played) * 100) : 0;
    setStat('stat-winrate', rate + '%');
  }

  function renderDeposit() {
    if (!state.user) return;
    const u = state.user;
    const depEl = el('deposit-amount');
    if (depEl) depEl.textContent = number(u.deposit || 0);
    // accrued deposit interest estimate
    const depNow = Date.now();
    const depLast = u.depositLastAccrual || depNow;
    const depHours = Math.max(0, (depNow - depLast) / 3600000);
    const depAccrued = Math.floor((u.deposit || 0) * 0.0003472 * depHours);
    const depAccEl = el('deposit-accrued');
    if (depAccEl) depAccEl.textContent = number(depAccrued);
    const lvlEl = el('hourly-level');
    if (lvlEl) lvlEl.textContent = u.hourlyLevel || 0;
    const rateEl = el('hourly-rate');
    if (rateEl) rateEl.textContent = number(u.hourlyRate || 0);
    const lvl = u.hourlyLevel || 0;
    const nextCost = store.hourlyUpgradeCost ? store.hourlyUpgradeCost(lvl + 1) : 0;
    const costEl = el('hourly-cost');
    if (costEl) costEl.textContent = (lvl >= UPGRADE_CAP) ? 'макс' : number(nextCost);
    const btnUp = el('btn-deposit-hourly-upgrade');
    if (btnUp) btnUp.disabled = state.busy || lvl >= UPGRADE_CAP || (u.balance || 0) < nextCost;
    // accrued estimate
    const now = Date.now();
    const last = u.hourlyLastAccrual || now;
    const hours = (now - last) / 3600000;
    const accrued = Math.floor((u.hourlyRate || 0) * hours);
    const accEl = el('hourly-accrued');
    if (accEl) accEl.textContent = number(accrued);
  }

  async function renderCards() {
    if (!state.user) return;
    const u = state.user;
    const balEl = el('cards-balance');
    if (balEl) balEl.textContent = number(u.balance || 0);
    const cntEl = el('cards-count');
    const cards = u.cards || {};
    const totalCards = Object.values(cards).reduce((a,b)=>a+b,0);
    if (cntEl) cntEl.textContent = number(totalCards);

    const cat = skins();
    const byId = Object.fromEntries(cat.map(c => [c.id, c]));

    // inventory
    const inv = el('cards-inventory');
    if (inv) {
      const entries = Object.entries(cards).filter(([, count]) => count > 0);
      if (!entries.length) {
        inv.innerHTML = '<p class="muted small empty-inline">Нет карточек. Купи в магазине.</p>';
      } else {
        inv.innerHTML = entries.map(([id,count]) => {
          const c = byId[id];
          if (!c) return '';
          return `<div class="card-tile rarity-${c.rarity}">
            <div class="card-emoji">${c.emoji}</div>
            <div class="card-name">${escapeHtml(c.name)}</div>
            <div class="card-rarity">${c.rarityEmoji} ${c.rarityLabel}</div>
            <div class="card-value">${number(c.value)} @</div>
            <div class="card-count">×${count}</div>
          </div>`;
        }).join('');
      }
    }

    // upgrade selects
    const fromSel = el('upgrade-from');
    const toSel = el('upgrade-to');
    const cntSel = el('upgrade-count');
    if (fromSel && toSel) {
      const ownedIds = Object.keys(cards).filter(id => cards[id] > 0);
      const ownedCards = ownedIds.map(id => byId[id]).filter(Boolean);
      const prevFrom = fromSel.value;
      fromSel.innerHTML = ownedCards.map(c => `<option value="${c.id}">${c.emoji} ${escapeHtml(c.name)} (${number(c.value)} @) ×${cards[c.id]}</option>`).join('') || '<option value="">нет карточек</option>';
      if (prevFrom && ownedIds.includes(prevFrom)) fromSel.value = prevFrom;

      const updateTo = () => {
        const fromId = fromSel.value;
        const fromSkin = byId[fromId];
        const prevTo = toSel.value;
        const targets = cat.filter(c => !fromSkin || c.value > fromSkin.value);
        toSel.innerHTML = targets.map(c => `<option value="${c.id}">${c.emoji} ${escapeHtml(c.name)} (${number(c.value)} @)</option>`).join('');
        if (prevTo && targets.some(c => c.id === prevTo)) toSel.value = prevTo;

        // количество вложенных карточек
        const ownedCount = fromSkin ? (cards[fromSkin.id] || 0) : 0;
        if (cntSel) {
          const prevCnt = Number(cntSel.value) || 1;
          const maxCnt = Math.max(1, Math.min(10, ownedCount));
          let opts = '';
          for (let i = 1; i <= maxCnt; i++) opts += `<option value="${i}">${i} шт.</option>`;
          cntSel.innerHTML = opts || '<option value="1">1 шт.</option>';
          cntSel.value = String(Math.min(Math.max(1, prevCnt), maxCnt));
          cntSel.disabled = ownedCount < 2;
        }
        updateChance();
      };

      const updateChance = () => {
        const fromSkin = byId[fromSel.value];
        const toSkin = byId[toSel.value];
        const n = cntSel ? (Number(cntSel.value) || 1) : 1;
        const chanceEl = el('upgrade-chance');
        const barEl = el('upgrade-bar-fill');
        const hintEl = el('upgrade-hint');
        if (!fromSkin || !toSkin) {
          if (chanceEl) chanceEl.textContent = '—';
          if (barEl) barEl.style.width = '0%';
          return;
        }
        const ch = store.upgradeChance(fromSkin.value, toSkin.value, n);
        if (chanceEl) chanceEl.textContent = (ch*100).toFixed(1) + '%';
        if (barEl) {
          barEl.style.width = Math.round(ch*100) + '%';
          barEl.className = 'upgrade-bar-fill' + (ch >= 0.6 ? ' good' : ch >= 0.3 ? ' mid' : ' bad');
        }
        if (hintEl) {
          hintEl.textContent = `Вкладываешь ${n}× «${fromSkin.name}» (${number(fromSkin.value * n)} @) → шанс получить «${toSkin.name}» (${number(toSkin.value)} @). При провале карточки сгорают.`;
        }
      };

      fromSel.onchange = updateTo;
      toSel.onchange = updateChance;
      if (cntSel) cntSel.onchange = updateChance;
      updateTo();
    }

    // shop filters + list
    const shopFilters = el('shop-filters');
    if (shopFilters) {
      shopFilters.querySelectorAll('.filter-chip').forEach(chip => {
        chip.classList.toggle('active', chip.dataset.rarity === state.shopRarity);
      });
    }
    const shopNote = el('shop-stock-note');
    const shopList = el('shop-list');
    const stockInfo = store.getShopStockInfo();
    if (shopNote) shopNote.textContent = 'Ассортимент обновляется раз в сутки · ' + stockInfo.date;
    if (shopList) {
      const stock = stockInfo.stock || {};
      const filtered = state.shopRarity === 'all' ? cat : cat.filter(c => c.rarity === state.shopRarity);
      shopList.innerHTML = filtered.map(c => {
        const st = stock[c.id] || 0;
        return `<div class="card-tile rarity-${c.rarity}">
          <div class="card-emoji">${c.emoji}</div>
          <div class="card-name">${escapeHtml(c.name)}</div>
          <div class="card-rarity">${c.rarityEmoji} ${c.rarityLabel}</div>
          <div class="card-value">${number(c.value)} @</div>
          <div class="card-stock">осталось: ${st}</div>
          <button class="btn primary small" data-buy-card="${c.id}" ${st<=0?'disabled':''} type="button">Купить</button>
        </div>`;
      }).join('');
      shopList.querySelectorAll('button[data-buy-card]').forEach(btn => {
        btn.addEventListener('click', async () => {
          if (state.busy) return;
          setBusy(true);
          const r = await store.buyShopCard(state.key, btn.dataset.buyCard);
          setBusy(false);
          if (r.ok) { state.user = store.getUser(state.key); toast('🛒 Куплено: ' + r.skin.name); renderHeader(); renderCards(); }
          else toast(r.error, true);
        });
      });
    }

    // market sell select
    const sellSel = el('market-sell-card');
    if (sellSel) {
      const ownedIds = Object.keys(cards).filter(id => byId[id] && cards[id] > 0);
      const prev = sellSel.value;
      sellSel.innerHTML = ownedIds.map(id => {
        const c = byId[id];
        return `<option value="${id}">${c.emoji} ${escapeHtml(c.name)} — ${number(c.value)} @ ×${cards[id]}</option>`;
      }).join('') || '<option value="">нет карточек</option>';
      if (prev && ownedIds.includes(prev)) sellSel.value = prev;

      const priceInput = el('market-sell-price');
      const hint = el('market-sell-hint');
      const syncSell = (autoFill) => {
        const c = byId[sellSel.value];
        if (hint) {
          hint.textContent = c
            ? `Номинал: ${number(c.value)} @ · ${c.rarityEmoji} ${c.rarityLabel} · в инвентаре ×${cards[c.id] || 0}`
            : 'Номинал: —';
        }
        if (priceInput) {
          priceInput.placeholder = c ? String(c.value) : 'цена';
          if (autoFill && c) priceInput.value = String(c.value);
        }
      };
      sellSel.onchange = () => syncSell(true);
      if (!priceInput || !priceInput.value) syncSell(true);
      else syncSell(false);
    }

    // market listings
    const mList = el('market-listings');
    if (mList) {
      const listings = store.getMarketListings();
      if (!listings.length) {
        mList.innerHTML = '<p class="muted small">Лотов нет.</p>';
      } else {
         mList.innerHTML = listings.map(l => {
           const c = byId[l.skinId];
           const name = c ? c.emoji + ' ' + escapeHtml(c.name) : escapeHtml(l.skinId);
           const origValue = c ? c.value : 0;
           const isOwn = l.sellerKey === state.key;
           const profit = l.price - origValue;
           const profitCls = profit > 0 ? 'market-profit-up' : (profit < 0 ? 'market-profit-down' : '');
           const profitTxt = profit !== 0
             ? `<span class="market-delta ${profitCls}">${profit > 0 ? '+' : ''}${number(profit)} @ к номиналу</span>`
             : `<span class="market-delta">по номиналу</span>`;
           return `<div class="market-card rarity-${c ? c.rarity : ''}">
             <div class="market-card-head">
               <span class="card-emoji">${c ? c.emoji : '🃏'}</span>
               <div class="market-card-info">
                 <div class="market-card-name">${name}${isOwn ? ' <span class="market-own">ваш лот</span>' : ''}</div>
                 <div class="market-card-meta">${c ? c.rarityEmoji + ' ' + c.rarityLabel + ' · ' : ''}номинал <strong>${number(origValue)}</strong> @</div>
                 <div class="market-card-meta">продавец: ${escapeHtml(l.sellerNick)}</div>
               </div>
             </div>
             <div class="market-card-price">
               <strong>${number(l.price)}</strong> @ ${profitTxt}
             </div>
             <div class="market-card-actions">
               ${!isOwn ? `<button class="btn small primary" data-buy-listing="${l.id}" type="button">Купить</button>` : ''}
               ${isOwn ? `<button class="btn small ghost" data-cancel-listing="${l.id}" type="button">Снять с продажи</button>` : ''}
             </div>
           </div>`;
         }).join('');

        mList.querySelectorAll('button[data-buy-listing]').forEach(btn => {
          btn.addEventListener('click', async () => {
            if (state.busy) return;
            setBusy(true);
            btn.disabled = true;
            const r = await store.buyMarketListing(state.key, btn.dataset.buyListing);
            setBusy(false);
            if (r.ok) {
              state.user = store.getUser(state.key);
              toast('🛒 Куплено: ' + (r.skin ? r.skin.name : ''));
              renderHeader(); renderCards();
            } else {
              btn.disabled = false;
              toast(r.error, true);
            }
          });
        });

        mList.querySelectorAll('button[data-cancel-listing]').forEach(btn => {
          btn.addEventListener('click', async () => {
            if (state.busy) return;
            setBusy(true);
            btn.disabled = true;
            btn.textContent = 'Снимаем…';
            const r = await store.cancelMarketListing(state.key, btn.dataset.cancelListing);
            setBusy(false);
            if (r.ok) {
              state.user = store.getUser(state.key);
              toast('↩️ Снято с продажи');
              renderHeader(); renderCards();
            } else {
              btn.disabled = false;
              btn.textContent = 'Снять с продажи';
              toast(r.error, true);
            }
          });
        });
      }
    }
  }

  function updateSendTotals() {
    const amountInput = el('send-amount');
    const amount = amountInput ? Number(amountInput.value) : 0;
    const balance = store.total(state.user);
    const validAmount = Number.isInteger(amount) && amount > 0;
    el('send-total-value').textContent = number(validAmount ? amount : 0);
    el('send-total-count').textContent = validAmount ? `${number(amount)} @` : 'укажи сумму';
    const recipient = store.findUser(el('to-nick').value.trim());
    const isAdminRecipient = recipient && recipient.key === 'admin';
    const canSend = validAmount && amount <= balance && recipient && recipient.key !== state.key && !isAdminRecipient;
    el('btn-send').disabled = state.busy || !canSend;
    updateRecipientHint(recipient, balance);
  }

  async function searchRecipient() {
    if (!state.key) return;
    const raw = el('to-nick').value.trim();
    if (!raw) { updateSendTotals(); return; }
    const hint = el('send-hint');
    let recipient = store.findUser(raw);
    if (!recipient) {
      if (hint) hint.textContent = 'Ищем игрока в общей базе…';
      await store.pull();
      state.user = store.getUser(state.key);
      recipient = store.findUser(raw);
    }
    if (recipient && recipient.key === 'admin') {
      if (hint) hint.textContent = 'Нельзя переводить администратору.';
      recipient = null;
    } else if (recipient && recipient.key !== state.key) {
      if (hint) hint.textContent = '';
    } else if (recipient && recipient.key === state.key) {
      if (hint) hint.textContent = 'Это твой счёт 🙂 Выбери другого игрока.';
    } else {
      if (hint) hint.textContent = 'Игрок с таким ником не найден.';
    }
    updateSendTotals();
  }

  function updateRecipientHint(recipient, balance) {
    const hint = el('send-hint');
    const note = el('send-note');
    const raw = el('to-nick').value.trim();
    if (!raw) { hint.textContent = ''; note.textContent = ''; return; }
    if (!recipient) {
      hint.textContent = 'Игрок с таким ником не найден.';
      note.textContent = 'Проверь ник. Переводы доступны всем игрокам.';
      return;
    }
    if (recipient.key === 'admin') {
      hint.textContent = 'Нельзя переводить администратору.';
      note.textContent = '';
      return;
    }
    if (recipient.key === state.key) {
      hint.textContent = 'Это твой счёт 🙂 Выбери другого игрока.';
      note.textContent = '';
      return;
    }
    hint.textContent = `${recipient.nick} · баланс ${number(store.total(recipient))} @`;
    note.textContent = '';
  }

  async function doTransfer() {
    if (state.busy) return;
    const raw = el('to-nick').value.trim();
    const amount = Number(el('send-amount').value);
    const message = (el('send-message') ? el('send-message').value : '').trim().slice(0, 200);
    if (!Number.isInteger(amount) || amount <= 0) { toast('Укажи сумму перевода', true); return; }
    if (raw.toLowerCase() === 'admin') { toast('Нельзя переводить администратору', true); return; }
    state.user = store.getUser(state.key) || state.user;
    const recipient = store.findUser(raw);
    if (!recipient || recipient.key === state.key || recipient.key === 'admin') { toast('Проверь ник получателя', true); updateSendTotals(); return; }
    if (amount > store.total(state.user)) { toast('Недостаточно @', true); return; }
    state.lastRecipient = raw;
    const before = state.user;
    setBusy(true);
    el('btn-send').disabled = true;
    // Мгновенный отклик: баланс уменьшается сразу, не дожидаясь сервера.
    state.user = Object.assign({}, state.user, { balance: Math.max(0, store.total(state.user) - amount) });
    renderHeader();
    updateSendTotals();
    const result = await store.transfer(state.key, raw, amount, message);
    setBusy(false);
    if (!result.ok) {
      state.user = store.getUser(state.key) || before;
      renderHeader(); renderSend();
      toast(result.error, true);
      return;
    }
    state.user = store.getUser(state.key);
    el('send-amount').value = '';
    el('to-nick').value = '';
    if (el('send-message')) el('send-message').value = '';
    renderHeader(); renderSend(); updateSendTotals();
    toast(`@ отправлены игроку ${recipient.nick}!`);
  }

  const LB_PAGE_SIZE = 40;

  function renderBank() {
    const list = el('leaderboard');
    if (!list) return;
    const all = store.getLeaderboard();
    const shownCount = Math.min(all.length, (state.lbPage + 1) * LB_PAGE_SIZE);
    const rows = all.slice(0, shownCount);
    list.innerHTML = rows.length
      ? rows.map((row, index) => {
          const rank = index + 1;
          const medal = rank <= 3 ? ['🥇', '🥈', '🥉'][rank - 1] : '';
          const avatarHtml = row.avatar && String(row.avatar).trim()
            ? escapeHtml(row.avatar)
            : escapeHtml(row.nick.slice(0, 1).toUpperCase());
          return `
          <li class="lb-row${row.key === state.key ? ' me' : ''}" data-user="${escapeHtml(row.key)}" role="button" tabindex="0">
            <span class="lb-rank">${medal || rank}</span>
            <span class="lb-avatar">${avatarHtml}</span>
            <span class="lb-nick">${escapeHtml(row.nick)}</span>
            <span class="lb-sum">${number(row.value)} @</span>
            <span class="lb-chevron">›</span>
          </li>`;
        }).join('')
      : '<li><span class="lb-nick muted">Пока один ты</span></li>';

    const more = el('leaderboard-more');
    if (more) {
      if (all.length > shownCount) {
        more.innerHTML = `<button id="btn-lb-more" class="btn ghost" type="button">Далее · ещё ${Math.min(LB_PAGE_SIZE, all.length - shownCount)}</button>
          <span class="muted small">Показано ${shownCount} из ${all.length}</span>`;
      } else {
        more.innerHTML = all.length ? `<span class="muted small">Это все игроки · ${all.length}</span>` : '';
      }
    }
  }

  function renderAdmin() {
    const users = store.getUsers().filter(u => u.key !== 'admin');
    const sel = el('admin-target');
    const prev = state.adminTargetKey;
    sel.innerHTML = '<option value="">— выбери игрока —</option>' +
      users.map(u => `<option value="${escapeHtml(u.key)}">${escapeHtml(u.nick)}</option>`).join('');
    if (prev && users.some(u => u.key === prev)) sel.value = prev;
    else if (users.length) { sel.value = users[0].key; state.adminTargetKey = users[0].key; }
    else { sel.value = ''; state.adminTargetKey = ''; }
    state.adminTargetKey = sel.value;

    const profile = el('admin-profile');
    const rows = el('admin-card-rows');
    if (!state.adminTargetKey) {
      profile.innerHTML = '<div class="empty">Выбери игрока, чтобы увидеть его счёт</div>';
      rows.innerHTML = '';
      return;
    }
    const user = store.getUser(state.adminTargetKey);
    if (!user) {
      profile.innerHTML = '<div class="empty">Игрок не найден</div>';
      rows.innerHTML = '';
      return;
    }
    profile.innerHTML = `
      <div class="admin-profile-card">
        <div class="admin-profile-main">
          <div class="avatar">${escapeHtml((user.avatar && user.avatar.trim()) ? user.avatar : user.nick.slice(0, 1).toUpperCase())}</div>
          <div class="admin-profile-meta">
            <strong>${escapeHtml(user.nick)}</strong>
            <span class="muted small">с нами с ${new Date(user.createdAt).toLocaleDateString('ru-RU')} · баланс ${number(store.total(user))} @</span>
          </div>
        </div>
        <button type="button" class="btn danger small" data-del-user="${escapeHtml(state.adminTargetKey)}">Удалить профиль</button>
      </div>`;

    const amount = state.adminAmount || 0;
    rows.innerHTML = `
      <div class="admin-card-row">
        <div class="send-info">
          <strong>Баланс игрока</strong>
          <small>сейчас: ${number(store.total(user))} @</small>
        </div>
        <div class="admin-actions">
          <input class="admin-amount" type="number" min="1" step="1" inputmode="numeric" value="${amount || ''}" placeholder="0" />
          <button type="button" class="btn primary small" data-act="add">Добавить</button>
          <button type="button" class="btn ghost small" data-act="remove">Забрать</button>
        </div>
      </div>`;

    // Полный список карт: у каждой можно вписать количество и выдать/забрать.
    const cardList = el('admin-card-list');
    const cardSummary = el('admin-card-summary');
    if (cardList) {
      const cat = skins();
      const owned = user.cards || {};
      const totalOwned = Object.values(owned).reduce((a, b) => a + (Number(b) || 0), 0);
      if (cardSummary) cardSummary.textContent = 'у игрока ' + number(totalOwned) + ' шт.';
      const query = String(state.adminCardSearch || '').trim().toLowerCase();
      const parts = [];
      for (const c of cat) {
        const n = Math.floor(Number(owned[c.id] || 0));
        const hay = (c.name + ' ' + c.id + ' ' + c.rarityLabel).toLowerCase();
        parts.push(`<div class="admin-card-item${query && hay.indexOf(query) === -1 ? ' hidden' : ''}" data-search="${escapeHtml(hay)}">
          <span class="admin-card-emoji">${c.emoji}</span>
          <div class="admin-card-info">
            <strong>${escapeHtml(c.name)}</strong>
            <small>${c.rarityEmoji} ${c.rarityLabel} · ${number(c.value)} @</small>
          </div>
          <span class="admin-card-owned">×${number(n)}</span>
          <input class="admin-card-qty" data-card-qty="${c.id}" type="number" min="1" max="1000000" step="1" inputmode="numeric" value="1" />
          <button type="button" class="btn primary small" data-card-add="${c.id}">Выдать</button>
          <button type="button" class="btn ghost small" data-card-remove="${c.id}">Забрать</button>
        </div>`);
      }
      cardList.innerHTML = parts.join('') || '<div class="empty">Карты не найдены</div>';
      const search = el('admin-card-search');
      if (search && search.value !== (state.adminCardSearch || '')) search.value = state.adminCardSearch || '';
    }
  }

  async function doAdminCard(cardId, mode) {
    if (state.busy) return;
    if (!state.adminTargetKey) { toast('Выбери игрока', true); return; }
    const input = document.querySelector('.admin-card-qty[data-card-qty="' + cardId + '"]');
    const qty = Math.floor(Number(input ? input.value : 1));
    if (!Number.isInteger(qty) || qty < 1) { toast('Укажи количество', true); return; }
    setBusy(true);
    const r = await store.adjustUserCard(state.adminTargetKey, cardId, mode === 'add' ? Math.min(qty, 1000000) : -Math.min(qty, 1000000));
    setBusy(false);
    if (!r.ok) { toast(r.error, true); return; }
    if (r.added === 0) toast('У игрока нет этой карты', true);
    else toast(mode === 'add' ? '🃏 Выдано: ' + number(r.added) + ' шт.' : '🗑 Забрано: ' + number(-r.added) + ' шт.');
    if (state.key) state.user = store.getUser(state.key);
    renderAdmin();
  }

  async function doDeleteUser(key) {
    if (state.busy) return;
    if (!window.confirm('Удалить этого игрока? Действие нельзя отменить.')) return;
    setBusy(true);
    const result = await store.deleteUser(key);
    setBusy(false);
    if (!result.ok) { toast(result.error, true); return; }
    toast('Пользователь удалён');
    if (state.adminTargetKey === key) state.adminTargetKey = '';
    state.adminAmount = 0;
    renderAdmin();
    renderBank();
  }

  async function doAdminSetPin() {
    if (state.busy) return;
    const input = el('admin-pin-input');
    const newPin = input ? input.value.trim() : '';
    if (!/^\d{4,6}$/.test(newPin)) { toast('ПИН-код должен содержать 4–6 цифр', true); return; }
    const target = state.adminTargetKey;
    if (!target) { toast('Выбери игрока', true); return; }
    setBusy(true);
    const result = await store.adminSetPin(target, newPin);
    setBusy(false);
    if (!result.ok) { toast(result.error, true); return; }
    if (input) input.value = '';
    toast('ПИН-код изменён');
  }

  async function doAdjustCard(mode) {
    if (state.busy) return;
    const input = document.querySelector('.admin-amount');
    const amount = Number(input ? input.value : 0);
    if (!Number.isInteger(amount) || amount <= 0) { toast('Укажи сумму', true); return; }
    const target = state.adminTargetKey;
    if (!target) { toast('Выбери игрока', true); return; }
    setBusy(true);
    const result = await store.adjustUserBalance(target, amount, mode);
    setBusy(false);
    if (!result.ok) { toast(result.error, true); return; }
    if (mode === 'remove' && result.removedMax) toast(`Забрано ${result.adjusted} (максимум)`);
    else toast(mode === 'add' ? '@ добавлены' : '@ забраны');
    state.adminAmount = 0;
    if (input) input.value = '';
    if (state.key) state.user = store.getUser(state.key);
    renderAdmin();
    renderBank();
  }

  async function doClearHistory() {
    if (state.busy || !state.key) return;
    if (!window.confirm('Очистить всю историю? Действие нельзя отменить.')) return;
    setBusy(true);
    const result = await store.clearHistory(state.key);
    setBusy(false);
    if (!result.ok) { toast(result.error, true); return; }
    toast('История очищена');
    renderWallet();
  }

  function renderAll() {
    renderHeader();
    renderDaily();
    renderPanel(state.activeTab || 'profile');
    updateAdminVisibility();
  }

  function exportJson() {
    const blob = new Blob([store.exportData()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'misha-bank-backup.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Резервная копия выгружена');
  }

  async function importJson(file) {
    const reader = new FileReader();
    reader.onload = async () => {
      setBusy(true);
      const result = await store.importData(String(reader.result || ''));
      setBusy(false);
      if (!result.ok) { toast(result.error, true); return; }
      const session = store.findUser(state.user ? state.user.nick : '');
      if (session) {
        state.key = session.key;
        state.user = store.getUser(session.key);
        renderAll();
        toast('Данные загружены');
      } else {
        logout();
        toast('Данные загружены. Войди под своим ником');
      }
    };
    reader.readAsText(file);
  }

  const AVATAR_EMOJIS = ['😀','😃','😄','😁','😆','😅','🤣','😂','🙂','😉','😍','🥰','😘','😎','🤓','🧐','🤖','👽','👻','💀','🧟','🧛','🧝','🧚','🧙','🥷','👑','🔥','⚡','🌟','✨','💫','⭐','💎','🎯','🚀','🎮','🎲','⚽','🏀','🏈','⚾','🎾','🏐','🏉','🎱','🏓','🥊','🥋','🏊','🚴','🏃','💃','🕺','🎵','🎶','🎸','🥁','🎺','🎻','🎹','🎤','🎧','🎨','🎭','🎪','🎢','🎡','🦊','🐱','🐶','🐼','🐯','🐸','🐵','🦄','🐙','🦀','🐝','🦋','🐢','🐍','🦑','🦈','🐳','🐬','🦅','🦉','🦇','🐺','🐗','🐴','🐮','🐷','🐰','🐹','🐭','🐨','🐻','🐉','🐲','🌵','🌴','🌸','🌺','🌻','🌹','🌷','🪷','🫧','🪻','🍁','🍂','🎄','🪴','🌵','🧊','❄️','🌈','☀️','🌙','⭐','🌟','💻','☠️','🍀','🍄‍🟫','🍎','🍏','🥐','🥞','🍳','☕','🍷','🍰'];

  function openSettings() {
    if (!state.key) return;
    state.settingsOpen = true;
    state.pendingAvatar = (state.user && state.user.avatar) ? state.user.avatar : '';
    const modal = el('settings-modal');
    if (modal) modal.classList.remove('hidden');
    renderSettings();
  }

  function closeSettings() {
    state.settingsOpen = false;
    const modal = el('settings-modal');
    if (modal) modal.classList.add('hidden');
  }

  function renderSettings() {
    if (!state.user) return;
    const preview = el('settings-avatar-preview');
    if (preview) {
    const av = state.pendingAvatar || state.user.avatar || '';
    if (av.trim()) {
      preview.textContent = av;
    } else {
      preview.textContent = state.user.nick.slice(0, 1).toUpperCase();
    }
    }
    const choices = el('avatar-choices');
    if (choices) {
      choices.innerHTML = AVATAR_EMOJIS.map(e =>
        `<button type="button" class="avatar-choice ${state.pendingAvatar === e ? 'selected' : ''}" data-emoji="${escapeHtml(e)}">${e}</button>`
      ).join('');
    }
    const vis = state.user.profile || {};
    const setVis = (id, field) => { const node = el(id); if (node) node.checked = vis[field] !== false; };
    setVis('settings-show-balance', 'balance');
    setVis('settings-show-cards', 'cards');
    setVis('settings-show-since', 'since');
    setVis('settings-show-deposit', 'deposit');
    setVis('settings-show-stats', 'stats');
    setVis('settings-show-achievements', 'achievements');
    const toggle = el('settings-daily-toggle');
    if (toggle) toggle.checked = state.user.dailyEnabled !== false;
    const oldPin = el('settings-old-pin'); if (oldPin) oldPin.value = '';
    const newPin = el('settings-new-pin'); if (newPin) newPin.value = '';
  }

  async function saveAvatar() {
    if (state.busy || !state.key) return;
    setBusy(true);
    const result = await store.setAvatar(state.key, state.pendingAvatar);
    setBusy(false);
    if (!result.ok) { toast(result.error, true); return; }
    state.user = store.getUser(state.key);
    renderAll();
    renderSettings();
    toast('Аватар сохранён');
  }

  async function changePin() {
    if (state.busy || !state.key) return;
    const oldPin = el('settings-old-pin').value.trim();
    const newPin = el('settings-new-pin').value.trim();
    if (!oldPin || !newPin) { toast('Заполни оба поля', true); return; }
    setBusy(true);
    const result = await store.changePin(state.key, oldPin, newPin);
    setBusy(false);
    if (!result.ok) { toast(result.error, true); return; }
    toast('ПИН-код изменён');
    el('settings-old-pin').value = '';
    el('settings-new-pin').value = '';
  }

  async function saveProfileSettings() {
    if (state.busy || !state.key) return;
    const patch = {
      balance: Boolean(el('settings-show-balance') && el('settings-show-balance').checked),
      cards: Boolean(el('settings-show-cards') && el('settings-show-cards').checked),
      since: Boolean(el('settings-show-since') && el('settings-show-since').checked),
      deposit: Boolean(el('settings-show-deposit') && el('settings-show-deposit').checked),
      stats: Boolean(el('settings-show-stats') && el('settings-show-stats').checked),
      achievements: Boolean(el('settings-show-achievements') && el('settings-show-achievements').checked)
    };
    setBusy(true);
    let result;
    try { result = await store.setProfileVisibility(state.key, patch); }
    catch (_) { result = { ok: false, error: 'Ошибка сети. Попробуй ещё раз.' }; }
    setBusy(false);
    if (!result.ok) { toast(result.error || 'Не удалось сохранить', true); return; }
    state.user = store.getUser(state.key);
    renderHeader();
    renderProfile();
    renderSettings();
    toast('Профиль обновлён');
  }

  async function saveDailySetting() {
    if (state.busy || !state.key) return;
    const enabled = el('settings-daily-toggle').checked;
    setBusy(true);
    const result = await store.setDailyEnabled(state.key, enabled);
    setBusy(false);
    if (!result.ok) { toast(result.error, true); return; }
    state.user = store.getUser(state.key);
    updateAdminVisibility();
    renderAll();
    toast(enabled ? 'Ежедневный бонус включён' : 'Ежедневный бонус выключен');
  }

  function bindSettings() {
    const btnSettings = el('btn-settings');
    if (btnSettings) btnSettings.addEventListener('click', openSettings);
    const btnClose = el('btn-close-settings');
    if (btnClose) btnClose.addEventListener('click', closeSettings);
    const modal = el('settings-modal');
    if (modal) modal.addEventListener('click', event => {
      if (event.target === modal) closeSettings();
    });

    const choices = el('avatar-choices');
    if (choices) choices.addEventListener('click', event => {
      const btn = event.target.closest('.avatar-choice');
      if (!btn) return;
      state.pendingAvatar = btn.dataset.emoji;
      renderSettings();
    });

    const btnSaveAvatar = el('btn-save-avatar');
    if (btnSaveAvatar) btnSaveAvatar.addEventListener('click', saveAvatar);
    const btnResetAvatar = el('btn-reset-avatar');
    if (btnResetAvatar) btnResetAvatar.addEventListener('click', () => { state.pendingAvatar = ''; renderSettings(); });

    const btnChangePin = el('btn-change-pin');
    if (btnChangePin) btnChangePin.addEventListener('click', changePin);
    const btnSaveDaily = el('btn-save-daily');
    if (btnSaveDaily) btnSaveDaily.addEventListener('click', saveDailySetting);
    const btnSaveProfile = el('btn-save-profile');
    if (btnSaveProfile) btnSaveProfile.addEventListener('click', saveProfileSettings);
  }

  // Work clicker with anti-autoclicker
  let workTapTimer = null;
  let workGuard = (window.WorkGuard && window.WorkGuard.create) ? window.WorkGuard.create() : null;
  function setWorkStatus(text, bad) {
    const node = el('work-status');
    if (!node) return;
    node.textContent = text;
    node.style.color = bad ? 'var(--red, #ff6b6b)' : '';
  }
  async function handleWorkTap() {
    if (state.busy || !state.key || state.isAdmin) return;
    if (!workGuard) workGuard = (window.WorkGuard && window.WorkGuard.create) ? window.WorkGuard.create() : { tap: () => ({ ok: true }) };
    const check = workGuard.tap(Date.now());
    if (!check.ok) {
      if (check.reason === 'autoclicker') {
        setWorkStatus('🚫 Обнаружен автокликер. Подожди немного и тапай руками.', true);
        toast('Анти-автокликер: слишком быстро/ровно. Подожди.', true);
      } else if (check.reason === 'too-fast') {
        // тихо игнорируем слишком быстрые тапы
      } else if (check.reason === 'cooldown') {
        setWorkStatus('⏳ Подожди ' + Math.ceil(check.remaining / 1000) + ' с...', true);
      }
      return;
    }
    setWorkStatus('Тапай честно — анти-автокликер следит за скоростью.', false);

    state.workTaps += 1;
    const remainder = state.workTaps % 10;
    const toNext = remainder === 0 ? 10 : 10 - remainder;
    const progEl = el('work-progress');
    if (progEl) progEl.textContent = toNext === 0 ? 10 : toNext;
    const bar = el('work-bar-fill');
    if (bar) bar.style.width = ((state.workTaps % 10) / 10 * 100) + '%';

    if (state.workTaps % 10 === 0) {
      const reward = store.workRewardForLevel(state.user && state.user.workLevel);
      setBusy(true);
      const result = await store.workEarn(state.key, reward, 10);
      setBusy(false);
      if (result.ok) {
        state.user = store.getUser(state.key);
        state.sessionEarned = (state.sessionEarned || 0) + reward;
        const earnedEl = el('work-earned');
        if (earnedEl) earnedEl.textContent = `${number(state.sessionEarned)} @`;
        renderHeader();
        renderWork();
        toast('⛏️ +' + reward + ' @ заработано!');
        setWorkStatus('Отлично! +' + reward + ' @ начислено.', false);
        if (result.newAchievements && result.newAchievements.length) {
          for (const a of result.newAchievements) toast('🏆 Достижение: ' + achTitle(a));
        }
      } else {
        toast(result.error, true);
        setWorkStatus(result.error, true);
      }
    }
  }

   function bindWork() {
     const btn = el('work-tap');
     if (btn) btn.addEventListener('click', handleWorkTap);
     const btnWu = el('btn-work-upgrade');
     if (btnWu) btnWu.addEventListener('click', async () => {
       if (state.busy) return;
       setBusy(true);
       const r = await store.buyWorkUpgrade(state.key);
       setBusy(false);
       if (r.ok) { state.user = store.getUser(state.key); toast('🛠 Уровень работы: ' + r.level); renderWork(); renderHeader(); }
       else toast(r.error, true);
     });
      const btnWh = el('btn-work-hourly-upgrade');
      if (btnWh) btnWh.addEventListener('click', async () => {
        if (state.busy) return;
        setBusy(true);
        const r = await store.buyWorkHourlyLimitUpgrade(state.key);
        setBusy(false);
        if (r.ok) { state.user = store.getUser(state.key); toast('⏱ Лимит в час: ' + r.limit); renderWork(); renderHeader(); }
        else toast(r.error, true);
      });
   }

  async function playGame(kind, choice) {
    if (state.busy || !state.key) return;
    const amountNode = el(kind === 'coin' ? 'coin-amount' : 'dice-amount');
    const resEl = el(kind === 'coin' ? 'coin-result' : 'dice-result');
    const amt = Math.floor(Number(amountNode ? amountNode.value : 0));
    if (!Number.isInteger(amt) || amt < 1) {
      if (resEl) resEl.textContent = 'Укажи ставку от 1 @';
      return;
    }
    setBusy(true);
    if (resEl) resEl.textContent = 'Крутим…';
    let r;
    try {
      r = kind === 'coin'
        ? await store.playCoinFlip(state.key, amt, choice)
        : await store.playDice(state.key, amt, choice);
    } catch (_) {
      r = { ok: false, error: 'Ошибка сети. Попробуй ещё раз.' };
    } finally {
      setBusy(false);
    }
    if (!r.ok) {
      if (resEl) resEl.textContent = '⚠️ ' + (r.error || 'Не удалось сыграть');
      toast(r.error || 'Не удалось сыграть', true);
      return;
    }
    state.user = store.getUser(state.key);
    renderHeader();
    renderGameStats();
    renderQuests();
    renderAchievements();
    if (kind === 'coin') {
      const side = r.result === 'heads' ? 'орёл' : 'решка';
      if (resEl) resEl.textContent = r.win
        ? `✅ Выпал ${side} — выигрыш ${number(r.payout)} @ (ставка ${number(amt)} @)`
        : `❌ Выпал ${side} — проигрыш ${number(amt)} @`;
    } else if (resEl) {
      resEl.textContent = r.win
        ? `✅ Выпало ${r.roll} — выигрыш ${number(r.payout)} @ (ставка ${number(amt)} @)`
        : `❌ Выпало ${r.roll} — проигрыш ${number(amt)} @`;
    }
    toast(r.win ? `🎉 +${number(Math.max(0, r.payout - amt))} @` : `−${number(amt)} @`, !r.win);
    if (r.newAchievements && r.newAchievements.length) {
      for (const a of r.newAchievements) toast('🏆 Достижение: ' + achTitle(a));
    }
  }

  function bindGames() {
    const btnHeads = el('btn-coin-heads');
    if (btnHeads) btnHeads.addEventListener('click', () => playGame('coin', 'heads'));
    const btnTails = el('btn-coin-tails');
    if (btnTails) btnTails.addEventListener('click', () => playGame('coin', 'tails'));
    document.querySelectorAll('.dice-btn').forEach(btn => {
      btn.addEventListener('click', () => playGame('dice', Number(btn.dataset.guess)));
    });
  }

   function bindDeposit() {
     const depInput = el('deposit-input');
      const btnDep = el('btn-deposit');
      if (btnDep) btnDep.addEventListener('click', async () => {
        if (state.busy) return;
        const amt = Number(depInput ? depInput.value : 0);
        if (!Number.isInteger(amt) || amt <= 0) { toast('Укажи сумму', true); return; }
        setBusy(true);
        const before = state.user;
        // Мгновенный отклик — цифры меняются до ответа сервера.
        state.user = Object.assign({}, state.user, {
          balance: Math.max(0, store.total(state.user) - amt),
          deposit: (state.user.deposit || 0) + amt
        });
        renderHeader(); renderDeposit();
        const r = await store.depositMoney(state.key, amt);
        setBusy(false);
        if (r.ok) {
           state.user = store.getUser(state.key);
           renderHeader(); renderDeposit();
           toast('🏦 Положено ' + number(r.amount) + ' @ на депозит');
          if (depInput) depInput.value = '';
        } else {
          state.user = store.getUser(state.key) || before;
          renderHeader(); renderDeposit();
          toast(r.error, true);
        }
      });
      const btnWd = el('btn-withdraw');
      if (btnWd) btnWd.addEventListener('click', async () => {
        if (state.busy) return;
        const amt = Number(depInput ? depInput.value : 0);
        if (!Number.isInteger(amt) || amt <= 0) { toast('Укажи сумму', true); return; }
        setBusy(true);
        const before = state.user;
        state.user = Object.assign({}, state.user, {
          balance: store.total(state.user) + amt,
          deposit: Math.max(0, (state.user.deposit || 0) - amt)
        });
        renderHeader(); renderDeposit();
        const r = await store.withdrawDeposit(state.key, amt);
        setBusy(false);
        if (r.ok) {
           state.user = store.getUser(state.key);
           renderHeader(); renderDeposit();
           toast('💸 Снято ' + number(r.amount) + ' @ с депозита');
          if (depInput) depInput.value = '';
        } else {
          state.user = store.getUser(state.key) || before;
          renderHeader(); renderDeposit();
          toast(r.error, true);
        }
      });
      const btnAcc = el('btn-accrue');
      if (btnAcc) btnAcc.addEventListener('click', async () => {
        setBusy(true);
        const r = await store.accruePassive(state.key);
        setBusy(false);
        if (r.ok) {
          state.user = store.getUser(state.key);
          renderHeader(); renderDeposit();
          toast('📈 Проценты начислены');
        } else toast(r.error || 'Ошибка', true);
      });
      const btnWdAcc = el('btn-withdraw-accrued');
      if (btnWdAcc) btnWdAcc.addEventListener('click', async () => {
        if (state.busy) return;
        const beforeUser = store.getUser(state.key);
        const before = beforeUser ? (beforeUser.deposit || 0) : 0;
        setBusy(true);
        const r1 = await store.accruePassive(state.key);
        setBusy(false);
        if (!r1.ok) { toast(r1.error || 'Ошибка', true); return; }
        const u = store.getUser(state.key);
        const gained = (u ? u.deposit : 0) - before;
        if (gained <= 0) {
          state.user = u;
          renderHeader(); renderDeposit();
          toast('Накопленных процентов пока нет', true);
          return;
        }
        setBusy(true);
        const r2 = await store.withdrawDeposit(state.key, gained);
        setBusy(false);
        if (r2.ok) {
          state.user = store.getUser(state.key);
          renderHeader(); renderDeposit();
          toast('💸 Забрано ' + number(r2.amount) + ' @ процентов');
        } else toast(r2.error, true);
      });
     const btnHr = el('btn-deposit-hourly-upgrade');
     if (btnHr) btnHr.addEventListener('click', async () => {
       if (state.busy) return;
       setBusy(true);
       const r = await store.buyHourlyUpgrade(state.key);
       setBusy(false);
       if (r.ok) {
         state.user = store.getUser(state.key);
         renderHeader(); renderDeposit(); renderWork(); renderGames();
         toast('⏱ Пассивный доход: ' + number(r.rate) + ' @/час');
       } else toast(r.error, true);
     });
     const btnClaimHr = el('btn-claim-hourly');
     if (btnClaimHr) btnClaimHr.addEventListener('click', async () => {
       setBusy(true);
       const r = await store.accruePassive(state.key);
       setBusy(false);
       if (r.ok) {
         state.user = store.getUser(state.key);
         renderHeader(); renderDeposit();
         toast('⏱ Накопленное забрано');
       } else toast(r.error || 'Ошибка', true);
      });
    }

    function bindCards() {
      const shopFilters = el('shop-filters');
      if (shopFilters) shopFilters.addEventListener('click', event => {
        const chip = event.target.closest('.filter-chip');
        if (!chip) return;
        state.shopRarity = chip.dataset.rarity || 'all';
        renderCards();
      });
      const btnUp = el('btn-upgrade-card');
      if (btnUp) btnUp.addEventListener('click', async () => {
        if (state.busy) return;
        const from = el('upgrade-from').value;
        const to = el('upgrade-to').value;
        const cntEl = el('upgrade-count');
        const count = cntEl ? (Number(cntEl.value) || 1) : 1;
        if (!from || !to) { toast('Выбери карточки', true); return; }
        setBusy(true);
        btnUp.disabled = true;
        const r = await store.upgradeCard(state.key, from, to, count);
        setBusy(false);
        btnUp.disabled = false;
        if (r.ok) {
          state.user = store.getUser(state.key);
          const resEl = el('upgrade-result');
          if (resEl) {
            resEl.textContent = (r.success ? '✅ Успех! Получено: ' : '❌ Провал. Сгорело: ') +
              (r.success ? r.to.name : r.count + '× ' + r.from.name) +
              ' · шанс был ' + (r.chance*100).toFixed(1) + '%';
          }
          toast(r.success ? '🎉 Апгрейд удался!' : '💔 Не повезло');
          renderHeader(); renderCards();
        } else toast(r.error, true);
      });
      const btnList = el('btn-market-list');
      if (btnList) btnList.addEventListener('click', async () => {
        if (state.busy) return;
        const cardId = el('market-sell-card').value;
        const priceInput = el('market-sell-price');
        const price = Number(priceInput ? priceInput.value : 0);
        if (!cardId) { toast('Выбери карточку', true); return; }
        if (!Number.isInteger(price) || price <= 0) { toast('Укажи цену в @', true); return; }
        if (price > (store.MAX_MARKET_PRICE || 200000000000)) { toast('Максимум на рынке — 200 млрд @', true); return; }
        setBusy(true);
        btnList.disabled = true;
        const r = await store.listCardForSale(state.key, cardId, price);
        setBusy(false);
        btnList.disabled = false;
        if (r.ok) {
          state.user = store.getUser(state.key);
          if (priceInput) priceInput.value = '';
          toast('📋 Выставлено на рынок за ' + number(price) + ' @');
          renderHeader(); renderCards();
        } else toast(r.error, true);
      });
    }

    function bind() {
    document.querySelectorAll('.switch-btn').forEach(btn => btn.addEventListener('click', () => setMode(btn.dataset.mode)));
    el('auth-form').addEventListener('submit', handleAuth);
    el('btn-logout').addEventListener('click', logout);
    document.querySelectorAll('.tab').forEach(btn => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
    const toNick = el('to-nick');
    if (toNick) {
      toNick.addEventListener('input', event => {
        event.target.value = event.target.value.replace(/\s/g, '');
        renderNickSuggestions();
        updateSendTotals();
        clearTimeout(searchTimer);
        searchTimer = setTimeout(searchRecipient, 900);
      });
      toNick.addEventListener('focus', () => {
        store.pull().then(() => { state.user = store.getUser(state.key); renderNickSuggestions(); });
      });
      toNick.addEventListener('blur', () => {
        setTimeout(() => { const b = el('nick-suggestions'); if (b) b.classList.add('hidden'); }, 150);
      });
    }
    const amountInput = el('send-amount');
    if (amountInput) {
      amountInput.addEventListener('input', () => updateSendTotals());
    }
    el('btn-send').addEventListener('click', doTransfer);

    const sug = el('nick-suggestions');
    if (sug) sug.addEventListener('click', event => {
      const item = event.target.closest('.nick-suggestion');
      if (!item) return;
      el('to-nick').value = item.dataset.nick;
      const b = el('nick-suggestions'); if (b) { b.classList.add('hidden'); b.innerHTML = ''; }
      updateSendTotals();
      searchRecipient();
    });
    const recent = el('recent-recipients');
    if (recent) recent.addEventListener('click', event => {
      const chip = event.target.closest('.recent-chip');
      if (!chip) return;
      el('to-nick').value = chip.dataset.nick;
      updateSendTotals();
      searchRecipient();
    });

    const adminRows = el('admin-card-rows');
    if (adminRows) {
      adminRows.addEventListener('click', event => {
        const button = event.target.closest('button[data-act]');
        if (!button) return;
        doAdjustCard(button.dataset.act === 'add' ? 'add' : 'remove');
      });
      adminRows.addEventListener('input', event => {
        const input = event.target.closest('input.admin-amount');
        if (!input) return;
        const value = Math.max(0, parseInt(input.value, 10) || 0);
        state.adminAmount = value;
        if (String(value) !== input.value) input.value = value ? String(value) : '';
      });
    }

    const adminTarget = el('admin-target');
    if (adminTarget) adminTarget.addEventListener('change', () => {
      state.adminTargetKey = adminTarget.value;
      state.adminAmount = 0;
      renderAdmin();
    });
    const adminPinBtn = document.querySelector('button[data-act="set-pin"]');
    if (adminPinBtn) adminPinBtn.addEventListener('click', doAdminSetPin);

    const panelAdmin = el('panel-admin');
    if (panelAdmin) panelAdmin.addEventListener('click', event => {
      const button = event.target.closest('button[data-del-user]');
      if (button) { doDeleteUser(button.dataset.delUser); return; }
      const addCard = event.target.closest('button[data-card-add]');
      if (addCard) { doAdminCard(addCard.dataset.cardAdd, 'add'); return; }
      const remCard = event.target.closest('button[data-card-remove]');
      if (remCard) { doAdminCard(remCard.dataset.cardRemove, 'remove'); return; }
    });
    if (panelAdmin) panelAdmin.addEventListener('input', event => {
      const search = event.target.closest('#admin-card-search');
      if (!search) return;
      state.adminCardSearch = search.value;
      const q = search.value.trim().toLowerCase();
      document.querySelectorAll('#admin-card-list .admin-card-item').forEach(item => {
        item.classList.toggle('hidden', Boolean(q) && String(item.dataset.search || '').indexOf(q) === -1);
      });
    });

    const btnClearHistory = el('btn-clear-history');
    if (btnClearHistory) btnClearHistory.addEventListener('click', doClearHistory);

    const histList = el('history-list');
    if (histList) histList.addEventListener('click', event => {
      const btn = event.target.closest('.hist-del');
      if (!btn) return;
      doDeleteHistory(btn.dataset.delHist);
    });

    const lbList = el('leaderboard');
    if (lbList) {
      lbList.addEventListener('click', event => {
        const row = event.target.closest('.lb-row');
        if (row) openUserProfile(row.dataset.user);
      });
      lbList.addEventListener('keydown', event => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        const row = event.target.closest('.lb-row');
        if (!row) return;
        event.preventDefault();
        openUserProfile(row.dataset.user);
      });
    }
    const lbMore = el('leaderboard-more');
    if (lbMore) lbMore.addEventListener('click', event => {
      if (!event.target.closest('#btn-lb-more')) return;
      state.lbPage += 1;
      renderBank();
    });

    const closeProfileBtn = el('btn-close-profile');
    if (closeProfileBtn) closeProfileBtn.addEventListener('click', closeUserProfile);
    const profileModal = el('profile-modal');
    if (profileModal) profileModal.addEventListener('click', event => {
      if (event.target === profileModal) closeUserProfile();
    });
    document.addEventListener('click', event => {
      const chip = event.target.closest('.quick-chip');
      if (!chip) return;
      const row = chip.closest('[data-quick-target]');
      const input = row ? el(row.dataset.quickTarget) : null;
      if (!input) return;
      const whole = Math.max(0, Math.floor(store.total(state.user || {})));
      const mode = chip.dataset.amount;
      let value = mode === 'max' ? whole
        : mode === 'half' ? Math.floor(whole / 2)
        : mode === 'quarter' ? Math.floor(whole / 4)
        : Number(mode);
      input.value = String(value || '');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
    });

    ['to-nick', 'send-amount'].forEach(id => {
      const node = el(id);
      if (!node) return;
      node.addEventListener('keydown', event => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        if (!el('btn-send').disabled) doTransfer();
      });
    });

    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      if (state.profileViewKey) closeUserProfile();
      else if (state.settingsOpen) closeSettings();
    });

    bindSettings();
    bindWork();
    bindGames();
    bindDeposit();
    bindCards();

    const msgInput = el('send-message');
    if (msgInput) {
      msgInput.addEventListener('input', () => {
        const counter = el('send-message-count');
        if (counter) counter.textContent = `${msgInput.value.length} / 200`;
      });
    }

    // work tab progress init handled in render
  }

  let booted = false;
  let bound = false;

  function updateOfflineState() {
    const overlay = el('offline-overlay');
    if (!overlay) return;
    const online = navigator.onLine !== false && !state.netDown;
    overlay.classList.toggle('hidden', online);
  }

  async function boot() {
    if (navigator.onLine === false) {
      state.netDown = true;
      updateOfflineState();
      setTimeout(boot, 2000);
      return;
    }
    if (booted) return;
    if (!bound) { bound = true; bind(); }
    booted = true;
    setMode('login');
    const ok = await store.pull();

    if (!ok) {
      state.netDown = true;
      booted = false;
      updateOfflineState();
      setTimeout(boot, 3000);
      return;
    }
    state.netDown = false;
    updateOfflineState();
    let savedKey = null;
    try { savedKey = localStorage.getItem(SESSION_KEY); } catch (_) { /* ignore */ }
    const user = savedKey ? store.getUser(savedKey) : null;
    if (savedKey && user) {
      state.key = savedKey;
      state.isAdmin = (savedKey === 'admin');
      const result = await store.claimDaily(savedKey);
      state.user = store.getUser(savedKey);
      if (!state.user) { logout(); return; }
      state.nextDailyAt = (result && result.daily) ? result.daily.nextAt : (state.user.lastDailyAt || 0) + 86400000;
      await enterGame();
      if (result && result.daily && result.daily.amount) {
        toast(`🎁 Ежедневный бонус: ${number(result.daily.amount)} @`);
      }
    } else {
      el('screen-auth').classList.remove('hidden');
      el('screen-bank').classList.add('hidden');
    }
  }

  updateOfflineState();
  window.addEventListener('online', () => {
    state.netDown = false;
    updateOfflineState();
    if (!booted) boot();
    else if (state.key) syncFromServer(true);
  });
  window.addEventListener('offline', () => {
    state.netDown = true;
    updateOfflineState();
  });

  // Установка на телефон и мгновенный повторный запуск (только https/localhost).
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => { /* без воркера всё работает */ });
    });
  }

  boot();
})();
