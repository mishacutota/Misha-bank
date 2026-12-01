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
  const r = await S.register('pwduser','1234','dev-pwd'); console.log('reg', r.ok);
  const key = r.key;
  const set = await S.adminSetPin(key, '9999'); console.log('setpin', set.ok);
  // login with new pin
  const l = await S.login('pwduser','9999'); console.log('login new', l.ok);
  const l2 = await S.login('pwduser','1234'); console.log('login old', l2.ok);
  await S.login('admin','9898');
  await S.deleteUser('pwduser');
  console.log('cleaned');
})();
