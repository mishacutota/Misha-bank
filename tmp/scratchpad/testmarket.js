const fs = require('fs');
global.window = {};
const mem = {};
global.localStorage = { getItem: k => mem[k] || null, setItem: (k, v) => { mem[k] = v; }, removeItem: k => { delete mem[k]; } };
eval(fs.readFileSync('/workspace/js/skins.js', 'utf8'));
eval(fs.readFileSync('/workspace/js/store.js', 'utf8'));
const S = global.window.BankStore;

(async () => {
  await S.pull();
  console.log('register', (await S.register('mkt_a', '1234', 'dev-mkt-a')).ok);
  console.log('register', (await S.register('mkt_b', '1234', 'dev-mkt-b')).ok);

  // give cards + balance
  await S.login('admin', '9898');
  await S.grantBalance('mkt_a', 5000);
  await S.grantBalance('mkt_b', 5000);
  await S.login('mkt_a', '1234');
  for (let i = 0; i < 5; i++) {
    const b = await S.buyShopCard('mkt_a', 'card_1');
    if (!b.ok) { console.log('buy fail', b.error); break; }
  }
  console.log('cards', JSON.stringify(S.getUser('mkt_a').cards));

  const list = await S.listCardForSale('mkt_a', 'card_1', 50);
  console.log('list', list.ok, list.listing && list.listing.id);
  const id = list.listing.id;

  console.log('active count after list', S.getMarketListings().length);

  const cancel = await S.cancelMarketListing('mkt_a', id);
  console.log('cancel', cancel.ok);
  console.log('active count after cancel', S.getMarketListings().length);
  const u = S.getUser('mkt_a');
  console.log('cards back', JSON.stringify(u.cards));

  // upgrade with count
  const ch1 = S.upgradeChance(1, 100, 1);
  const ch5 = S.upgradeChance(1, 100, 5);
  const ch10 = S.upgradeChance(1, 100, 10);
  console.log('chance 1@->100@ x1/x5/x10', (ch1*100).toFixed(1), (ch5*100).toFixed(1), (ch10*100).toFixed(1));
  console.log('chance 10@->100@ x1', (S.upgradeChance(10, 100, 1)*100).toFixed(1));
  console.log('chance 1@->10@ x1', (S.upgradeChance(1, 10, 1)*100).toFixed(1));

  const up = await S.upgradeCard('mkt_a', 'card_1', 'card_2', 3);
  console.log('upgrade', up.ok, up.success, up.count, (up.chance*100).toFixed(1));
  console.log('cards after upgrade', JSON.stringify(S.getUser('mkt_a').cards));

  // cleanup
  await S.login('admin', '9898');
  await S.deleteUser('mkt_a');
  await S.deleteUser('mkt_b');
  console.log('cleaned');
})();
