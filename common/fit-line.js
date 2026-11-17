/* ════════════════════════════════════════════════════════════
 *  한두 글자만 다음 줄로 넘어가는 글씨 → 자간을 살짝 좁혀 한 줄로   · 모든 화면 공통
 *
 *  · 버튼·제목·안내 문구 등이 딱 2줄로 접혔을 때만 자간을 조금씩(최대 -0.1em) 좁혀 봅니다.
 *  · 한 줄로 들어오면 그대로 두고, 그래도 안 되면(문장이 긴 경우) 원래대로 되돌립니다.
 *  · 줄바꿈(<br>)을 일부러 넣은 곳, 안에 블록 상자가 있는 칸은 건드리지 않습니다.
 *  · 화면이 바뀌거나(새 화면·새 문구) 창 크기가 바뀌면 다시 확인합니다.
 * ════════════════════════════════════════════════════════════ */
(function () {
    'use strict';
    const STEPS = [0.02, 0.04, 0.06, 0.08, 0.1]; // 좁혀 볼 자간(글자 크기 대비, 최대 10%)
    const done = new WeakMap();                    // el → 마지막으로 맞춘 글자 내용
    let busy = false, timer = null;

    function lineCount(el) {
        const r = document.createRange();
        r.selectNodeContents(el);
        // 글자 상자의 세로 가운데가 이미 찾은 줄 안에 있으면 같은 줄 (글꼴이 섞여 높이가 조금 달라도 한 줄로 셈)
        const lines = [];
        for (const x of r.getClientRects()) {
            if (x.width < 1 || x.height < 1) continue;
            const c = (x.top + x.bottom) / 2;
            if (!lines.some(l => c > l.top && c < l.bottom)) lines.push({ top: x.top, bottom: x.bottom });
        }
        return lines.length;
    }

    function candidate(el) {
        if (!el.getClientRects().length) return false;       // 화면에 안 보이는 것은 건너뜀(가벼움)
        if (el.closest('svg, script, style, canvas, video, select, option, textarea, [data-fit="off"]')) return false;
        if (el.querySelector('br')) return false;
        let hasText = false;
        for (const n of el.childNodes) {
            if (n.nodeType === 3 && n.textContent.trim()) hasText = true;
        }
        if (!hasText) return false;
        for (const c of el.children) {
            const d = getComputedStyle(c).display;
            if (!d.startsWith('inline') && d !== 'none' && d !== 'contents') return false;   // 안에 블록 상자가 있으면 제외
        }
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.display.startsWith('inline') && cs.display !== 'inline-block' && cs.display !== 'inline-flex') return false;
        if (cs.whiteSpace === 'nowrap' || cs.whiteSpace === 'pre') return false;
        return true;
    }

    function fit(el) {
        const text = el.textContent;
        if (done.get(el) === text && lineCount(el) <= 1) return;
        if (el.dataset.fitLs !== undefined) { el.style.letterSpacing = el.dataset.fitLs; }   // 전에 좁힌 것 되돌린 뒤 다시 판단
        if (lineCount(el) !== 2) { done.set(el, text); return; }
        const cs = getComputedStyle(el);
        const fs = parseFloat(cs.fontSize) || 16;
        const base = parseFloat(cs.letterSpacing) || 0;
        const orig = el.style.letterSpacing;
        if (el.dataset.fitLs === undefined) el.dataset.fitLs = orig;
        for (const k of STEPS) {
            el.style.letterSpacing = (base - k * fs) + 'px';
            if (lineCount(el) === 1) { done.set(el, text); return; }
        }
        el.style.letterSpacing = orig;                 // 안 되면 원래대로
        done.set(el, text);
    }

    function run() {
        if (busy) return;
        busy = true;
        try {
            document.querySelectorAll('body *').forEach(el => { if (candidate(el)) fit(el); });
        } finally { busy = false; }
    }
    // 화면이 계속 바뀌어도(카메라 게이지 등) 1초에 한 번은 꼭 확인
    let firstAsk = 0;
    function later(ms) {
        const now = Date.now();
        if (!firstAsk) firstAsk = now;
        clearTimeout(timer);
        const wait = now - firstAsk > 1000 ? 0 : (ms || 150);
        timer = setTimeout(() => { firstAsk = 0; run(); }, wait);
    }

    function start() {
        later(50);
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => later(50));
        window.addEventListener('resize', () => later(200));
        new MutationObserver(muts => {
            if (busy) return;
            // 우리가 바꾼 자간(style) 때문에 생긴 변화는 무시
            if (muts.every(m => m.type === 'attributes' && m.attributeName === 'style' && m.target.dataset && m.target.dataset.fitLs !== undefined)) return;
            later(150);
        }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
