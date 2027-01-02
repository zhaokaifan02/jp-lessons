'use strict';
/* 网页版入口：用密码解开数据钥匙，再按需下载、解密、解压课文。密码不会离开浏览器。 */
(() => {
  const app = document.getElementById('app'), nav = document.querySelector('nav');
  const un = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const db = f => new Promise((ok, no) => {
    const r = indexedDB.open('wa2-gate', 1); r.onupgradeneeded = () => r.result.createObjectStore('k');
    r.onerror = () => no(r.error);
    r.onsuccess = () => { const t = r.result.transaction('k', 'readwrite'), q = f(t.objectStore('k')); t.oncomplete = () => { r.result.close(); ok(q.result); }; t.onerror = () => no(t.error); };
  });
  if (matchMedia('(prefers-color-scheme:dark)').matches) document.documentElement.dataset.theme = 'dark';
  let lock, key;
  async function raw(name, v) {
    const r = await fetch(`data/${name}.bin?v=${v}`); if (!r.ok) throw new Error('net');
    const b = new Uint8Array(await r.arrayBuffer());
    const z = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12), additionalData: new TextEncoder().encode(name) }, key, b.slice(12));
    return z;
  }
  async function open(name) {
    const z = await raw(name, lock.ver);
    return JSON.parse(await new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
  }
  async function unwrap(pw) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
    const k = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: un(lock.salt), iterations: lock.iter }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un(lock.iv) }, k, un(lock.key));
    return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  }
  async function enter() {
    app.innerHTML = '<p class="empty">正在载入……</p>';
    Object.assign(WA2, await open('core'));
    WA2.getLesson = async n => { WA2.L(n, await open(String(n).padStart(3, '0'))); };
    /* 原声：每课时一个包，点到才下载；最多留 6 包在内存里 */
    if (WA2.voiceVer) {
      const packs = new Map(); WA2.voice = 1;
      WA2.clip = async f => {
        const [n, i] = f.split('-'); let p = packs.get(n);
        if (!p) { p = raw('v' + n, WA2.voiceVer[n]).then(z => { const h = new DataView(z).getUint32(0), L = JSON.parse(new TextDecoder().decode(new Uint8Array(z, 4, h))); let o = 4 + h; return L.map(s => { const u = URL.createObjectURL(new Blob([new Uint8Array(z, o, s)], { type: 'audio/mpeg' })); o += s; return u; }); }); packs.set(n, p); p.catch(() => packs.delete(n)); if (packs.size > 6) { const [k, q] = packs.entries().next().value; packs.delete(k); q.then(a => a.forEach(u => URL.revokeObjectURL(u)), () => { }); } }
        return (await p)[+i];
      };
    }
    WA2.lock = async () => { try { await db(s => s.delete('key')); } catch (e) { } location.hash = ''; location.reload(); };
    nav.hidden = false; WA2.start();
    /* 同步授权也用数据钥匙加密；没有设置过就跳过 */
    try {
      const r = await fetch('sync.json', { cache: 'no-store' }), j = r.ok ? await r.json() : {};
      if (j.d && window.CompressionStream) { const b = un(j.d), z = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12), additionalData: new TextEncoder().encode('sync') }, key, b.slice(12)); WA2.syncOn(JSON.parse(new TextDecoder().decode(z))); }
    } catch (e) { console.error(e); }
  }
  function ask(msg) {
    nav.hidden = true;
    app.innerHTML = `<form class="card" id="gate" style="max-width:420px;margin:12vh auto 0"><h2 style="margin-top:0"><label for="pw">输入密码</label></h2><input class="field" id="pw" type="password" autocomplete="current-password" required style="width:100%;box-sizing:border-box" autocapitalize="off" autocorrect="off" spellcheck="false"><p><label><input type="checkbox" id="shw"> 显示密码</label><br><label><input type="checkbox" id="rem" checked> 在这台设备上记住</label></p><p class="sub" id="gm" role="alert"></p><button class="btn pri" id="gb">打开</button></form>`;
    const f = document.getElementById('gate'), m = document.getElementById('gm'), b = document.getElementById('gb'), p = document.getElementById('pw'); m.textContent = msg || ''; p.focus();
    document.getElementById('shw').onchange = e => { p.type = e.target.checked ? 'text' : 'password'; };
    f.onsubmit = async e => {
      e.preventDefault(); b.disabled = true; m.textContent = '正在核对……'; const rem = document.getElementById('rem').checked;
      try { key = await unwrap(p.value).catch(x => { if (p.value === p.value.trim()) throw x; return unwrap(p.value.trim()); }); } catch (x) { m.textContent = '密码不对。勾上“显示密码”，检查大小写和多余的字符。'; b.disabled = false; p.select(); return; }
      if (rem) try { await db(s => s.put(key, 'key')); } catch (x) { }
      try { await enter(); } catch (x) { ask('数据没有载入，请检查网络后重试。'); }
    };
  }
  (async () => {
    if (!window.crypto || !crypto.subtle || !window.DecompressionStream) { app.innerHTML = '<p class="empty">这个浏览器太旧，打不开。请更新浏览器（iPhone 需要 iOS 16.4 以上）。</p>'; return; }
    try { const r = await fetch('lock.json', { cache: 'no-store' }); if (!r.ok) throw 0; lock = await r.json(); } catch (e) { app.innerHTML = '<p class="empty">没有连上网站，请检查网络后刷新。</p>'; return; }
    try { key = await db(s => s.get('key')); } catch (e) { }
    if (!key) return ask();
    try { await enter(); } catch (e) { e.name === 'OperationError' ? ask('保存的密码已经失效，请重新输入。') : ask('数据没有载入，请检查网络后重试。'); }
  })();
})();
