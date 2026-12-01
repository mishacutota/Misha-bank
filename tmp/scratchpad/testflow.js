const fs = require('fs');
global.window = {};
const mem = {};
global.localStorage = { getItem: k => mem[k] || null, setItem: (k, v) => { mem[k] = v; }, removeItem: k => { delete mem[k]; } };
eval(fs.readFileSync('/workspace/js/skins.js', 'utf8'));
eval(fs.readFileSync('/workspace/js/store.js', 'utf8'));
const S = global.window.BankStore;

(async () => {
  await S.pull();
  const a = await S.register('zz_a', '1234', 'dev-zz-a');
  const b = await S.register('zz_b', '1234', 'dev-zz-b');
  console.log('reg', a.ok, b.ok);

  await S.login('admin', '9898');
  await S.grantBalance('zz_a', 3000);
  await S.grantBalance('zz_b', 3000);

  await S.login('zz_a', '1234');
  console.log('buy', (await S.buyShopCard('zz_a', 'card_1')).ok);
  console.log('buy', (await S.buyShopCard('zz_a', 'card_1')).ok);

  const l = await S.listCardForSale('zz_a', 'card_1', 77);
  console.log('list', l.ok, 'active', S.getMarketListings().length);

  await S.login('zz_b', '1234');
  const buy = await S.buyMarketListing('zz_b', l.listing.id);
  console.log('buyListing', buy.ok, 'active after buy', S.getMarketListings().length);
  console.log('buyer cards', JSON.stringify(S.getUser('zz_b').cards));

  // cancel flow again
  await S.login('zz_a', '1234');
  const l2 = await S.listCardForSale('zz_a', 'card_1', 50);
  console.log('list2', l2.ok, 'active', S.getMarketListings().length);
  const c = await S.cancelMarketListing('zz_a', l2.listing.id);
  console.log('cancel', c.ok, 'active', S.getMarketListings().length);
  await S.pull();
  console.log('after pull active', S.getMarketListings().length, 'cards', JSON.stringify(S.getUser('zz_a').cards));

  await S.login('admin', '9898');
  await S.deleteUser('zz_a');
  await S.deleteUser('zz_b');
  console.log('cleaned');
})();
