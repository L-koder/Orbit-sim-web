/**
 * Orbit Sim 2D — Canvas Renderer, Dynamic Camera, Controls & FX Integration
 */
(() => {
    const canvas = document.getElementById('simCanvas');
    const ctx = canvas.getContext('2d');
    const fx = new SoundFX();

    // ─── DOM Elements ───
    const altNum = document.getElementById('altNum');
    const altRange = document.getElementById('altRange');
    const velNum = document.getElementById('velNum');
    const velRange = document.getElementById('velRange');
    const angNum = document.getElementById('angNum');
    const angRange = document.getElementById('angRange');

    const launchBtn = document.getElementById('launchBtn');
    const pauseBtn = document.getElementById('pauseBtn');
    const resetBtn = document.getElementById('resetBtn');
    const burnStepSelect = document.getElementById('burnStepSelect');
    const circularizeBtn = document.getElementById('circularizeBtn');

    const camEarthBtn = document.getElementById('camEarthBtn');
    const camFollowBtn = document.getElementById('camFollowBtn');
    const camFitBtn = document.getElementById('camFitBtn');
    const zoomInBtn = document.getElementById('zoomInBtn');
    const zoomOutBtn = document.getElementById('zoomOutBtn');
    const resetViewBtn = document.getElementById('resetViewBtn');
    const toggleRefRings = document.getElementById('toggleRefRings');
    const togglePredicted = document.getElementById('togglePredicted');

    const muteBtn = document.getElementById('muteBtn');
    const volumeSlider = document.getElementById('volumeSlider');

    const regimeBadge = document.getElementById('regimeBadge');
    const refVelHint = document.getElementById('refVelHint');
    const simTimeVal = document.getElementById('simTimeVal');
    const dvUsedVal = document.getElementById('dvUsedVal');
    const scaleBar = document.getElementById('scaleBar');
    const scaleLabel = document.getElementById('scaleLabel');
    const flightLog = document.getElementById('flightLog');

    const tAlt = document.getElementById('tAlt');
    const tVel = document.getElementById('tVel');
    const tAp = document.getElementById('tAp');
    const tPe = document.getElementById('tPe');
    const tEcc = document.getElementById('tEcc');
    const tPeriod = document.getElementById('tPeriod');

    // ─── Starfield Background ───
    const stars = Array.from({ length: 220 }, () => ({
        nx: Math.random(),
        ny: Math.random(),
        r: Math.random() * 1.4 + 0.3,
        alpha: Math.random() * 0.65 + 0.2
    }));

    // ─── Simulation State ───
    const state = {
        phase: 'ready', // 'ready' | 'running' | 'paused' | 'crashed'
        pos: { x: 0, y: PHYSICS.R_EARTH },
        vel: { x: 8.2, y: 0 },
        simTimeSec: 0,
        timeWarp: 200,
        dvUsed: 0,
        trail: [],
        particles: [],
        lastRegime: null,
        activeThrustDir: null,
        activeThrustTimer: 0
    };

    // ─── Dynamic Camera State (km & px/km) ───
    const cam = {
        x: 0,
        y: 0,
        pxPerKm: 0.022,
        targetPxPerKm: 0.022,
        mode: 'earth', // 'earth' | 'follow' | 'fit' | 'manual'
        dragging: false,
        lastMouseX: 0,
        lastMouseY: 0
    };

    let viewW = 800;
    let viewH = 600;

    function resizeCanvas() {
        const rect = canvas.parentElement.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        viewW = rect.width;
        viewH = rect.height;
        canvas.width = Math.max(1, Math.floor(viewW * dpr));
        canvas.height = Math.max(1, Math.floor(viewH * dpr));
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function getDefaultEarthZoom() {
        const minDim = Math.min(viewW, viewH);
        return (minDim * 0.22) / PHYSICS.R_EARTH;
    }

    function worldToScreen(wx, wy) {
        return {
            x: viewW * 0.5 + (wx - cam.x) * cam.pxPerKm,
            y: viewH * 0.5 - (wy - cam.y) * cam.pxPerKm
        };
    }

    function screenToWorld(sx, sy) {
        return {
            x: cam.x + (sx - viewW * 0.5) / cam.pxPerKm,
            y: cam.y - (sy - viewH * 0.5) / cam.pxPerKm
        };
    }

    function setCamMode(mode) {
        cam.mode = mode;
        [camEarthBtn, camFollowBtn, camFitBtn].forEach(b => b.classList.remove('active'));
        if (mode === 'earth') {
            camEarthBtn.classList.add('active');
            cam.x = 0;
            cam.y = 0;
            cam.targetPxPerKm = getDefaultEarthZoom();
        } else if (mode === 'follow') {
            camFollowBtn.classList.add('active');
        } else if (mode === 'fit') {
            camFitBtn.classList.add('active');
            fitOrbitToView();
        }
    }

    function fitOrbitToView() {
        const pred = samplePredictedConic(state.pos, state.vel, 400000);
        let minX = -PHYSICS.R_EARTH * 1.15;
        let maxX = PHYSICS.R_EARTH * 1.15;
        let minY = -PHYSICS.R_EARTH * 1.15;
        let maxY = PHYSICS.R_EARTH * 1.15;

        for (const pt of pred.points) {
            if (Math.hypot(pt.x, pt.y) > 180000) continue;
            if (pt.x < minX) minX = pt.x;
            if (pt.x > maxX) maxX = pt.x;
            if (pt.y < minY) minY = pt.y;
            if (pt.y > maxY) maxY = pt.y;
        }
        if (Math.hypot(state.pos.x, state.pos.y) < 180000) {
            minX = Math.min(minX, state.pos.x);
            maxX = Math.max(maxX, state.pos.x);
            minY = Math.min(minY, state.pos.y);
            maxY = Math.max(maxY, state.pos.y);
        }

        const spanX = Math.max(PHYSICS.R_EARTH * 2.5, (maxX - minX) * 1.28);
        const spanY = Math.max(PHYSICS.R_EARTH * 2.5, (maxY - minY) * 1.28);
        cam.x = (minX + maxX) * 0.5;
        cam.y = (minY + maxY) * 0.5;
        cam.targetPxPerKm = Math.max(
            0.0008,
            Math.min(2.5, Math.min(viewW / spanX, viewH / spanY))
        );
    }

    function zoomBy(factor, anchorSx = viewW * 0.5, anchorSy = viewH * 0.5) {
        const before = screenToWorld(anchorSx, anchorSy);
        const nextZoom = Math.max(0.0006, Math.min(4.0, cam.targetPxPerKm * factor));
        cam.pxPerKm = nextZoom;
        cam.targetPxPerKm = nextZoom;
        if (cam.mode !== 'follow') {
            const after = screenToWorld(anchorSx, anchorSy);
            cam.x += before.x - after.x;
            cam.y += before.y - after.y;
            if (cam.mode === 'fit') {
                cam.mode = 'manual';
                camFitBtn.classList.remove('active');
            }
        }
    }

    // ─── Flight Log Helper ───
    function addLog(msg, type = 'info') {
        const el = document.createElement('div');
        el.className = `log-entry ${type}`;
        const tStr = formatDuration(state.simTimeSec);
        el.textContent = `[T+${tStr}] ${msg}`;
        flightLog.prepend(el);
        while (flightLog.children.length > 35) {
            flightLog.removeChild(flightLog.lastChild);
        }
    }

    function formatDuration(totalSec) {
        if (!Number.isFinite(totalSec)) return '∞';
        const s = Math.max(0, Math.floor(totalSec));
        const hrs = Math.floor(s / 3600);
        const mins = Math.floor((s % 3600) / 60);
        const secs = s % 60;
        return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }

    function formatKm(km) {
        if (!Number.isFinite(km)) return 'Escape';
        if (Math.abs(km) >= 10000) return `${(km / 1000).toFixed(1)}k km`;
        return `${Math.round(km).toLocaleString()} km`;
    }

    // ─── Sync Launch Inputs ───
    function syncPair(numEl, rangeEl, minVal, maxVal) {
        numEl.addEventListener('input', () => {
            const v = parseFloat(numEl.value);
            if (!Number.isNaN(v)) {
                rangeEl.value = Math.max(parseFloat(rangeEl.min), Math.min(parseFloat(rangeEl.max), v));
                onLaunchParamsChanged();
            }
        });
        rangeEl.addEventListener('input', () => {
            numEl.value = rangeEl.value;
            onLaunchParamsChanged();
        });
    }

    function onLaunchParamsChanged() {
        const alt = Math.max(0, parseFloat(altNum.value) || 0);
        const vel = Math.max(0, parseFloat(velNum.value) || 0);
        const ang = Math.max(-90, Math.min(90, parseFloat(angNum.value) || 0));

        const refs = getReferenceVelocities(PHYSICS.R_EARTH + alt);
        refVelHint.innerHTML = `V<sub>circ</sub>: ${refs.vCirc.toFixed(2)} | V<sub>esc</sub>: ${refs.vEsc.toFixed(2)} km/s`;

        if (state.phase === 'ready') {
            const init = computeLaunchState(alt, vel, ang);
            state.pos = init.pos;
            state.vel = init.vel;
            if (cam.mode === 'fit') fitOrbitToView();
        }
    }

    syncPair(altNum, altRange);
    syncPair(velNum, velRange);
    syncPair(angNum, angRange);

    // ─── Presets ───
    document.querySelectorAll('.preset-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            fx.playClick(740);
            altNum.value = btn.dataset.alt;
            altRange.value = Math.min(parseFloat(altRange.max), parseFloat(btn.dataset.alt));
            velNum.value = btn.dataset.vel;
            velRange.value = btn.dataset.vel;
            angNum.value = btn.dataset.ang;
            angRange.value = btn.dataset.ang;
            resetSimulation(false);
            addLog(`Preset loaded: ${btn.textContent} (${btn.dataset.alt} km, ${btn.dataset.vel} km/s @ ${btn.dataset.ang}°)`, 'info');
        });
    });

    // ─── Launch / Pause / Reset ───
    function launchSimulation() {
        const alt = Math.max(0, parseFloat(altNum.value) || 0);
        const vel = Math.max(0, parseFloat(velNum.value) || 0);
        const ang = Math.max(-90, Math.min(90, parseFloat(angNum.value) || 0));

        const init = computeLaunchState(alt, vel, ang);
        state.pos = init.pos;
        state.vel = init.vel;
        state.simTimeSec = 0;
        state.dvUsed = 0;
        state.trail = [{ x: init.pos.x, y: init.pos.y }];
        state.particles = [];
        state.phase = 'running';

        const el = computeOrbitalElements(state.pos, state.vel);
        state.lastRegime = el.regime;

        pauseBtn.disabled = false;
        pauseBtn.textContent = '⏸ Pause';
        launchBtn.textContent = '🚀 Relaunch';

        fx.playLaunch();
        spawnBurst(state.pos, state.vel, 22, true);
        addLog(`Liftoff! Alt ${alt} km, Speed ${vel.toFixed(2)} km/s, Angle ${ang}°`, 'ok');

        if (cam.mode === 'fit') fitOrbitToView();
    }

    function togglePause() {
        if (state.phase === 'running') {
            state.phase = 'paused';
            pauseBtn.textContent = '▶ Resume';
            fx.stopContinuousThrust();
            fx.playClick(520);
            addLog('Simulation paused.', 'info');
        } else if (state.phase === 'paused') {
            state.phase = 'running';
            pauseBtn.textContent = '⏸ Pause';
            fx.playClick(680);
            addLog('Simulation resumed.', 'info');
        }
    }

    function resetSimulation(playSound = true) {
        if (playSound) fx.playClick(460);
        fx.stopContinuousThrust();
        state.phase = 'ready';
        state.simTimeSec = 0;
        state.dvUsed = 0;
        state.trail = [];
        state.particles = [];
        state.lastRegime = null;
        pauseBtn.disabled = true;
        pauseBtn.textContent = '⏸ Pause';
        launchBtn.textContent = '🚀 Launch';
        onLaunchParamsChanged();
    }

    launchBtn.addEventListener('click', launchSimulation);
    pauseBtn.addEventListener('click', togglePause);
    resetBtn.addEventListener('click', () => {
        resetSimulation(true);
        addLog('Reset to launch pad.', 'info');
    });

    // ─── In-Flight Delta-V Thrusters ───
    function getThrustVector(dir) {
        const r = Math.hypot(state.pos.x, state.pos.y) || 1;
        const v = Math.hypot(state.vel.x, state.vel.y);
        const rHatX = state.pos.x / r;
        const rHatY = state.pos.y / r;

        // Prograde fallback to local horizontal if velocity is near zero
        let pHatX = -rHatY;
        let pHatY = rHatX;
        if (v > 1e-4) {
            pHatX = state.vel.x / v;
            pHatY = state.vel.y / v;
        }

        switch (dir) {
            case 'prograde':   return { x: pHatX, y: pHatY };
            case 'retrograde': return { x: -pHatX, y: -pHatY };
            case 'radialOut':  return { x: rHatX, y: rHatY };
            case 'radialIn':   return { x: -rHatX, y: -rHatY };
            default:           return { x: 0, y: 0 };
        }
    }

    function applyBurn(dir, dvKmS, isContinuous = false) {
        if (state.phase === 'ready') {
            // Auto-launch if user fires thrusters from pad!
            launchSimulation();
        }
        if (state.phase === 'crashed') return;

        const vec = getThrustVector(dir);
        state.vel.x += vec.x * dvKmS;
        state.vel.y += vec.y * dvKmS;
        state.dvUsed += dvKmS;
        state.activeThrustDir = vec;
        state.activeThrustTimer = 0.16;

        // Spawn exhaust particles opposite thrust direction
        spawnBurst(state.pos, { x: -vec.x, y: -vec.y }, isContinuous ? 2 : 10, false);

        if (!isContinuous) {
            fx.playBurnImpulse(dvKmS);
            addLog(`Δv Burn (${dir}): ${dvKmS.toFixed(2)} km/s`, 'warn');
        }
        checkRegimeChange();
        if (cam.mode === 'fit') fitOrbitToView();
    }

    function circularizeOrbit() {
        if (state.phase === 'ready') launchSimulation();
        if (state.phase === 'crashed') return;

        const r = Math.hypot(state.pos.x, state.pos.y);
        const vCirc = Math.sqrt(PHYSICS.GM / r);
        const rHatX = state.pos.x / r;
        const rHatY = state.pos.y / r;

        // Two tangent unit vectors: clockwise (rHatY, -rHatX) vs ccw (-rHatY, rHatX)
        const cwX = rHatY, cwY = -rHatX;
        const dotCw = state.vel.x * cwX + state.vel.y * cwY;
        const sign = dotCw >= 0 ? 1 : -1;

        const targetVx = sign * cwX * vCirc;
        const targetVy = sign * cwY * vCirc;
        const dv = Math.hypot(targetVx - state.vel.x, targetVy - state.vel.y);

        state.vel.x = targetVx;
        state.vel.y = targetVy;
        state.dvUsed += dv;

        fx.playBurnImpulse(Math.min(2, dv));
        spawnBurst(state.pos, { x: -targetVx, y: -targetVy }, 16, false);
        addLog(`Circularized at ${Math.round(r - PHYSICS.R_EARTH)} km (Δv ${dv.toFixed(2)} km/s)`, 'ok');
        checkRegimeChange();
        if (cam.mode === 'fit') fitOrbitToView();
    }

    circularizeBtn.addEventListener('click', circularizeOrbit);

    // Hold-vs-Click support for thruster buttons
    let holdInterval = null;
    let holdDir = null;
    let holdStartMs = 0;

    function startHoldThrust(dir, btnEl) {
        if (state.phase === 'crashed') return;
        holdDir = dir;
        holdStartMs = performance.now();
        btnEl.classList.add('firing');

        clearInterval(holdInterval);
        holdInterval = setInterval(() => {
            if (performance.now() - holdStartMs > 180) {
                fx.startContinuousThrust();
                const step = parseFloat(burnStepSelect.value);
                applyBurn(dir, step * 0.08, true);
            }
        }, 30);
    }

    function stopHoldThrust() {
        if (!holdDir) return;
        const dir = holdDir;
        const elapsed = performance.now() - holdStartMs;
        holdDir = null;
        clearInterval(holdInterval);
        holdInterval = null;
        fx.stopContinuousThrust();
        document.querySelectorAll('.thrust-btn').forEach(b => b.classList.remove('firing'));

        if (elapsed <= 180) {
            const step = parseFloat(burnStepSelect.value);
            applyBurn(dir, step, false);
        } else {
            addLog(`Continuous burn (${dir}) completed.`, 'warn');
        }
    }

    document.querySelectorAll('.thrust-btn[data-dir]').forEach(btn => {
        const dir = btn.dataset.dir;
        btn.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            startHoldThrust(dir, btn);
        });
        btn.addEventListener('pointerup', stopHoldThrust);
        btn.addEventListener('pointerleave', () => {
            if (holdDir === dir) stopHoldThrust();
        });
        btn.addEventListener('pointercancel', stopHoldThrust);
    });

    // Keyboard WASD / Arrow thrusters + shortcuts
    const activeKeys = new Set();
    const keyMap = {
        KeyW: 'prograde', ArrowUp: 'prograde',
        KeyS: 'retrograde', ArrowDown: 'retrograde',
        KeyD: 'radialOut', ArrowRight: 'radialOut',
        KeyA: 'radialIn', ArrowLeft: 'radialIn'
    };

    window.addEventListener('keydown', (e) => {
        if (document.activeElement && ['INPUT', 'SELECT'].includes(document.activeElement.tagName)) return;

        if (keyMap[e.code]) {
            e.preventDefault();
            if (!activeKeys.has(e.code)) {
                activeKeys.add(e.code);
                const dir = keyMap[e.code];
                const btn = document.querySelector(`.thrust-btn[data-dir="${dir}"]`);
                if (btn) btn.classList.add('firing');
                fx.startContinuousThrust();
            }
        } else if (e.code === 'Space') {
            e.preventDefault();
            if (state.phase === 'ready') launchSimulation();
            else togglePause();
        } else if (e.code === 'KeyF') {
            fx.playClick(700);
            setCamMode('follow');
        } else if (e.code === 'KeyR') {
            fx.playClick(600);
            setCamMode('earth');
        } else if (e.key === '+' || e.key === '=') {
            zoomBy(1.25);
        } else if (e.key === '-' || e.key === '_') {
            zoomBy(0.8);
        }
    });

    window.addEventListener('keyup', (e) => {
        if (keyMap[e.code]) {
            activeKeys.delete(e.code);
            const dir = keyMap[e.code];
            const btn = document.querySelector(`.thrust-btn[data-dir="${dir}"]`);
            if (btn) btn.classList.remove('firing');
            if (activeKeys.size === 0) fx.stopContinuousThrust();
        }
    });

    // ─── Particles for Exhaust & Impact ───
    function spawnBurst(origin, dirVec, count, isExplosion) {
        const mag = Math.hypot(dirVec.x, dirVec.y) || 1;
        const dx = dirVec.x / mag;
        const dy = dirVec.y / mag;
        for (let i = 0; i < count; i++) {
            const spread = isExplosion ? Math.random() * Math.PI * 2 : (Math.random() - 0.5) * 0.7;
            const cos = Math.cos(spread), sin = Math.sin(spread);
            const vx = isExplosion ? cos : (dx * cos - dy * sin);
            const vy = isExplosion ? sin : (dx * sin + dy * cos);
            const speed = isExplosion ? (Math.random() * 60 + 20) : (Math.random() * 45 + 25);
            state.particles.push({
                x: origin.x,
                y: origin.y,
                vx: vx * speed,
                vy: vy * speed,
                life: 1.0,
                decay: isExplosion ? 0.9 : 1.8,
                color: isExplosion ? '#fb7185' : (Math.random() > 0.4 ? '#fbbf24' : '#38bdf8'),
                size: isExplosion ? 4.2 : 2.6
            });
        }
    }

    function checkRegimeChange() {
        const el = computeOrbitalElements(state.pos, state.vel);
        if (el.regime !== state.lastRegime) {
            if (
                (state.lastRegime === 'Suborbital (Impact)' || state.lastRegime === 'Suborbital') &&
                (el.regime === 'Circular Orbit' || el.regime === 'Elliptical Orbit')
            ) {
                fx.playOrbitAchieved();
                addLog(`Stable ${el.regime} achieved! Pe: ${Math.round(el.peAlt)} km`, 'ok');
            } else if (el.regime.includes('Escape') && !String(state.lastRegime).includes('Escape')) {
                fx.playEscapeVelocity();
                addLog(`Escape trajectory reached! (e = ${el.e.toFixed(2)})`, 'warn');
            }
            state.lastRegime = el.regime;
        }
    }

    // ─── Camera, Zoom, Pan & Time Warp UI ───
    camEarthBtn.addEventListener('click', () => { fx.playClick(650); setCamMode('earth'); });
    camFollowBtn.addEventListener('click', () => { fx.playClick(650); setCamMode('follow'); });
    camFitBtn.addEventListener('click', () => { fx.playClick(650); setCamMode('fit'); });
    zoomInBtn.addEventListener('click', () => { fx.playClick(760); zoomBy(1.35); });
    zoomOutBtn.addEventListener('click', () => { fx.playClick(580); zoomBy(0.74); });
    resetViewBtn.addEventListener('click', () => { fx.playClick(620); setCamMode('earth'); });

    canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        const rect = canvas.getBoundingClientRect();
        const factor = e.deltaY < 0 ? 1.16 : 1 / 1.16;
        zoomBy(factor, e.clientX - rect.left, e.clientY - rect.top);
    }, { passive: false });

    canvas.addEventListener('pointerdown', (e) => {
        cam.dragging = true;
        cam.lastMouseX = e.clientX;
        cam.lastMouseY = e.clientY;
        canvas.setPointerCapture(e.pointerId);
    });

    canvas.addEventListener('pointermove', (e) => {
        if (!cam.dragging) return;
        const dx = e.clientX - cam.lastMouseX;
        const dy = e.clientY - cam.lastMouseY;
        cam.lastMouseX = e.clientX;
        cam.lastMouseY = e.clientY;

        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
            if (cam.mode !== 'manual') {
                cam.mode = 'manual';
                [camEarthBtn, camFollowBtn, camFitBtn].forEach(b => b.classList.remove('active'));
            }
            cam.x -= dx / cam.pxPerKm;
            cam.y += dy / cam.pxPerKm;
        }
    });

    canvas.addEventListener('pointerup', (e) => {
        cam.dragging = false;
        try { canvas.releasePointerCapture(e.pointerId); } catch (_) {}
    });

    document.querySelectorAll('.warp-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            fx.playClick(700);
            document.querySelectorAll('.warp-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            state.timeWarp = parseFloat(btn.dataset.warp);
        });
    });

    // ─── Audio Controls ───
    muteBtn.addEventListener('click', () => {
        const nextMuted = !fx.muted;
        fx.setMuted(nextMuted);
        muteBtn.textContent = nextMuted ? '🔇 Muted' : '🔊 FX On';
        muteBtn.classList.toggle('muted', nextMuted);
        if (!nextMuted) fx.playClick(720);
    });

    volumeSlider.addEventListener('input', () => {
        fx.setVolume(parseFloat(volumeSlider.value));
    });

    // ─── Scale Bar Updater ───
    function updateScaleBar() {
        const niceKmSteps = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000];
        const targetPx = 95;
        const rawKm = targetPx / cam.pxPerKm;
        let chosen = niceKmSteps[niceKmSteps.length - 1];
        for (const s of niceKmSteps) {
            if (s >= rawKm * 0.6) {
                chosen = s;
                break;
            }
        }
        const barPx = Math.max(30, Math.min(180, chosen * cam.pxPerKm));
        scaleBar.style.width = `${barPx.toFixed(0)}px`;
        scaleLabel.textContent = `${chosen.toLocaleString()} km`;
    }

    // ─── Telemetry & HUD Updater ───
    function updateTelemetry(el) {
        tAlt.textContent = `${Math.round(el.alt).toLocaleString()} km`;
        tVel.textContent = `${el.v.toFixed(2)} km/s`;
        tAp.textContent = Number.isFinite(el.apAlt) ? formatKm(el.apAlt) : 'Escape';
        tPe.textContent = el.peAlt < 0 ? `${Math.round(el.peAlt)} km (Impact)` : formatKm(el.peAlt);
        tEcc.textContent = el.e.toFixed(3);

        if (Number.isFinite(el.periodSec)) {
            const mins = el.periodSec / 60;
            tPeriod.textContent = mins >= 120 ? `${(mins / 60).toFixed(1)}h` : `${mins.toFixed(1)}m`;
        } else {
            tPeriod.textContent = 'Hyperbolic';
        }

        simTimeVal.textContent = formatDuration(state.simTimeSec);
        dvUsedVal.textContent = state.dvUsed.toFixed(2);

        regimeBadge.className = 'regime-pill';
        if (state.phase === 'crashed') {
            regimeBadge.textContent = '💥 IMPACTED EARTH';
            regimeBadge.classList.add('crash');
        } else if (state.phase === 'ready') {
            regimeBadge.textContent = `Preview: ${el.regime}`;
            if (el.regime.includes('Escape')) regimeBadge.classList.add('escape');
            else if (el.regime.includes('Impact')) regimeBadge.classList.add('suborbital');
            else regimeBadge.classList.add('orbit');
        } else {
            regimeBadge.textContent = el.regime;
            if (el.regime.includes('Escape')) regimeBadge.classList.add('escape');
            else if (el.regime.includes('Impact')) regimeBadge.classList.add('suborbital');
            else regimeBadge.classList.add('orbit');
        }
    }

    // ─── Drawing Helpers ───
    function drawReferenceRing(altKm, label, color) {
        const center = worldToScreen(0, 0);
        const rPx = (PHYSICS.R_EARTH + altKm) * cam.pxPerKm;
        if (rPx < 8 || rPx > Math.max(viewW, viewH) * 4) return;

        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.arc(center.x, center.y, rPx, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        if (rPx > 32 && rPx < viewH * 1.4) {
            ctx.fillStyle = color;
            ctx.font = '10px "JetBrains Mono", monospace';
            ctx.fillText(label, center.x + 6, center.y - rPx + 12);
        }
        ctx.restore();
    }

    function drawEarth() {
        const center = worldToScreen(0, 0);
        const rPx = PHYSICS.R_EARTH * cam.pxPerKm;

        // Atmosphere glow (Kármán line at ~100km, visual halo slightly wider for clarity)
        const atmoR = Math.max(rPx + 3, (PHYSICS.R_EARTH + 220) * cam.pxPerKm);
        const atmoGrad = ctx.createRadialGradient(center.x, center.y, rPx * 0.92, center.x, center.y, atmoR);
        atmoGrad.addColorStop(0, 'rgba(56, 189, 248, 0.35)');
        atmoGrad.addColorStop(0.5, 'rgba(14, 165, 233, 0.14)');
        atmoGrad.addColorStop(1, 'rgba(14, 165, 233, 0)');
        ctx.fillStyle = atmoGrad;
        ctx.beginPath();
        ctx.arc(center.x, center.y, atmoR, 0, Math.PI * 2);
        ctx.fill();

        // Ocean sphere
        const earthGrad = ctx.createRadialGradient(
            center.x - rPx * 0.3,
            center.y - rPx * 0.3,
            rPx * 0.1,
            center.x,
            center.y,
            rPx
        );
        earthGrad.addColorStop(0, '#2563eb');
        earthGrad.addColorStop(0.65, '#1e3a8a');
        earthGrad.addColorStop(1, '#0b193d');

        ctx.fillStyle = earthGrad;
        ctx.beginPath();
        ctx.arc(center.x, center.y, Math.max(2, rPx), 0, Math.PI * 2);
        ctx.fill();

        // Stylized latitude/longitude grid & land accents when Earth is sizable
        if (rPx > 28) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(center.x, center.y, rPx, 0, Math.PI * 2);
            ctx.clip();

            ctx.fillStyle = 'rgba(34, 197, 94, 0.24)';
            const blobs = [
                [-0.35, -0.25, 0.28, 0.18],
                [0.25, -0.32, 0.24, 0.22],
                [0.12, 0.18, 0.32, 0.2],
                [-0.45, 0.35, 0.22, 0.14]
            ];
            for (const [bx, by, rx, ry] of blobs) {
                ctx.beginPath();
                ctx.ellipse(
                    center.x + bx * rPx,
                    center.y + by * rPx,
                    rx * rPx,
                    ry * rPx,
                    0.4, 0, Math.PI * 2
                );
                ctx.fill();
            }

            // Subtle lat/lon lines
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(center.x - rPx, center.y);
            ctx.lineTo(center.x + rPx, center.y);
            ctx.moveTo(center.x, center.y - rPx);
            ctx.lineTo(center.x, center.y + rPx);
            ctx.stroke();
            ctx.restore();
        }

        // Crisp limb outline
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.6)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(center.x, center.y, Math.max(2, rPx), 0, Math.PI * 2);
        ctx.stroke();

        // Label at center
        if (rPx > 35) {
            ctx.fillStyle = 'rgba(226, 232, 240, 0.75)';
            ctx.font = '600 11px Inter, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('EARTH (R = 6,371 km)', center.x, center.y + 4);
            ctx.textAlign = 'left';
        }
    }

    function drawPredictedOrbit(pred) {
        if (!togglePredicted.checked || pred.points.length < 2) return;

        const el = pred.elements;
        let strokeColor = 'rgba(56, 189, 248, 0.55)';
        if (el.e >= 1) strokeColor = 'rgba(192, 132, 252, 0.6)';
        else if (el.peAlt < 0) strokeColor = 'rgba(251, 191, 36, 0.65)';

        ctx.save();
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        pred.points.forEach((pt, idx) => {
            const s = worldToScreen(pt.x, pt.y);
            if (idx === 0) ctx.moveTo(s.x, s.y);
            else ctx.lineTo(s.x, s.y);
        });
        ctx.stroke();
        ctx.setLineDash([]);

        // Markers: Periapsis, Apoapsis, Impact
        ctx.font = '600 10px "JetBrains Mono", monospace';
        if (pred.periapsis) {
            const s = worldToScreen(pred.periapsis.x, pred.periapsis.y);
            ctx.fillStyle = '#4ade80';
            ctx.beginPath();
            ctx.arc(s.x, s.y, 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillText(`Pe ${formatKm(el.peAlt)}`, s.x + 7, s.y - 5);
        }
        if (pred.apoapsis) {
            const s = worldToScreen(pred.apoapsis.x, pred.apoapsis.y);
            ctx.fillStyle = '#38bdf8';
            ctx.beginPath();
            ctx.arc(s.x, s.y, 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillText(`Ap ${formatKm(el.apAlt)}`, s.x + 7, s.y - 5);
        }
        if (pred.impactPoint) {
            const s = worldToScreen(pred.impactPoint.x, pred.impactPoint.y);
            ctx.strokeStyle = '#ef4444';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(s.x - 5, s.y - 5);
            ctx.lineTo(s.x + 5, s.y + 5);
            ctx.moveTo(s.x + 5, s.y - 5);
            ctx.lineTo(s.x - 5, s.y + 5);
            ctx.stroke();
            ctx.fillStyle = '#fca5a5';
            ctx.fillText('Impact', s.x + 8, s.y + 3);
        }
        ctx.restore();
    }

    function drawTrail() {
        if (state.trail.length < 2) return;
        ctx.save();
        for (let i = 1; i < state.trail.length; i++) {
            const alpha = (i / state.trail.length) * 0.85;
            const p0 = worldToScreen(state.trail[i - 1].x, state.trail[i - 1].y);
            const p1 = worldToScreen(state.trail[i].x, state.trail[i].y);
            ctx.strokeStyle = `rgba(248, 113, 113, ${alpha.toFixed(2)})`;
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.stroke();
        }
        ctx.restore();
    }

    function drawSatelliteAndVector() {
        const s = worldToScreen(state.pos.x, state.pos.y);

        // Velocity vector arrow (always shown in ready mode, subtle in flight)
        const vMag = Math.hypot(state.vel.x, state.vel.y);
        if (vMag > 0.05 && state.phase !== 'crashed') {
            const arrowLenPx = Math.min(110, Math.max(24, vMag * 6.5));
            const vx = state.vel.x / vMag;
            const vy = -state.vel.y / vMag; // screen Y inverted
            const endX = s.x + vx * arrowLenPx;
            const endY = s.y + vy * arrowLenPx;

            ctx.save();
            ctx.strokeStyle = state.phase === 'ready' ? '#4ade80' : 'rgba(74, 222, 128, 0.65)';
            ctx.lineWidth = state.phase === 'ready' ? 2.4 : 1.6;
            ctx.beginPath();
            ctx.moveTo(s.x, s.y);
            ctx.lineTo(endX, endY);
            ctx.stroke();

            // Arrowhead
            const headLen = 8;
            const ang = Math.atan2(vy, vx);
            ctx.fillStyle = ctx.strokeStyle;
            ctx.beginPath();
            ctx.moveTo(endX, endY);
            ctx.lineTo(endX - headLen * Math.cos(ang - 0.4), endY - headLen * Math.sin(ang - 0.4));
            ctx.lineTo(endX - headLen * Math.cos(ang + 0.4), endY - headLen * Math.sin(ang + 0.4));
            ctx.closePath();
            ctx.fill();

            if (state.phase === 'ready') {
                ctx.font = '600 11px "JetBrains Mono", monospace';
                ctx.fillText(`${vMag.toFixed(2)} km/s @ ${angNum.value}°`, endX + 8, endY + 4);
            }
            ctx.restore();
        }

        // Thruster flame cone when actively firing
        if (state.activeThrustTimer > 0 && state.activeThrustDir) {
            const tx = -state.activeThrustDir.x;
            const ty = state.activeThrustDir.y; // inverted for screen
            ctx.save();
            ctx.strokeStyle = '#fbbf24';
            ctx.lineWidth = 4;
            ctx.shadowColor = '#f59e0b';
            ctx.shadowBlur = 12;
            ctx.beginPath();
            ctx.moveTo(s.x, s.y);
            ctx.lineTo(s.x + tx * 22, s.y + ty * 22);
            ctx.stroke();
            ctx.restore();
        }

        // Satellite body
        ctx.save();
        if (state.phase === 'crashed') {
            ctx.fillStyle = '#ef4444';
            ctx.beginPath();
            ctx.arc(s.x, s.y, 6, 0, Math.PI * 2);
            ctx.fill();
        } else {
            ctx.shadowColor = '#ffffff';
            ctx.shadowBlur = 12;
            ctx.fillStyle = '#f8fafc';
            ctx.beginPath();
            ctx.arc(s.x, s.y, 5.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.shadowBlur = 0;

            // Solar panels
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(s.x - 11, s.y);
            ctx.lineTo(s.x - 5, s.y);
            ctx.moveTo(s.x + 5, s.y);
            ctx.lineTo(s.x + 11, s.y);
            ctx.stroke();
        }
        ctx.restore();
    }

    function drawParticles(realDt) {
        for (let i = state.particles.length - 1; i >= 0; i--) {
            const p = state.particles[i];
            p.x += p.vx * realDt * 4;
            p.y += p.vy * realDt * 4;
            p.life -= p.decay * realDt;
            if (p.life <= 0) {
                state.particles.splice(i, 1);
                continue;
            }
            const s = worldToScreen(p.x, p.y);
            ctx.save();
            ctx.globalAlpha = Math.max(0, p.life);
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(s.x, s.y, p.size, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }
    }

    // ─── Main Animation & Physics Loop ───
    let lastFrameTime = performance.now();
    let trailAcc = 0;

    function frame(now) {
        const realDt = Math.min(0.05, (now - lastFrameTime) / 1000);
        lastFrameTime = now;

        // Keyboard continuous thrust
        if (activeKeys.size > 0 && state.phase !== 'crashed') {
            const step = parseFloat(burnStepSelect.value);
            for (const code of activeKeys) {
                applyBurn(keyMap[code], step * 2.2 * realDt, true);
            }
        }

        if (state.activeThrustTimer > 0) {
            state.activeThrustTimer = Math.max(0, state.activeThrustTimer - realDt);
        }

        // Physics integration when running
        if (state.phase === 'running') {
            const simDt = realDt * state.timeWarp;
            // Adaptive substeps for crisp accuracy even at 2000x
            const steps = Math.min(180, Math.max(16, Math.ceil(simDt * 1.5)));
            const res = stepVerlet(state.pos, state.vel, simDt, steps);
            state.simTimeSec += simDt;

            trailAcc += simDt;
            const trailInterval = Math.max(1.5, state.timeWarp * 0.025);
            if (trailAcc >= trailInterval) {
                trailAcc = 0;
                state.trail.push({ x: state.pos.x, y: state.pos.y });
                if (state.trail.length > 750) state.trail.shift();
            }

            if (res.crashed) {
                state.phase = 'crashed';
                pauseBtn.disabled = true;
                fx.playCrash();
                spawnBurst(state.pos, state.pos, 32, true);
                addLog('IMPACT! Satellite crashed into Earth.', 'err');
            } else {
                checkRegimeChange();
            }
        }

        // Smooth camera tracking
        if (cam.mode === 'follow') {
            cam.x += (state.pos.x - cam.x) * 0.25;
            cam.y += (state.pos.y - cam.y) * 0.25;
        } else {
            cam.pxPerKm += (cam.targetPxPerKm - cam.pxPerKm) * 0.22;
        }

        // ─── Render Scene ───
        ctx.clearRect(0, 0, viewW, viewH);

        // Starfield
        ctx.fillStyle = '#e2e8f0';
        for (const st of stars) {
            ctx.globalAlpha = st.alpha;
            ctx.beginPath();
            ctx.arc(st.nx * viewW, st.ny * viewH, st.r, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;

        if (toggleRefRings.checked) {
            drawReferenceRing(PHYSICS.KARMAN_ALT, 'Kármán (100 km)', 'rgba(148, 163, 184, 0.22)');
            drawReferenceRing(PHYSICS.ISS_ALT, 'ISS (408 km)', 'rgba(56, 189, 248, 0.22)');
            drawReferenceRing(PHYSICS.GPS_ALT, 'GPS (20,200 km)', 'rgba(251, 191, 36, 0.18)');
            drawReferenceRing(PHYSICS.GEO_ALT, 'GEO (35,786 km)', 'rgba(168, 85, 247, 0.22)');
        }

        drawEarth();

        const pred = samplePredictedConic(state.pos, state.vel, 350000);
        drawPredictedOrbit(pred);
        drawTrail();
        drawSatelliteAndVector();
        drawParticles(realDt);

        updateScaleBar();
        updateTelemetry(pred.elements);

        requestAnimationFrame(frame);
    }

    // ─── Initialize ───
    window.addEventListener('resize', resizeCanvas);
    resizeCanvas();
    cam.pxPerKm = getDefaultEarthZoom();
    cam.targetPxPerKm = cam.pxPerKm;
    onLaunchParamsChanged();
    requestAnimationFrame(frame);
})();
