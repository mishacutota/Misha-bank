/* Каталог карточек (скинов) MISHA BANK. */
(function () {
  'use strict';
  const RARITIES = [
    { key: 'common', label: 'Обычная', emoji: '⚪', count: 20, min: 10, max: 100, stock: 8 },
    { key: 'uncommon', label: 'Необычная', emoji: '🟢', count: 20, min: 200, max: 2000, stock: 5 },
    { key: 'rare', label: 'Редкая', emoji: '🔵', count: 20, min: 5000, max: 50000, stock: 3 },
    { key: 'epic', label: 'Эпическая', emoji: '🟣', count: 15, min: 100000, max: 1000000, stock: 2 },
    { key: 'legendary', label: 'Легендарная', emoji: '🟠', count: 15, min: 10000000, max: 1000000000, stock: 1 },
    { key: 'mythic', label: 'Мифическая', emoji: '🔴', count: 10, min: 10000000000, max: 100000000000, stock: 1 }
  ];
  const EMOJIS = [
    '🦊','🐱','🐶','🐼','🐯','🐸','🐵','🦄','🐙','🦀','🐝','🦋','🐢','🐍','🦑','🦈','🐳','🐬','🦅','🦉',
    '🦇','🐺','🐗','🐴','🐮','🐷','🐰','🐹','🐭','🐨','🐻','🐉','🐲','🌵','🌴','🌸','🌺','🌻','🌹','🌷',
    '🧊','❄️','🌈','☀️','🌙','⭐','🌟','💎','🔥','⚡','🎯','🚀','🎮','🎲','👑','👻','💀','🤖','👽','🧙',
    '🧚','🧝','🥷','💃','🕺','🎵','🎸','🎨','🎭','🎪','🦁','🦓','🦒','🐘','🦏','🦛','🐪','🦘','🦥','🦦',
    '🦚','🦜','🦢','🦩','🐧','🦭','🐡','🦞','🦐','🪲','🪷','🍄','🍀','🍁','☄️','🪐','🛸','🏆','⚔️','🛡️'
  ];
  const catalog = [];
  let n = 1;
  for (const r of RARITIES) {
    for (let i = 0; i < r.count; i++) {
      const t = r.count > 1 ? i / (r.count - 1) : 0;
      const value = Math.round(r.min + (r.max - r.min) * t);
      const emoji = EMOJIS[(n - 1) % EMOJIS.length];
      catalog.push({
        id: 'card_' + n,
        name: r.label + ' карточка #' + n,
        emoji: emoji,
        rarity: r.key,
        rarityLabel: r.label,
        rarityEmoji: r.emoji,
        value: value,
        stock: r.stock
      });
      n++;
    }
  }
  window.SKINS_CATALOG = catalog;
})();
