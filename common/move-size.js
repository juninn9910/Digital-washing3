/* ════════════════════════════════════════════════════════════
 *  따라하기 화면 옮기기·크기 조절   · 양치하기 · 머리 감기 공통
 *
 *  · 상자를 손가락(마우스)으로 끌면 자리를 옮깁니다.
 *  · 오른쪽 아래 ⤡ 손잡이를 끌면 크기를 늘리고 줄입니다.
 *  · ↺ 단추를 누르면 처음 자리·크기로 돌아갑니다.
 *  · 바꾼 자리와 크기는 이 기기에 저장되어 다음에도 그대로 나옵니다.
 *
 *  사용법
 *    MoveSize.attach(상자 요소, '저장 이름', {min:0.6, max:4})
 *    상자는 position:absolute, 부모(카메라 화면) 안에 있어야 합니다.
 * ════════════════════════════════════════════════════════════ */
(function () {
    'use strict';

    function lsGet(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
    function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
    function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

    function injectCSS() {
        if (document.getElementById('msz-css')) return;
        const st = document.createElement('style');
        st.id = 'msz-css';
        st.textContent = `
.msz-box{touch-action:none;cursor:grab;}
.msz-box.msz-drag{cursor:grabbing;box-shadow:0 10px 30px rgba(0,0,0,.45)!important;}
.msz-h{position:absolute;width:38px;height:38px;border-radius:50%;background:#ffd54f;border:3px solid #fff;
  box-shadow:0 2px 8px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;
  font:bold 20px/1 system-ui,sans-serif;color:#5d4300;z-index:3;touch-action:none;user-select:none;-webkit-user-select:none;}
.msz-resize{right:-12px;bottom:-12px;cursor:nwse-resize;transform-origin:100% 100%;}
.msz-reset{right:-12px;top:-12px;width:30px;height:30px;font-size:16px;background:#fff;border-color:#ffd54f;cursor:pointer;
  transform-origin:100% 0;opacity:0;transition:opacity .2s;}
.msz-box:hover .msz-reset,.msz-box.msz-moved .msz-reset{opacity:1;}
`;
        document.head.appendChild(st);
    }

    function attach(box, key, opts) {
        if (!box || box.__msz) return;
        box.__msz = true;
        injectCSS();
        opts = opts || {};
        const MIN = opts.min || 0.6, MAX = opts.max || 4;
        const parent = box.offsetParent || box.parentElement;
        const defaults = { top: box.style.top, left: box.style.left, right: box.style.right };

        // st: {x, y} = 왼쪽 위 위치(부모 크기에 대한 비율), s = 배율. 저장값이 없으면 null(원래 자리).
        let st = lsGet(key);
        if (!st || typeof st.s !== 'number') st = null;

        box.classList.add('msz-box');
        box.style.transformOrigin = '0 0';
        box.title = '끌어서 옮기기 · ⤡ 끌어서 크기 조절';

        const hRes = document.createElement('div');
        hRes.className = 'msz-h msz-resize'; hRes.textContent = '⤡'; hRes.title = '끌어서 크기 조절';
        const hReset = document.createElement('div');
        hReset.className = 'msz-h msz-reset'; hReset.textContent = '↺'; hReset.title = '처음 자리·크기로';
        box.appendChild(hRes); box.appendChild(hReset);

        const pSize = () => ({ W: parent.clientWidth, H: parent.clientHeight });
        const bSize = () => ({ w: box.offsetWidth, h: box.offsetHeight });

        // 지금 상자의 왼쪽 위 위치(부모 기준 px)
        function curPos() {
            const pr = parent.getBoundingClientRect(), br = box.getBoundingClientRect();
            return { x: br.left - pr.left - parent.clientLeft, y: br.top - pr.top - parent.clientTop };
        }

        function apply() {
            const { W, H } = pSize(), { w, h } = bSize();
            if (!st) {   // 원래 자리·크기
                box.style.transform = '';
                box.style.top = defaults.top; box.style.left = defaults.left; box.style.right = defaults.right;
                box.classList.remove('msz-moved');
                setHandleScale(1);
                return;
            }
            if (!W || !H || !w || !h) return;   // 아직 화면에 안 보임
            const sMax = Math.max(MIN, Math.min(MAX, W / w, H / h));
            const s = clamp(st.s, MIN, sMax);
            const x = clamp(st.x * W, 0, Math.max(0, W - w * s));
            const y = clamp(st.y * H, 0, Math.max(0, H - h * s));
            box.style.right = 'auto';
            box.style.left = x + 'px';
            box.style.top = y + 'px';
            box.style.transform = 'scale(' + s + ')';
            box.classList.add('msz-moved');
            setHandleScale(s);
        }
        // 손잡이는 상자가 커져도 같은 크기로
        function setHandleScale(s) {
            const inv = 'scale(' + (1 / s) + ')';
            hRes.style.transform = inv; hReset.style.transform = inv;
        }
        function save() { if (st) lsSet(key, st); }

        // 처음 손댈 때: 지금 보이는 자리를 저장값으로 바꿈
        function ensureState() {
            if (st) return;
            const { W, H } = pSize(), p = curPos();
            st = { x: W ? p.x / W : 0, y: H ? p.y / H : 0, s: 1 };
        }

        /* ── 끌어서 옮기기 ── */
        let drag = null;
        box.addEventListener('pointerdown', e => {
            if (e.target === hRes || e.target === hReset) return;
            if (e.button != null && e.button !== 0) return;
            ensureState(); apply();
            const p = curPos();
            drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x0: p.x, y0: p.y };
            box.setPointerCapture(e.pointerId);
            box.classList.add('msz-drag');
            e.preventDefault(); e.stopPropagation();
        });
        box.addEventListener('pointermove', e => {
            if (!drag || e.pointerId !== drag.id) return;
            const { W, H } = pSize();
            st.x = (drag.x0 + e.clientX - drag.sx) / W;
            st.y = (drag.y0 + e.clientY - drag.sy) / H;
            apply();
        });
        const endDrag = e => {
            if (!drag || e.pointerId !== drag.id) return;
            drag = null; box.classList.remove('msz-drag');
            // 화면 밖으로 밀린 값은 실제 보이는 자리로 고쳐서 저장
            const { W, H } = pSize(), p = curPos();
            st.x = p.x / W; st.y = p.y / H;
            save();
        };
        box.addEventListener('pointerup', endDrag);
        box.addEventListener('pointercancel', endDrag);

        /* ── 손잡이로 크기 조절 ── */
        let rs = null;
        hRes.addEventListener('pointerdown', e => {
            ensureState(); apply();
            const { w, h } = bSize();
            rs = { id: e.pointerId, sx: e.clientX, sy: e.clientY, s0: st.s, w0: w * st.s, h0: h * st.s };
            hRes.setPointerCapture(e.pointerId);
            box.classList.add('msz-drag');
            e.preventDefault(); e.stopPropagation();
        });
        hRes.addEventListener('pointermove', e => {
            if (!rs || e.pointerId !== rs.id) return;
            const k = Math.max((rs.w0 + e.clientX - rs.sx) / rs.w0, (rs.h0 + e.clientY - rs.sy) / rs.h0);
            st.s = clamp(rs.s0 * k, MIN, MAX);
            apply();
        });
        const endRes = e => {
            if (!rs || e.pointerId !== rs.id) return;
            rs = null; box.classList.remove('msz-drag');
            const { W, H } = pSize(), { w, h } = bSize(), p = curPos();
            st.s = clamp(st.s, MIN, Math.max(MIN, Math.min(MAX, W / w, H / h)));
            st.x = p.x / W; st.y = p.y / H;
            save();
        };
        hRes.addEventListener('pointerup', endRes);
        hRes.addEventListener('pointercancel', endRes);

        /* ── 처음으로 ── */
        hReset.addEventListener('pointerdown', e => e.stopPropagation());
        hReset.addEventListener('click', e => {
            e.stopPropagation();
            st = null; lsDel(key); apply();
        });

        // 카메라 화면이 나타나거나 창 크기가 바뀌면 다시 맞춤
        if (window.ResizeObserver) {
            const ro = new ResizeObserver(() => { if (!drag && !rs) apply(); });
            ro.observe(parent); ro.observe(box);
        } else {
            window.addEventListener('resize', apply);
        }
        apply();
    }

    window.MoveSize = { attach };
})();
