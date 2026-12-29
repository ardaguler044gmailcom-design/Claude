/* Serversiz şəbəkə: PeerJS (WebRTC) ilə iki brauzer birbaşa bağlanır.
   Host otaq kodu ilə id yaradır: bmwfut-<kod>. Qoşulan həmin id-yə qoşulur. */
(function () {
  'use strict';

  const PREFIX = 'bmwfut-';
  const CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';
  let peer = null;
  let conn = null;

  function kodYarat() {
    let s = '';
    for (let i = 0; i < 6; i++) s += CHARS[Math.floor(Math.random() * CHARS.length)];
    return s;
  }

  function bagla(c, h) {
    conn = c;
    c.on('open', () => { if (h.onOpen) h.onOpen(); });
    c.on('data', d => { if (h.onData) h.onData(d); });
    c.on('close', () => { if (conn === c) conn = null; if (h.onClose) h.onClose(); });
    c.on('error', () => { if (h.onClose) h.onClose(); });
  }

  function host(h) {
    const kod = kodYarat();
    peer = new Peer(PREFIX + kod);
    peer.on('error', err => {
      if (err.type === 'unavailable-id') { // eyni kod artıq var, yenisini yarat
        peer.destroy();
        host(h);
        return;
      }
      if (h.onError) h.onError(err.type);
    });
    peer.on('open', () => { if (h.onCode) h.onCode(kod); });
    peer.on('connection', c => {
      if (conn && conn.open) { // otaq doludur: üçüncü adamı rədd et
        c.on('open', () => {
          c.send({ t: 'full' });
          setTimeout(() => c.close(), 300);
        });
        return;
      }
      bagla(c, h);
    });
  }

  function join(kod, h) {
    peer = new Peer();
    peer.on('error', err => { if (h.onError) h.onError(err.type); });
    peer.on('open', () => {
      bagla(peer.connect(PREFIX + kod, { reliable: true }), h);
    });
  }

  function send(m) {
    if (conn && conn.open) conn.send(m);
  }

  function close() {
    if (conn) { try { conn.close(); } catch (e) { /* ignore */ } }
    if (peer) { try { peer.destroy(); } catch (e) { /* ignore */ } }
    conn = null;
    peer = null;
  }

  window.Sebeke = { host, join, send, close };
})();
