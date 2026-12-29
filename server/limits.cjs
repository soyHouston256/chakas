const {isIP} = require('node:net');
// Topes por IP holgados: detrás de una NAT (escuela, cabina, red móvil) juegan muchas personas.
const LIMITS = {
  requestsPerIp: {max:600,windowMs:60000},
  requestsPerPlayer: {max:120,windowMs:60000},
  guestsPerIp: {max:60,windowMs:3600000}
};
// Ventana fija con memoria acotada. El Map conserva el orden de inicio de cada ventana, así que
// lo vencido (y, si se llena, lo más antiguo) siempre está al principio.
function createLimiter({max,windowMs,maxKeys = 10000}) {
  const buckets = new Map();
  return {
    allow(key, now = Date.now()) {
      for (const [k,b] of buckets) { if (now-b.start < windowMs) break; buckets.delete(k); }
      let bucket = buckets.get(key);
      if (!bucket) {
        if (buckets.size >= maxKeys) buckets.delete(buckets.keys().next().value);
        buckets.set(key,bucket = {start:now,count:0});
      }
      if (bucket.count >= max) return false;
      bucket.count++; return true;
    },
    get size() { return buckets.size; }
  };
}
// Una conexión IPv6 doméstica dispone de un /64 entero: se agrupa para que no rote direcciones.
function ipKey(ip) {
  if (isIP(ip) !== 6) return ip;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1];
  const [head,tail] = new URL(`http://[${ip.split('%')[0]}]`).hostname.slice(1,-1).split('::');
  const left = head ? head.split(':') : [], right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left,...Array(8-left.length-right.length).fill('0'),...right];
  return `${groups.slice(0,4).join(':')}::/64`;
}
// X-Real-IP solo es fiable cuando lo escribe nuestro nginx (TRUST_PROXY=true).
function clientKey(req, trustProxy) {
  const forwarded = req.headers['x-real-ip'];
  return ipKey(trustProxy && isIP(forwarded || '') ? forwarded : req.socket.remoteAddress || '');
}
module.exports = {LIMITS,createLimiter,ipKey,clientKey};
