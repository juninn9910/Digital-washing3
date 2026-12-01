/* ════════════════════════════════════════════════════════════
 *  구글 시트 자동 저장 (구글 Apps Script 웹 앱) · 양치·머리 감기 공통
 *
 *  · 선생님이 [교사용 데이터] 화면에 웹 앱 주소(…/exec)를 넣으면, 한 회차가 저장될 때마다
 *    그 기록을 시트로 보냅니다. 주소가 없으면 아무것도 보내지 않습니다.
 *  · 시트에는 학생 이름마다 탭이 생기고, 그 학생의 양치·머리 감기 기록이 함께 쌓입니다(GasSync.HEADER 칸).
 *  · 주소는 이 기기에 한 번만 저장(dw_gas_url) → 양치·머리 감기 모두 같은 시트로 보냄
 *  · 인터넷이 끊겨 못 보낸 기록은 기기에 모아 두었다가(dw_gas_queue) 다음에 다시 보냅니다.
 *
 *  보내는 방법 (구글이 다른 사이트에서 대답을 '읽는 것'을 막아도 되도록)
 *   ① 기록은 POST로 보내기만 하고(no-cors: 대답을 읽지 않음)
 *   ② 시트에 정말 적혔는지는 <script>로 주소?check=… 를 불러 확인(JSONP, 시트 코드가 cb(…)로 대답)
 *   ③ 안 적혔으면 이 기기의 구글 로그인을 붙여 한 번 더(학교 계정처럼 로그인이 필요한 배포 대비)
 *   같은 기록이 두 번 가도 시트 코드가 첫 칸(시각)으로 확인해 한 번만 적습니다.
 *  · 시트 쪽 코드와 연결 순서: 사용 설명서 '☁️ 구글 시트' 칸
 *
 *  GasSync.send({sheet, rows, id})   — 기록 1회차 보내기 (주소가 없으면 무시)
 *  GasSync.tab(이름) · GasSync.when(ISO 시각) · GasSync.HEADER  — 앱에서 줄을 만들 때 씀
 *  GasSync.panel(칸 요소, {app, main, deep, line, soft, font, all})
 *     — 교사용 데이터 화면의 설정 칸. all() = 지금까지 기록 전체 [{sheet, rows, id}]
 * ════════════════════════════════════════════════════════════ */
(function () {
    'use strict';
    const K_URL = 'dw_gas_url', K_Q = 'dw_gas_queue', K_LAST = 'dw_gas_last', K_ERR = 'dw_gas_err';
    const Q_MAX = 500;
    /* 시트 한 줄의 칸 (학생 탭 공통 — 양치에 없는 칸·머리 감기에 없는 칸은 비워 둠) */
    const HEADER = ['시각', '활동', '모드', '번호', '단계·구간', '움직인시간(초)', '멈춘시간(초)', '멈춤안내횟수',
        '걸린시간(초)', '오류횟수', '촉진횟수', '부위·구간시간(초)', '연습부위', '연습시간(초)', '반복횟수',
        '민감도', '시작대기(초)', '건너뛴단계', '완주여부'];
    const CHECK_SHEET = '연결 확인', CHECK_HEADER = ['보낸 시각', '활동'];

    const read = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
    const write = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
    const url = () => read(K_URL, '');
    const queue = () => read(K_Q, []);
    const listeners = new Set();
    const emit = () => listeners.forEach(f => { try { f(); } catch (e) {} });
    const sleep = ms => new Promise(r => setTimeout(r, ms));

    /* 학생 이름 → 시트 탭 이름 (탭 이름에 못 쓰는 글자는 빈칸으로) */
    function tab(name) {
        const s = String(name || '').replace(/[:\\\/?*\[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
        return s || '이름 없음';
    }
    /* 시각을 한국 시각 글자로: 2026-11-30 16:42:31 (첫 칸 — 같은 기록 확인용으로도 씀) */
    function when(iso) {
        const d = new Date(iso), p = n => String(n).padStart(2, '0');
        if (isNaN(d)) return String(iso || '');
        return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
    }

    /* 주소 확인: 구글 Apps Script 웹 앱 배포 주소(…/exec)만 받음 */
    function check(u) {
        u = (u || '').trim();
        if (!u) return { ok: true, url: '' };
        if (/docs\.google\.com\/spreadsheets/.test(u)) return { ok: false, msg: '이건 시트 주소예요. Apps Script에서 [배포] → [새 배포] → 웹 앱으로 받은 …/exec 주소를 넣어 주세요.' };
        if (!/^https:\/\/script\.google\.com\//.test(u)) return { ok: false, msg: 'https://script.google.com/ 으로 시작하는 웹 앱 주소를 넣어 주세요.' };
        if (/\/dev(\?.*)?$/.test(u)) return { ok: false, msg: '…/dev 주소는 시험용이에요. [배포] → [새 배포]로 받은 …/exec 주소를 넣어 주세요.' };
        u = u.replace(/[?#].*$/, '');
        if (!/\/exec$/.test(u)) return { ok: false, msg: '웹 앱 주소는 …/exec 로 끝나요. 주소를 다시 복사해 주세요.' };
        return { ok: true, url: u };
    }
    /* 학교(워크스페이스) 계정 주소 …/a/macros/학교/s/… → 일반 주소 …/macros/s/… (같은 배포) */
    const plainUrl = u => u.replace(/^https:\/\/script\.google\.com\/a\/macros\/[^/]+\/s\//, 'https://script.google.com/macros/s/');

    /* 오류를 쉬운 말로 */
    function plain(e) {
        if (navigator.onLine === false) return '인터넷에 연결되지 않았어요';
        if (e && e.kind === 'reach') return '시트 주소에서 대답이 없어요(배포 설정 확인)';
        if (e && e.kind === 'notwritten') return '보냈지만 시트에 적히지 않았어요(배포 설정 확인)';
        if (e instanceof TypeError) return '인터넷에 연결되지 않았거나 시트 주소에 닿지 못했어요';
        return String(e && e.message || e);
    }
    const err = (kind, msg) => Object.assign(new Error(msg || kind), { kind });

    /* ② 확인: <script>로 불러 시트 코드의 대답 cb({...})을 받음 */
    let cbN = 0;
    function ask(params, base, ms) {
        return new Promise((resolve, reject) => {
            const u = base || url();
            if (!u) { reject(err('nourl', '주소가 없어요')); return; }
            const name = '__dwGas' + Date.now() + '_' + (cbN++);
            const s = document.createElement('script');
            let done = false, t = 0;
            const end = (ok, v) => {
                if (done) return; done = true; clearTimeout(t);
                try { delete window[name]; } catch (e) { window[name] = undefined; }
                s.remove(); ok ? resolve(v) : reject(v);
            };
            window[name] = data => end(true, data || {});
            s.onerror = () => end(false, err('reach'));                       // 주소가 틀림·로그인 화면·인터넷 끊김
            s.onload = () => setTimeout(() => end(false, err('reach')), 100); // 불러왔는데 대답이 없음(예전 코드 등)
            t = setTimeout(() => end(false, err('reach')), ms || 20000);
            const q = new URLSearchParams(Object.assign({}, params, { cb: name, _: Date.now() }));
            s.src = u + '?' + q.toString();
            document.head.appendChild(s);
        });
    }
    /* ① 보내기: 대답은 읽지 않음 */
    function post(item, withLogin, base) {
        return fetch(base || url(), {
            method: 'POST', mode: 'no-cors', credentials: withLogin ? 'include' : 'omit',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({ sheet: item.sheet, header: item.header || HEADER, rows: item.rows, id: item.id })
        });
    }
    /* 한 회차 보내고 시트에 적혔는지 확인 (안 되면 로그인 붙여 한 번 더) */
    async function deliver(item, base) {
        for (const withLogin of [false, true]) {
            await post(item, withLogin, base);
            let r = null;
            for (let i = 0; i < 2 && !(r && r.found); i++) {
                if (i) await sleep(1500);
                r = await ask({ check: item.id, sheet: item.sheet }, base);
                if (r && r.ok === false) throw new Error(r.error || '시트 코드 오류');
            }
            if (r && r.found) return true;
        }
        throw err('notwritten');
    }

    let sending = false;
    async function flush() {
        if (sending || !url() || !queue().length) { emit(); return; }
        if (navigator.onLine === false) { write(K_ERR, '인터넷에 연결되지 않았어요'); emit(); return; }
        sending = true; emit();
        try {
            while (queue().length) {
                const item = queue()[0];
                try { await deliver(item); }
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

    /* 연결이 안 될 때 원인 찾기: 주소의 대답을 직접 읽어 봄 (로그인 없이 — 학생 기기와 같은 조건)
       'old'     대답은 하지만 확인 방식(cb)을 모름 → 예전 코드가 배포돼 있음
       'blocked' 대답을 못 읽음 → 권한 허용 안 함 · 액세스 권한이 '모든 사용자'가 아님 · 주소 틀림 */
    async function diagnose(base) {
        if (navigator.onLine === false) return 'offline';
        try {
            const r = await fetch(base + '?ping=1&_=' + Date.now(), { credentials: 'omit' });
            const t = await r.text();
            return /"ok"\s*:\s*true/.test(t) ? 'old' : 'blocked';
        } catch (e) { return 'blocked'; }
    }
    const WHY = {
        offline: '❌ 인터넷에 연결되지 않았어요. 인터넷이 되면 다시 눌러 주세요.',
        old: '❌ 시트에 예전 코드가 배포돼 있어요.\n· 사용 설명서 ☁️ 구글 시트의 새 코드로 통째로 바꾸고 💾 저장\n· [배포] → [배포 관리] → ✏️ → 버전 "새 버전" → [배포] (주소는 그대로)',
        blocked: '❌ 시트 주소가 막혀 있어요. 웹 앱 주소를 크롬 주소창에 붙여 넣어 열어 보세요.\n· "Authorization needed(권한 필요)"가 나오면 → 권한 검토 → 고급 → …(으)로 이동 → 허용\n· 로그인 화면이나 "권한 없음"이 나오면 → [배포 관리]에서 실행 계정 "나", 액세스 권한 "모든 사용자"로 바꾸고 새 버전 배포\n· "파일을 열 수 없음"이면 → 웹 앱 주소를 다시 복사'
    };

    /* 연결 확인: ① 시트 코드가 대답하는지 → ② '연결 확인' 탭에 한 줄 적어 보고 적혔는지 확인 */
    async function test(app, base) {
        const hi = await ask({ ping: 1 }, base, 15000);
        if (!hi || hi.ok === false) throw new Error((hi && hi.error) || '시트 코드 오류');
        const stamp = when(new Date().toISOString());
        await deliver({ sheet: CHECK_SHEET, header: CHECK_HEADER, rows: [[stamp, app || '']], id: stamp }, base);
        return hi;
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
.gsx-st{font-size:0.95rem;line-height:1.5;color:${o.deep};background:${o.soft};border-radius:0.75rem;padding:0.5rem 0.75rem;word-break:keep-all;white-space:pre-line;}
.gsx-st.bad{background:#fdecea;color:#a14845;}
.gsx-st.good{background:#e6f6ee;color:#1d7a52;}`;
        document.head.appendChild(s);
    }
    const hm = t => { const d = new Date(t); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0'); };
    const HELP = '\n· 주소가 …/exec 로 끝나는지\n· 배포할 때 액세스 권한을 "모든 사용자"로 했는지 (“Google 계정이 있는 모든 사용자” 아님)\n· 설명서의 새 코드로 바꾼 뒤 [배포 관리] → 새 버전으로 다시 배포했는지';

    function panel(slot, opt) {
        if (!slot) return;
        const o = Object.assign({ app: '', main: '#26a69a', deep: '#0f3d3e', line: '#cfe7e3', soft: '#f4fbfa', font: "'Body',sans-serif", all: null }, opt || {});
        css(o);
        slot.innerHTML = `
<div class="gsx">
  <div class="gsx-desc">웹 앱 주소를 넣으면 한 번 할 때마다 기록이 <b>구글 시트에 자동으로</b> 저장돼요. 학생 이름마다 탭이 생기고 양치·머리 감기 기록이 함께 쌓여요. (연결 방법: 사용 설명서 ☁️ 구글 시트)</div>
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
            slot.querySelector('[data-a="all"]').disabled = !url() || !o.all;
            slot.querySelector('[data-a="clear"]').style.display = url() ? '' : 'none';
            if (note) { st.className = 'gsx-st ' + (note.cls || ''); st.textContent = note.txt; return; }
            const n = queue().length, last = read(K_LAST, 0), e = read(K_ERR, null);
            let txt, cls = '';
            if (!url()) txt = '아직 연결 안 됨 — 기록은 이 기기에만 저장돼요. (엑셀 내보내기는 그대로 쓸 수 있어요)';
            else if (sending) txt = '⏳ 시트로 보내는 중이에요…';
            else if (n && e) { txt = `⚠️ 못 보낸 기록 ${n}회차 — ${e}. 인터넷이 되면 다시 보내요.`; cls = 'bad'; }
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
                if (!c.ok) { say('❌ ' + c.msg, 'bad', 12000); return; }
                if (!c.url) { write(K_URL, ''); note = null; render(); return; }
                inp.value = c.url;
                b.disabled = true; say('⏳ 연결을 확인하는 중이에요… (최대 30초)', '', 60000);
                let ok = null, lastErr = null;
                const tries = [c.url]; if (plainUrl(c.url) !== c.url) tries.push(plainUrl(c.url));
                for (const u of tries) {
                    try { ok = { hi: await test(o.app, u), u }; break; } catch (er) { lastErr = er; }
                }
                b.disabled = false;
                if (ok) {
                    write(K_URL, ok.u); write(K_ERR, null); inp.value = ok.u;
                    say(`✅ 연결됐어요! 시트 '${ok.hi.sheet || ''}'에 '연결 확인' 탭이 생겼어요. 이제 학생 이름마다 탭이 생기며 기록이 쌓여요.`, 'good', 12000);
                    flush();
                } else {
                    write(K_URL, c.url);    // 주소는 저장해 두고(인터넷이 돌아오면 다시 보냄) 원인을 알려 줌
                    const why = (lastErr && lastErr.kind === 'reach') ? await diagnose(c.url) : null;
                    say(why ? WHY[why] : '❌ 연결이 안 돼요 — ' + plain(lastErr) + '.' + HELP, 'bad', 60000);
                }
            } else if (a === 'all') {
                if (!url() || !o.all) return;
                const items = (o.all() || []).filter(it => it.rows && it.rows.length);
                if (!items.length) { say('보낼 기록이 없어요.', '', 4000); return; }
                const q = queue(); items.forEach(it => q.push(it));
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

    window.GasSync = { send, panel, flush, url, check, tab, when, HEADER };
})();
