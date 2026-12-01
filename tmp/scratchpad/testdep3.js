const fs = require('fs');
global.window = {};
const store = {};
global.localStorage = { getItem: k => store[k]||null, setItem: (k,v)=>{store[k]=v;}, removeItem: k=>{delete store[k];} };
global.fetch = fetch;
eval(fs.readFileSync('/workspace/js/store.js','utf8'));
const S = global.window.BankStore;
(async () => {
  const key = 'du' + (Date.now()%100000);
  console.log('reg', await S.register(key, '1234'));
  await S.depositMoney(key, 1000);
  // simulate 2 hours passing
  const realNow = Date.now;
  Date.now = () => realNow() + 2*3600000;
  const acc = await S.accruePassive(key);
  console.log('accrue', acc);
  Date.now = realNow;
  const u = S.getUser(key);
  console.log('after accrue deposit', u.deposit, 'balance', u.balance);
  // accrued estimate
  const accrued = Math.floor(u.deposit * 0); // placeholder
  // withdraw a small accrued amount (1)
  // find actual accrued: deposit now includes interest
  const beforeDep = u.deposit;
  const w = await S.withdrawDeposit(key, 1);
  console.log('withdraw 1', w);
  const u2 = S.getUser(key);
  console.log('after withdraw deposit', u2.deposit, 'balance', u2.balance);
  // cleanup
  await S.login('admin','9898');
  await S.deleteUser(key);
  console.log('cleaned');
})();