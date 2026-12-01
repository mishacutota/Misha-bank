const fs = require('fs');
const S = require('/workspace/js/store.js');
const sleep = ms => new Promise(r=>setTimeout(r,ms));
(async () => {
  const key = 'depuser_' + Date.now();
  console.log('reg', await S.register(key, '1234'));
  await S.depositMoney(key, 1000);
  // simulate time passing by monkey? can't easily. Instead call accruePassive after setting depositLastAccrual in past.
  const u = S.getUser(key);
  // manually set via? no direct. Use DB? store doesn't expose. Instead test withdraw full.
  console.log('before', S.getUser(key).balance, S.getUser(key).deposit);
  const w = await S.withdrawDeposit(key, 100);
  console.log('withdraw', w);
  console.log('after', S.getUser(key).balance, S.getUser(key).deposit);
  // cleanup
  const fs2=require('fs');
  try { const db=JSON.parse(fs2.readFileSync('/tmp/db.json','utf8')); delete db.users[key.toLowerCase()]; fs2.writeFileSync('/tmp/db.json',JSON.stringify(db)); } catch(e){}
  console.log('cleaned');
})();