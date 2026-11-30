/* ════════════════════════════════════════════════════════════
 *  구글 시트 자동 저장 (구글 Apps Script 웹 앱) · 양치·머리 감기 공통
 *
 *  · 선생님이 [교사용 데이터] 화면에 웹 앱 주소(…/exec)를 넣으면, 한 회차가 저장될 때마다
 *    그 기록(엑셀 내보내기와 같은 칸)을 시트로 보냅니다. 주소가 없으면 아무것도 보내지 않습니다.
 *  · 주소는 이 기기에 한 번만 저장(dw_gas_url) → 양치·머리 감기 모두 같은 시트로 보냄
 *  · 인터넷이 끊겨 못 보낸 기록은 기기에 모아 두었다가(dw_gas_queue) 다음에 다시 보냅니다.
 *  · 같은 기록이 두 번 가도 시트 쪽 코드가 첫 칸(시작 시각)으로 확인해 한 번만 적습니다.
 *  · 시트 쪽 코드와 연결 순서: 사용 설명서 '☁️ 구글 시트' 칸
 *
 *  GasSync.send({sheet, header, rows, id})   — 기록 1회차 보내기 (주소가 없으면 무시)
 *  GasSync.panel(칸 요소, {app, main, deep, line, soft, font, all})
 *     — 교사용 데이터 화면의 설정 칸. all() = 지금까지 기록 전체 [{sheet, header, rows, id}]
 * ════════════════════════════════════════════════════════════ */
(function () {
    'use strict';
    const K_URL = 'dw_gas_url', K_Q = 'dw_gas_queue', K_LAST = 'dw_gas_last', K_ERR = 'dw_gas_err';
    const Q_MAX = 500;
    const read = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
    const write = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
    const url = () => read(K_URL, '');
    const queue = () => read(K_Q, []);
    const listeners = new Set();
    const emit = () => listeners.forEach(f => { try { f(); } catch (e) {} });

    /* 주소 확인: 구글 Apps Script 웹 앱 배포 주소(…/exec)만 받음 (학교 계정 주소 …/a/macros/학교/s/… 도 됨) */
    function check(u) {
        u = (u || '').trim();
        if (!u) return { ok: true, url: '' };
        if (!/^https:\/\/script\.google\.com\//.test(u)) return { ok: false, msg: 'https://script.google.com/ 으로 시작하는 웹 앱 주소를 넣어 주세요.' };
        if (/\/dev(\?.*)?$/.test(u)) return { ok: false, msg: '…/dev 주소는 시험용이에요. [배포] → [새 배포]로 받은 …/exec 주소를 넣어 주세요.' };
        u = u.replace(/\?.*$/, '');
        if (!/\/exec$/.test(u)) return { ok: false, msg: '웹 앱 주소는 …/exec 로 끝나요. 주소를 다시 복사해 주세요.' };
        return { ok: true, url: u };
    }

    /* 보내기: 글자(text/plain)로 보내면 브라우저가 따로 묻지 않고 바로 보냄 → 시트 코드의 대답(JSON)을 읽음 */
    async function post(payload) {
        const u = url();
        if (!u) throw new Error('주소가 없어요');
        const res = await fetch(u, {
            method: 'POST', redirect: 'follow',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(payload)
        });
        let j = null;
        try { j = await res.json(); } catch (e) {}
        if (!j) throw new Error('대답이 없어요(배포 설정 확인)');
        if (!j.ok) throw new Error(j.error || '시트에 적지 못했어요');
        return j;
    }

    /* 오류를 쉬운 말로 (브라우저의 영어 오류 'Failed to fetch' 등) */
    const plain = e => (e instanceof TypeError) ? '인터넷에 연결되지 않았거나 시트 주소에 닿지 못했어요'
                                                : String(e && e.message || e);

    let sending = false;
    async function flush() {
        if (sending || !url() || !queue().length) { emit(); return; }
        if (navigator.onLine === false) { emit(); return; }
        sending = true; emit();
        try {
            while (queue().length) {
                const item = queue()[0];
                try { await post(item); }
                catch (e) { write(K_ERR, plain(e)); break; }
                const q = queue(); q.shift(); write(K_Q, q);      // 보내는 동안 새로 쌓인 기록은 뒤에 그대로 둠
                write(K_LAST, Date.now()); write(K_ERR, null);
            }
        } finally { sending = false; emit(); }
    }

    function send(item) {
        if (!url() || !item || !item.rows || !item.rows.length) return;
        const q = queue(); q.push(item);
        write(K_Q, q.slice(-Q_MAX));
        flush();
    }

    window.addEventListener('online', () => flush());
    // 페이지를 열 때 못 보낸 기록이 있으면 다시 보내기
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(flush, 1500));
    else setTimeout(flush, 1500);

    /* ── 교사용 데이터 화면의 설정 칸 ── */
    let cssDone = false;
    function css(o) {
        if (cssDone) return; cssDone = true;
        const s = document.createElement('style');
        s.textContent = `
.gsx{display:flex;flex-direction:column;gap:0.625rem;font-family:${o.font};}
.gsx-desc{font-size:0.95rem;color:${o.deep};line-height:1.5;word-break:keep-all;}
.gsx-in{width:100%;min-height:3.25rem;font-size:1rem;font-family:inherit;padding:0.5rem 0.875rem;border:0.1875rem solid ${o.line};
  border-radius:0.875rem;background:${o.soft};color:${o.deep};-webkit-user-select:text;user-select:text;}
.gsx-in:focus{outline:none;border-color:${o.main};}
.gsx-btns{display:flex;flex-wrap:wrap;gap:0.5rem;}
.gsx-btn{flex:1 1 9rem;min-height:3rem;border-radius:0.875rem;border:0.1875rem solid ${o.main};background:#fff;color:${o.deep};
  font-family:inherit;font-size:1rem;font-weight:700;cursor:pointer;padding:0.25rem 0.625rem;word-break:keep-all;}
.gsx-btn.main{background:${o.main};color:#fff;}
.gsx-btn.off{border-color:#d9a3a1;color:#a14845;flex:0 1 auto;}
.gsx-btn:disabled{opacity:.5;cursor:default;}
.gsx-st{font-size:0.95rem;line-height:1.5;color:${o.deep};background:${o.soft};border-radius:0.75rem;padding:0.5rem 0.75rem;word-break:keep-all;}
.gsx-st.bad{background:#fdecea;color:#a14845;}
.gsx-st.good{background:#e6f6ee;color:#1d7a52;}`;
        document.head.appendChild(s);
    }
    const hm = t => { const d = new Date(t); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0'); };

    function panel(slot, opt) {
        if (!slot) return;
        const o = Object.assign({ app: '', main: '#26a69a', deep: '#0f3d3e', line: '#cfe7e3', soft: '#f4fbfa', font: "'Body',sans-serif", all: null }, opt || {});
        css(o);
        slot.innerHTML = `
<div class="gsx">
  <div class="gsx-desc">웹 앱 주소를 넣으면 한 번 할 때마다 기록이 <b>구글 시트에 자동으로</b> 저장돼요. 양치·머리 감기 모두 적용돼요. (연결 방법: 사용 설명서 ☁️ 구글 시트)</div>
  <input class="gsx-in" type="url" inputmode="url" spellcheck="false" autocomplete="off" placeholder="https://script.google.com/macros/s/…/exec">
  <div class="gsx-btns">
    <button type="button" class="gsx-btn main" data-a="save">💾 저장하고 연결 확인</button>
    <button type="button" class="gsx-btn" data-a="all">⬆️ 지금까지 기록 보내기</button>
    <button type="button" class="gsx-btn off" data-a="clear">연결 끊기</button>
  </div>
  <div class="gsx-st"></div>
</div>`;
        const inp = slot.querySelector('.gsx-in'), st = slot.querySelector('.gsx-st');
        inp.value = url();
        let note = null;    // 버튼을 누른 직후 잠깐 보여 줄 안내 {txt, cls}
        function render() {
            if (!slot.isConnected) { listeners.delete(render); return; }
            slot.querySelector('[data-a="all"]').disabled = !url() || !o.all;
            slot.querySelector('[data-a="clear"]').style.display = url() ? '' : 'none';
            if (note) { st.className = 'gsx-st ' + (note.cls || ''); st.textContent = note.txt; return; }
            const n = queue().length, last = read(K_LAST, 0), err = read(K_ERR, null);
            let txt, cls = '';
            if (!url()) txt = '아직 연결 안 됨 — 기록은 이 기기에만 저장돼요. (엑셀 내보내기는 그대로 쓸 수 있어요)';
            else if (sending) txt = '⏳ 시트로 보내는 중이에요…';
            else if (n && err) { txt = `⚠️ 못 보낸 기록 ${n}회차 — ${err}. 인터넷이 되면 다시 보내요.`; cls = 'bad'; }
            else if (n) txt = `⏳ 보낼 기록 ${n}회차가 기다리는 중이에요.`;
            else { txt = '✅ 연결됨' + (last ? ` · 마지막으로 보낸 때 ${hm(last)}` : '') + ' · 못 보낸 기록 없음'; cls = 'good'; }
            st.className = 'gsx-st ' + cls; st.textContent = txt;
        }
        listeners.add(render); render();
        const say = (txt, cls, ms) => { note = { txt, cls }; render(); clearTimeout(say._t); say._t = setTimeout(() => { note = null; render(); }, ms || 6000); };

        slot.addEventListener('click', async e => {
            const b = e.target.closest('[data-a]'); if (!b) return;
            const a = b.dataset.a;
            if (a === 'save') {
                const c = check(inp.value);
                if (!c.ok) { say('❌ ' + c.msg, 'bad'); return; }
                if (!c.url) { write(K_URL, ''); note = null; render(); return; }
                write(K_URL, c.url); inp.value = c.url;
                b.disabled = true; say('⏳ 연결을 확인하는 중이에요…', '', 30000);
                try {
                    const j = await post({ test: true, app: o.app });
                    say(`✅ 연결됐어요! 시트 '${j.sheet || ''}'에 '연결 확인' 탭이 생겼는지 보세요.`, 'good', 9000);
                    flush();
                } catch (err) {
                    say('❌ 연결이 안 돼요. 주소를 다시 확인하고, 배포할 때 액세스 권한을 "모든 사용자"로 했는지 봐 주세요. (' + plain(err) + ')', 'bad', 15000);
                } finally { b.disabled = false; }
            } else if (a === 'all') {
                if (!url() || !o.all) return;
                const items = o.all() || [];
                if (!items.length) { say('보낼 기록이 없어요.', '', 4000); return; }
                const q = queue(); items.forEach(it => { if (it.rows && it.rows.length) q.push(it); });
                write(K_Q, q.slice(-Q_MAX));
                say(`⬆️ ${items.length}회차를 보내요. 이미 시트에 있는 기록은 다시 적지 않아요.`, '', 5000);
                flush();
            } else if (a === 'clear') {
                if (!confirm('이 기기의 구글 시트 연결을 끊을까요?\n(시트에 이미 저장된 기록은 그대로 있어요)')) return;
                write(K_URL, ''); write(K_Q, []); write(K_ERR, null); inp.value = ''; note = null; render();
            }
        });
        flush();
    }

    window.GasSync = { send, panel, flush, url, check };
})();
