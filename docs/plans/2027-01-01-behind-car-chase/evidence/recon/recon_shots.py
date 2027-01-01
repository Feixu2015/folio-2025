#!/usr/bin/env python3
"""Recon: capture current chase / cockpit views and hint copy (read-only)."""
import json, time, sys
from playwright.sync_api import sync_playwright

OUT = "/Volumes/Lexar1T/Downloads/folio-2025-driver-view-2026-12-31/docs/plans/2027-01-01-driver-view-revision/evidence/recon"
URL = "http://127.0.0.1:5174/#skip"

STATE_JS = """() => {
  const g = window.game;
  if (!g || !g.view) return null;
  const v = g.view;
  const pv = g.physicalVehicle;
  return {
    mode: v.mode,
    userMode: v.userMode,
    transition: { active: v.transition.active, t: v.transition.t },
    filters: Array.from(g.inputs.filters),
    menuState: g.menu ? g.menu.state : null,
    camPos: v.camera.position.toArray().map(n => +n.toFixed(3)),
    camFov: +v.camera.fov.toFixed(2),
    camNear: v.camera.near,
    vehiclePos: pv ? pv.position.toArray().map(n => +n.toFixed(3)) : null,
    vehicleQuat: pv ? pv.quaternion.toArray().map(n => +n.toFixed(4)) : null,
    hints: Array.from(document.querySelectorAll('.notifications .notification, .notifications [class*=title]')).map(e => e.innerText.trim()).filter(Boolean),
  };
}"""

def wait_drivable(page, timeout=240):
    t0 = time.time()
    while time.time() - t0 < timeout:
        st = page.evaluate(STATE_JS)
        if st and 'wandering' in st['filters'] and st['menuState'] == 3:
            return st, time.time() - t0
        time.sleep(3)
    raise RuntimeError('drivable wait timeout')

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=[
        '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--no-sandbox'])
    page = browser.new_page(viewport={'width': 1280, 'height': 720})
    errors = []
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(URL)
    st, dt = wait_drivable(page)
    print(f'drivable in {dt:.1f}s', flush=True)
    time.sleep(3)
    page.screenshot(path=f'{OUT}/recon-A-chase.png')
    stA = page.evaluate(STATE_JS)
    print('A chase:', json.dumps(stA), flush=True)

    page.keyboard.press('v')
    # wait for transition to finish
    t0 = time.time()
    while time.time() - t0 < 60:
        st = page.evaluate(STATE_JS)
        if st['mode'] == 3 and not st['transition']['active']:
            break
        time.sleep(1)
    time.sleep(3)
    page.screenshot(path=f'{OUT}/recon-B-cockpit.png')
    stB = page.evaluate(STATE_JS)
    print('B cockpit:', json.dumps(stB), flush=True)

    print('console errors:', json.dumps(errors), flush=True)
    browser.close()

json.dump({'A_chase': stA, 'B_cockpit': stB, 'console_errors': errors},
          open(f'{OUT}/recon-metrics.json', 'w'), ensure_ascii=False, indent=2)
print('done', flush=True)
