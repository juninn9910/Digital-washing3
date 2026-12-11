/* ════════════════════════════════════════════════════════════
 *  한국어 읽어 주기(음성 안내)   · 양치하기 · 머리 감기 공통
 *
 *  어느 기기(PC·태블릿·휴대폰)에서든 한국어 음성으로 읽게 단단히 맞춥니다.
 *   · 기기에 깔린 음성 중 한국어 음성만 골라 씀 (ko-KR · ko_KR · kor · 이름에 '한국어/Korean')
 *     외국어 음성은 절대 고르지 않음 → 한국어 음성이 없으면 lang='ko-KR'만 주고 기기에 맡김
 *   · 태블릿은 음성 목록이 늦게 들어옴 → 목록이 올 때까지 잠깐 기다렸다가 읽고, 들어오면 다시 고름
 *   · 고른 음성이 실패하면(인터넷 음성이 끊김 등) 다음 한국어 음성으로 바로 다시 읽음
 *   · 이 기기에 한국어 음성이 아예 없으면 선생님께 설치 방법을 한 번 알려 줌
 *
 *  사용법
 *    KoVoice.speak(글, {volume:0~1, rate, pitch, interrupt:true})
 *    KoVoice.info()  → {voice:'고른 음성 이름', hasKorean, total}
 * ════════════════════════════════════════════════════════════ */
(function () {
    'use strict';
    const synth = window.speechSynthesis || null;
    const bad = new Set();            // 이번에 실패한 음성(다음엔 건너뜀)
    let seq = 0, warned = false;

    const normLang = l => String(l || '').replace(/_/g, '-');
    function isKo(v) {
        const l = normLang(v.lang).toLowerCase();
        return l === 'ko' || l.startsWith('ko-') || l.startsWith('kor') || /korean|한국/i.test(v.name || '');
    }
    // 좋은 음성 먼저: 구글·프리미엄(자연스러운) → 이름 있는 한국어 음성 → 기기 안 음성
    function score(v) {
        const n = v.name || '';
        let s = 0;
        if (/google/i.test(n)) s += 40;
        if (/premium|enhanced|natural|neural|프리미엄|향상/i.test(n)) s += 30;
        if (/yuna|유나|sora|heami|sunhi|injoon|seoyeon|jinho/i.test(n)) s += 10;
        if (normLang(v.lang).toLowerCase() === 'ko-kr') s += 3;
        if (v.localService) s += 2;
        return s;
    }
    function voices() { try { return synth ? synth.getVoices() || [] : []; } catch (e) { return []; } }
    function candidates() {
        return voices().filter(v => isKo(v) && !bad.has(v.voiceURI || v.name))
                       .sort((a, b) => score(b) - score(a));
    }

    // 목록이 늦게 오는 기기(아이패드 등): 들어올 때마다 다시 확인
    if (synth) {
        try { synth.addEventListener('voiceschanged', () => voices()); } catch (e) {}
        let n = 0; const iv = setInterval(() => { if (voices().length || ++n > 40) clearInterval(iv); }, 250);
    }

    function speak(text, o) {
        o = o || {};
        if (!synth || !text) return;
        const my = ++seq;
        if (o.interrupt !== false) { try { synth.cancel(); } catch (e) {} }
        const go = () => {
            if (my !== seq && o.interrupt !== false) return;   // 기다리는 사이 새 안내가 나오면 옛 안내는 버림
            const list = candidates();
            let i = 0;
            const say = () => {
                const v = list[i] || null;
                const u = new SpeechSynthesisUtterance(text);
                // 한국어 음성이 없어도 '한국어로'라고 알려 줌 ('kor-KOR' 같은 이름표는 표준 'ko-KR'로)
                u.lang = v && /^ko(-|$)/i.test(normLang(v.lang)) ? normLang(v.lang) : 'ko-KR';
                if (v) u.voice = v;
                u.rate = o.rate || 1.0; u.pitch = o.pitch || 1.1;
                u.volume = o.volume == null ? 1 : o.volume;
                u.onerror = e => {
                    if (!e || e.error === 'interrupted' || e.error === 'canceled') return;
                    if (v) bad.add(v.voiceURI || v.name);
                    if (++i < list.length && my === seq) say();   // 다음 한국어 음성으로 다시
                };
                try { synth.speak(u); } catch (e) {}
            };
            say();
            if (!list.length) noticeNoKorean();
        };
        if (voices().length) go();
        else {   // 음성 목록이 아직 안 왔으면 1.5초까지 기다렸다가 읽음
            let n = 0;
            const iv = setInterval(() => { if (voices().length || ++n >= 10) { clearInterval(iv); go(); } }, 150);
        }
    }

    // 한국어 음성이 없는 기기: 선생님께 한 번만 설치 방법 안내 (아래쪽 작은 띠, 닫기 가능)
    function noticeNoKorean() {
        if (warned) return;
        if (!voices().length) return;          // 목록이 아예 없으면(아직 로딩) 섣불리 안내하지 않음
        warned = true;
        const ua = navigator.userAgent;
        const apple = /iPad|iPhone|Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
        const how = apple
            ? '설정 → 손쉬운 사용 → 읽기 및 말하기 → 음성 → <b>한국어</b> 음성을 내려받아 주세요.'
            : '설정 → 일반(일반 관리) → 언어 및 입력 → <b>텍스트 음성 변환(TTS)</b> → 기본 엔진의 언어를 <b>한국어</b>로 하고 음성 데이터를 설치해 주세요.';
        const d = document.createElement('div');
        d.setAttribute('role', 'status');
        d.style.cssText = 'position:fixed;left:50%;bottom:1rem;transform:translateX(-50%);z-index:9999;max-width:calc(100% - 2rem);'
            + 'background:#fff8e1;color:#5d4300;border:0.1875rem solid #ffb300;border-radius:1rem;padding:0.75rem 2.75rem 0.75rem 1rem;'
            + 'box-shadow:0 0.5rem 1.5rem rgba(0,0,0,0.25);font-size:0.95rem;line-height:1.5;word-break:keep-all;';
        d.innerHTML = '🔈 이 기기에 <b>한국어 읽어 주기 음성</b>이 없어서 다른 나라 말 음성으로 읽을 수 있어요.<br>' + how
            + '<button type="button" aria-label="닫기" style="position:absolute;top:0.375rem;right:0.5rem;border:none;background:none;font-size:1.25rem;cursor:pointer;color:#8d6e00">✕</button>';
        d.querySelector('button').onclick = () => d.remove();
        document.body.appendChild(d);
    }

    function info() {
        const c = candidates();
        return { voice: c[0] ? c[0].name + ' (' + c[0].lang + ')' : '', hasKorean: c.length > 0, total: voices().length };
    }

    window.KoVoice = { speak, info, cancel() { if (synth) try { synth.cancel(); } catch (e) {} } };
})();
