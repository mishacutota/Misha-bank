const fs = require('fs');
global.window = {};
const store = {};
global.localStorage = { getItem: k => store[k]||null, setItem: (k,v)=>{store[k]=v;}, removeItem: k=>{delete store[k];} };
global.fetch = fetch;
eval(fs.readFileSync('/workspace/js/store.js','utf8'));
const S = global.window.BankStore;
(async () => {
  const key = 'du' + (Date.now()%100000);
  console.log('reg', (await S.register(key,'1234')).ok);
  await S.depositMoney(key, 1000);
  // simulate 2 hours
  const realNow = Date.now;
  Date.now = () => realNow() + 2*3600000;
  const acc = await S.accruePassive(key);
  console.log('accrue', acc);
  Date.now = realNow;
  const u = S.getUser(key);
  const before = u.deposit;
  console.log('deposit after accrue', before, 'balance', u.balance);
  // withdraw accrued (interest)
  const interest = before - 1000;
  console.log('interest', interest);
  const w = await S.withdrawDeposit(key, interest);
  console.log('withdraw accrued', w);
  const u2 = S.getUser(key);
  console.log('after withdraw deposit', u2.deposit, 'balance', u2.balance);
  await S.login('admin','9898');
  await S.deleteUser(key);
  console.log('cleaned');
})();