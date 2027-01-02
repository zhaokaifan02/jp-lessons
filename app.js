'use strict';
/* 词条字段：0词 1假名 2词性 3级别 4中文 5英文 6声调 7次数 8首见课 9例句行号 10例句所在课 11核心课 */
const WA2 = { cache: {}, wait: {} };
WA2.L = (n, d) => { WA2.cache[n] = d; };
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const app = $('#app'), root = document.documentElement;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ja = s => `<span lang="ja">${esc(s)}</span>`;
  const DAYMS = 864e5, KAN = /[一-龯々〆ヶ]/;
  /* ---------- 存储 ---------- */
  const KEY = 'wa2-study';
  let st = { v: 2, done: {}, step: {}, srs: {}, score: {}, ex: {}, gs: {}, xs: {}, ls: {}, lq: {}, set: { fu: 'on', theme: '', rate: 0.9, vr: 1, fs: 19 } };
  /* 旧版 80 课时的进度换算成 160 课时：第 n 篇 → 上、下两课时；第 r 次复习 → 两次复习。复习本按词保存，不用换 */
  const migrate = o => {
    if (!o || o.v === 2) return o; const mv = m => { const r = {}; for (const [k, x] of Object.entries(m || {})) { const d = +k; if (d % 5 === 0) { r[d * 2 - 5] = x; r[d * 2] = x; } else { const n = d - Math.floor(d / 5); for (const q of [2 * n - 1, 2 * n]) r[q + Math.floor((q - 1) / 4)] = x && typeof x === 'object' ? { ...x } : x; } } return r; };
    return { ...o, v: 2, done: mv(o.done), step: mv(o.step), score: mv(o.score) };
  };
  try { const o = migrate(JSON.parse(localStorage.getItem(KEY) || 'null')); if (o) st = { ...st, ...o, set: { ...st.set, ...o.set } }; } catch (e) { }
  let warned = false;
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { if (!warned) { warned = true; toast('浏览器不允许保存进度，关闭页面后记录会丢失'); } } due(); if (WA2.prog.onSave) WA2.prog.onSave(); };
  /* 给网页版的同步用（sync.js）：读出进度、写回合并后的进度。本地版不会用到 */
  const SECT = ['done', 'step', 'srs', 'score', 'ex', 'gs', 'xs', 'ls', 'lq'];
  let touched = false; for (const t of ['pointerdown', 'keydown']) addEventListener(t, () => { touched = true; }, true);
  WA2.prog = {
    read: () => { const o = {}; for (const s of SECT) o[s] = st[s] || {}; o.ex = Object.fromEntries(Object.entries(o.ex).filter(([, x]) => x.s !== undefined || (x.a || []).some(v => v !== null && v !== undefined))); return o; },
    tag: i => { if (i) { st.b = i; try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { return ''; } } return st.b; },
    apply: o => {
      const ex = st.ex, [, p = '', a, b] = location.hash.split('/'), was = JSON.stringify([ex[a], ex[a + '+']]);
      for (const s of SECT) if (s !== 'ex') st[s] = o[s];
      /* 打开着的练习页拿着这里的对象，所以在原处改 */
      for (const d in ex) if (!o.ex[d]) { for (const k in ex[d]) delete ex[d][k]; Object.assign(ex[d], { a: [], g: 0, lk: [] }); }
      for (const d in o.ex) { const x = ex[d] ||= {}; for (const k in x) delete x[k]; Object.assign(x, o.ex[d]); }
      for (const d in st.lq) if (st.ls[d] === undefined && !lLeft(d).length) { const v = Object.values(st.lq[d]); st.ls[d] = Math.round(v.filter(Boolean).length / v.length * 100); (st.step[d] ||= {}).ls = 1; }
      due(); const y = scrollY, busy = WA2.keys && touched || $('#quit') && touched;
      if (!busy && (!touched || !p || p === 'settings' || b === 'ex' && was !== JSON.stringify([ex[a], ex[a + '+']]))) { route(); scrollTo(0, y); }
    },
    show: () => { const e = $('#sy'); if (e) e.innerHTML = syncText(); }, toast
  };
  const syncText = () => { const S = WA2.sync, t = x => new Date(x).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }), left = S.exp ? Math.ceil((S.exp - Date.now()) / DAYMS) : 99; return `<b${S.bad ? ' class="n"' : ''}>${esc(S.state)}</b><div class="sub">${S.at ? `上次同步：${t(S.at)}` : '这台设备还没同步过'}${left < 15 ? `<br>同步授权还有 ${Math.max(0, left)} 天到期，请重新生成令牌` : ''}</div>`; };
  function toast(t) { const e = $('#toast'); e.textContent = t; e.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => e.hidden = true, 3200); }
  function applySet() {
    root.dataset.fu = st.set.fu; root.style.setProperty('--fs', st.set.fs + 'px');
    root.dataset.theme = st.set.theme || (matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light');
  }
  /* ---------- 课时 ---------- */
  const isRev = d => d % 5 === 0, newNo = d => d - Math.floor(d / 5), dayOf = n => n + Math.floor((n - 1) / 4);
  const covers = d => [0, 1, 2, 3].map(i => d / 5 * 4 - 3 + i);
  const PARTS = [['序章（高中篇）', 1, 18], ['终章·共通线', 19, 35], ['小春线', 36, 39], ['千晶线', 40, 43], ['麻理线', 44, 46], ['coda·共通', 47, 55], ['coda·和纱线', 56, 58], ['coda·雪菜线', 59, 61], ['coda·和纱另一结局', 62, 62], ['附录小说', 63, 64]].map(([t, a, b]) => [t, a * 2 - 1, b * 2]), DAYS = 160;
  const dayTitle = d => isRev(d) ? `复习：第 ${d - 4}–${d - 1} 课时` : WA2.lessons[newNo(d) - 1].t;
  function load(n) {
    if (WA2.cache[n]) return Promise.resolve(WA2.cache[n]);
    if (WA2.getLesson) return WA2.wait[n] ||= WA2.getLesson(n).then(() => WA2.cache[n], e => { delete WA2.wait[n]; throw e; }); // 网页版：下载后解密
    return WA2.wait[n] ||= new Promise((ok, no) => {
      const s = document.createElement('script'); s.src = `data/L${String(n).padStart(3, '0')}.js`;
      s.onload = () => WA2.cache[n] ? ok(WA2.cache[n]) : no(); s.onerror = () => { delete WA2.wait[n]; no(new Error('课文数据没有载入')); }; document.head.append(s);
    });
  }
  /* ---------- 词 ---------- */
  const V = i => WA2.vocab[i], vk = i => V(i)[0] + '|' + V(i)[1];
  let keyIdx; const byKey = k => { if (!keyIdx) { keyIdx = new Map(); WA2.vocab.forEach((v, i) => keyIdx.set(v[0] + '|' + v[1], i)); } return keyIdx.get(k); };
  const lvName = l => l || '级外', lvTag = l => `<span class="lv ${l}">${lvName(l)}</span>`;
  const mean = v => v[4] ? esc(v[4]) : `<small>（英）</small>${esc(v[5])}`;
  const kana = v => v[1] || v[0];
  /* ---------- SRS：盒子 0..6 ---------- */
  const GAP = [0, 1, 2, 4, 8, 16, 35], now = () => Date.now(), dayStart = t => { const d = new Date(t); d.setHours(4, 0, 0, 0); if (d > t) d.setDate(d.getDate() - 1); return +d; };
  const after = n => dayStart(now()) + n * DAYMS;
  const bump = (c, g) => { const b = g === 0 ? 0 : g === 1 ? Math.max(1, Math.min(c[0], 2)) : Math.min(6, c[0] + 1); return [b, b ? after(GAP[b]) : now()]; }; // 0忘 1模糊 2认识
  function grade(i, g) { const k = vk(i); st.srs[k] = bump(st.srs[k] || [0, 0], g); save(); }
  const addCard = i => { const k = vk(i); if (st.srs[k]) { delete st.srs[k]; save(); return false; } st.srs[k] = [0, now()]; save(); return true; };
  const dueList = () => Object.entries(st.srs).filter(([, c]) => c[1] <= now()).sort((a, b) => a[1][1] - b[1][1]).map(([k]) => byKey(k)).filter(i => i !== undefined);
  /* 语法复习 st.gs[标题] = [盒子, 到期]，值为 0 表示用户自己移出，不再自动加回 */
  let gIdx; const byTitle = t => { gIdx ||= new Map(WA2.grammar.map((g, i) => [g.t, i])); return gIdx.get(t); };
  const isDue = c => c && c[1] <= now(), ripe = o => Object.entries(o).filter(([, c]) => isDue(c)).sort((a, b) => a[1][1] - b[1][1]).map(([k]) => k);
  const gKeys = () => Object.keys(st.gs).filter(k => st.gs[k] && byTitle(k) !== undefined), gDue = () => ripe(st.gs).map(byTitle).filter(i => i !== undefined);
  function gradeG(i, g) { const k = WA2.grammar[i].t; st.gs[k] = bump(st.gs[k] || [0, 0], g); save(); }
  function learnG(d) { if (isRev(d)) return 0; let n = 0; for (const i of WA2.lessons[newNo(d) - 1].g) { const k = WA2.grammar[i].t; if (st.gs[k] === undefined) { st.gs[k] = [1, after(1)]; n++; } } return n; }
  const addG = i => { const k = WA2.grammar[i].t, on = !st.gs[k]; st.gs[k] = on ? [0, now()] : 0; save(); return on; };
  /* 错题复习 st.xs['课时:题型序号'] = [连续答对次数, 到期]；隔 1、3、7、16 天都答对就移出 */
  const XGAP = [1, 3, 7, 16], xKey = (d, i) => { const Q = items(d)[1], k = Q[i].k; return `${d}:${k}${Q.slice(0, i).filter(q => q.k === k).length}`; };
  const xFind = key => { const [d, t] = key.split(':'), Q = items(d)[1], n = +t.slice(1); let c = -1; const i = Q.findIndex(q => q.k === t[0] && ++c === n); return i < 0 ? null : { d: parseInt(d), i, q: Q[i], E: items(d)[0], Q }; };
  const xDue = () => ripe(st.xs).filter(xFind);
  /* 听力题也记在 st.xs 里：'课时:m序号' 选意思，'课时:t序号' 听写 */
  const lKeys = d => { const c = { m: 0, t: 0 }; return (WA2.ls[d] || []).map(x => `${d}:${x[0]}${c[x[0]]++}`); };
  const lFind = key => { const [d, t] = key.split(':'), it = (WA2.ls[d] || []).filter(x => x[0] === t[0])[+t.slice(1)]; return it ? { d: +d, it } : null; };
  const lDue = () => ripe(st.xs).filter(lFind);
  function gradeX(k, ok) { const n = ok ? (st.xs[k] || [0])[0] + 1 : 0; if (n >= XGAP.length) delete st.xs[k]; else st.xs[k] = [n, after(XGAP[n])]; save(); return n; }
  /* 第一次打开带语法复习的版本：学过的语法每天补 10 个，还没改正的错题每天补 10 题 */
  function fixRv() {
    if (st.rv) return; st.rv = 1; st.gs ||= {}; st.xs ||= {}; let n = 0, m = 0;
    for (let d = 1; d <= DAYS; d++) {
      if (!isRev(d) && (st.done[d] || (st.step[d] || {}).gram)) for (const i of WA2.lessons[newNo(d) - 1].g) { const k = WA2.grammar[i].t; if (st.gs[k] === undefined) st.gs[k] = [1, after(Math.floor(n++ / 10))]; }
      const w = (st.ex[d] || {}).w || [], N = w.length ? items(d)[1].length : 0; for (const i of w) if (i < N) st.xs[xKey(d, i)] ||= [0, after(Math.floor(m++ / 10))];
    }
    save();
  }
  const dueAll = () => WA2.start && WA2.vocab && WA2.ex && WA2.ls ? dueList().length + gDue().length + xDue().length + lDue().length : 0;
  function due() { const n = dueAll(); $('#due').textContent = n || ''; }
  /* ---------- 朗读 ---------- */
  let voice = null; const synth = window.speechSynthesis;
  const pick = () => { voice = synth ? synth.getVoices().find(v => /^ja/i.test(v.lang)) || null : null; };
  if (synth) { pick(); synth.onvoiceschanged = pick; }
  function say(t) {
    if (!synth) return toast('这个浏览器不支持朗读'); pick();
    if (!voice) return toast('系统里没有日语语音。Windows：设置 → 时间和语言 → 语音 → 添加语音 → 日语');
    synth.cancel(); const u = new SpeechSynthesisUtterance(t.replace(/[「」『』…]/g, ' ')); u.voice = voice; u.lang = 'ja-JP'; u.rate = +st.set.rate; synth.speak(u);
  }
  const spk = (t, au) => au && WA2.voice ? `<button class="ico au" data-say="${esc(t)}" data-au="${au.join(',')}" title="播放原声" aria-label="播放原声">▶</button>` : `<button class="ico" data-say="${esc(t)}" title="朗读" aria-label="朗读">▶</button>`;
  /* 原声：一句可能有几段，依次播放；chain 打开时接着放下一句 */
  const aud = new Audio(); let playing = null, chain = false, turn = 0;
  function stopAu() { turn++; aud.pause(); chain = false; if (playing) playing.classList.remove('on'); playing = null; const c = $('#lian'); if (c) { c.classList.remove('on'); c.textContent = '连续播放'; } }
  const HUSH = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA='; let free = false;
  async function playAu(b) {
    const me = ++turn; aud.pause(); if (WA2.clip && !free) { free = true; aud.src = HUSH; aud.play().catch(() => { }); } /* 手机浏览器要求在点击的当下先放一次 */ if (synth) synth.cancel(); if (playing) playing.classList.remove('on'); playing = b; b.classList.add('on');
    for (const f of b.dataset.au.split(',')) {
      let src = WA2.voice + f + '.ogg'; if (WA2.clip) try { src = await WA2.clip(f); } catch (e) { src = ''; } if (me !== turn) return;
      const ok = src && await new Promise(r => { aud.onended = () => r(true); aud.onerror = () => r(false); aud.src = src; aud.playbackRate = +b.dataset.rate || +st.set.vr || 1; aud.play().catch(() => r(false)); });
      if (me !== turn) return; if (!ok) { stopAu(); return toast(WA2.clip ? '这句原声没有载入，请检查网络后再点一次' : '这句原声没有播出来，请确认“语音”文件夹还在'); }
    }
    b.classList.remove('on'); playing = null; if (!chain) return;
    const all = $$('#txt .au'), n = all[all.indexOf(b) + 1] || ($('#mr') && !$('#mr').hidden && ($('#mr').click(), $$('#txt .au')[all.length]));
    if (n) { n.closest('.ln').scrollIntoView({ block: 'center' }); playAu(n); } else stopAu();
  }
  const lian = () => WA2.voice ? '<button class="btn" id="lian">连续播放</button>' : '';
  function wireLian() { const b = $('#lian'); if (b) b.onclick = () => { if (chain) return stopAu(); const all = $$('#txt .au'), n = all.find(x => x.getBoundingClientRect().bottom > 90) || all[0]; if (!n) return; chain = true; b.classList.add('on'); b.textContent = '停止'; playAu(n); }; }
  /* ---------- 注音与课文 ---------- */
  function ruby(s, r, ez) {
    if (!r || !KAN.test(s)) return esc(s);
    const hira = x => x.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96)); let a = 0, b = 0; const hs = hira(s), hr = hira(r);
    while (a < s.length && a < r.length && !KAN.test(s[a]) && hs[a] === hr[a]) a++;
    while (b < s.length - a && b < r.length - a && !KAN.test(s[s.length - 1 - b]) && hs[s.length - 1 - b] === hr[r.length - 1 - b]) b++;
    const mid = r.slice(a, r.length - b); if (!mid) return esc(s);
    return esc(s.slice(0, a)) + `<ruby${ez ? ' class="ez"' : ''}>${esc(s.slice(a, s.length - b))}<rt>${esc(mid)}</rt></ruby>` + esc(s.slice(s.length - b));
  }
  const toks = (tk, core) => tk.map(t => typeof t === 'string' ? esc(t) : t.length < 3 ? ruby(t[0], t[1]) :
    `<span class="tk${core && core.has(t[2]) ? ' core' : ''}" data-v="${t[2]}">${ruby(t[0], t[1], /N[345]/.test((V(t[2]) || [])[3]))}</span>`).join('');
  const plain = tk => tk.map(t => typeof t === 'string' ? t : t[0]).join('');
  const line = (r, core, zh) => `<div class="ln${r[1] ? '' : ' nar'}"><span class="sp" lang="ja">${esc(r[1])}</span><span class="jp" lang="ja">${toks(r[2], core)}</span>${spk(plain(r[2]), r[4])}${zh ? `<span class="zh">${esc(zh)}</span>` : ''}</div>`;
  const rowOf = (d, id) => { let a = 0, b = d.rows.length - 1; while (a <= b) { const m = a + b >> 1; if (d.rows[m][0] === id) return d.rows[m]; d.rows[m][0] < id ? a = m + 1 : b = m - 1; } };
  async function sentence(i) { const v = V(i); try { const d = await load(v[10]); const r = rowOf(d, v[9]); return r ? { r, n: v[10] } : null; } catch (e) { return null; } }
  const markWord = (r, i) => {
    if (!r[2].some(t => t[2] === i)) { const s = plain(r[2]), w = V(i)[0]; for (let l = w.length; l >= 2; l--) if (s.includes(w.slice(0, l))) return hl(s, w.slice(0, l)); return esc(s); }
    return markTok(r, i);
  };
  const markTok = (r, i) => r[2].map(t => typeof t === 'string' ? esc(t) : t[2] === i ? `<mark>${ruby(t[0], t[1])}</mark>` : ruby(t[0], t[1])).join('');
  /* ---------- 词表 ---------- */
  const wordRow = i => { const v = V(i); return `<div class="wd" data-w="${i}"><span class="w" lang="ja">${esc(v[0])}<span class="k">${esc(v[1])} ${esc(v[6])}</span></span><span class="g">${mean(v)} <small>· ${esc(v[2])}</small></span><span class="t">${lvTag(v[3])}${spk(v[0])}<button class="ico" data-ex="${i}" title="看例句">例</button><button class="ico${st.srs[vk(i)] ? ' on' : ''}" data-add="${i}" title="加入或移出复习本" aria-label="加入或移出复习本">★</button></span></div>`; };
  function wordList(el, ids, step = 100) { let n = 0; el.innerHTML = '<div class="words"></div>'; const box = el.firstChild; const more = () => { box.insertAdjacentHTML('beforeend', ids.slice(n, n + step).map(wordRow).join('')); n += step; b.hidden = n >= ids.length; b.textContent = `继续显示（还有 ${ids.length - n} 个）`; }; const b = document.createElement('button'); b.className = 'btn'; b.style.marginTop = '10px'; b.onclick = more; el.append(b); more(); if (!ids.length) el.innerHTML = '<p class="empty">没有符合条件的词</p>'; }
  /* ---------- 全局点击 ---------- */
  const pop = $('#pop');
  document.addEventListener('click', async e => {
    const t = e.target.closest('[data-say],[data-ex],[data-add],[data-gadd],[data-v]');
    if (!e.target.closest('#pop') && !(t && t.dataset.v)) pop.hidden = true;
    if (!t) { const l = e.target.closest('.zhoff .ln,.jpoff .ln'); if (l) l.classList.toggle('sh'); return; }
    if (t.dataset.au) { if (t === playing) return stopAu(); return playAu(t); }
    if (t.dataset.say !== undefined) { stopAu(); return say(t.dataset.say); }
    if (t.dataset.add !== undefined) { const on = addCard(+t.dataset.add); $$(`[data-add="${t.dataset.add}"]`).forEach(b => b.classList.toggle('on', on)); return toast(on ? '已加入复习本' : '已移出复习本'); }
    if (t.dataset.gadd !== undefined) { const on = addG(+t.dataset.gadd); $$(`[data-gadd="${t.dataset.gadd}"]`).forEach(b => b.classList.toggle('on', on)); return toast(on ? '已加入语法复习' : '已移出语法复习'); }
    if (t.dataset.ex !== undefined) {
      const i = +t.dataset.ex, w = t.closest('.wd'), old = $('.ex', w); if (old) return old.remove();
      const s = await sentence(i); if (!$('.ex', w)) w.insertAdjacentHTML('beforeend', `<div class="ex">${s ? `<span lang="ja">${s.r[1] ? esc(s.r[1]) + '：' : ''}${markWord(s.r, i)}</span>${s.r[4] ? spk(plain(s.r[2]), s.r[4]) : ''} <small>第 ${dayOf(s.n)} 课时</small>` : '没有找到例句'}</div>`); return;
    }
    showPop(+t.dataset.v, t);
  });
  function showPop(i, t, ctx) {
    const v = V(i), b = t.getBoundingClientRect();
    pop.innerHTML = `<div class="row"><span class="w" lang="ja">${esc(v[0])}</span>${lvTag(v[3])}<span class="grow"></span>${spk(v[0])}<button class="ico${st.srs[vk(i)] ? ' on' : ''}" data-add="${i}" title="加入或移出复习本">★</button></div><div class="sub" lang="ja">${esc(kana(v))} ${esc(v[6])} · ${esc(v[2])} · 全作 ${v[7]} 次</div>${ctx ? `<div style="margin-top:6px"><b>文中：${esc(ctx)}</b></div>` : ''}<div style="margin-top:6px">${mean(v)}</div>`;
    pop.hidden = false; const top = b.bottom + scrollY + 6; pop.style.left = Math.max(12, Math.min(b.left + scrollX, root.clientWidth - pop.offsetWidth - 12)) + 'px';
    pop.style.top = (b.bottom + pop.offsetHeight + 12 > innerHeight && b.top > pop.offsetHeight + 80 ? b.top + scrollY - pop.offsetHeight - 6 : top) + 'px';
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') pop.hidden = true; if (WA2.keys && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) WA2.keys(e); });
  /* ---------- 单词卡 ---------- */
  const CW = { unit: '个词', grade, face: i => { const v = V(i); return `<div>${lvTag(v[3])}</div><div class="big" lang="ja">${esc(v[0])}</div><div id="back" hidden><div class="kana" lang="ja">${esc(kana(v))} ${esc(v[6])}</div><div class="mean">${mean(v)}</div></div><div class="sent" lang="ja" id="sent"></div>`; },
    shown: (i, el, live) => sentence(i).then(s => { if (live() && s && $('#sent', el)) $('#sent', el).innerHTML = markWord(s.r, i) + (s.r[4] && WA2.voice ? spk(plain(s.r[2]), s.r[4]) : ''); }), open: i => { if (voice) say(V(i)[0]); } };
  const CG = { unit: '个语法点', grade: gradeG, cls: ' fg', face: i => { const G = WA2.grammar[i], x = shuf([...G.x.map(x => hl(x[2], x[4])), esc(G.ej), esc(G.e2[0])])[0]; return `<div>${lvTag(G.lv)}</div><div class="big" lang="ja">${esc(G.t)}</div><div class="sent" lang="ja">${x}</div><div class="sub" id="ask">想一想：是什么意思？前面怎么接？</div><div id="back" hidden>${gram(G, 0)}</div>`; }, open: (i, el) => { $('#ask', el).hidden = true; } };
  function cards(el, ids, title, onEnd, K = CW) {
    let q = ids.slice(), done = 0, open = false; const total = q.length, again = new Set();
    if (!total) { el.innerHTML = `<p class="empty">这里没有要学的卡片</p>`; return; }
    const show = () => {
      if (!q.length) { WA2.keys = null; el.innerHTML = `<div class="flash card" style="text-align:center"><h2 style="margin-top:0">这一组学完了</h2><p>共 ${total} ${K.unit}，其中 ${again.size} 个忘过。到期后会出现在“复习”里。</p><button class="btn pri" id="end">返回</button></div>`; $('#end', el).onclick = onEnd; return; }
      const i = q[0]; open = false;
      el.innerHTML = `<div class="flash${K.cls || ''}"><div class="row sub" style="margin-bottom:8px"><span class="grow">${esc(title)}</span><span>${done} / ${total}</span><button class="ico" id="quit">结束</button></div><div class="bar"><i style="width:${done / total * 100}%"></i></div><div class="card face" id="face" style="margin-top:12px">${K.face(i)}</div><div class="acts" id="acts"><button class="btn pri" style="grid-column:1/-1" id="flip">显示答案（空格）</button></div></div>`;
      if (K.shown) K.shown(i, el, () => q[0] === i); if (K.cls) scrollTo(0, 0);
      $('#face', el).onclick = e => { if (!e.target.closest('button')) flip(); }; $('#flip', el).onclick = flip; $('#quit', el).onclick = () => { WA2.keys = null; onEnd(); };
    };
    const flip = () => {
      if (open) return; open = true; $('#back', el).hidden = false; K.open(q[0], el);
      $('#acts', el).innerHTML = ['忘了', '模糊', '认识'].map((t, g) => `<button class="btn" data-g="${g}">${t}（${g + 1}）</button>`).join('');
      $$('[data-g]', el).forEach(b => b.onclick = () => rate(+b.dataset.g));
    };
    const rate = g => { const i = q.shift(); if (g === 0) { again.add(i); q.splice(Math.min(6, q.length), 0, i); } else done++; K.grade(i, g === 2 && again.has(i) ? 1 : g); show(); };
    WA2.keys = e => { if (e.key === ' ' || e.key === 'Enter') { if (e.target.tagName === 'BUTTON' && e.target.id !== 'flip') return; e.preventDefault(); flip(); } else if (open && '123'.includes(e.key)) rate(+e.key - 1); };
    show();
  }
  /* ---------- 测验 ---------- */
  const shuf = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0;[a[i], a[j]] = [a[j], a[i]]; } return a; };
  const uniq = (right, pool, n = 3) => { const s = new Set([right]), o = []; for (const x of shuf(pool)) { if (o.length >= n) break; if (x && !s.has(x)) { s.add(x); o.push(x); } } return shuf([right, ...o]); };
  const short = z => z.replace(/（[^）]*）/g, '').split(/[；;]/)[0].trim() || z;
  async function makeQuiz(ns, size) {
    const core = ns.flatMap(n => WA2.lessons[n - 1].core), gs = ns.flatMap(n => WA2.lessons[n - 1].g), Q = [], near = i => core.filter(j => j !== i && V(j)[2] === V(i)[2]).concat(core.filter(j => j !== i));
    const a = shuf(core), nM = Math.round(size * .35), nR = Math.round(size * .2), nC = Math.round(size * .2); let p = 0;
    const dist = (i, f) => { const same = near(i).filter(j => V(j)[2] === V(i)[2]).map(f); return same.length >= 6 ? same : near(i).map(f); };
    for (let c = 0; c < nM && p < a.length; c++) { const i = a[p++]; Q.push({ k: '词义', stem: `<span lang="ja">${esc(V(i)[0])}</span>`, right: short(V(i)[4]), opts: uniq(short(V(i)[4]), dist(i, j => short(V(j)[4]))), v: i, why: `${kana(V(i))}　${V(i)[4]}` }); }
    const kan = a.slice(p).filter(i => KAN.test(V(i)[0]) && V(i)[1]);
    for (const i of kan.slice(0, nR)) { const L = V(i)[1].length; const near2 = core.filter(j => j !== i && V(j)[1]).sort((x, y) => Math.abs(V(x)[1].length - L) - Math.abs(V(y)[1].length - L)).slice(0, 12); const tail = V(i)[1].slice(-1), t2 = near2.filter(j => V(j)[1].slice(-1) === tail); Q.push({ k: '读音', stem: `<span lang="ja">${esc(V(i)[0])}</span>`, right: V(i)[1], opts: uniq(V(i)[1], (t2.length > 3 ? t2 : near2).map(j => V(j)[1])), v: i, ja: 1, why: V(i)[4] }); }
    const inv = a.filter(i => !/動詞|形容/.test(V(i)[2]) || V(i)[2] === '形容動詞'); let c = 0;
    for (const i of inv) {
      if (c >= nC) break; const s = await sentence(i); if (!s) continue; const n = s.r[2].filter(t => t[2] === i && typeof t !== 'string'); if (n.length !== 1 || n[0][0] !== V(i)[0]) continue;
      const pool = inv.filter(j => j !== i && V(j)[2] === V(i)[2] && V(j)[3] === V(i)[3]).map(j => V(j)[0]); const pl = pool.length >= 3 ? pool : inv.filter(j => j !== i).map(j => V(j)[0]);
      Q.push({ k: `填空　提示：${short(V(i)[4])}`, stem: `<span lang="ja">${s.r[1] ? esc(s.r[1]) + '：' : ''}${s.r[2].map(t => typeof t === 'string' ? esc(t) : t[2] === i ? '＿＿＿' : esc(t[0])).join('')}</span>`, right: V(i)[0], opts: uniq(V(i)[0], pl), v: i, ja: 1, why: `${kana(V(i))}　${V(i)[4]}` }); c++;
    }
    for (const g of shuf(gs).slice(0, size - Q.length)) { const G = WA2.grammar[g], x = shuf(G.x)[0]; const pool = WA2.grammar.filter(o => o !== G && o.lv === G.lv).map(o => o.m); Q.push({ k: `语法　${G.t}`, stem: x ? `<span lang="ja">${hl(x[2], x[4])}</span>` : `<span lang="ja">${esc(G.ej)}</span>`, right: G.m, opts: uniq(G.m, pool), g, why: x ? x[3] : G.ez }); }
    const used = new Set(Q.map(q => q.v)); for (const i of a) { if (Q.length >= size) break; if (used.has(i)) continue; Q.push({ k: '词义', stem: `<span lang="ja">${esc(V(i)[0])}</span>`, right: short(V(i)[4]), opts: uniq(short(V(i)[4]), dist(i, j => short(V(j)[4]))), v: i, why: `${kana(V(i))}　${V(i)[4]}` }); }
    return shuf(Q);
  }
  function quiz(el, d, ns, size) {
    const best = st.score[d]; el.innerHTML = `<div class="card"><h2 style="margin-top:0">${size} 题小测</h2><p>词义、读音、例句填空和语法混合出题，每次题目不同。答错的词和语法会自动进入复习。</p>${best !== undefined ? `<p class="sub">最好成绩：${best}%</p>` : ''}<button class="btn pri" id="go">开始</button></div>`;
    $('#go', el).onclick = async () => {
      el.innerHTML = '<p class="empty">正在出题……</p>'; const Q = await makeQuiz(ns, size), miss = []; let p = 0, ok = 0;
      const show = () => {
        if (p >= Q.length) {
          WA2.keys = null; const pc = Math.round(ok / Q.length * 100); st.score[d] = Math.max(pc, st.score[d] || 0); mark(d, 'quiz');
          el.innerHTML = `<div class="card"><h2 style="margin-top:0">答对 ${ok} / ${Q.length}（${pc}%）</h2>${miss.length ? '<p>需要再看一遍：</p><ul>' + miss.map(q => `<li>${q.v !== undefined ? ja(V(q.v)[0]) + '　' + esc(q.why) : ja(WA2.grammar[q.g].t) + '　' + esc(q.right)}</li>`).join('') + '</ul>' : '<p>全部正确。</p>'}<div class="row"><button class="btn" id="re">再测一次</button><button class="btn pri" id="fin">完成这一课时</button></div></div>`;
          $('#re', el).onclick = () => quiz(el, d, ns, size); $('#fin', el).onclick = () => finish(d); return;
        }
        const q = Q[p]; let picked = false;
        el.innerHTML = `<div class="q"><div class="row sub"><span class="grow">${esc(q.k)}</span><span>${p + 1} / ${Q.length}</span></div><div class="bar" style="margin-top:6px"><i style="width:${p / Q.length * 100}%"></i></div><div class="card" style="margin-top:14px"><div class="stem">${q.stem}</div><div class="opts">${q.opts.map((o, i) => `<button class="btn" ${q.ja ? 'lang="ja"' : ''} data-o="${i}">${i + 1}. ${esc(o)}</button>`).join('')}</div><div id="fb" style="margin-top:16px"></div></div></div>`;
        const choose = i => { if (picked) return; picked = true; const r = q.opts[i] === q.right; r ? ok++ : miss.push(q); if (!r) q.v !== undefined ? grade(q.v, 0) : gradeG(q.g, 0); $$('[data-o]', el).forEach((b, j) => { b.disabled = true; if (q.opts[j] === q.right) b.classList.add('right'); else if (j === i) b.classList.add('wrong'); }); $('#fb', el).innerHTML = `<div class="row"><span class="grow"><b>${r ? '正确' : '不对'}</b>　${esc(q.why)}</span><button class="btn pri" id="nx">下一题（回车）</button></div>`; $('#nx', el).onclick = nx; $('#nx', el).focus({ preventScroll: true }); };
        const nx = () => { p++; show(); };
        $$('[data-o]', el).forEach(b => b.onclick = () => choose(+b.dataset.o));
        WA2.keys = e => { if (!picked && '1234'.includes(e.key) && +e.key <= q.opts.length) choose(+e.key - 1); };
      };
      show();
    };
  }
  /* ---------- JLPT 式练习 ----------
     st.ex[d]：a 每题选了第几项，g 是否已交卷，lk 重做错题时保留的题，s 最近一次整卷的正确率，w 还没改正的题 */
  const xt = (t, f) => t.map(x => typeof x === 'number' ? f(x) : toks([x])).join('');
  /* 第二套题的编号是课时号后面加“+”，作答和错题都单独记，不影响第一套 */
  const items = p => { const d = parseInt(p), two = p !== d && String(p).endsWith('+'), E = WA2.ex[(isRev(d) ? 'R' + d / 5 : newNo(d)) + (two ? '+' : '')], q = E.q.map(x => ({ k: 'q', o: x[1], r: x[2], x: x[3], e: x })); return [E, isRev(d) && !two ? [...E.b.map((x, i) => ({ k: 'b', n: i + 1, o: x[0], r: x[1], x: x[2], e: x })), ...q] : [...E.f.map(x => ({ k: 'f', o: x[1], r: x[2], x: x[3], e: x })), ...E.s.map(x => ({ k: 's', o: x[1], r: x[2], x: x[6], e: x })), ...q]]; };
  /* 语法选择题增加后，新题插在第 3 题后面。旧的作答往后挪，答过的保留，只剩新题要做 */
  function fixEx() {
    if (st.xv) return; st.xv = 1;
    for (const d in st.ex) {
      if (d.endsWith('+')) continue; const S = st.ex[d], k = isRev(+d) ? 0 : WA2.ex[newNo(+d)].f.length - 3, mv = i => i < 3 ? i : i + k; if (!k || !S.a) continue;
      if (S.g) S.lk = [0, 1, 2, 3, 4, 5, 6]; while (S.a.length < 7) S.a.push(null);
      S.a.splice(3, 0, ...Array(k).fill(null)); S.lk = (S.lk || []).map(mv); if (S.w) S.w = S.w.map(mv); S.g = 0;
    }
    save();
  }
  function papers(el, d) {
    const two = d + '+', S = st.ex[d] || {}, T = st.ex[two] || {}, tag = s => s.s === undefined ? '还没做完' : s.s + '%';
    el.innerHTML = `<div class="row" role="group" aria-label="选择哪一套" style="margin-bottom:12px"><button class="btn" data-p="${d}">第一套 <small>${tag(S)}</small></button><button class="btn" data-p="${two}">第二套 <small>${tag(T)}</small></button></div><div id="px"></div>`;
    const go = p => { $$('[data-p]', el).forEach(b => { b.classList.toggle('on', b.dataset.p === p); b.setAttribute('aria-pressed', b.dataset.p === p); }); exam($('#px', el), p === two ? two : d); };
    $$('[data-p]', el).forEach(b => b.onclick = () => go(b.dataset.p)); go(S.s !== undefined && T.s === undefined ? two : String(d));
  }
  function exam(el, d) {
    const [E, Q] = items(d), snd = typeof d === 'string', rev = !snd && isRev(d), S = st.ex[d] ||= { a: [], g: 0, lk: [] }, N = Q.length;
    const seen = i => S.g || S.lk.includes(i), good = i => S.a[i] === Q[i].r, left = () => Q.filter((q, i) => S.a[i] === undefined || S.a[i] === null).length;
    const gap = i => { const p = Q[i].e[4].split('／'); return n => seen(i) ? `<mark class="fil">${esc(p[n - 1])}</mark>` : '<span class="gap">（　　　）</span>'; };
    const stem = i => { const q = Q[i], e = q.e; return q.k === 'f' ? xt(e[0], gap(i)) : q.k === 'q' ? xt(e[0]) : q.k === 'b' ? '' : esc(e[0]) + [0, 1, 2, 3].map(n => n === 2 ? '<span class="slot">★</span>' : '<span class="slot"></span>').join('') + esc(e[3]); };
    const one = i => {
      const q = Q[i], v = seen(i); return `<div class="xq" id="xq${i}"><div class="xs">${q.k === 'b' ? `<span class="box">${q.n}</span>` : `<b class="xn">${i + 1}</b><span class="jp" lang="ja">${stem(i)}</span>`}</div><div class="opts${q.k === 'q' ? ' col' : ''}" role="group" aria-label="第 ${i + 1} 题">${q.o.map((o, j) => `<button class="btn${v ? j === q.r ? ' right' : j === S.a[i] ? ' wrong' : '' : S.a[i] === j ? ' on' : ''}" lang="ja" data-i="${i}" data-j="${j}" aria-pressed="${S.a[i] === j}"${v ? ' disabled' : ''}>${j + 1}. ${esc(o)}</button>`).join('')}</div>${v ? `<div class="xe"><b class="${good(i) ? 'y' : 'n'}">${good(i) ? '正确' : S.a[i] === undefined || S.a[i] === null ? '没有作答' : '不对'}</b>　正确答案是 ${q.r + 1}。${esc(q.x)}${q.k === 's' ? `<div class="jp" lang="ja">${toks(q.e[5])}</div><div class="sub">排列顺序：${q.e[4].map(n => n + 1).join(' → ')}</div>` : ''}</div>` : ''}</div>`;
    };
    const part = k => Q.map((q, i) => q.k === k ? one(i) : '').join(''), head = (n, t, zh) => `<h2 lang="ja">問題${n}</h2><p class="xh"><span lang="ja">${t}</span><br><span class="sub">${zh}</span></p>`;
    const zh = t => S.g ? `<details class="xz"><summary>全文翻译</summary><p>${esc(t)}</p></details>` : '';
    const text = (ps, f) => `<div class="card xp" lang="ja">${ps.map(p => `<p class="jp">${xt(p, f)}</p>`).join('')}</div>`;
    const draw = () => {
      const ok = Q.filter((q, i) => good(i)).length, names = { f: '语法选择', s: '排序', b: '完形填空', q: '阅读' };
      el.innerHTML = `${S.g ? `<div class="card" id="res"><h2 style="margin-top:0">答对 ${ok} / ${N}（${Math.round(ok / N * 100)}%）</h2><p>${[...new Set(Q.map(q => q.k))].map(k => `${names[k]} ${Q.filter((q, i) => q.k === k && good(i)).length} / ${Q.filter(q => q.k === k).length}`).join('　')}</p><div class="row">${ok < N ? '<button class="btn pri" id="xw">只重做错题</button>' : ''}<button class="btn" id="xa">全部重做</button></div></div>` : `<p class="sub">${rev ? '复习卷：一篇完形填空、一篇阅读' : `语法 ${E.f.length} 题${E.s.length ? `、排序 ${E.s.length} 题` : ''}${E.q.length ? `、阅读 ${E.q.length} 题` : ''}`}，共 ${N} 题。全部做完再交卷，交卷后显示解析和译文，答错的题明天起会出现在“复习”里。</p>`}
      <div class="row"><button class="btn${st.set.xf ? ' on' : ''}" id="xf" aria-pressed="${!!st.set.xf}">显示注音</button><span class="sub">真正的考卷没有注音。点文中的词可以查释义。</span></div><div id="paper" class="${st.set.xf ? 'xfu' : 'xno'}">` + (rev ?
        head(1, '次の文章を読んで、1から4の中に入る最もよいものを、1・2・3・4から一つ選びなさい。', '通读全文，选出每个空格里最合适的表达。') + text([E.c], n => seen(n - 1) ? `<mark class="fil">${esc(Q[n - 1].o[Q[n - 1].r])}</mark>` : `<span class="box">${n}</span>`) + part('b') + zh(E.ct) +
        head(2, '次の文章を読んで、質問に答えなさい。答えは、1・2・3・4から最もよいものを一つ選びなさい。', '读文章，回答问题。') + text(E.p) + part('q') + zh(E.t) :
        head(1, '次の文の（　）に入れるのに最もよいものを、1・2・3・4から一つ選びなさい。', '选出最适合填进括号的一项。') + part('f') + (!E.s.length ? '' : head(2, '次の文の　★　に入る最もよいものを、1・2・3・4から一つ選びなさい。', '把四个选项排成通顺的句子，选出落在 ★ 位置的那一项。') + part('s') +
        head(3, '次の文章を読んで、質問に答えなさい。答えは、1・2・3・4から最もよいものを一つ選びなさい。', '读文章，回答问题。') + text(E.p) + part('q') + zh(E.t))) + `</div>${S.g ? '' : '<div class="xbar"><span class="grow" id="xl"></span><button class="btn pri" id="xs">交卷</button></div>'}<p class="sub" style="margin-top:20px">题目由 Claude 仿照 JLPT 的题型编写，不是历年真题。</p>`;
      const cnt = () => { const n = left(); if ($('#xl')) $('#xl').textContent = n ? `还有 ${n} 题没做` : '全部做完了'; }; cnt();
      $('#xf').onclick = () => { st.set.xf = !st.set.xf; save(); $('#paper').className = st.set.xf ? 'xfu' : 'xno'; $('#xf').classList.toggle('on', st.set.xf); $('#xf').setAttribute('aria-pressed', st.set.xf); };
      $('#paper').onclick = ev => { const b = ev.target.closest('[data-j]'); if (!b || b.disabled) return; const i = +b.dataset.i; S.a[i] = +b.dataset.j; $$(`[data-i="${i}"]`, el).forEach(x => { const y = x === b; x.classList.toggle('on', y); x.setAttribute('aria-pressed', y); }); save(); cnt(); };
      if ($('#xs')) $('#xs').onclick = () => {
        if (left() === N) return toast('先做几题再交卷'); S.g = 1; S.w = Q.map((q, i) => i).filter(i => !good(i)); for (const i of S.w) if (S.a[i] !== null && S.a[i] !== undefined && !S.lk.includes(i)) st.xs[xKey(d, i)] = [0, after(XGAP[0])]; if (!S.lk.length) S.s = Math.round((N - S.w.length) / N * 100); S.lk = []; save(); if (!snd) mark(d, 'ex'); const tg = $(`[data-p="${d}"] small`); if (tg && S.s !== undefined) tg.textContent = S.s + '%'; pop.hidden = true; draw(); scrollTo(0, 0);
      };
      const redo = k => { S.lk = k; S.a = Q.map((q, i) => k.includes(i) ? S.a[i] : null); S.g = 0; save(); draw(); if (k.length) $('#xq' + S.a.indexOf(null)).scrollIntoView({ block: 'center' }); else scrollTo(0, 0); };
      if ($('#xw')) $('#xw').onclick = () => redo(Q.map((q, i) => i).filter(good)); if ($('#xa')) $('#xa').onclick = () => redo([]);
    };
    draw();
  }
  /* 错题一题一题重做，选项重新打乱（排序题保留原来的编号） */
  function redoX(el, keys, onEnd) {
    let p = 0, ok = 0, out = 0; const N = keys.length;
    const show = () => {
      if (p >= N) { WA2.keys = null; el.innerHTML = `<div class="flash card" style="text-align:center"><h2 style="margin-top:0">答对 ${ok} / ${N}</h2><p>${out ? `${out} 题已经连续答对 ${XGAP.length} 次，移出错题复习。` : ''}${ok < N ? '答错的明天再考一次。' : ''}</p><button class="btn pri" id="end">返回</button></div>`; $('#end', el).onclick = onEnd; return; }
      const { d, q, E, Q } = xFind(keys[p]), e = q.e, ord = q.k === 's' ? [0, 1, 2, 3] : shuf([0, 1, 2, 3]), box = `<div class="card xp" lang="ja">`; let picked = false;
      const ans = q.k === 'f' ? e[4].split('／') : [], draw = v => (q.k === 'f' ? `<div class="jp" lang="ja">${xt(e[0], n => v ? `<mark class="fil">${esc(ans[n - 1])}</mark>` : '<span class="gap">（　　　）</span>')}</div>` :
        q.k === 's' ? `<div class="jp" lang="ja">${v ? toks(e[5]) : esc(e[0]) + [0, 1, 2, 3].map(n => `<span class="slot">${n === 2 ? '★' : ''}</span>`).join('') + esc(e[3])}</div>` :
          q.k === 'b' ? `${box}<p class="jp">${xt(E.c, n => { const b = Q[n - 1]; return n === q.n && !v ? '<span class="box">？</span>' : n === q.n ? `<mark class="fil">${esc(b.o[b.r])}</mark>` : esc(b.o[b.r]); })}</p></div>` :
            `${box}${E.p.map(t => `<p class="jp">${xt(t)}</p>`).join('')}</div><div class="jp" lang="ja">${xt(e[0])}</div>`);
      const tip = { f: '选出最适合填进括号的一项', s: '排成通顺的句子，选出 ★ 位置的那一项', b: '选出最适合填进“？”的一项', q: '读文章，回答问题' }[q.k];
      el.innerHTML = `<div class="flash q"><div class="row sub"><span class="grow">${tip}</span><span>${p + 1} / ${N}</span><button class="ico" id="quit">结束</button></div><div class="bar" style="margin:6px 0 14px"><i style="width:${p / N * 100}%"></i></div><div id="paper" class="${st.set.xf ? 'xfu' : 'xno'}"><div id="qs">${draw(false)}</div><div class="opts${q.k === 'q' ? ' col' : ''}" style="margin-top:14px">${ord.map((o, j) => `<button class="btn" lang="ja" data-o="${j}">${j + 1}. ${esc(q.o[o])}</button>`).join('')}</div><div id="fb"></div></div></div>`;
      const choose = j => {
        if (picked) return; picked = true; const r = ord[j] === q.r, n = gradeX(keys[p], r); if (r) { ok++; if (n >= XGAP.length) out++; } $('#qs', el).innerHTML = draw(true);
        $$('[data-o]', el).forEach((b, k) => { b.disabled = true; if (ord[k] === q.r) b.classList.add('right'); else if (k === j) b.classList.add('wrong'); });
        const zh = q.k === 'q' ? E.t : q.k === 'b' ? E.ct : '';
        $('#fb', el).innerHTML = `<div class="xe"><b class="${r ? 'y' : 'n'}">${r ? '正确' : '不对'}</b>　正确答案是 ${ord.indexOf(q.r) + 1}。${esc(q.x)}${q.k === 's' ? `<div class="sub">排列顺序：${e[4].map(n => n + 1).join(' → ')}</div>` : ''}<div class="sub">${r ? n >= XGAP.length ? '已经掌握，移出错题复习。' : `${XGAP[n]} 天后再考一次。` : '明天再考一次。'}　<a href="#/d/${d}/gram">${isRev(d) ? '看这几课的语法' : '看这一课的语法'}</a></div></div>${zh ? `<details class="xz"><summary>全文翻译</summary><p>${esc(zh)}</p></details>` : ''}<div class="row" style="margin-top:14px"><span class="grow"></span><button class="btn pri" id="nx">下一题（回车）</button></div>`;
        $('#nx', el).onclick = () => { p++; show(); scrollTo(0, 0); }; $('#nx', el).focus({ preventScroll: true });
      };
      $$('[data-o]', el).forEach(b => b.onclick = () => choose(+b.dataset.o)); $('#quit', el).onclick = () => { WA2.keys = null; onEnd(); };
      WA2.keys = ev => { if (!picked && '1234'.includes(ev.key)) choose(+ev.key - 1); };
    };
    show();
  }
  /* ---------- 听力 ---------- */
  const RO = {}; 'a あ i い u う e え o お ka か ki き ku く ke け ko こ sa さ si し shi し su す se せ so そ ta た ti ち chi ち tu つ tsu つ te て to と na な ni に nu ぬ ne ね no の ha は hi ひ hu ふ fu ふ he へ ho ほ ma ま mi み mu む me め mo も ya や yu ゆ yo よ ra ら ri り ru る re れ ro ろ wa わ wo を ga が gi ぎ gu ぐ ge げ go ご za ざ zi じ ji じ zu ず ze ぜ zo ぞ da だ di ぢ du づ de で do ど ba ば bi び bu ぶ be べ bo ぼ pa ぱ pi ぴ pu ぷ pe ぺ po ぽ sha しゃ shu しゅ sho しょ cha ちゃ chu ちゅ cho ちょ ja じゃ ju じゅ jo じょ fa ふぁ fi ふぃ fe ふぇ fo ふぉ thi てぃ'.split(' ').forEach((x, i, a) => { if (i % 2 === 0) RO[x] = a[i + 1]; });
  for (const [r, k] of Object.entries({ k: 'き', s: 'し', t: 'ち', c: 'ち', n: 'に', h: 'ひ', m: 'み', r: 'り', g: 'ぎ', z: 'じ', j: 'じ', b: 'び', p: 'ぴ' })) for (const [v, y] of [['a', 'ゃ'], ['u', 'ゅ'], ['o', 'ょ']]) RO[r + 'y' + v] = k + y;
  const roma = s => { let o = ''; for (let i = 0; i < s.length;) { const c = s[i], n = s[i + 1]; if (/[a-z]/.test(c) && c === n && c !== 'n' && !/[aiueo]/.test(c)) { o += 'っ'; i++; continue; } if (c === 't' && s.startsWith('tch', i)) { o += 'っ'; i++; continue; } if (c === 'n' && !/[aiueoy]/.test(n || '')) { o += 'ん'; i += n === 'n' && !/[aiueoy]/.test(s[i + 2] || '') || n === "'" ? 2 : 1; continue; } let l = 3; while (l && !RO[s.slice(i, i + l)]) l--; o += l ? RO[s.slice(i, i + l)] : c; i += l || 1; } return o; };
  const norm = s => roma(s.normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96)).replace(/[\s、。，．,.？！?!「」『』…・]/g, '').replace(/-/g, 'ー'));
  /* st.lq[课时]：每题最近一次听对没有。全部做过一遍才算完成，可以分几次做 */
  const OLD1 = [36, 61, 108, 113, 119, 146, 153];   // 原来只有 1 题听写的课时
  /* 听力加题以前做过的课时：原来的题算做过，只剩新题要做 */
  function fixLs() {
    if (st.lv) return; st.lv = 1; st.lq ||= {};
    for (const d in st.ls) if (!st.lq[d]) { const o = st.lq[d] = {}; for (const k of isRev(+d) ? [0, 1, 2, 3, 4, 5, 6, 7].map(i => 't' + i) : ['m0', 'm1', 'm2', 't0', ...(OLD1.includes(+d) ? [] : ['t1'])]) if (lFind(`${d}:${k}`)) o[k] = st.xs[`${d}:${k}`] ? 0 : 1; }
    save();
  }
  const lLeft = d => lKeys(d).filter(k => (st.lq[d] || {})[k.split(':')[1]] === undefined);
  function lDone(d) { if (lLeft(d).length) return; const v = Object.values(st.lq[d]); st.ls[d] = Math.round(v.filter(Boolean).length / v.length * 100); mark(d, 'ls'); }
  /* 一题一题听：m 三选一，t 听写。答错的进复习；rv 表示正在复习 */
  function listen(el, keys, rv, onEnd) {
    let p = 0, ok = 0, out = 0; const N = keys.length, d0 = +keys[0].split(':')[0], miss = new Set(), stop = () => { WA2.keys = null; stopAu(); if (synth) synth.cancel(); };
    const show = () => {
      stop();
      if (p >= N) {
        const pc = Math.round(ok / N * 100); if (!rv) lDone(d0);
        el.innerHTML = `<div class="flash card" style="text-align:center"><h2 style="margin-top:0">听对 ${ok} / ${N}</h2><p>${out ? `${out} 题已经连续答对 ${XGAP.length} 次，移出复习。` : ''}${ok < N ? '答错的明天会在“复习”里再出现。' : ''}</p><div class="row" style="justify-content:center">${miss.size ? '<button class="btn" id="lm">再听一遍答错的</button>' : ''}<button class="btn pri" id="end">返回</button></div></div>`;
        $('#end', el).onclick = onEnd; if (miss.size) $('#lm', el).onclick = () => { el.innerHTML = `<div class="flash">${[...miss].map(k => { const { it } = lFind(k), m = it[0] === 'm'; return line([0, it[4], m ? it[3] : [...it[1], ...it[2], ...it[3]], 0, it[5]], null, m ? it[1][it[2]] : it[7]); }).join('')}<button class="btn pri" id="end" style="margin-top:14px">返回</button></div>`; $('#end', el).onclick = onEnd; scrollTo(0, 0); }; return;
      }
      const key = keys[p], { d, it } = lFind(key), m = it[0] === 'm', all = m ? it[3] : [...it[1], ...it[2], ...it[3]], text = plain(all), old = st.xs[key], ord = m ? shuf([0, 1, 2]) : []; let done = false;
      const jp = v => `<div class="jp" lang="ja">${m ? toks(all) : toks(it[1]) + (v ? `<mark class="fil">${toks(it[2])}</mark>` : `<span class="gap">${'＿'.repeat(Math.min(6, Math.max(3, it[6].length)))}</span>`) + toks(it[3])}</div>`;
      el.innerHTML = `<div class="flash q"><div class="row sub"><span class="grow">${m ? '听台词，选出它的意思' : '听台词，写出空缺的部分'}</span><span>${p + 1} / ${N}</span><button class="ico" id="quit">结束</button></div><div class="bar" style="margin:6px 0 14px"><i style="width:${p / N * 100}%"></i></div>
      <div class="card lsn"><div class="sub" lang="ja">${esc(it[4])}</div><div class="row lpl"><button class="btn pri" id="pl" data-au="${it[5].join(',')}">播放</button><button class="btn" id="ps" data-au="${it[5].join(',')}" data-rate="0.7">慢速</button></div><div id="qs">${m ? '' : jp(false)}</div></div>
      ${m ? `<div class="opts col" style="margin-top:14px">${ord.map((o, j) => `<button class="btn" data-o="${j}">${j + 1}. ${esc(it[1][o])}</button>`).join('')}</div>` : `<form class="row" id="lf" style="margin-top:14px"><input class="field grow" id="li" lang="ja" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="写出空缺的部分" placeholder="汉字、假名或罗马字都可以"><button class="btn pri">核对</button></form><p class="sub">听不出来就直接点“核对”看答案。</p>`}<div id="fb"></div></div>`;
      const play = b => WA2.voice ? playAu(b) : say(text), pl = $('#pl', el), ps = $('#ps', el); pl.onclick = () => play(pl); ps.onclick = () => play(ps);
      const settle = (r, mine) => {
        done = true; const n = rv ? gradeX(key, r) : r ? 0 : gradeX(key, false); /* 平时答对不影响复习的间隔 */ if (!rv) { (st.lq[d] ||= {})[key.split(':')[1]] = r ? 1 : 0; save(); } if (r) { ok++; if (rv && n >= XGAP.length) out++; miss.delete(key); } else miss.add(key);
        $('#qs', el).innerHTML = jp(true); $('#qs', el).classList.add('fu');
        $('#fb', el).innerHTML = `<div class="xe"><b class="${r ? 'y' : 'n'}">${r ? '正确' : mine === '' ? '答案' : '不对'}</b>　${m ? esc(it[1][it[2]]) : `<span lang="ja">${esc(plain(it[2]))}${KAN.test(plain(it[2])) ? `（${esc(it[6])}）` : ''}</span>　${esc(it[7])}`}${mine && !r ? `<div class="sub">你写的是 <span lang="ja">${esc(mine)}</span></div>` : ''}<div class="sub">${r ? !rv ? '' : n >= XGAP.length ? '已经掌握，移出复习。' : `${XGAP[n]} 天后再听一次。` : '明天会在“复习”里再听一次。'}</div></div><div class="row" style="margin-top:14px">${mine && !r ? '<button class="btn" id="okk">我写的也对</button>' : ''}<span class="grow"></span><button class="btn pri" id="nx">${p + 1 < N ? '下一题' : '看结果'}（回车）</button></div>`;
        $('#nx', el).onclick = () => { p++; show(); scrollTo(0, 0); if (p < N) play($('#pl', el)); }; $('#nx', el).focus({ preventScroll: true });
        if ($('#okk', el)) $('#okk', el).onclick = () => { if (old) st.xs[key] = old; else delete st.xs[key]; save(); settle(true, ''); };
      };
      if (m) $$('[data-o]', el).forEach(b => b.onclick = () => { if (done) return; const j = +b.dataset.o; $$('[data-o]', el).forEach((x, i) => { x.disabled = true; if (ord[i] === it[2]) x.classList.add('right'); else if (i === j) x.classList.add('wrong'); }); settle(ord[j] === it[2]); });
      else $('#lf', el).onsubmit = e => { e.preventDefault(); if (done) return; const v = $('#li', el).value.trim(), x = norm(v); $('#li', el).disabled = true; $('#lf button', el).disabled = true; settle(!!x && [plain(it[2]), it[6]].some(a => norm(a) === x), v); };
      $('#quit', el).onclick = () => { stop(); onEnd(); };
      WA2.keys = e => { if (e.target.matches && e.target.matches('input')) return; if (m && !done && '123'.includes(e.key)) $$('[data-o]', el)[+e.key - 1].click(); else if (e.key === 'r') play(pl); };
    };
    show(); $('#pl', el).click();
  }
  function listenHome(el, d) {
    const K = lKeys(d), M = K.filter(k => k.includes(':m')), Z = K.filter(k => k.includes(':t')), m = M.length, best = st.ls[d], left = lLeft(d), run = left.length ? left : K;
    el.innerHTML = `<div class="card"><h2 style="margin-top:0">${K.length} 题听力</h2><p>${m ? `前 ${m} 题听台词选意思，后 ${K.length - m} 题听写空缺的词。` : `这 ${K.length} 句出自前 4 课时的选意思题，这次听写空缺的词。`}用的是游戏原声，可以反复听，也可以放慢。答错的明天起会出现在“复习”里。可以分几次做，已经做过的会记住。</p><p class="sub">${left.length ? left.length < K.length ? `做了 ${K.length - left.length} 题，还剩 ${left.length} 题` : '还没开始做' : `全部做过，最近一次的正确率：${best}%`}</p><div class="row"><button class="btn pri" id="go">${!left.length ? '全部重做' : left.length < K.length ? '接着做' : '开始'}</button>${m ? `<button class="btn" data-lg="m">只做选意思（${m} 题）</button><button class="btn" data-lg="t">只做听写（${Z.length} 题）</button>` : ''}</div></div><p class="sub">选项和译文由 Claude 编写。</p>`;
    const f = $('#foot'), begin = k => { f.hidden = true; listen(el, k, false, () => { f.hidden = false; listenHome(el, d); }); }; $('#go', el).onclick = () => begin(run); $$('[data-lg]', el).forEach(b => b.onclick = () => begin(b.dataset.lg === 'm' ? M : Z));
  }
  /* ---------- 语法 ---------- */
  const hl = (t, m) => { const i = m ? t.indexOf(m) : -1; return i < 0 ? esc(t) : esc(t.slice(0, i)) + `<mark>${esc(m)}</mark>` + esc(t.slice(i + m.length)); };
  const gram = (G, n) => `<article class="card gr"><div class="row"><h3 class="grow" lang="ja">${esc(G.t)}</h3><span class="lv ${G.lv}">${G.lv}</span><button class="ico${st.gs[G.t] ? ' on' : ''}" data-gadd="${byTitle(G.t)}" title="加入或移出语法复习" aria-label="加入或移出语法复习">★</button></div><div class="m hid">${esc(G.m)}</div><dl class="hid"><dt>接续</dt><dd lang="ja">${esc(G.c)}</dd><dt>用法</dt><dd>${esc(G.u)}</dd>${G.d ? `<dt>辨析</dt><dd>${esc(G.d)}</dd>` : ''}${G.w ? `<dt>易错</dt><dd class="warn">${esc(G.w)}</dd>` : ''}</dl><ul class="exs">${G.x.map(x => `<li><div class="j" lang="ja">${x[1] ? `<small class="sub">${esc(x[1])}：</small>` : ''}${hl(x[2], x[4])}${spk(x[2], x[5])}</div><div class="z hid">${esc(x[3])}　<small>${x[0] === n ? '本课台词' : `第 ${dayOf(x[0])} 课时的台词`}</small></div></li>`).join('')}${[[G.ej, G.ez], G.e2].map(e => `<li class="own"><div class="j" lang="ja">${esc(e[0])}${spk(e[0])}</div><div class="z hid">${esc(e[1])}　<small>自编例句</small></div></li>`).join('')}</ul>${G.x.length ? '' : '<p class="sub hid">游戏里没有找到合适的台词，这个语法点按 JLPT 的常见范围补充。</p>'}</article>`;
  const gList = (el, r) => { el.innerHTML = r.map(g => `<details class="lvbox"><summary><b lang="ja">${esc(g.t)}</b>　${esc(g.m)}　<span class="lv ${g.lv}">${g.lv}</span> <small class="sub">第 ${dayOf(g.l)} 课时</small></summary></details>`).join(''); $$('details', el).forEach((x, i) => x.ontoggle = () => { if (x.open && !$('.gr', x)) x.insertAdjacentHTML('beforeend', gram(r[i], 0)); }); };
  /* ---------- 进度 ---------- */
  function mark(d, s) { (st.step[d] ||= {})[s] = 1; if (s === 'gram') learnG(d); save(); const t = $(`.tabs a[data-t="${s}"]`); if (t) t.classList.add('ok'); }
  function finish(d) { st.done[d] = now(); learnG(d); save(); toast(`第 ${d} 课时完成`); location.hash = d < DAYS ? `#/d/${d + 1}` : '#/'; }
  /* ---------- 页面 ---------- */
  const P = {};
  P[''] = () => {
    const n = Object.keys(st.done).length; let cur = 1; while (cur < DAYS && st.done[cur]) cur++; const dl = dueAll();
    const cell = d => `<a class="day${st.done[d] ? ' done' : ''}${d === cur && !st.done[d] ? ' now' : ''}${isRev(d) ? ' rev' : ''}" href="#/d/${d}"><span class="no">${d}</span><span class="grow"><b lang="${isRev(d) ? 'zh' : 'ja'}">${esc(dayTitle(d))}</b><small>${isRev(d) ? '复习课' : `${WA2.lessons[newNo(d) - 1].core.length} 词 · ${WA2.lessons[newNo(d) - 1].g.length} 个语法点`}${st.score[d] !== undefined ? ` · 小测 ${st.score[d]}%` : ''}${st.ls[d] !== undefined ? ` · 听力 ${st.ls[d]}%` : ''}${(st.ex[d] || {}).s !== undefined ? ` · 练习 ${st.ex[d].s}%` : ''}</small></span></a>`;
    app.innerHTML = `<h1>${n === 0 ? '从第 1 课时开始' : n >= DAYS ? `${DAYS} 课时全部完成` : `已完成 ${n} / ${DAYS} 课时`}</h1><p class="sub">每篇课文分上、下两课时，每课时约 40 个词；每 4 课时新课安排 1 次复习。课文顺序就是剧情顺序；人物线之间互不相连，分段标出。</p>
    <div class="card today"><div><div class="sub">下一课时 · 第 ${cur} 课时</div><div style="font-size:20px;font-weight:600" lang="${isRev(cur) ? 'zh' : 'ja'}">${esc(dayTitle(cur))}</div><div class="bar" style="margin-top:10px"><i style="width:${n / DAYS * 100}%"></i></div></div><div class="row"><a class="btn pri" href="#/d/${cur}">开始学习</a>${dl ? `<a class="btn" href="#/cards">先复习 ${dl} 项</a>` : ''}</div></div>` +
      PARTS.map(([t, a, b]) => { const end = b % 4 === 0 ? dayOf(b) + 1 : dayOf(b); let h = ''; for (let d = dayOf(a); d <= end; d++) h += cell(d); return `<h2>${t}</h2><div class="days">${h}</div>`; }).join('');
  };
  P.d = async (d, tab) => {
    d = +d; if (!(d >= 1 && d <= DAYS)) return P[''](); const rev = isRev(d), ns = rev ? covers(d) : [newNo(d)], M = WA2.lessons[ns[0] - 1];
    const T = rev ? [['intro', '回顾'], ['words', '单词'], ['story', '短文回想'], ['gram', '语法自测'], ['read', '看中文想日文'], ['ls', '听力'], ['ex', '练习'], ['quiz', '综合测验']] : [['intro', '导读'], ['story', '短文'], ['words', '单词'], ['gram', '语法'], ['read', '精读'], ['full', '全文'], ['ls', '听力'], ['ex', '练习'], ['quiz', '小测']]; if (!WA2.ls[d]) T.splice(T.findIndex(x => x[0] === 'ls'), 1);
    if (!T.some(x => x[0] === tab)) tab = 'intro'; const s = st.step[d] || {};
    app.innerHTML = `<div class="row sub"><a href="#/">全部课程</a><span class="grow"></span>${d > 1 ? `<a href="#/d/${d - 1}">上一课时</a>` : ''}${d < DAYS ? `<a href="#/d/${d + 1}">下一课时</a>` : ''}</div><h1 style="margin-top:8px"><span class="sub" style="font-size:16px;font-weight:400">第 ${d} 课时　</span><span lang="${rev ? 'zh' : 'ja'}">${esc(dayTitle(d))}</span></h1><div class="tabs">${T.map(x => `<a href="#/d/${d}/${x[0]}" data-t="${x[0]}" class="${x[0] === tab ? 'on' : ''}${s[x[0]] ? ' ok' : ''}">${x[1]}</a>`).join('')}</div><section id="sec"></section><div class="row" style="margin-top:26px" id="foot"></div>`;
    const tb = $('.tabs'), on = $('.on', tb); tb.scrollLeft = on.offsetLeft - tb.offsetLeft - (tb.clientWidth - on.offsetWidth) / 2;
    const sec = $('#sec'), foot = $('#foot'), ix = T.findIndex(x => x[0] === tab), nx = T[ix + 1];
    foot.innerHTML = nx ? `<a class="btn pri" href="#/d/${d}/${nx[0]}" id="next">学完了，去“${nx[1]}”</a>` : `<button class="btn${st.done[d] ? '' : ' pri'}" id="next">${st.done[d] ? '已完成，去下一课时' : '标记这一课时完成'}</button>`;
    $('#next').onclick = () => { if (tab === 'ls' ? st.ls[d] !== undefined : tab !== 'ex' || (st.ex[d] || {}).g) mark(d, tab); if (!nx) finish(d); };
    const core = ns.flatMap(n => WA2.lessons[n - 1].core), coreSet = new Set(ns.flatMap(n => [n, n % 2 ? n + 1 : n - 1]).flatMap(n => WA2.lessons[n - 1].core));
    if (tab === 'intro') {
      sec.innerHTML = ns.filter(n => !rev || n % 2).map(n => { const L = WA2.lessons[n - 1]; return `<div class="card">${rev ? `<h3 style="margin-top:0" lang="ja">${esc(L.t.slice(0, -3))}　<small><a href="#/d/${dayOf(n)}" lang="zh">上</a>　<a href="#/d/${dayOf(n + 1)}" lang="zh">下</a></small></h3>` : ''}<p style="margin:0">${esc(L.s)}</p>${rev ? '' : `<p class="sub" style="margin:8px 0 0">这是整篇的梗概，这一课时学${n % 2 ? '前' : '后'}半篇，<a href="#/d/${dayOf(n % 2 ? n + 1 : n - 1)}">${n % 2 ? '后' : '前'}半篇在第 ${dayOf(n % 2 ? n + 1 : n - 1)} 课时</a>。</p>`}</div>`; }).join('') +
        (rev ? `<h2>这次复习</h2><p>${core.length} 个核心词、${ns.reduce((a, n) => a + WA2.lessons[n - 1].g.length, 0)} 个语法点、4 篇短文、4 段精读，再做一组完形填空和阅读，最后是 30 题综合测验。先过忘过的词，时间不够时可以跳过已经认识的。</p>` :
          `<h2>这一课学什么</h2><p>核心词：<span lang="ja">${core.slice(0, 14).map(i => esc(V(i)[0])).join('、')}</span> 等 ${core.length} 个</p><p>语法：<span lang="ja">${M.g.map(g => esc(WA2.grammar[g].t)).join('　|　')}</span></p><p class="sub">课文共 ${M.cnt[1]} 行，本课首次出现的词 ${M.cnt[2]} 个。建议顺序：短文 → 单词 → 语法 → 精读 → 听力 → 练习 → 小测，全文按时间选读。练习是 JLPT 题型的语法和阅读，小测考本课的单词和句意。</p>`);
    } else if (tab === 'story') {
      const N = [['zh', '日语＋释义'], ['ja', '只看日语'], ['rec', '看中文想日语']], tip = { zh: '先读这一档：故事用中文写，本课的词换成了日语，后面括号里是文中的意思。', ja: '释义收起来了。先靠上下文猜，猜不出再点词看；点过的词会画上虚线。', rec: '黄色的地方原来是日语词。先在心里说出来，再点一下核对。' };
      let m = rev ? 'rec' : st.set.sm || 'zh'; const seen = new Set();
      const word = t => `<span class="sw" tabindex="0" role="button" data-i="${t[0]}"><span class="sj" lang="ja">${ruby(V(t[0])[0], V(t[0])[1], /N[345]/.test(V(t[0])[3]))}</span><span class="sz">${esc(t[1])}</span></span>`;
      sec.innerHTML = `<div class="row" style="margin-bottom:8px">${N.map(x => `<button class="btn" data-m="${x[0]}">${x[1]}</button>`).join('')}</div><p class="sub" id="tip"></p>${tools()}<div id="sto">${ns.map(n => { const S = WA2.story[n - 1]; return `<article class="card story"><h3 style="margin-top:0">${esc(S[0])}</h3>${S[1].map(p => `<p>${p.map(t => typeof t === 'string' ? esc(t) : word(t)).join('')}</p>`).join('')}</article>`; }).join('')}</div><div class="card row"><span class="grow" id="sn"></span><button class="btn" id="sa">把这些词加入复习本</button></div><p class="sub">短文由 Claude 按剧情改写，细节与原作有出入，不是游戏原文。动词和形容词一律写原形（字典形），实际怎么变形请看“精读”。</p>`; wire();
      const set = x => { m = x; $('#sto').className = 'm-' + x; $('#tip').textContent = tip[x]; $$('[data-m]', sec).forEach(b => b.classList.toggle('on', b.dataset.m === x)); $$('.sw.open', sec).forEach(e => e.classList.remove('open')); pop.hidden = true; };
      const cnt = () => { $('#sn').textContent = seen.size ? `点开看过 ${seen.size} 个词` : '没把握的词点一下，会记在这里'; $('#sa').disabled = !seen.size; }; cnt();
      $$('[data-m]', sec).forEach(b => b.onclick = () => { set(b.dataset.m); if (!rev) { st.set.sm = m; save(); } });
      const hit = e => { const i = +e.dataset.i; if (m === 'rec') return e.classList.toggle('open'); $$(`.sw[data-i="${i}"]`, sec).forEach(x => x.classList.add('seen')); seen.add(i); cnt(); showPop(i, e, $('.sz', e).textContent); };
      $('#sto').onclick = ev => { const e = ev.target.closest('.sw'); if (e) { ev.stopPropagation(); hit(e); } };
      $('#sto').onkeydown = ev => { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('.sw')) { ev.preventDefault(); hit(ev.target); } };
      $('#sa').onclick = () => { let k = 0; seen.forEach(i => { if (!st.srs[vk(i)]) { st.srs[vk(i)] = [0, now()]; k++; } }); save(); toast(k ? `已把 ${k} 个词加入复习本` : '这些词已经在复习本里了'); };
      set(m);
    } else if (tab === 'words') {
      const weak = core.filter(i => st.srs[vk(i)] && st.srs[vk(i)][0] <= 1), fresh = core.filter(i => !st.srs[vk(i)]);
      const home = () => {
        foot.hidden = false; WA2.keys = null; sec.innerHTML = `<div class="row" style="margin-bottom:14px"><button class="btn pri" id="fc">用卡片学 ${core.length} 个核心词</button>${rev && weak.length ? `<button class="btn" id="wk">只看不熟的 ${weak.length} 个</button>` : ''}${!rev && fresh.length && fresh.length < core.length ? `<button class="btn" id="fr">只学没学过的 ${fresh.length} 个</button>` : ''}<span class="sub">点“例”看原句，点★加入复习本</span></div><div id="wl"></div>${rev ? '' : '<h2>本课首次出现的其他词</h2><p class="sub">选学，不计入进度。按 JLPT 级别分开，点开查看。</p><div id="more"></div>'}`;
        wordList($('#wl'), core, 200); const run = ids => { foot.hidden = true; cards(sec, ids, dayTitle(d), () => { mark(d, 'words'); home(); }); };
        $('#fc').onclick = () => run(core); if ($('#wk')) $('#wk').onclick = () => run(weak); if ($('#fr')) $('#fr').onclick = () => run(fresh);
        if (!rev) load(ns[0]).then(D => { const el = $('#more'); if (!el) return; ['N1', 'N2', 'N3', '', 'N4', 'N5'].forEach(l => { const ids = D.new.filter(i => V(i)[3] === l && !V(i)[11]); if (!ids.length) return; const x = document.createElement('details'); x.className = 'lvbox'; x.innerHTML = `<summary>${lvTag(l)}　${ids.length} 个词</summary><button class="btn" style="margin-bottom:8px">用卡片学这一组</button><div></div>`; x.ontoggle = () => { if (x.open && !x.lastChild.firstChild) wordList(x.lastChild, ids); }; $('button', x).onclick = () => { scrollTo(0, 0); run(ids); }; el.append(x); }); }).catch(fail);
      }; home();
    } else if (tab === 'gram') {
      const gs = ns.flatMap(n => WA2.lessons[n - 1].g.map(g => [g, n]));
      sec.innerHTML = (rev ? '<p class="sub">先看例句想意思和用法，再点卡片显示答案。</p>' : '') + gs.map(([g, n]) => gram(WA2.grammar[g], n)).join('');
      if (rev) $$('.gr', sec).forEach(c => { c.classList.add('cover'); c.onclick = e => { if (!e.target.closest('button')) c.classList.toggle('cover'); }; });
    } else if (tab === 'read') {
      sec.innerHTML = '<p class="empty">正在载入……</p>'; let h = '';
      try { for (const n of ns) { const L = WA2.lessons[n - 1], R = []; for (const [q, id, z] of L.rd) R.push([rowOf(await load(q), id), z]); h += `<div class="card">${rev ? `<h3 style="margin-top:0" lang="ja">${esc(L.t)}</h3>` : ''}${R.map(([r, z]) => line(r, coreSet, z)).join('')}${L.note ? `<div class="note">${esc(L.note)}</div>` : ''}</div>`; } } catch (e) { return fail(); }
      if (location.hash !== `#/d/${d}/read`) return;
      sec.innerHTML = tools(rev ? 'jp' : 'zh') + lian() + `<div id="txt"${rev ? ' class="jpoff"' : ''}>${h}</div>`; wire(); wireLian();
    } else if (tab === 'full') {
      sec.innerHTML = '<p class="empty">正在载入……</p>'; let D; try { D = await load(ns[0]); } catch (e) { return fail(); } if (location.hash !== `#/d/${d}/full`) return;
      sec.innerHTML = tools() + (WA2.clip ? '' : lian()) + '<p class="sub">点任何一个词查释义；带下划线的是这一篇（上、下两课时）的核心词。全文没有逐句翻译。亲密场面已略去，用“略”标出。</p><div class="card" id="txt"></div><button class="btn" id="mr"></button>'; wire(); wireLian(); let n = 0; const S = 120;
      const more = () => { $('#txt').insertAdjacentHTML('beforeend', D.rows.slice(n, n + S).map(r => (r[3] === 1 ? '<div class="brk">＊　＊　＊</div>' : r[3] === 2 ? '<div class="brk">（略）</div>' : '') + line(r, coreSet)).join('')); n += S; $('#mr').hidden = n >= D.rows.length; $('#mr').textContent = `继续（${Math.min(n, D.rows.length)} / ${D.rows.length} 行）`; }; $('#mr').onclick = more; more();
    } else if (tab === 'ls') listenHome(sec, d);
    else if (tab === 'ex') papers(sec, d);
    else quiz(sec, d, ns, rev ? 30 : 15);
  };
  const fail = () => { const s = $('#sec') || app; s.innerHTML = `<p class="empty">课文数据没有载入。${WA2.getLesson ? '请检查网络后刷新。' : '请确认 data 文件夹和 index.html 在一起。'}</p>`; };
  const tools = z => `<div class="row" style="margin-bottom:12px"><span class="sub">注音</span>${[['on', '全部'], ['hard', '只标 N2 以上'], ['off', '隐藏']].map(x => `<button class="btn${st.set.fu === x[0] ? ' on' : ''}" data-fu="${x[0]}">${x[1]}</button>`).join('')}${z === 'zh' ? '<button class="btn" data-z="zhoff">遮住译文</button>' : z === 'jp' ? '<button class="btn on" data-z="jpoff">遮住日文</button><span class="sub">点一行看答案</span>' : ''}</div>`;
  const wire = () => { $$('[data-fu]', app).forEach(b => b.onclick = () => { st.set.fu = b.dataset.fu; save(); applySet(); $$('[data-fu]', app).forEach(x => x.classList.toggle('on', x === b)); }); $$('[data-z]', app).forEach(b => b.onclick = () => { b.classList.toggle('on', $('#txt').classList.toggle(b.dataset.z)); }); };
  P.cards = () => {
    const l = dueList(), g = gDue(), x = xDue(), h = lDue(), gk = gKeys(), xk = Object.keys(st.xs).filter(xFind), hk = Object.keys(st.xs).filter(lFind), box = o => { const b = [0, 0, 0]; o.forEach(c => b[c[0] < 2 ? 0 : c[0] < 5 ? 1 : 2]++); return `刚开始 ${b[0]}，正在巩固 ${b[1]}，基本记住 ${b[2]}`; };
    const R = [['x', '错题', '题', x, 15, xk.length ? `还有 ${xk.length} 题没掌握` : '练习里答错的题会出现在这里'], ['h', '听力', '题', h, 15, hk.length ? `还有 ${hk.length} 题没掌握` : '听力里答错的台词会出现在这里'], ['g', '语法', '个', g, 20, gk.length ? `共 ${gk.length} 个：${box(gk.map(k => st.gs[k]))}` : '学完一课的语法后会出现在这里'], ['w', '单词', '个', l, 60, Object.keys(st.srs).length ? `共 ${Object.keys(st.srs).length} 个：${box(Object.values(st.srs))}` : '学过的单词会出现在这里']], first = R.find(r => r[3].length);
    app.innerHTML = `<h1>复习</h1><p class="sub">${first ? '每天先把到期的复习做完，再学新课。' : '今天的复习都做完了。'}</p><div class="card">${R.map(([k, t, u, a, m, s]) => `<div class="set"><span class="grow"><b style="font-size:18px">${t}　${a.length ? `${a.length} ${u}到期` : '没有到期的'}</b><br><small class="sub">${s}</small></span>${a.length ? `<button class="btn${first[0] === k ? ' pri' : ''}" data-go="${k}">开始${a.length > m ? `（先做 ${m} ${u}）` : ''}</button>` : ''}</div>`).join('')}</div><p class="sub">单词和语法隔 1、2、4、8、16、35 天复习，忘了就从头开始。错题和听力隔 1、3、7、16 天重做，都答对就移出。</p><div id="xz"></div><div id="gz"></div><div id="cz"></div>`;
    const run = { x: () => redoX(app, x.slice(0, 15), P.cards), h: () => listen(app, h.slice(0, 15), true, P.cards), g: () => cards(app, g.slice(0, 20), '语法复习', P.cards, CG), w: () => cards(app, l.slice(0, 60), '单词复习', P.cards) }; $$('[data-go]').forEach(b => b.onclick = () => { run[b.dataset.go](); scrollTo(0, 0); });
    if (xk.length) { const c = {}; xk.forEach(k => { const d = parseInt(k); c[d] = (c[d] || 0) + 1; }); $('#xz').innerHTML = `<h2>没掌握的错题</h2><p>${Object.entries(c).map(([d, n]) => `<a href="#/d/${d}/ex">第 ${d} 课时</a> ${n} 题`).join('　')}</p>`; }
    if (gk.length) { $('#gz').innerHTML = `<h2>复习本里的语法</h2><details class="lvbox"><summary>${gk.length} 个语法点</summary><div></div></details>`; const z = $('#gz details'); z.ontoggle = e => { if (e.target === z && z.open && !z.lastChild.firstChild) gList(z.lastChild, gk.map(k => WA2.grammar[byTitle(k)])); }; }
    const ids = Object.keys(st.srs).map(byKey).filter(i => i !== undefined); if (ids.length) { $('#cz').innerHTML = '<h2>复习本里的单词</h2><div></div>'; wordList($('#cz').lastChild, ids.reverse(), 60); }
  };
  const F = { lv: '', q: '', core: false, sort: 'l' };
  P.vocab = () => {
    const cnt = {}; WA2.vocab.forEach(v => cnt[v[3]] = (cnt[v[3]] || 0) + 1);
    app.innerHTML = `<h1>词汇总表</h1><p class="sub">全作 ${WA2.vocab.length.toLocaleString()} 个词，默认按剧情里第一次出现的顺序排。级别参考民间整理的 JLPT 词表，官方不公布词表。</p><div class="row" style="margin-bottom:10px"><input class="field grow" id="q" type="search" placeholder="搜日文、假名或中文" value="${esc(F.q)}" aria-label="搜索词汇"><select class="field" id="so" aria-label="排序"><option value="l">按剧情顺序</option><option value="n">按出现次数</option></select></div><div class="row" id="lv" style="margin-bottom:14px">${[['*', '全部', WA2.vocab.length], ...['N1', 'N2', 'N3', 'N4', 'N5'].map(l => [l, l, cnt[l]]), ['', '级外', cnt['']]].map(x => `<button class="btn" data-l="${x[0]}">${x[1]} <small>${x[2]}</small></button>`).join('')}<button class="btn" id="co">只看核心词</button></div><div id="vl"></div>`;
    if (!F.on) { F.on = 1; F.lv = '*'; } $('#so').value = F.sort;
    const draw = () => { $$('[data-l]').forEach(b => b.classList.toggle('on', b.dataset.l === F.lv)); $('#co').classList.toggle('on', F.core); const q = F.q.trim().toLowerCase(); let r = []; WA2.vocab.forEach((v, i) => { if ((F.lv === '*' || v[3] === F.lv) && (!F.core || v[11]) && (!q || v[0].includes(q) || v[1].includes(q) || v[4].includes(q) || v[5].toLowerCase().includes(q))) r.push(i); }); if (F.sort === 'n') r.sort((a, b) => V(b)[7] - V(a)[7]); if (q) r.sort((a, b) => (V(b)[0] === q || V(b)[1] === q) - (V(a)[0] === q || V(a)[1] === q)); $('#vl').innerHTML = `<p class="sub">${r.length} 个词</p><div></div>`; wordList($('#vl').lastChild, r); };
    let t; $('#q').oninput = e => { F.q = e.target.value; clearTimeout(t); t = setTimeout(draw, 180); }; $('#so').onchange = e => { F.sort = e.target.value; draw(); }; $('#co').onclick = () => { F.core = !F.core; draw(); }; $$('[data-l]').forEach(b => b.onclick = () => { F.lv = b.dataset.l; draw(); }); draw();
  };
  P.ex = () => {
    const D = Array.from({ length: DAYS }, (_, i) => i + 1), D2 = D.flatMap(d => [d, d + '+']), done = D2.filter(d => (st.ex[d] || {}).s !== undefined), bad = D.filter(d => [d, d + '+'].some(p => (st.ex[p] || {}).s !== undefined && (st.ex[p].w || []).length)), all = D2.reduce((a, d) => a + items(d)[1].length, 0);
    const cell = d => { const one = p => { const S = st.ex[p] || {}, w = (S.w || []).length; return S.s === undefined ? (S.a || []).some(x => x !== null && x !== undefined) ? '做了一部分' : '还没做' : `${S.s}%${w ? ` · ${w} 题待改正` : S.s < 100 ? ' · 错题已改正' : ''}`; }, S = [d, d + '+'].every(p => (st.ex[p] || {}).s !== undefined) ? { s: 1 } : {}; return `<a class="day${S.s !== undefined ? ' done' : ''}${isRev(d) ? ' rev' : ''}" href="#/d/${d}/ex"><span class="no">${d}</span><span class="grow"><b lang="${isRev(d) ? 'zh' : 'ja'}">${esc(dayTitle(d))}</b><small>① ${one(d)}<br>② ${one(d + '+')}</small></span></a>`; };
    app.innerHTML = `<h1>练习</h1><p class="sub">每课时两套 JLPT 题型的语法和阅读，共 ${D2.length} 套 ${all} 题。新课第一套 7 到 10 题，第二套 5 题，都围绕本课的语法点；复习课第一套是完形填空加阅读，第二套是 3 题语法选择。答错的题会自动进入“复习”。难度跟着课程走，从 N4、N3 逐步到 N1。</p><div class="card row"><div class="grow"><b style="font-size:20px">做完 ${done.length} / ${D2.length} 套</b><div class="sub">${done.length ? `平均正确率 ${Math.round(done.reduce((a, d) => a + st.ex[d].s, 0) / done.length)}%` : '做完第一套后，这里会显示正确率'}</div></div></div>${bad.length ? `<h2>有错题待改正</h2><div class="days">${bad.map(cell).join('')}</div>` : ''}` +
      PARTS.map(([t, a, b]) => { const end = b % 4 === 0 ? dayOf(b) + 1 : dayOf(b); let h = ''; for (let d = dayOf(a); d <= end; d++) h += cell(d); return `<h2>${t}</h2><div class="days">${h}</div>`; }).join('');
  };
  const H = { lv: '*', q: '' };
  P.grammar = () => {
    app.innerHTML = `<h1>语法总表</h1><p class="sub">${WA2.grammar.length} 个语法点。例句标明出自第几课时；译文由 Claude 翻译。</p><div class="row" style="margin-bottom:14px"><input class="field grow" id="q" type="search" placeholder="搜语法形式或中文意思" value="${esc(H.q)}" aria-label="搜索语法">${['*', '口语', 'N4', 'N3', 'N2', 'N1', '文学'].map(l => `<button class="btn" data-l="${l}">${l === '*' ? '全部' : l} <small>${l === '*' ? WA2.grammar.length : WA2.grammar.filter(g => g.lv === l).length}</small></button>`).join('')}</div><div id="gl"></div>`;
    const draw = () => { $$('[data-l]').forEach(b => b.classList.toggle('on', b.dataset.l === H.lv)); const q = H.q.trim(), r = WA2.grammar.filter(g => (H.lv === '*' || g.lv === H.lv) && (!q || (g.t + g.m + g.u + g.d).includes(q))); if (r.length) gList($('#gl'), r); else $('#gl').innerHTML = '<p class="empty">没有符合条件的语法</p>'; };
    $('#q').oninput = e => { H.q = e.target.value; draw(); }; $$('[data-l]').forEach(b => b.onclick = () => { H.lv = b.dataset.l; draw(); }); draw();
  };
  P.basics = () => { const g = {}; WA2.basics.forEach(b => (g[b[0]] ||= []).push(b)); app.innerHTML = `<h1>基础速查</h1><p class="sub">N5–N4 的变形和基本句型，忘了时回来查。课程正文从 N3 以上讲起。</p>` + Object.entries(g).map(([k, r]) => `<h2>${esc(k)}</h2><div class="scroll"><table><tr><th>形式</th><th>变化或意思</th><th>例</th><th>说明</th></tr>${r.map(b => `<tr><td lang="ja"><b>${esc(b[1])}</b></td><td lang="ja">${esc(b[2])}</td><td lang="ja">${esc(b[3])}</td><td>${esc(b[4])}</td></tr>`).join('')}</table></div>`).join(''); };
  P.settings = () => {
    const s = st.set, sel = (id, v, o) => `<select class="field" id="${id}">${o.map(x => `<option value="${x[0]}"${String(v) === String(x[0]) ? ' selected' : ''}>${x[1]}</option>`).join('')}</select>`;
    app.innerHTML = `<h1>设置</h1><div class="card"><div class="set"><label for="th">外观</label>${sel('th', s.theme, [['', '跟随系统'], ['light', '浅色'], ['dark', '深色']])}</div><div class="set"><label for="fu">课文注音</label>${sel('fu', s.fu, [['on', '全部'], ['hard', '只标 N2 以上'], ['off', '隐藏']])}</div><div class="set"><label for="fs">课文字号</label>${sel('fs', s.fs, [[17, '小'], [19, '中'], [22, '大'], [25, '特大']])}</div><div class="set"><label for="rt">朗读速度</label>${sel('rt', s.rate, [[.6, '很慢'], [.75, '慢'], [.9, '稍慢'], [1, '正常']])}</div>${WA2.voice ? `<div class="set"><label for="vr">原声速度</label>${sel('vr', s.vr, [[.75, '慢'], [.9, '稍慢'], [1, '原速'], [1.25, '稍快']])}</div>` : ''}<div class="set"><span>日语语音<br><small class="sub">${voice ? esc(voice.name) : '没有找到。Windows：设置 → 时间和语言 → 语音 → 添加语音 → 日语，装好后重新打开浏览器'}</small></span>${spk('届かない恋をしていても')}</div></div>
    ${WA2.sync ? `<h2>进度同步</h2><div class="card"><div class="row"><div class="grow" id="sy" role="status">${syncText()}</div><button class="btn" id="sn">立即同步</button></div><p class="sub">手机和电脑用同一个密码打开网站，学习记录会自动合到一起。进度加密后存在你自己的私有仓库里。外观、字号这些设置各设备分开。</p></div>` : ''}
    <h2>备份进度</h2><div class="card"><p>${WA2.sync ? '进度已经会自动同步，也可以另外保存一份备份。' : '进度只存在这个浏览器里。清理浏览器数据、换浏览器或移动文件夹之前，先保存一份备份。'}</p><div class="row"><button class="btn pri" id="ex">保存备份文件</button><label class="btn">读取备份文件<input type="file" id="im" accept=".json" hidden></label><button class="btn" id="cl">清空全部进度</button></div></div>${WA2.lock ? (WA2.sync ? '' : '<p class="sub">手机和电脑的进度各存各的。要换设备接着学，在这边保存备份，到那边读取。</p>') + '<h2>这台设备</h2><div class="card row"><span class="grow">锁上以后，再打开要重新输入密码。学习进度会保留。</span><button class="btn" id="lk">锁上网站</button></div>' : ''}<h2>资料来源</h2><p class="sub">词条整理参考 JMdict（EDRDG，CC BY-SA 4.0）；JLPT 级别、声调和部分中文释义取自 egg-rolls 的 JLPT 词表；分词和注音用 UniDic。剧情导读、短文、语法说明、译文和其余中文释义由 Claude 编写。练习题由 Claude 仿照 JLPT 的题型编写，不是历年真题。台词版权归原作者，仅供个人学习。</p>`;
    const b = (id, k, f = x => x) => $('#' + id).onchange = e => { s[k] = f(e.target.value); save(); applySet(); }; b('th', 'theme'); b('fu', 'fu'); b('fs', 'fs', Number); b('rt', 'rate', Number); if (WA2.voice) b('vr', 'vr', Number);
    if (WA2.lock) $('#lk').onclick = WA2.lock; if (WA2.sync) $('#sn').onclick = WA2.sync.now;
    $('#ex').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(st)], { type: 'application/json' })); a.download = 'WA2日语课-进度备份.json'; a.click(); };
    $('#im').onchange = async e => { try { const o = migrate(JSON.parse(await e.target.files[0].text())); if (!o.srs || !o.done) throw 0; if (!confirm(WA2.sync ? '用备份覆盖当前进度？其他设备也会跟着换成这份备份。' : '用备份覆盖当前进度？')) return; const tag = st.b; st = { ...st, ex: {}, gs: {}, xs: {}, ls: {}, lq: {}, xv: 0, rv: 0, lv: 0, ...o, b: tag }; fixEx(); fixRv(); fixLs(); save(); applySet(); toast('已读取备份'); P.settings(); } catch (x) { toast('这个文件不是进度备份'); } };
    $('#cl').onclick = () => { if (confirm(WA2.sync ? '清空全部学习进度和复习本？其他设备同步后也会清空，不能撤销。' : '清空全部学习进度和复习本？此操作不能撤销。')) { st.done = {}; st.step = {}; st.srs = {}; st.score = {}; st.ex = {}; st.gs = {}; st.xs = {}; st.ls = {}; st.lq = {}; save(); toast('已清空'); } };
  };
  function route() {
    const [, p = '', a, b] = location.hash.split('/'); WA2.keys = null; touched = false; pop.hidden = true; stopAu(); if (synth) synth.cancel();
    $$('[data-nav]').forEach(x => x.classList.toggle('on', x.dataset.nav === (p === 'd' ? '' : p))); (P[p] || P[''])(a, b); scrollTo(0, 0);
  }
  WA2.start = () => { if (!WA2.lessons || !WA2.vocab || !WA2.grammar || !WA2.story || !WA2.ex || !WA2.ls) { app.innerHTML = '<p class="empty">数据没有载入。请确认 data 文件夹和 index.html 在一起。</p>'; return; } fixEx(); fixRv(); fixLs(); applySet(); due(); addEventListener('hashchange', route); route(); };
  matchMedia('(prefers-color-scheme:dark)').addEventListener('change', applySet);
  WA2.test = { makeQuiz, dueList, gDue, xDue, xFind, xKey, lDue, lFind, lKeys, norm, st: () => st, load };
})();
