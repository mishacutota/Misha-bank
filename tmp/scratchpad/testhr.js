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
  const r = await S.register('hruser','1234','dev-hr'); console.log('reg', r.ok);
  const key = r.key;
  await S.adjustUserBalance(key, 100000, 'add');
  // buy hourly upgrade levels
  for (let i=0;i<3;i++){ const x=await S.buyHourlyUpgrade(key); console.log('up', x.ok, x.rate); }
  // set lastAccrual to 2 hours ago
  await S.login('hruser','1234');
  const u = S.getUser(key); console.log('rate', u.hourlyRate);
  // manually adjust accrual via withLatest not exposed; just wait? Instead test accruePassive
  const a = await S.accruePassive(key); console.log('accrue', JSON.stringify(a));
  const u2 = S.getUser(key); console.log('after', u2.balance);
  await S.login('admin','9898');
  await S.deleteUser('hruser');
  console.log('cleaned');
})();
