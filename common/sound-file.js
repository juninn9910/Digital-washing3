/* ════════════════════════════════════════════════════════════
 *  실제 소리 파일 반복 재생   · 양치하기 · 머리 감기 공통
 *
 *  · 칫솔질·거품·물·드라이기처럼 계속 나는 소리를 녹음 파일로 들려줍니다.
 *  · 파일이 없거나 읽지 못하면 play()가 false를 돌려주므로,
 *    부르는 쪽에서 원래의 합성 소리로 대신합니다.
 *  · <audio> 방식이라 파일 경로(file://)로 열어도 동작합니다.
 *
 *  사용법
 *    const s = SoundFile.loop('../common/sounds/brush.mp3', 0.6);
 *    s.play(음량 0~1)  → 재생 중이면 음량만 바꿈. 재생할 수 없으면 false
 *    s.stop()          → 부드럽게 줄이며 멈춤
 * ════════════════════════════════════════════════════════════ */
(function () {
    'use strict';
    const all = [];

    function loop(src, baseVol) {
        const a = new Audio();
        a.src = src; a.loop = true; a.preload = 'auto';
        const p = { ok: true, playing: false, vol: baseVol == null ? 0.6 : baseVol };
        let fade = null;
        a.addEventListener('error', () => { p.ok = false; p.playing = false; });

        function fadeTo(target, ms, done) {
            clearInterval(fade);
            const steps = Math.max(1, Math.round(ms / 30)), from = a.volume;
            let i = 0;
            fade = setInterval(() => {
                i++;
                try { a.volume = Math.max(0, Math.min(1, from + (target - from) * i / steps)); } catch (e) {}
                if (i >= steps) { clearInterval(fade); fade = null; if (done) done(); }
            }, 30);
        }

        p.play = v => {
            if (!p.ok) return false;
            if (v != null) p.vol = Math.max(0, Math.min(1, v));
            if (p.playing) { if (!fade) try { a.volume = p.vol; } catch (e) {} return true; }
            p.playing = true;
            try { a.volume = 0; } catch (e) {}
            const pr = a.play();
            if (pr && pr.catch) pr.catch(() => { p.playing = false; });
            fadeTo(p.vol, 150);
            return true;
        };
        p.stop = () => {
            if (!p.playing) return;
            p.playing = false;
            fadeTo(0, 200, () => { if (!p.playing) a.pause(); });
        };
        a._p = p;
        all.push(a);
        return p;
    }

    // 아이패드 등: 첫 터치 때 한 번 소리 없이 재생해 두어야 나중에 바로 소리가 남
    function unlock() {
        all.forEach(a => {
            if (!a.paused) return;
            a.muted = true;
            const pr = a.play();
            const back = () => { if (!(a._p && a._p.playing)) a.pause(); a.muted = false; };   // 그사이 실제 재생이 시작됐으면 멈추지 않음
            if (pr && pr.then) pr.then(back).catch(() => { a.muted = false; });
            else back();
        });
    }
    ['pointerdown', 'touchend', 'keydown'].forEach(ev =>
        document.addEventListener(ev, unlock, { once: true, capture: true }));

    window.SoundFile = { loop };
})();
