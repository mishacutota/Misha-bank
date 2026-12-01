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
  const r = await S.register('hruser2','1234','dev-hr2'); console.log('reg', r.ok, r.key, r.error);
  const key = r.key;
  await S.adjustUserBalance(key, 100000, 'add');
  const x = await S.buyHourlyUpgrade(key); console.log('up', JSON.stringify(x));
  const u = S.getUser(key); console.log('rate', u && u.hourlyRate);
  await S.login('admin','9898');
  await S.deleteUser('hruser2');
  console.log('cleaned');
})();
