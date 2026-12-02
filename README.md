# Orbit Sim 2D — Real-Scale Orbital Mechanics

An interactive 2D real-scale satellite and rocket orbit simulator built with HTML5 Canvas, Velocity Verlet physics, and procedural Web Audio API sound effects.

## Features
- **True-to-Scale Earth & Orbits:** Uses real Earth radius (`6,371 km`) and standard gravitational parameter (`μ = 398,600.4418 km³/s²`), with toggleable reference rings (Kármán Line, ISS, GPS, GEO).
- **Surface & Orbital Launch:** Configure **Altitude (km)**, **Launch Speed (km/s)**, and **Launch Angle (° from horizon)** with live pre-launch trajectory and velocity vector previews.
- **Dynamic Zoom & Pan:** Smooth mouse-wheel zoom centered on cursor, click-and-drag panning, dynamic `km` scale bar, and `Earth` / `Follow` / `Fit Orbit` camera modes.
- **In-Flight Velocity Changes (Δv):** Click for instant impulse or hold **Prograde (`W`/`↑`)**, **Retrograde (`S`/`↓`)**, **Radial In (`A`/`←`)**, **Radial Out (`D`/`→`)**, or **`◎ Circ`** to circularize mid-flight.
- **Procedural FX Sound Effects:** Web Audio API sound synthesis for rocket launch ignition, thruster burns, UI clicks, stable-orbit chimes, escape alerts, and impact explosions.

## Run Locally
Open `index.html` in any modern browser, or start a local static server:
```bash
python3 -m http.server 8080
```
Then open `http://localhost:8080`.
