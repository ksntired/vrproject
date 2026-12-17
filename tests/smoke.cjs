const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const consoleErrors = [];
  const pageErrors = [];

  page.on('console', message => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', error => pageErrors.push(error.message));

  await page.goto('http://127.0.0.1:8000', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);

  const loaded = await page.evaluate(() => ({
    aframe: typeof window.AFRAME,
    sceneLoaded: document.querySelector('#scene')?.hasLoaded,
    adminVisible: !document.querySelector('#admin-panel').hidden,
    counter: document.querySelector('#counter')?.getAttribute('value')
  }));

  await page.click('#admin-toggle');
  await page.fill('#setting-target-count', '3');
  await page.fill('#setting-points', '25');
  await page.fill('#setting-x-size', '2');
  await page.fill('#setting-z-size', '1.5');
  await page.click('#apply-settings');

  const applied = await page.evaluate(() => ({
    panelStatus: document.querySelector('#admin-status').textContent,
    counter: document.querySelector('#counter').getAttribute('value'),
    zoneVisible: document.querySelector('#dropZone').getAttribute('visible'),
    boundsVisible: document.querySelector('#workBounds').getAttribute('visible'),
    boundWidth: document.querySelector('#boundArea').getAttribute('width'),
    boundDepth: document.querySelector('#boundArea').getAttribute('height')
  }));

  await page.fill('#setting-x-size', '5');
  await page.fill('#setting-z-size', '5');
  await page.click('#apply-settings');

  const expandedBounds = await page.evaluate(() => ({
    width: document.querySelector('#boundArea').getAttribute('width'),
    depth: document.querySelector('#boundArea').getAttribute('height'),
    floorWidth: document.querySelector('#floorArea').getAttribute('width'),
    floorDepth: document.querySelector('#floorArea').getAttribute('height'),
    sizeText: document.querySelector('#boundary-size').textContent,
    status: document.querySelector('#admin-status').textContent
  }));

  await page.click('#start-desktop');
  await page.waitForTimeout(200);

  const desktopStart = await page.evaluate(() => ({
    startHidden: document.querySelector('#start-screen').hidden,
    counter: document.querySelector('#counter').getAttribute('value')
  }));

  await page.evaluate(() => resetSession());
  await page.waitForTimeout(500);

  const session = await page.evaluate(() => ({
    status: document.querySelector('#status').getAttribute('value'),
    counter: document.querySelector('#counter').getAttribute('value'),
    targetCount: document.querySelectorAll('[id^="target-"]').length,
    zoneVisible: document.querySelector('#dropZone').getAttribute('visible'),
    zonePosition: document.querySelector('#dropZone').getAttribute('position')
  }));

  await page.evaluate(() => {
    const zone = document.querySelector('#dropZone');
    const target = document.querySelector('[id^="target-"]');
    const zonePosition = zone.object3D.position;
    target.setAttribute('position', `${zonePosition.x} 0.25 ${zonePosition.z}`);
    target.dispatchEvent(new Event('mousedown', { bubbles: true }));
    document.dispatchEvent(new Event('mouseup', { bubbles: true }));
  });
  await page.waitForTimeout(700);

  const directLogic = await page.evaluate(() => ({
    score: document.querySelector('#counter').getAttribute('value'),
    status: document.querySelector('#status').getAttribute('value'),
    praiseVisible: document.querySelector('#praise').getAttribute('visible')
  }));

  const projectPoint = async (selector) => page.evaluate((targetSelector) => {
    const scene = document.querySelector('#scene');
    const element = document.querySelector(targetSelector);
    if (!scene.camera || !element?.object3D) return { x: null, y: null };

    const vector = new THREE.Vector3();
    element.object3D.updateWorldMatrix(true, false);
    element.object3D.getWorldPosition(vector);
    scene.camera.updateMatrixWorld(true);
    vector.project(scene.camera);
    const rect = scene.canvas.getBoundingClientRect();
    return {
      x: rect.left + (vector.x + 1) * rect.width / 2,
      y: rect.top + (-vector.y + 1) * rect.height / 2
    };
  }, selector);

  const targetPoint = await projectPoint('[id^="target-"]');
  const zonePoint = await projectPoint('#dropZone');

  const targetDebug = await page.evaluate(() => {
    const scene = document.querySelector('#scene');
    const element = document.querySelector('[id^="target-"]');
    return {
      elementFound: !!element,
      elementId: element?.id,
      hasObject3D: !!element?.object3D,
      position: element?.getAttribute('position'),
      cameraReady: !!scene?.camera
    };
  });

  if (!Number.isFinite(targetPoint.x) || !Number.isFinite(targetPoint.y) ||
      !Number.isFinite(zonePoint.x) || !Number.isFinite(zonePoint.y)) {
    throw new Error(`Invalid projected points: ${JSON.stringify({ targetPoint, zonePoint, targetDebug })}`);
  }

  await page.mouse.move(targetPoint.x, targetPoint.y);
  await page.mouse.down();
  await page.waitForTimeout(100);
  await page.mouse.move(zonePoint.x, zonePoint.y, { steps: 12 });
  await page.waitForTimeout(100);
  const duringDrag = await page.evaluate(() => ({
    targetPosition: document.querySelector('[id^="target-"]')?.getAttribute('position'),
    zonePosition: document.querySelector('#dropZone')?.getAttribute('position'),
    status: document.querySelector('#status')?.getAttribute('value')
  }));
  await page.mouse.up();
  await page.waitForTimeout(700);

  const afterDrag = await page.evaluate(() => ({
    score: document.querySelector('#counter').getAttribute('value'),
    status: document.querySelector('#status').getAttribute('value'),
    praiseVisible: document.querySelector('#praise').getAttribute('visible'),
    targetCount: document.querySelectorAll('[id^="target-"]').length
  }));

  await page.check('#setting-admin-mode');
  await page.click('#apply-settings');

  const beforeAdminDrag = await page.evaluate(() => ({
    zonePosition: document.querySelector('#dropZone').getAttribute('position'),
    targetPosition: document.querySelector('[id^="target-"]').getAttribute('position'),
    boundsVisible: document.querySelector('#workBounds').getAttribute('visible')
  }));

  const adminZonePoint = await projectPoint('#dropZone');
  const adminTargetPoint = await projectPoint('[id^="target-"]');

  await page.mouse.move(adminZonePoint.x, adminZonePoint.y);
  await page.mouse.down();
  await page.mouse.move(adminTargetPoint.x, adminTargetPoint.y, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(200);

  const afterAdminDrag = await page.evaluate(() => ({
    zonePosition: document.querySelector('#dropZone').getAttribute('position'),
    targetPosition: document.querySelector('[id^="target-"]').getAttribute('position'),
    status: document.querySelector('#status').getAttribute('value')
  }));

  console.log(JSON.stringify({
    loaded,
    applied,
    expandedBounds,
    desktopStart,
    session,
    directLogic,
    targetPoint,
    zonePoint,
    duringDrag,
    afterDrag,
    beforeAdminDrag,
    adminZonePoint,
    adminTargetPoint,
    afterAdminDrag,
    consoleErrors,
    pageErrors
  }, null, 2));
  await browser.close();
})();
