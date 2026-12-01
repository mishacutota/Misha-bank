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
  const r = await S.register('wkuser','1234','dev-wk'); console.log('reg', r.ok);
  const key = r.key;
  await S.adjustUserBalance(key, 1000000000, 'add');
  for (let i=0;i<7;i++){ const x=await S.buyWorkUpgrade(key); console.log('work up', x.ok, x.level, x.reward, x.cost); }
  let u=S.getUser(key); console.log('level',u.workLevel,'reward',S.workRewardForLevel(u.workLevel));
  for (let i=0;i<7;i++){ const x=await S.buyWorkHourlyLimitUpgrade(key); console.log('limit up', x.ok, x.level, x.limit, x.cost); }
  u=S.getUser(key); console.log('hl',u.workHourlyLevel,'limit',S.workHourlyLimitForLevel(u.workHourlyLevel));
  await S.login('admin','9898');
  await S.deleteUser('wkuser');
  console.log('cleaned');
})();
