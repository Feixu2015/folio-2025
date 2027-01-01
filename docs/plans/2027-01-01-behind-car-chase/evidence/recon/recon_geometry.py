#!/usr/bin/env python3
"""Recon 2: verify where the default camera sits relative to the car, and
preview a 'behind the car' framing by temporarily overriding spherical params."""
import json, time
from playwright.sync_api import sync_playwright

OUT = "/Volumes/Lexar1T/Downloads/folio-2025-driver-view-2026-12-31/docs/plans/2027-01-01-driver-view-revision/evidence/recon"
URL = "http://127.0.0.1:5174/#skip"

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=[
        '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--no-sandbox'])
    page = browser.new_page(viewport={'width': 1280, 'height': 720})
    page.goto(URL)

    # wait drivable
    t0 = time.time()
    while time.time() - t0 < 240:
        ok = page.evaluate("""() => {
          const g = window.game;
          if (!g || !g.view) return false;
          return Array.from(g.inputs.filters).includes('wandering') && g.menu && g.menu.state === 3;
        }""")
        if ok:
            break
        time.sleep(3)
    print(f'drivable in {time.time()-t0:.1f}s', flush=True)
    time.sleep(2)

    # hide notifications for a clean frame
    page.evaluate("""() => {
      document.querySelectorAll('.notifications .notification').forEach(n => n.remove());
    }""")

    geo = page.evaluate("""() => {
      const g = window.game, v = g.view, pv = g.physicalVehicle;
      const fwd = pv.forward.toArray();
      const camToCar = pv.position.clone().sub(v.camera.position).normalize().toArray();
      const dot = fwd[0]*camToCar[0] + fwd[1]*camToCar[1] + fwd[2]*camToCar[2];
      return {
        forward: fwd.map(n => +n.toFixed(3)),
        camToCar: camToCar.map(n => +n.toFixed(3)),
        dotForward_camToCar: +dot.toFixed(3),
        camOffsetAzimuthDeg: +(Math.atan2(camToCar[2], camToCar[0]) * 180 / Math.PI).toFixed(1),
        forwardAzimuthDeg: +(Math.atan2(fwd[2], fwd[0]) * 180 / Math.PI).toFixed(1),
        theta: +v.spherical.theta.toFixed(3),
        phi: +v.spherical.phi.toFixed(3),
        radius: +v.spherical.radius.current.toFixed(2),
        vehicleQuatY: +pv.quaternion.y.toFixed(4),
      };
    }""")
    print('geometry:', json.dumps(geo), flush=True)
    page.screenshot(path=f'{OUT}/recon-A2-chase-clean.png')

    # candidate: put the camera behind the car (azimuth = forward + 180deg), lower & closer
    behind = geo['forwardAzimuthDeg'] + 180.0
    page.evaluate("""([theta, phi]) => {
      const v = window.game.view;
      v.spherical.theta = theta * Math.PI / 180;
      v.spherical.phi = phi * Math.PI / 180;
      v.zoom.baseRatio = 0.9; // pull closer
    }""", [behind, 62])
    time.sleep(6)
    cand = page.evaluate("""() => {
      const g = window.game, v = g.view;
      return { theta: +v.spherical.theta.toFixed(3), phi: +v.spherical.phi.toFixed(3),
               radius: +v.spherical.radius.current.toFixed(2) };
    }""")
    print('candidate params:', json.dumps(cand), flush=True)
    page.screenshot(path=f'{OUT}/recon-C-candidate-behind.png')
    browser.close()
print('done', flush=True)
