/* ════════════════════════════════════════════════════════════
 *  따라하기 화면 옮기기·크기 조절   · 양치하기 · 머리 감기 공통
 *
 *  · 평소에는 잠겨 있어서 학생이 눌러도 움직이지 않습니다.
 *  · 선생님이 ⚙️(톱니바퀴)에서 [바꾸기]를 누르면 편집 상태가 됩니다.
 *      - 상자를 끌면 자리를 옮기고
 *      - 오른쪽 아래 ⤡ 손잡이를 끌면 크기를 늘리고 줄이고
 *      - ↺ 는 처음 자리·크기로
 *      - ✅ 확정 을 누르면 이 기기에 저장하고 다시 잠깁니다.
 *  · 저장한 자리·크기는 이 기기에서 계속 그대로 나옵니다.
 *
 *  사용법
 *    const ctl = MoveSize.attach(상자 요소, '저장 이름', {min, max, onChange})
 *    ctl.edit()   편집 시작      ctl.done()   확정(저장 후 잠금)
 *    ctl.toggle() 편집↔확정      ctl.editing  편집 중인지
 *    상자는 position:absolute, 부모(카메라 화면) 안에 있어야 합니다.
 * ════════════════════════════════════════════════════════════ */
(function () {
    'use strict';

    function lsGet(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
    function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
    function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const valid = v => v && typeof v.s === 'number' && typeof v.x === 'number' && typeof v.y === 'number';

    function injectCSS() {
        if (document.getElementById('msz-css')) return;
        const st = document.createElement('style');
        st.id = 'msz-css';
        st.textContent = `
.msz-h{display:none;}
.msz-edit{touch-action:none;cursor:grab;outline:0.25rem dashed #ffb300;outline-offset:0.25rem;z-index:90!important;}   /* 바꾸는 동안은 빨간 멈춤 화면 등 다른 것보다 위 */
.msz-edit.msz-drag{cursor:grabbing;box-shadow:0 0.625rem 1.875rem rgba(0,0,0,.45)!important;}
.msz-edit .msz-h{position:absolute;display:flex;align-items:center;justify-content:center;z-index:5;
  background:#ffd54f;border:0.1875rem solid #fff;box-shadow:0 0.125rem 0.5rem rgba(0,0,0,.35);color:#5d4300;
  font:bold 1.25rem/1 'Body',system-ui,sans-serif;touch-action:none;user-select:none;-webkit-user-select:none;}
.msz-edit.msz-noresize .msz-resize{display:none;}
.msz-edit.msz-noclick{pointer-events:auto!important;}
.msz-resize{right:0.25rem;bottom:0.25rem;width:2.5rem;height:2.5rem;border-radius:50%;cursor:nwse-resize;transform-origin:100% 100%;}
.msz-reset{right:0.375rem;top:0.375rem;width:2.125rem;height:2.125rem;border-radius:50%;font-size:1.0625rem!important;background:#fff!important;border-color:#ffd54f!important;cursor:pointer;transform-origin:100% 0;}
.msz-ok{left:0.375rem;top:0.375rem;padding:0.4375rem 0.875rem;border-radius:62.4375rem;font-size:1.0625rem!important;background:#43a047!important;color:#fff!important;cursor:pointer;transform-origin:0 0;white-space:nowrap;}
`;
        document.head.appendChild(st);
    }

    function attach(box, key, opts) {
        if (!box) return null;
        if (box.__msz) return box.__msz;
        injectCSS();
        opts = opts || {};
        const MIN = opts.min || 0.6, MAX = opts.max || 4;
        const RESIZE = opts.resize !== false;   // false: 옮기기만 (크기는 다른 방법으로 정할 때)
        const parent = box.offsetParent || box.parentElement;
        const defaults = { top: box.style.top, left: box.style.left, right: box.style.right };

        // st: {x, y} = 왼쪽 위 위치(부모 크기에 대한 비율), s = 배율. null 이면 원래 자리·크기.
        let saved = lsGet(key);
        if (!valid(saved)) saved = null;
        let st = saved ? { ...saved } : null;
        let editing = false;

        box.style.transformOrigin = '0 0';
        if (!RESIZE) box.classList.add('msz-noresize');
        // 평소 눌리지 않는 상자(pointer-events:none)도 편집 중에는 끌 수 있게
        if (getComputedStyle(box).pointerEvents === 'none') box.classList.add('msz-noclick');

        const mk = (cls, txt, title) => {
            const d = document.createElement('div');
            d.className = 'msz-h ' + cls; d.textContent = txt; d.title = title;
            box.appendChild(d); return d;
        };
        const hOk    = mk('msz-ok', '✅ 확정', '이 자리·크기로 저장');
        const hReset = mk('msz-reset', '↺', '처음 자리·크기로');
        const hRes   = mk('msz-resize', '⤡', '끌어서 크기 조절');
        const handles = [hOk, hReset, hRes];

        const pSize = () => ({ W: parent.clientWidth, H: parent.clientHeight });
        const bSize = () => ({ w: box.offsetWidth, h: box.offsetHeight });
        function curPos() {
            const pr = parent.getBoundingClientRect(), br = box.getBoundingClientRect();
            return { x: br.left - pr.left - parent.clientLeft, y: br.top - pr.top - parent.clientTop };
        }

        function apply() {
            const { W, H } = pSize(), { w, h } = bSize();
            if (!st) {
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
        // 손잡이는 상자가 커져도 같은 크기로 보이게
        function setHandleScale(s) {
            const inv = 'scale(' + (1 / s) + ')';
            handles.forEach(h => { h.style.transform = inv; });
        }
        // 화면 밖으로 밀린 값은 실제 보이는 자리로 고쳐 둠
        function settle() {
            if (!st) return;
            const { W, H } = pSize(), p = curPos();
            if (!W || !H) return;
            const { w, h } = bSize();
            st.s = clamp(st.s, MIN, Math.max(MIN, Math.min(MAX, W / w, H / h)));
            st.x = p.x / W; st.y = p.y / H;
        }
        function ensureState() {
            if (st) return;
            const { W, H } = pSize(), p = curPos();
            st = { x: W ? p.x / W : 0, y: H ? p.y / H : 0, s: 1 };
        }

        /* ── 편집 시작 / 확정 ── */
        function edit() {
            if (editing) return;
            editing = true;
            box.classList.add('msz-edit');
            box.title = RESIZE ? '끌어서 옮기기 · ⤡ 끌어서 크기 조절 · ✅ 확정' : '끌어서 옮기기 · ✅ 확정';
            if (opts.onChange) opts.onChange(true);
        }
        function done() {
            if (!editing) return;
            editing = false;
            drag = rs = null;
            box.classList.remove('msz-edit', 'msz-drag');
            box.removeAttribute('title');
            settle();
            saved = st ? { ...st } : null;
            if (saved) lsSet(key, saved); else lsDel(key);
            apply();
            if (opts.onChange) opts.onChange(false);
        }

        /* ── 끌어서 옮기기 (편집 중에만) ── */
        let drag = null;
        box.addEventListener('pointerdown', e => {
            if (!editing || handles.includes(e.target)) return;
            if (e.button != null && e.button !== 0) return;
            ensureState(); apply();
            const p = curPos();
            drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x0: p.x, y0: p.y };
            try { box.setPointerCapture(e.pointerId); } catch (_) {}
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
            drag = null; box.classList.remove('msz-drag'); settle();
        };
        box.addEventListener('pointerup', endDrag);
        box.addEventListener('pointercancel', endDrag);

        /* ── 손잡이로 크기 조절 ── */
        let rs = null;
        hRes.addEventListener('pointerdown', e => {
            if (!editing) return;
            ensureState(); apply();
            const { w, h } = bSize();
            rs = { id: e.pointerId, sx: e.clientX, sy: e.clientY, s0: st.s, w0: w * st.s, h0: h * st.s };
            try { hRes.setPointerCapture(e.pointerId); } catch (_) {}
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
            rs = null; box.classList.remove('msz-drag'); settle();
        };
        hRes.addEventListener('pointerup', endRes);
        hRes.addEventListener('pointercancel', endRes);

        /* ── ↺ 처음으로 · ✅ 확정 ── */
        [hReset, hOk].forEach(h => h.addEventListener('pointerdown', e => e.stopPropagation()));
        hReset.addEventListener('click', e => { e.stopPropagation(); st = null; apply(); });
        hOk.addEventListener('click', e => { e.stopPropagation(); done(); });

        // 카메라 화면이 나타나거나 창 크기가 바뀌면 다시 맞춤
        if (window.ResizeObserver) {
            const ro = new ResizeObserver(() => { if (!drag && !rs) apply(); });
            ro.observe(parent); ro.observe(box);
        } else {
            window.addEventListener('resize', apply);
        }
        apply();

        const ctl = {
            edit, done,
            toggle() { editing ? done() : edit(); },
            get editing() { return editing; },
        };
        box.__msz = ctl;
        return ctl;
    }

    window.MoveSize = { attach };
})();
