/* Vetrata — audio generativo con Web Audio (nessun file esterno) */
(function () {
    'use strict';
    const PENTA = [0, 2, 4, 7, 9];
    let ctx = null, master, bus, pad = [], padGain, energy = 0, target = 0, muted = false, lastBloom = 0;

    function ensure() {
        if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
        const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
        ctx = new AC();
        master = ctx.createGain(); master.gain.value = muted ? 0 : 0.7;
        const comp = ctx.createDynamicsCompressor(); master.connect(comp); comp.connect(ctx.destination);
        bus = ctx.createGain(); bus.connect(master);
        const send = ctx.createGain(); send.gain.value = 0.35;
        const d = ctx.createDelay(1.5); d.delayTime.value = 0.38;
        const fb = ctx.createGain(); fb.gain.value = 0.42;
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
        bus.connect(send); send.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(master);
        // pad: accordo aperto che respira con la quantità di luce
        padGain = ctx.createGain(); padGain.gain.value = 0;
        const flt = ctx.createBiquadFilter(); flt.type = 'lowpass'; flt.frequency.value = 500; flt.Q.value = 0.6;
        padGain.connect(flt); flt.connect(bus);
        [110, 164.81, 220, 277.18, 329.63].forEach((f, i) => {
            const o = ctx.createOscillator(); o.type = i % 2 ? 'sine' : 'triangle'; o.frequency.value = f; o.detune.value = (i - 2) * 6;
            const g = ctx.createGain(); g.gain.value = 0.14 / (1 + i * 0.3);
            const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.07 + i * 0.03; lg.gain.value = 0.05;
            lfo.connect(lg); lg.connect(g.gain); lfo.start();
            o.connect(g); g.connect(padGain); o.start(); pad.push(o);
        });
        padFlt = flt;
        return ctx;
    }
    let padFlt = null;
    function tone(f, dur, vol, type, delay) {
        if (!ensure()) return;
        const t0 = ctx.currentTime + (delay || 0), o = ctx.createOscillator(), g = ctx.createGain();
        o.type = type || 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        o.connect(g); g.connect(bus); o.start(t0); o.stop(t0 + dur + 0.05);
    }
    // campanello (colore -> altezza)
    function bloom(k) {
        if (!ensure()) return;
        const now = ctx.currentTime; if (now - lastBloom < 0.08) return; lastBloom = now;
        const f = 440 * Math.pow(2, PENTA[((k % 5) + 5) % 5] / 12) * (k > 4 ? 2 : 1);
        tone(f, 2.2, 0.16, 'sine'); tone(f * 2.76, 0.9, 0.05, 'sine'); tone(f * 4.1, 0.4, 0.025, 'sine');
    }
    function place() { tone(660, 0.18, 0.06, 'triangle'); }
    function click() { tone(900, 0.05, 0.03, 'square'); }
    function remove() { tone(300, 0.15, 0.06, 'triangle'); }
    function win() { [0, 2, 4, 7, 9].forEach((n, i) => tone(440 * Math.pow(2, n / 12), 1.6, 0.12, 'sine', i * 0.11)); }
    // energia 0..1 = quanta luce c'è in scena
    function setEnergy(e) { target = Math.max(0, Math.min(1, e)); }
    setInterval(() => {
        if (!ctx || !padGain) return;
        energy += (target - energy) * 0.1;
        padGain.gain.setTargetAtTime(muted ? 0 : 0.25 * energy, ctx.currentTime, 0.3);
        padFlt.frequency.setTargetAtTime(350 + 900 * energy, ctx.currentTime, 0.3);
    }, 100);
    function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.7; }
    window.VAudio = { ensure, bloom, place, click, remove, win, setEnergy, setMuted, isMuted: () => muted };
})();
