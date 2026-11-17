/* ════════════════════════════════════════════════════════════
 *  좋아하는 그림(선호물) — 한곳 응시 자극   · 양치하기 · 머리 감기 공통
 *
 *  · 선생님이 학생이 좋아하는 그림(.jpg .png .gif, .webp)을 넣으면
 *    카메라 활동 화면의 정해진 한 자리(위쪽 가운데)에 계속 보여 줍니다.
 *  · 넣지 않으면 아무것도 나타나지 않고 원래대로 진행합니다.
 *  · 그림은 이 기기의 브라우저 저장소(IndexedDB)에만 보관하며 외부로 보내지 않습니다.
 *    같은 기기에서는 양치하기·머리 감기가 같은 그림을 함께 씁니다.
 *
 *  사용법
 *    PrefStim.settings(설정칸 요소, {main, deep, line, soft, font, compact}) — 시작 화면의 설정 칸
 *    PrefStim.overlay(카메라 화면 요소, {top:'8.5rem', z:12})          — 카메라 위에 그림 자리 (상자 요소를 돌려줌)
 *    PrefStim.reward(칭찬 화면 자리)                                       — 도장 옆 그림 (없으면 안 보임)
 *    PrefStim.hasImage()                                                — 그림을 넣었는지
 * ════════════════════════════════════════════════════════════ */
(function () {
    'use strict';

    const DB_NAME = 'dw_media', STORE = 'files', KEY = 'pref';
    const SIZE_KEY = 'pref_size';
    const SIZES = [
        { id: 's', lbl: '작게', px: 110 },
        { id: 'm', lbl: '보통', px: 160 },
        { id: 'l', lbl: '크게', px: 230 },
    ];
    const MAX_MB = 50;
    const ACCEPT = '.jpg,.jpeg,.png,.gif,.webp,image/jpeg,image/png,image/gif,image/webp';
    const OK_TYPE = /^image\/(jpeg|png|gif|webp)$/;
    const OK_EXT  = /\.(jpe?g|png|gif|webp)$/i;

    let url = null;          // 지금 보여 줄 그림 주소 (없으면 null)
    let fileName = '';
    let size = lsGet(SIZE_KEY);
    if (!SIZES.some(s => s.id === size)) size = 'm';
    const overlays = [];     // {box, img}
    const rewards = [];      // 칭찬(도장) 화면의 그림 자리 {box, img}
    const panels = [];       // 설정 칸 갱신 함수

    function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
    function sizePx() { return (SIZES.find(s => s.id === size) || SIZES[1]).px; }

    /* ── 기기 저장소(IndexedDB) — 파일 경로(file://)·웹 주소 모두에서 동작하도록 ArrayBuffer로 저장 ── */
    function openDB() {
        return new Promise((res, rej) => {
            if (!window.indexedDB) return rej(new Error('IndexedDB 없음'));
            const r = indexedDB.open(DB_NAME, 1);
            r.onupgradeneeded = () => r.result.createObjectStore(STORE);
            r.onsuccess = () => res(r.result);
            r.onerror = () => rej(r.error);
        });
    }
    function tx(mode, fn) {
        return openDB().then(db => new Promise((res, rej) => {
            const t = db.transaction(STORE, mode);
            const req = fn(t.objectStore(STORE));
            t.oncomplete = () => { db.close(); res(req && req.result); };
            t.onerror = t.onabort = () => { db.close(); rej(t.error); };
        }));
    }
    const dbGet = () => tx('readonly', s => s.get(KEY));
    const dbPut = v  => tx('readwrite', s => s.put(v, KEY));
    const dbDel = () => tx('readwrite', s => s.delete(KEY));

    function setImage(buf, type, name) {
        if (url) URL.revokeObjectURL(url);
        url = buf ? URL.createObjectURL(new Blob([buf], { type: type || 'image/png' })) : null;
        fileName = buf ? (name || '') : '';
        refresh();
    }

    function refresh() {
        const px = sizePx();
        overlays.forEach(o => {
            o.box.style.display = url ? 'block' : 'none';
            o.box.style.setProperty('--ps-size', (px / 16) + 'rem');   // 화면 배율에 맞춰 커지고 작아짐
            if (url) { if (o.img.getAttribute('src') !== url) o.img.src = url; }
            else o.img.removeAttribute('src');
        });
        rewards.forEach(o => {
            o.box.style.display = url ? 'block' : 'none';
            if (url) { if (o.img.getAttribute('src') !== url) o.img.src = url; }
            else o.img.removeAttribute('src');
        });
        panels.forEach(fn => fn());
    }

    async function pickFile(file) {
        if (!file) return;
        if (!OK_TYPE.test(file.type) && !OK_EXT.test(file.name)) {
            alert('그림 파일(jpg, png, gif)만 넣을 수 있어요.');
            return;
        }
        if (file.size > MAX_MB * 1024 * 1024) {
            alert('그림 파일이 너무 커요. ' + MAX_MB + 'MB보다 작은 파일을 골라 주세요.');
            return;
        }
        const buf = await file.arrayBuffer();
        const type = OK_TYPE.test(file.type) ? file.type
                   : ({ jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp' })[file.name.split('.').pop().toLowerCase()];
        setImage(buf, type, file.name);
        try {
            await dbPut({ buf, type, name: file.name, at: Date.now() });
        } catch (e) {
            alert('이 기기에 그림을 저장하지 못했어요.\n지금 화면을 닫기 전까지만 그림이 보여요.');
        }
    }

    async function removeImage() {
        setImage(null);
        try { await dbDel(); } catch (e) {}
    }

    /* ── 스타일 (한 번만 넣음) ── */
    function injectCSS() {
        if (document.getElementById('pstim-css')) return;
        const st = document.createElement('style');
        st.id = 'pstim-css';
        st.textContent = `
.pstim-box{position:absolute;left:50%;transform:translateX(-50%);display:none;pointer-events:none;
  background:#fff;padding:0.375rem;border-radius:1.375rem;border:0.3125rem solid #ffd54f;box-shadow:0 0.375rem 1.25rem rgba(0,0,0,.28);}
.pstim-box img{display:block;max-width:min(var(--ps-size,10rem),36vw,var(--ps-maxw,36vw));max-height:min(var(--ps-size,10rem),28vh);
  min-width:3.75rem;min-height:3.75rem;object-fit:contain;border-radius:0.875rem;}
.pstim-reward{display:none;flex:0 0 auto;background:#fff;padding:0.5rem;border-radius:1.75rem;border:0.375rem solid #ffd54f;
  box-shadow:0 0.875rem 2.5rem rgba(255,179,0,.3);transform:scale(0);animation:pstim-pop .5s .15s forwards;}
.pstim-reward img{display:block;max-width:min(14rem,38vw);max-height:min(14rem,34vh);min-width:5rem;min-height:5rem;object-fit:contain;border-radius:1.25rem;}
@keyframes pstim-pop{to{transform:scale(1) rotate(6deg);}}
@media (prefers-reduced-motion:reduce){.pstim-reward{animation:none;transform:none;}}
.pstim-set{width:100%;background:var(--ps-soft);border:0.125rem solid var(--ps-line);border-radius:1rem;padding:0.5rem 0.75rem;font-family:var(--ps-font);}
.pstim-row{display:flex;align-items:center;gap:0.75rem;}
.pstim-thumb{flex:0 0 auto;width:3.625rem;height:3.625rem;border-radius:0.875rem;border:0.1875rem dashed var(--ps-line);background:#fff;
  display:flex;align-items:center;justify-content:center;font-size:1.6rem;color:var(--ps-main);cursor:pointer;overflow:hidden;}
.pstim-thumb.has{border:0.1875rem solid #ffd54f;}
.pstim-thumb img{width:100%;height:100%;object-fit:cover;}
.pstim-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:0.375rem;}
.pstim-head{font-weight:bold;color:var(--ps-deep);font-size:1rem;display:flex;align-items:baseline;gap:0.375rem;word-break:keep-all;}
.pstim-head small{font-weight:normal;font-size:.8rem;color:#6b8a90;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.pstim-ctl{display:flex;gap:0.375rem;flex-wrap:wrap;align-items:center;}
.pstim-btn{padding:0.3125rem 0.75rem;border-radius:0.75rem;border:0.1562rem solid var(--ps-main);background:#fff;color:var(--ps-deep);
  font-weight:bold;font-size:.9rem;cursor:pointer;font-family:inherit;}
.pstim-btn.del{border-color:#e0a3a1;color:#c0504d;}
.pstim-sizes{display:flex;gap:0.25rem;margin-left:auto;}
.pstim-chip{padding:0.3125rem 0.5625rem;border-radius:0.625rem;border:0.125rem solid var(--ps-line);background:#fff;color:#5b7a80;
  font-weight:bold;font-size:.82rem;cursor:pointer;font-family:inherit;}
.pstim-chip.on{background:var(--ps-main);border-color:var(--ps-main);color:#fff;}
.pstim-hint{font-size:.78rem;color:#5b8079;margin-top:0.375rem;line-height:1.45;word-break:keep-all;font-family:'OSeong',system-ui,sans-serif;}
.pstim-set.compact{padding:0.4375rem 0.625rem;border-radius:1.25rem;}
.pstim-set.compact .pstim-hint{display:none;}
.pstim-set.compact .pstim-thumb{width:3.125rem;height:3.125rem;font-size:1.4rem;}
.pstim-set.compact .pstim-sizes{margin-left:0;}
`;
        document.head.appendChild(st);
    }

    /* ── 카메라 화면 위의 그림 자리 ── */
    function overlay(parent, opts) {
        if (!parent) return;
        injectCSS();
        opts = opts || {};
        const box = document.createElement('div');
        box.className = 'pstim-box';
        box.style.top = opts.top || '1rem';
        box.style.zIndex = opts.z != null ? opts.z : 12;
        const img = document.createElement('img');
        img.alt = '좋아하는 그림';
        img.draggable = false;
        box.appendChild(img);
        parent.appendChild(box);
        overlays.push({ box, img });
        refresh();
        return box;
    }

    /* ── 칭찬(도장) 화면: 도장 옆에 좋아하는 그림 — 그림이 없으면 아무것도 안 나옴 ── */
    function reward(host) {
        if (!host) return null;
        injectCSS();
        const box = document.createElement('div');
        box.className = 'pstim-reward';
        const img = document.createElement('img');
        img.alt = '좋아하는 그림';
        img.draggable = false;
        box.appendChild(img);
        host.appendChild(box);
        rewards.push({ box, img });
        refresh();
        return box;
    }

    /* ── 시작 화면의 설정 칸 ── */
    function settings(host, theme) {
        if (!host) return;
        injectCSS();
        theme = theme || {};
        host.innerHTML = `
<div class="pstim-set">
  <div class="pstim-row">
    <div class="pstim-thumb" title="그림 고르기"></div>
    <div class="pstim-main">
      <div class="pstim-head">⭐ 좋아하는 그림 <small>(선택)</small></div>
      <div class="pstim-ctl">
        <button type="button" class="pstim-btn pick"></button>
        <button type="button" class="pstim-btn del">빼기</button>
        <div class="pstim-sizes">${SIZES.map(s => `<button type="button" class="pstim-chip" data-s="${s.id}">${s.lbl}</button>`).join('')}</div>
      </div>
    </div>
  </div>
  <div class="pstim-hint">jpg·png·gif를 넣으면 카메라 화면 위쪽 가운데에 계속 보여요. 넣지 않으면 그림 없이 시작해요.</div>
  <input type="file" accept="${ACCEPT}" hidden>
</div>`;
        const set = host.firstElementChild;
        set.style.setProperty('--ps-main', theme.main || '#26a69a');
        set.style.setProperty('--ps-deep', theme.deep || '#00897b');
        set.style.setProperty('--ps-line', theme.line || '#cfe8e4');
        set.style.setProperty('--ps-soft', theme.soft || '#f0faf8');
        set.style.setProperty('--ps-font', theme.font || 'inherit');
        if (theme.compact) {   // 좁은 자리: 설명 문장은 마우스를 올리면 보이게
            set.classList.add('compact');
            set.title = set.querySelector('.pstim-hint').textContent;
        }

        const thumb = set.querySelector('.pstim-thumb');
        const input = set.querySelector('input[type=file]');
        const pick  = set.querySelector('.pick');
        const del   = set.querySelector('.del');
        const small = set.querySelector('.pstim-head small');

        const open = () => { input.value = ''; input.click(); };
        thumb.addEventListener('click', open);
        pick.addEventListener('click', open);
        input.addEventListener('change', () => pickFile(input.files && input.files[0]));
        del.addEventListener('click', removeImage);
        set.querySelectorAll('.pstim-chip').forEach(b => b.addEventListener('click', () => {
            size = b.dataset.s; lsSet(SIZE_KEY, size); refresh();
        }));

        panels.push(() => {
            thumb.classList.toggle('has', !!url);
            thumb.innerHTML = url ? '<img alt="">' : '＋';
            if (url) thumb.firstChild.src = url;
            pick.textContent = url ? '바꾸기' : '그림 넣기';
            del.style.display = url ? '' : 'none';
            small.textContent = url ? (fileName || '넣은 그림') : '(선택)';
            set.querySelectorAll('.pstim-chip').forEach(b => b.classList.toggle('on', b.dataset.s === size));
            set.querySelector('.pstim-sizes').style.display = url ? '' : 'none';
        });
        refresh();
    }

    /* ── 시작할 때 저장된 그림 불러오기 ── */
    dbGet().then(rec => { if (rec && rec.buf) setImage(rec.buf, rec.type, rec.name); }).catch(() => {});

    window.PrefStim = { settings, overlay, reward, hasImage: () => !!url };
})();
