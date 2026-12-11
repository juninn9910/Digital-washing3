/* ════════════════════════════════════════════════════════════
 *  학생별 기록 나눠 보기   · 양치하기 · 머리 감기 공통
 *
 *  · 기록은 이 기기 브라우저에 학생 이름과 함께 저장되어 있습니다.
 *  · 나의 기록 보기·교사용 데이터 위에 학생 이름 단추를 보여 주고,
 *    이름을 누르면 그 학생 기록만, [모두]를 누르면 이 기기의 전체 기록을 봅니다.
 *
 *  사용법
 *    StudentFilter.norm(이름)                 → 앞뒤 빈칸 정리, 비었으면 '이름 없음'
 *    StudentFilter.names(기록 배열)           → 기록이 있는 이름들(최근에 한 학생 먼저)
 *    StudentFilter.pick(기록 배열, 지금 이름) → 처음에 보여 줄 이름 ('' = 모두)
 *    StudentFilter.only(기록 배열, 이름)      → 그 학생 기록만 ('' 이면 전부)
 *    StudentFilter.bar(자리 요소, {names, value, onPick, main, deep, line})
 * ════════════════════════════════════════════════════════════ */
(function () {
    'use strict';

    const norm = n => (n == null ? '' : String(n)).trim() || '이름 없음';

    function names(records) {
        const last = {};
        (records || []).forEach(r => {
            const n = norm(r.name), t = Date.parse(r.date) || 0;
            if (!(n in last) || t > last[n]) last[n] = t;
        });
        return Object.keys(last).sort((a, b) => last[b] - last[a]);
    }
    // 처음 보여 줄 학생: 준비 화면에 쓴 이름에 기록이 있으면 그 학생, 학생이 한 명뿐이면 그 학생, 아니면 모두
    function pick(records, current) {
        const ns = names(records), c = norm(current);
        if (ns.includes(c)) return c;
        return ns.length === 1 ? ns[0] : '';
    }
    const only = (records, who) => !who ? (records || []) : (records || []).filter(r => norm(r.name) === who);

    function injectCSS() {
        if (document.getElementById('sfilter-css')) return;
        const st = document.createElement('style');
        st.id = 'sfilter-css';
        st.textContent = `
.sf-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:0.5rem;width:100%;max-width:43.75rem;margin:0 auto 0.875rem;}
.sf-lbl{font-size:1rem;color:var(--sf-deep);margin-right:0.25rem;white-space:nowrap;}
.sf-chip{padding:0.4375rem 1rem;border-radius:62rem;border:0.1875rem solid var(--sf-line);background:rgba(255,255,255,0.92);
  color:var(--sf-deep);font-family:inherit;font-size:1.05rem;cursor:pointer;white-space:nowrap;}
.sf-chip.on{background:var(--sf-main);border-color:var(--sf-main);color:#fff;}
.sf-chip.all{border-style:dashed;}
`;
        document.head.appendChild(st);
    }

    function bar(host, o) {
        if (!host) return;
        injectCSS();
        const ns = o.names || [];
        host.className = 'sf-bar';
        host.style.setProperty('--sf-main', o.main || '#26a69a');
        host.style.setProperty('--sf-deep', o.deep || '#00897b');
        host.style.setProperty('--sf-line', o.line || '#cfe8e4');
        if (ns.length < 2) { host.style.display = 'none'; host.innerHTML = ''; return; }   // 학생이 한 명이면 단추 없이
        host.style.display = '';
        const esc = t => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        host.innerHTML = '<span class="sf-lbl">👦 누구 기록?</span>'
            + ns.map(n => `<button type="button" class="sf-chip${n === o.value ? ' on' : ''}" data-n="${esc(n)}">${esc(n)}</button>`).join('')
            + `<button type="button" class="sf-chip all${o.value ? '' : ' on'}" data-n="">모두</button>`;
        host.onclick = e => {
            const b = e.target.closest('.sf-chip'); if (!b) return;
            o.onPick && o.onPick(b.dataset.n);
        };
    }

    window.StudentFilter = { norm, names, pick, only, bar };
})();
