const fs = require('fs');
global.window = {};
const store = {};
global.localStorage = { getItem: k => store[k]||null, setItem: (k,v)=>{store[k]=v;}, removeItem: k=>{delete store[k];} };
global.fetch = fetch;
eval(fs.readFileSync('/workspace/js/skins.js','utf8'));
eval(fs.readFileSync('/workspace/js/store.js','utf8'));
const S = global.window.BankStore;
(async () => {
  await S.pull();
  const r = await S.register('cardtest','1234','dev-card');
  console.log('reg', r.ok);
  const key = r.key;
  await S.adjustUserBalance(key, 100000, 'add');
  const cat = await S.getCardsCatalog();
  console.log('catalog', cat.length);
  const buy = await S.buyShopCard(key, cat[0].id);
  console.log('buy', buy.ok, buy.skin && buy.skin.name);
  const cards = await S.getUserCards(key);
  console.log('cards', JSON.stringify(cards));
  const up = await S.upgradeCard(key, cat[0].id, cat[5].id);
  console.log('upgrade', up.ok, up.success, up.chance);
  const list = await S.listCardForSale(key, cat[5].id, 999);
  console.log('list', list.ok);
  // second user buy
  const r2 = await S.register('cardtest2','1234','dev-card2');
  const buyL = await S.buyMarketListing(r2.key, list.listing.id);
  console.log('buyListing', buyL.ok);
  const cancel = await S.cancelMarketListing(key, 'nope');
  console.log('cancel bad', cancel.ok, cancel.error);
  // cleanup
  await S.login('admin','9898');
  for (const n of ['cardtest','cardtest2']) await S.deleteUser(n);
  console.log('cleaned');
})();
