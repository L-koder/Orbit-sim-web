/**
 * Orbital Mechanics Physics Engine (2D Keplerian + Velocity Verlet)
 * Units: distances in km, velocities in km/s, time in seconds.
 */
const PHYSICS = {
    R_EARTH: 6371.0,        // km
    GM: 398600.4418,        // km^3 / s^2 (Earth standard gravitational parameter)
    KARMAN_ALT: 100.0,      // km (atmosphere boundary)
    ISS_ALT: 408.0,         // km
    GPS_ALT: 20200.0,       // km
    GEO_ALT: 35786.0        // km
};

/**
 * Compute initial position and velocity vectors from launch parameters.
 * Launch origin is at the top of Earth: (0, R_EARTH + altKm).
 * angleDeg: 0 = horizontal right (clockwise), +90 = straight up (radial out), -90 = straight down.
 */
function computeLaunchState(altKm, speedKmS, angleDeg) {
    const r = PHYSICS.R_EARTH + altKm;
    const rad = (angleDeg * Math.PI) / 180;
    return {
        pos: { x: 0, y: r },
        vel: {
            x: speedKmS * Math.cos(rad),
            y: speedKmS * Math.sin(rad)
        }
    };
}

/**
 * Circular and escape velocities at a given radial distance r (km).
 */
function getReferenceVelocities(rKm) {
    const r = Math.max(rKm, PHYSICS.R_EARTH);
    return {
        vCirc: Math.sqrt(PHYSICS.GM / r),
        vEsc: Math.sqrt((2 * PHYSICS.GM) / r)
    };
}

/**
 * Compute analytical 2-body orbital elements from current state (pos, vel).
 */
function computeOrbitalElements(pos, vel) {
    const r = Math.hypot(pos.x, pos.y);
    const v = Math.hypot(vel.x, vel.y);
    const alt = r - PHYSICS.R_EARTH;
    const mu = PHYSICS.GM;

    // Specific angular momentum (z-component in 2D)
    const h = pos.x * vel.y - pos.y * vel.x;

    // Specific mechanical energy
    const energy = 0.5 * v * v - mu / r;

    // Eccentricity vector: e = (v x h) / mu - r_hat
    const ex = (vel.y * h) / mu - pos.x / r;
    const ey = (-vel.x * h) / mu - pos.y / r;
    const e = Math.hypot(ex, ey);

    // Semi-latus rectum
    const p = (h * h) / mu;

    // Argument of periapsis (angle of eccentricity vector)
    const omega = Math.atan2(ey, ex);

    // Semi-major axis (finite for e != 1)
    const a = Math.abs(1 - e) > 1e-7 ? -mu / (2 * energy) : Infinity;

    // Periapsis & Apoapsis radii
    const rp = p / (1 + e);
    const ra = e < 1 - 1e-6 ? p / (1 - e) : Infinity;

    const peAlt = rp - PHYSICS.R_EARTH;
    const apAlt = Number.isFinite(ra) ? ra - PHYSICS.R_EARTH : Infinity;

    // Orbital period (seconds)
    const periodSec = (e < 1 - 1e-6 && a > 0)
        ? 2 * Math.PI * Math.sqrt((a * a * a) / mu)
        : Infinity;

    // True anomaly of current position relative to periapsis
    const thetaPos = Math.atan2(pos.y, pos.x);
    let nu = thetaPos - omega;
    // Normalize to [-PI, PI]
    while (nu > Math.PI) nu -= 2 * Math.PI;
    while (nu < -Math.PI) nu += 2 * Math.PI;

    // Gravity acceleration at current altitude (m/s^2)
    const gravMs2 = (mu / (r * r)) * 1000;

    // Flight path angle (deg) relative to local horizontal
    const rHatX = pos.x / r;
    const rHatY = pos.y / r;
    const vRadial = vel.x * rHatX + vel.y * rHatY;
    const flightAngleDeg = v > 1e-9
        ? (Math.asin(Math.max(-1, Math.min(1, vRadial / v))) * 180) / Math.PI
        : 0;

    let regime = 'Suborbital';
    if (e >= 1.0) {
        regime = e > 1.005 ? 'Hyperbolic Escape' : 'Parabolic Escape';
    } else if (peAlt < 0) {
        regime = 'Suborbital (Impact)';
    } else if (e < 0.02) {
        regime = 'Circular Orbit';
    } else {
        regime = 'Elliptical Orbit';
    }

    return {
        r, alt, v, h, energy,
        ex, ey, e, p, omega, a,
        rp, ra, peAlt, apAlt,
        periodSec, nu, gravMs2,
        flightAngleDeg, regime
    };
}

/**
 * Sample points along the analytical conic trajectory for preview rendering.
 * Returns { points: [{x, y}], impactPoint: {x, y}|null, periapsis: {x, y}, apoapsis: {x, y}|null }
 */
function samplePredictedConic(pos, vel, maxDistKm = 250000) {
    const el = computeOrbitalElements(pos, vel);
    const { e, p, omega, nu, h } = el;

    // Radial / degenerate straight-line launch (h near 0)
    if (Math.abs(h) < 1e-3 || p < 1e-3) {
        const dirX = pos.x / el.r;
        const dirY = pos.y / el.r;
        const pts = [];
        const maxR = el.energy < 0 ? Math.min(maxDistKm, -PHYSICS.GM / el.energy) : maxDistKm;
        pts.push({ x: pos.x, y: pos.y });
        if (el.energy < 0) {
            pts.push({ x: dirX * maxR, y: dirY * maxR });
        } else {
            pts.push({ x: dirX * maxDistKm, y: dirY * maxDistKm });
        }
        pts.push({ x: dirX * PHYSICS.R_EARTH, y: dirY * PHYSICS.R_EARTH });
        return {
            points: pts,
            impactPoint: { x: dirX * PHYSICS.R_EARTH, y: dirY * PHYSICS.R_EARTH },
            periapsis: null,
            apoapsis: null,
            elements: el
        };
    }

    const points = [];
    let impactPoint = null;
    const direction = h >= 0 ? 1 : -1;

    // Determine sweep range in true anomaly starting from current nu
    let maxNuSweep = 2 * Math.PI;
    if (e >= 1) {
        // Hyperbolic/parabolic asymptote angle: cos(nu_inf) = -1/e
        const cosAsym = Math.max(-1, Math.min(1, -1 / e));
        const nuAsym = Math.acos(cosAsym) - 0.03;
        maxNuSweep = nuAsym * 2;
    }

    const steps = 280;
    const startNu = el.e < 1 ? nu : Math.max(-Math.acos(-1 / e) + 0.04, Math.min(Math.acos(-1 / e) - 0.04, nu));

    for (let i = 0; i <= steps; i++) {
        let testNu;
        if (e < 1) {
            testNu = startNu + direction * (i / steps) * 2 * Math.PI;
        } else {
            // Sweep forward in time along hyperbola/parabola
            const limit = Math.acos(Math.max(-1, -1 / e)) - 0.03;
            const frac = i / steps;
            const targetEnd = direction > 0 ? limit : -limit;
            testNu = startNu + frac * (targetEnd - startNu);
        }

        const denom = 1 + e * Math.cos(testNu);
        if (denom <= 1e-4) continue;
        const r = p / denom;
        if (r > maxDistKm) {
            const ang = omega + testNu;
            points.push({ x: r * Math.cos(ang), y: r * Math.sin(ang) });
            break;
        }

        const ang = omega + testNu;
        const px = r * Math.cos(ang);
        const py = r * Math.sin(ang);

        if (i > 2 && r < PHYSICS.R_EARTH) {
            // Interpolate exact Earth surface intersection
            const prev = points[points.length - 1];
            if (prev) {
                const prevR = Math.hypot(prev.x, prev.y);
                const t = (prevR - PHYSICS.R_EARTH) / (prevR - r);
                const ix = prev.x + t * (px - prev.x);
                const iy = prev.y + t * (py - prev.y);
                const norm = Math.hypot(ix, iy);
                impactPoint = {
                    x: (ix / norm) * PHYSICS.R_EARTH,
                    y: (iy / norm) * PHYSICS.R_EARTH
                };
                points.push(impactPoint);
            }
            break;
        }

        points.push({ x: px, y: py });
    }

    const periapsis = (el.rp >= PHYSICS.R_EARTH)
        ? { x: el.rp * Math.cos(omega), y: el.rp * Math.sin(omega) }
        : null;

    const apoapsis = (e < 1 - 1e-5 && el.ra < maxDistKm)
        ? { x: -el.ra * Math.cos(omega), y: -el.ra * Math.sin(omega) }
        : null;

    return { points, impactPoint, periapsis, apoapsis, elements: el };
}

/**
 * Advance simulation state by dtSec using sub-stepped Velocity Verlet integration.
 * Returns { crashed: boolean }
 */
function stepVerlet(pos, vel, dtSec, subSteps = 16) {
    const subDt = dtSec / subSteps;
    const mu = PHYSICS.GM;

    for (let i = 0; i < subSteps; i++) {
        const r2 = pos.x * pos.x + pos.y * pos.y;
        const r = Math.sqrt(r2);
        if (r <= PHYSICS.R_EARTH) {
            // Clamp to surface
            const scale = PHYSICS.R_EARTH / r;
            pos.x *= scale;
            pos.y *= scale;
            return { crashed: true };
        }

        const aMag = mu / r2;
        const ax = -aMag * (pos.x / r);
        const ay = -aMag * (pos.y / r);

        pos.x += vel.x * subDt + 0.5 * ax * subDt * subDt;
        pos.y += vel.y * subDt + 0.5 * ay * subDt * subDt;

        const newR2 = pos.x * pos.x + pos.y * pos.y;
        const newR = Math.sqrt(newR2);
        if (newR <= PHYSICS.R_EARTH) {
            const scale = PHYSICS.R_EARTH / newR;
            pos.x *= scale;
            pos.y *= scale;
            return { crashed: true };
        }

        const newAMag = mu / newR2;
        const newAx = -newAMag * (pos.x / newR);
        const newAy = -newAMag * (pos.y / newR);

        vel.x += 0.5 * (ax + newAx) * subDt;
        vel.y += 0.5 * (ay + newAy) * subDt;
    }

    return { crashed: false };
}
