'use strict';
/* 进度同步：把学习进度加密后存进用户自己的私有仓库，多台设备合并使用。
   B 是这台设备和仓库上次一致时的样子，用它做三方合并：只有一边改过就用改过的，两边都改过再按规则选。 */
(() => {
  const K = 'wa2-sync', API = 'https://api.github.com/repos/', DAY = 864e5, J = JSON.stringify, same = (a, b) => a === b || J(a) === J(b);
  const enc = new TextEncoder(), dec = new TextDecoder(), rid = () => Array.from(crypto.getRandomValues(new Uint8Array(9)), x => (x % 36).toString(36)).join('');
  const un = s => Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0)), b64 = a => { let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode(...a.subarray(i, i + 32768)); return btoa(s); };
  const pipe = async (b, T) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(T)).arrayBuffer());
  /* ---------- 合并 ---------- */
  const big = (a, b) => a >= b ? a : b, GAP = [0, 1, 2, 4, 8, 16, 35], XGAP = [1, 3, 7, 16];
  const later = G => (l, r) => { if (!l || !r) return 0; const a = l[1] - G[l[0]] * DAY, b = r[1] - G[r[0]] * DAY; return Math.abs(a - b) < 6e4 ? l[0] <= r[0] ? l : r : a > b ? l : r; }; // 取最近一次复习的结果
  const rank = x => [x.s === undefined ? 0 : 1, x.g ? 1 : 0, (x.a || []).filter(v => v !== null && v !== undefined).length, x.s || 0];
  const fuller = (l, r) => { const a = rank(l), b = rank(r); for (let i = 0; i < 4; i++) if (a[i] !== b[i]) return a[i] > b[i] ? l : r; return l; };
  const RULE = { done: big, score: big, ls: big, srs: later(GAP), gs: later(GAP), xs: later(XGAP), ex: fuller, step: 2, lq: 2 }, SECT = Object.keys(RULE);
  function join(B, L, R, f) {
    const o = {};
    for (const k of new Set([...Object.keys(L), ...Object.keys(R)])) {
      const l = L[k], r = R[k], b = B && B[k];
      const v = same(l, r) ? l : B && same(l, b) ? r : B && same(r, b) ? l : l === undefined ? r : r === undefined ? l : f(l, r);
      if (v !== undefined) o[k] = v;
    }
    return o;
  }
  function merge(B, L, R) {
    const o = {};
    for (const s of SECT) {
      const b = B && (B[s] || {}), l = L[s] || {}, r = R[s] || {}, f = RULE[s];
      if (f !== 2) { o[s] = join(b, l, r, f); continue; }
      o[s] = {}; for (const d of new Set([...Object.keys(l), ...Object.keys(r)])) { const x = join(b && (b[d] || {}), l[d] || {}, r[d] || {}, big); if (Object.keys(x).length) o[s][d] = x; }
    }
    return o;
  }
  /* 键的顺序不同不算有改动 */
  const canon = o => J(SECT.map(s => Object.keys(o[s] || {}).sort().map(k => [k, RULE[s] === 2 ? Object.entries(o[s][k]).sort((a, b) => a[0] < b[0] ? -1 : 1) : o[s][k]])));
  /* ---------- 同步 ---------- */
  WA2.syncOn = async cfg => {
    const P = WA2.prog, url = API + cfg.repo + '/contents/progress.bin', key = await crypto.subtle.importKey('raw', un(cfg.key), 'AES-GCM', false, ['encrypt', 'decrypt']), aad = enc.encode('progress');
    /* M：{i 编号, B 上次一致的进度, e 仓库档案编号, n 第几次写入, sha, p 正在上传的那份的编号, t 时间} */
    let M = null; try { M = JSON.parse(localStorage.getItem(K)); } catch (e) { }
    if (!M || !M.B || M.i !== P.tag()) M = null;
    const S = WA2.sync = { state: '正在连接……', at: M ? M.t : 0, bad: false, exp: cfg.exp, now: () => run(true) };
    const tell = (t, bad = false) => { S.state = t; S.bad = bad; P.show(); };
    /* 先写进度再写 M；两者编号对不上时，下次按“没有共同版本”合并，不会丢记录 */
    const keep = () => { if (!M) return; M.i = rid(); if (P.tag(M.i)) try { localStorage.setItem(K, J(M)); } catch (e) { } };
    const head = { Authorization: 'Bearer ' + cfg.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
    const fail = (c, x) => Object.assign(new Error(c), { c, x });
    const call = async (u, o = {}) => { let r; try { r = await fetch(u, { ...o, headers: head, cache: 'no-store', referrerPolicy: 'no-referrer' }); } catch (e) { throw fail('net'); } return r; };
    const judge = r => r.status === 401 ? fail('auth') : r.status === 403 && r.headers.get('X-RateLimit-Remaining') !== '0' && !r.headers.get('Retry-After') || r.status === 404 ? fail('perm') : fail('net', r.status);
    async function pull() {
      const r = await call(url); if (r.status === 404) return null; if (!r.ok) throw judge(r);
      const j = await r.json(); let o;
      try { const b = un(j.content); o = JSON.parse(dec.decode(await pipe(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12), additionalData: aad }, key, b.slice(12)), new DecompressionStream('gzip')))); } catch (e) { throw fail('data'); }
      if (o.v > 1) throw fail('new'); return { ...o, sha: j.sha };
    }
    async function push(d, last, quick) {
      const o = { v: 1, e: last ? last.e : rid(), n: (last ? last.n : 0) + 1, id: rid(), d }, iv = crypto.getRandomValues(new Uint8Array(12));
      const z = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, await pipe(enc.encode(J(o)), new CompressionStream('gzip')))), b = new Uint8Array(12 + z.length); b.set(iv); b.set(z, 12);
      const body = J({ message: 'progress', content: b64(b), ...(last ? { sha: last.sha } : {}) });
      if (M) { M.p = o.id; keep(); }
      const r = await call(url, { method: 'PUT', body, keepalive: !!quick && body.length < 6e4 });
      if (r.status === 409 || r.status === 422) return null; if (!r.ok) throw judge(r);
      return { ...o, sha: (await r.json()).content.sha };
    }
    const base = (o, d) => { M = { B: d, e: o.e, n: o.n, sha: o.sha, t: Date.now() }; S.at = M.t; keep(); };
    const clone = o => JSON.parse(J(o));
    async function once() {
      for (let i = 0; i < 6; i++) {
        if (i) await new Promise(ok => setTimeout(ok, 700 * i));
        const R = await pull(); let got = false;
        if (R) {
          if (M && R.e === M.e && R.n < M.n) continue;              // 读到了旧缓存
          const B = !M || R.e !== M.e ? null : R.id === M.p ? R.d : M.B, L = P.read(), N = merge(B, L, R.d);
          got = canon(N) !== canon(L); if (got) P.apply(clone(N)); base(R, R.d);
          if (canon(P.read()) === canon(R.d)) return got;
        } else M = null;
        const mine = clone(P.read()), w = await push(mine, R);
        if (w) { base(w, mine); return got; }
      }
      throw fail('net');
    }
    let busy = null, again = false, timer = 0, due = 0, last = 0, told = false, stop = false;
    const plan = ms => { const t = Date.now() + ms; if (timer && due <= t) return; clearTimeout(timer); due = t; timer = setTimeout(() => { timer = 0; run(); }, ms); };
    const dirty = () => !M || canon(P.read()) !== canon(M.B);
    function run(hand) {
      if (busy) { again = true; return busy; }
      clearTimeout(timer); timer = 0; if (hand) tell('正在同步……');
      return busy = (async () => {
        try { do { again = false; await once(); } while (again); last = Date.now(); stop = false; tell('已同步'); return true; }
        catch (e) {
          const c = e.c; tell({ auth: '同步授权已经失效，需要重新生成令牌', perm: '同步授权打不开进度仓库，请检查令牌的权限', data: '仓库里的进度文件读不出来，没有改动它', new: '进度来自更新的版本，请刷新网页' }[c] || '暂时没连上 GitHub，进度先存在这台设备上，稍后自动再试', true);
          stop = c !== 'net'; if (!c) console.error(e); if (c === 'net') plan(3e5); else if (c && !told) { told = true; P.toast(S.state); } return false;
        } finally { busy = null; }
      })();
    }
    P.onSave = () => { if (!stop) plan(6e4); };                // 有改动后一分钟内上传一次
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) { if (Date.now() - last > 3e4 && !stop) run(); return; }
      if (busy || !M || stop || !dirty()) return; clearTimeout(timer); timer = 0;
      /* 离开页面时直接上传；来不及收到回音也没关系，下次按编号认出来 */
      const mine = clone(P.read()); busy = push(mine, M, true).then(w => { if (w) { base(w, mine); last = Date.now(); } else plan(1e3); }, () => plan(3e5)).finally(() => { busy = null; if (again) run(); });
    });
    addEventListener('online', () => run()); S.test = { merge, canon, M: () => M }; return run();
  };
})();
