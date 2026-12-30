const {test} = require('node:test');
const assert = require('node:assert/strict');
const {randomBytes} = require('node:crypto');
const {createServer} = require('../server/index.cjs');
// Base en memoria con lo justo para sesiones y clasificación vacía; no necesita MongoDB.
function fakeDb() {
  const players = [];
  const collection = {
    createIndex:async()=>{}, countDocuments:async()=>0,
    findOne:async q=>players.find(p=>q.session ? p.session === q.session : p._id === q._id) || null,
    insertOne:async doc=>{players.push(doc);},
    aggregate:()=>({toArray:async()=>[{top:[],personal:[]}]}), find:()=>({toArray:async()=>[]})
  };
  return {players,collection:name=>name === 'players' ? collection : {...collection,findOne:async()=>null,insertOne:async()=>{}}};
}
async function withServer(run) {
  const db = fakeDb(), server = await createServer(db), previous = process.env.TRUST_PROXY;
  process.env.TRUST_PROXY = 'true';
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const request = async (path,{ip = '203.0.113.1',cookie,method = 'GET',body} = {}) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`,{method,headers:{'X-Real-IP':ip,...(cookie ? {Cookie:cookie} : {})},body:body && JSON.stringify(body)});
    await res.arrayBuffer();
    return {status:res.status,cookie:res.headers.get('set-cookie')?.split(';')[0]};
  };
  try { await run({db,request}); }
  finally {
    if (previous === undefined) delete process.env.TRUST_PROXY; else process.env.TRUST_PROXY = previous;
    server.closeAllConnections(); await new Promise(resolve=>server.close(resolve));
  }
}
const forged = () => `chankas_session=${randomBytes(32).toString('hex')}`;
test('rotating forged cookies cannot create unlimited guests',async()=>withServer(async({db,request})=>{
  const seen = {};
  for (let i=0;i<150;i++) { const {status} = await request('/api/profile',{cookie:forged()}); seen[status] = (seen[status] || 0)+1; }
  assert.deepEqual(seen,{200:60,429:90}); assert.equal(db.players.length,60);
  assert.equal((await request('/api/profile',{ip:'203.0.113.2'})).status,200,'otra red no queda afectada');
}));
test('rotating forged cookies cannot evade the request limit',async()=>withServer(async({request})=>{
  let last;
  for (let i=0;i<601;i++) last = await request('/api/desconocida',{cookie:forged()});
  assert.equal(last.status,429);
}));
test('one player is limited without blocking others on the same network',async()=>withServer(async({request})=>{
  const {cookie} = await request('/api/profile'), other = await request('/api/profile');
  for (let i=0;i<120;i++) assert.equal((await request('/api/profile',{cookie})).status,200);
  assert.equal((await request('/api/profile',{cookie})).status,429);
  assert.equal((await request('/api/profile',{cookie:other.cookie})).status,200);
}));
test('only reading the profile creates a guest',async()=>withServer(async({db,request})=>{
  assert.equal((await request('/api/leaderboard')).status,200);
  assert.equal((await request('/api/desconocida')).status,404);
  assert.equal((await request('/api/runs',{method:'POST',body:{difficulty:'inka',stage:1,version:1}})).status,401);
  assert.equal((await request('/api/profile',{method:'PATCH',body:{alias:'Puma'}})).status,401);
  assert.equal(db.players.length,0);
}));
test('limiter memory is bounded and windows expire',()=>{
  const {createLimiter} = require('../server/limits.cjs');
  const limiter = createLimiter({max:1,windowMs:1000,maxKeys:50});
  for (let i=0;i<5000;i++) limiter.allow(`k${i}`,0);
  assert.equal(limiter.size,50);
  assert.equal(limiter.allow('k4999',999),false); assert.equal(limiter.allow('k4999',1000),true);
  assert.equal(limiter.size,1);
});
test('client key: IPv6 grouped by /64 and X-Real-IP only from a trusted proxy',()=>{
  const {ipKey,clientKey} = require('../server/limits.cjs');
  assert.equal(ipKey('2001:db8:1:2:3:4:5:6'),ipKey('2001:db8:1:2::9'));
  assert.notEqual(ipKey('2001:db8:1:2::9'),ipKey('2001:db8:1:3::9'));
  assert.equal(ipKey('::1'),'0:0:0:0::/64'); assert.equal(ipKey('::ffff:192.0.2.1'),'192.0.2.1');
  const req = {headers:{'x-real-ip':'198.51.100.7'},socket:{remoteAddress:'192.0.2.1'}};
  assert.equal(clientKey(req,true),'198.51.100.7'); assert.equal(clientKey(req,false),'192.0.2.1');
  assert.equal(clientKey({...req,headers:{'x-real-ip':'basura'}},true),'192.0.2.1');
});
