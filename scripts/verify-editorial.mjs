import fs from 'node:fs';
import { createServer } from 'node:http';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { IMAGE_VARIANTS } from '../src/data/imageVariants.ts';

const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHROMIUM_CHANNEL,
  headless: true,
  args: ['--enable-unsafe-swiftshader'],
});
const base = 'http://127.0.0.1:4173/';
const sizes = [[320,700],[375,812],[768,1024],[1024,768],[1280,800],[1440,900],[1920,1080],[2560,1080]];
fs.mkdirSync('editorial-snapshots', { recursive: true });
const angle = async page => Number(await page.locator('.tm-explorer-moon').getAttribute('data-angle'));
const wait = (page, ms) => page.waitForTimeout(ms);
const delta = (a,b) => (b-a+360)%360;

const imagePath = source => decodeURIComponent(new URL(source, base).pathname.slice(1));
function checkImageCandidate({source, artworkSource}, allowOriginal = false) {
  const artwork = IMAGE_VARIANTS[artworkSource];
  assert(artwork, 'Responsive images need a known artwork identity: ' + artworkSource);
  const candidate = artwork.variants.find(variant => variant.file === imagePath(source));
  assert(candidate || (allowOriginal && imagePath(source) === artworkSource),
    'The selected source must belong to its artwork: ' + JSON.stringify({source, artworkSource}));
  return candidate;
}

const readArtworkImage = image => image.evaluate(element => ({
  source:element.currentSrc || element.src, artworkSource:element.dataset.artworkSource,
}));

// Capture real startup requests in fresh contexts before any scroll or explicit decode.
// These checks use requested bytes and candidate identities, not timing thresholds.
async function checkInitialImageLoading() {
  const reports = [];
  for (const [width, height, dpr] of [[375,812,2],[1440,900,1]]) {
    const context = await browser.newContext({viewport:{width,height}, deviceScaleFactor:dpr,
      hasTouch:width === 375, reducedMotion:'reduce'});
    const page = await context.newPage();
    const requests = new Set();
    const responses = new Map();
    const failures = new Map();
    page.on('request', request => {
      if (request.resourceType() === 'image') requests.add(request.url());
    });
    page.on('response', response => {
      if (response.request().resourceType() === 'image') responses.set(response.url(), response.status());
    });
    page.on('requestfailed', request => {
      if (request.resourceType() === 'image') failures.set(request.url(), request.failure()?.errorText);
    });
    try {
      await page.goto(base, {waitUntil:'networkidle'});
      await page.locator('#project .tm-box-cover[data-artwork-source]').first().waitFor({state:'attached'});
      const snapshot = await page.evaluate(() => ({
        scrollY,
        images:[...document.querySelectorAll('img[data-artwork-source]')].map(image => ({
          artworkSource:image.dataset.artworkSource, source:image.currentSrc,
          srcSet:image.srcset, sizes:image.sizes, complete:image.complete && image.naturalWidth > 0,
          brandingCover:image.matches('#project [data-gallery-kind="case"] .tm-box-cover'),
          objectFit:getComputedStyle(image).objectFit,
          renderedWidth:image.getBoundingClientRect().width,
          renderedHeight:image.getBoundingClientRect().height,
        })),
        posters:[...document.querySelectorAll('#posters .tm-poster-card img')].map(image => image.dataset.artworkSource),
        resources:performance.getEntriesByType('resource').map(resource => ({
          name:resource.name, encodedBytes:resource.encodedBodySize, transferBytes:resource.transferSize,
        })),
      }));
      assert.equal(snapshot.scrollY, 0, 'Startup measurements must precede scrolling');
      assert(snapshot.images.every(image => image.srcSet && image.sizes),
        'Artwork should declare responsive candidates and its displayed size');
      const selected = snapshot.images.filter(image => image.source).map(image => {
        const candidate = checkImageCandidate(image);
        let coverResolution;
        if (image.brandingCover) {
          const original = IMAGE_VARIANTS[image.artworkSource];
          assert(image.objectFit === 'cover' && image.renderedWidth > 0 && image.renderedHeight > 0,
            'Branding covers should expose a measurable filled image box');
          // A tall crop needs enough pixels across the whole source, including the
          // portion outside the visible box. Manifest widths avoid srcset density correction.
          const requiredWidth = Math.min(original.width, Math.max(image.renderedWidth,
            image.renderedHeight * original.width / original.height) * dpr);
          const minimumCandidate = original.variants.find(variant => variant.width >= requiredWidth * .95);
          coverResolution = {requiredWidth, minimumCandidateWidth:minimumCandidate?.width};
          assert(candidate.width >= requiredWidth * .95,
            'Branding cover resolution should fill its crop at the current DPR: ' + JSON.stringify({
              artwork:image.artworkSource, renderedWidth:image.renderedWidth, renderedHeight:image.renderedHeight,
              dpr, candidateWidth:candidate.width, nativeWidth:original.width, ...coverResolution,
            }));
        }
        return {...image, srcSet:undefined, candidateWidth:candidate.width, candidateBytes:candidate.bytes, coverResolution};
      });
      const requestedPaths = new Set([...requests].map(imagePath));
      const originals = [...requestedPaths].filter(file => file.startsWith('behance-') && IMAGE_VARIANTS[file]);
      assert.deepEqual(originals, [], 'Opening the site should not download the full-size branding JPEGs');
      assert.equal(snapshot.posters.length, 7, 'The loading check should cover all seven poster identities');
      const requestedPosters = snapshot.posters.filter(file => {
        const artwork = IMAGE_VARIANTS[file];
        assert(artwork, 'Each poster needs a known artwork identity');
        return requestedPaths.has(file) || artwork.variants.some(variant => requestedPaths.has(variant.file));
      });
      assert(requestedPosters.length < snapshot.posters.length,
        'The initial page should not request all seven offscreen posters: ' + requestedPosters.join(', '));
      const imageRequests = [...requests].map(url => {
        const resource = snapshot.resources.find(entry => entry.name === url);
        const failure = failures.get(url);
        const superseded = failure === 'net::ERR_ABORTED' &&
          !snapshot.images.some(image => image.source === url && !image.complete);
        return {file:imagePath(url), status:responses.get(url), failure, superseded,
          encodedBytes:resource?.encodedBytes || 0, transferBytes:resource?.transferBytes || 0};
      });
      assert(imageRequests.every(request => request.status >= 200 && request.status < 400 || request.superseded),
        'Initial image requests should succeed; only replaced requests may be cancelled');
      const report = {width, height, dpr, requestedImageCount:imageRequests.length,
        encodedImageBytes:imageRequests.reduce((sum, request) => sum + request.encodedBytes, 0),
        requestedPosterCount:requestedPosters.length, selected, imageRequests};
      reports.push(report);
      console.log('IMAGE STARTUP: ' + JSON.stringify(report));
    } finally {
      await context.close();
    }
  }
  fs.writeFileSync('editorial-snapshots/image-loading.json', JSON.stringify(reports, null, 2) + '\n');
}

async function waitForHero(page) {
  await page.locator('[data-coded-hero]').waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await document.querySelector('.tm-explorer-foreground').decode();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await page.waitForFunction(() => document.querySelector('.tm-explorer-masthead')?.dataset.typeReady === 'true');
}

// Sample an unobstructed patch of lunar terrain, including CSS compositing and fallback.
async function checkLunarTone(page) {
  const moon = await page.locator('.tm-explorer-moon').boundingBox();
  const clip = {
    x: Math.floor(moon.x + .4 * moon.width), y: Math.floor(moon.y + .20 * moon.height),
    width: Math.floor(.23 * moon.width), height: Math.floor(.19 * moon.height),
  };
  const png = await page.screenshot({ clip });
  const tone = await page.evaluate(async encoded => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + encoded;
    await image.decode();
    const sample = document.createElement('canvas');
    sample.width = image.width;
    sample.height = image.height;
    const ctx = sample.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const rgba = ctx.getImageData(0, 0, sample.width, sample.height).data;
    const levels = [];
    for (let i = 0; i < rgba.length; i += 4) {
      levels.push((rgba[i] + rgba[i + 1] + rgba[i + 2]) / 3);
    }
    levels.sort((a, b) => a - b);
    return [.1, .6, .85].map(quantile => levels[Math.floor(levels.length * quantile)]);
  }, png.toString('base64'));
  assert(tone[1] < 95 && tone[2] - tone[0] > 4, 'Expected a charcoal face with visible terrain, got ' + tone);
}

// Sample the four sides at matched animation times. The contrasting backing lets
// us measure the brightness of the grains separately from holes between them.
async function sampleSurface(page, box) {
  const png = await page.screenshot({
    clip: { x: Math.floor(box.x), y: Math.floor(box.y), width: Math.floor(box.width), height: Math.floor(box.height) },
    style: `
      .tm-explorer-moon { background: #ff00ff !important; }
      .tm-lunar-dust, .tm-explorer-foreground, .tm-explorer-tagline, .tm-comet-cursor { visibility: hidden !important; }
    `,
  });
  return page.evaluate(async encoded => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + encoded;
    await image.decode();
    const canvas = document.createElement('canvas');
    const w = canvas.width = image.width, h = canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, w, h).data;
    const sectors = Object.fromEntries(['left', 'right', 'top', 'bottom'].map(name =>
      [name, { total: 0, gaps: 0, edges: 0, ink: 0, light: 0 }]));
    const isGap = i => pixels[i] - pixels[i + 1] > 85 && pixels[i + 2] - pixels[i + 1] > 65;
    for (let y = 1; y < h - 1; y++) {
      const ny = (y + .5) * 2 / h - 1;
      for (let x = 1; x < w - 1; x++) {
        const nx = (x + .5) * 2 / w - 1;
        const r2 = nx * nx + ny * ny;
        if (r2 < .60 ** 2 || r2 > .975 ** 2) continue;
        const side = Math.abs(nx) > Math.abs(ny) ? (nx < 0 ? 'left' : 'right') : (ny < 0 ? 'top' : 'bottom');
        const sector = sectors[side], i = 4 * (y * w + x);
        if (r2 > .90 ** 2) {
          sector.total++;
          sector.gaps += Number(isGap(i));
          sector.edges += Number(isGap(i) !== isGap(i + 4));
        }
        // Green carries the brightness of the rendered grain. Reject magenta
        // and its antialiased boundary before averaging.
        if (pixels[i] - pixels[i + 1] < 18 && pixels[i + 2] - pixels[i + 1] < 18) {
          sector.ink++;
          sector.light += pixels[i + 1];
        }
      }
    }
    return Object.fromEntries(Object.entries(sectors).map(([side, s]) =>
      [side, { light: s.light / s.ink, gaps: s.gaps / s.total, edges: s.edges / s.total }]));
  }, png.toString('base64'));
}

// Read actual dust pixels, including those that have crossed the silhouette.
function sampleDust() {
  const canvas = document.querySelector('.tm-lunar-dust');
  const ctx = canvas.getContext('2d');
  const {width, height} = canvas;
  const moonWidth = document.querySelector('.tm-explorer-moon').getBoundingClientRect().width;
  const rim = width * moonWidth / canvas.getBoundingClientRect().width / 2;
  const rgba = ctx.getImageData(0, 0, width, height).data;
  const light = { left: 0, right: 0, top: 0, bottom: 0 };
  const weight = { left: 0, right: 0, top: 0, bottom: 0 };
  let exterior = 0, rightExterior = 0, checksum = 2166136261;
  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      const alpha = rgba[4 * (py * width + px) + 3];
      if (!alpha) continue;
      checksum = Math.imul(checksum ^ (py * width + px), 16777619) ^ alpha;
      const dx = px - width / 2, dy = py - height / 2;
      if (dx * dx + dy * dy > rim * rim) {
        exterior++;
        if (dx > 0) rightExterior++;
        const side = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'top' : 'bottom');
        light[side] += alpha * rgba[4 * (py * width + px) + 1];
        weight[side] += alpha;
      }
    }
  }
  for (const side of Object.keys(light)) light[side] /= weight[side];
  return { exterior, rightExterior, checksum, light };
}

// Replay the same motion clock with each cursor position. Using the same
// angle keeps the real variations in the mapped crater field out of the test.
const directions = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };
async function replayParticles(side) {
  const page = await browser.newPage({viewport: {width: 900, height: 700}, reducedMotion: 'reduce'});
  await page.clock.install({time: new Date('2026-01-01T00:00:00Z')});
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  await page.goto(base, {waitUntil: 'networkidle'});
  await page.clock.runFor(80);
  const box = await page.locator('.tm-explorer-moon[data-render-mode="webgl"]').boundingBox();
  assert(box, 'WebGL surface should be ready for particle replay');
  await page.emulateMedia({reducedMotion: 'no-preference'});
  // Chromium delivers the media-change event asynchronously. Begin at the first
  // moving frame, so the renderer starts at the same longitude in every replay.
  let firstAngle = 0;
  for (let frame = 0; frame < 60 && firstAngle === 0; frame++) {
    await page.clock.runFor(16);
    firstAngle = await angle(page);
  }
  assert(firstAngle > 0 && firstAngle <= .13, 'Replay must begin on the first 16ms rotation step');
  if (side) {
    const [x, y] = directions[side];
    await page.mouse.move(box.x + box.width * (.5 + .46 * x), box.y + box.height * (.5 + .46 * y));
  } else {
    await page.mouse.move(-4, -4);
  }
  const start = await page.evaluate(sampleDust);
  await page.clock.runFor(640);
  const end = await page.evaluate(sampleDust);
  const rotation = delta(firstAngle, await angle(page));
  assert(Math.abs(rotation - 4.8) < .002, 'A 640ms replay must advance the 48-second spin by 4.8 degrees');
  const surface = await sampleSurface(page, box);
  if (side === 'left' || side === 'right') {
    await page.screenshot({path: `editorial-snapshots/moon-light-${side}.png`, clip: {
      x: Math.floor(box.x - .12 * box.width), y: Math.floor(box.y - .1 * box.height),
      width: Math.floor(box.width * 1.24), height: Math.floor(box.height * 1.18),
    }});
  }
  await page.mouse.move(-4, -4);
  await page.clock.runFor(960);
  const released = await sampleSurface(page, box);
  await page.close();
  assert(end.exterior > 20 && end.checksum !== start.checksum, 'Dust should travel beyond the moon rim');
  return { rotation, surface, released, end };
}

// Advance real pointer events on a fixed clock to capture the rendered trail
// mid-flight. A slow software GPU must not decide when the trail has expired.
async function checkComet() {
  const page = await browser.newPage({viewport: {width: 1440, height: 900}});
  await page.clock.install({time: new Date('2026-01-01T00:00:00Z')});
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  await page.goto(base, {waitUntil: 'networkidle'});
  await page.clock.runFor(80);
  const moon = await page.locator('.tm-explorer-moon[data-render-mode="webgl"]').boundingBox();
  const overlay = page.locator('.tm-comet-cursor');
  const head = overlay.locator('.tm-comet-head');
  const path = overlay.locator('.tm-comet-trail');
  const getShape = () => path.evaluate(el => el.getAttribute('d') || '');
  const bounds = () => head.evaluate(el => {
    const r = el.getBoundingClientRect();
    return {x: r.x + r.width / 2, y: r.y + r.height / 2, width: r.width};
  });
  const start = {x: Math.round(moon.x + .66 * moon.width), y: Math.round(moon.y + .49 * moon.height)};
  const end = {x: Math.round(moon.x + .84 * moon.width), y: Math.round(moon.y + .28 * moon.height)};
  await page.mouse.move(start.x, start.y);
  await page.clock.runFor(480);
  assert.equal(await overlay.getAttribute('data-visible'), 'true', 'A fine-pointer move should reveal the comet');
  assert.equal(await overlay.evaluate(el => getComputedStyle(el).pointerEvents), 'none');
  assert.equal(await overlay.getAttribute('aria-hidden'), 'true');
  const normal = await bounds();
  assert(normal.width >= 7 && normal.width <= 10, 'The glowing cursor head should be a small dot');
  assert(Math.hypot(start.x - normal.x, start.y - normal.y) < 2, 'The head should settle on the actual pointer');

  for (let step = 1; step <= 6; step++) {
    const t = step / 6;
    await page.mouse.move(Math.round(start.x + t * (end.x - start.x)),
      Math.round(start.y + t * (end.y - start.y) - 18 * Math.sin(Math.PI * t)));
    await page.clock.runFor(16);
  }
  const moving = await bounds(), ribbon = await getShape();
  assert(moving.x > start.x && moving.x < end.x - 1, 'The comet should ease behind the moving pointer');
  assert(ribbon && await path.evaluate(el => el.getTotalLength() > 12), 'Movement should leave a visible tapered path');
  await page.screenshot({path: 'editorial-snapshots/hero-1440-comet.png'});
  await page.clock.runFor(800);
  const settled = await bounds();
  assert(Math.hypot(end.x - settled.x, end.y - settled.y) < 2, 'The head should catch up at rest');
  assert.equal(await getShape(), '', 'The moving ribbon should disappear after its short lifetime');

  const menu = page.getByRole('button',{name:'Open navigation',exact:true});
  const menuBox = await menu.boundingBox();
  await page.mouse.move(menuBox.x + menuBox.width / 2, menuBox.y + menuBox.height / 2);
  await page.clock.runFor(480);
  assert.equal(await overlay.getAttribute('data-hover'), 'true', 'Links and buttons should switch to the ring');
  await head.evaluate(el => el.getAnimations().forEach(animation => animation.finish()));
  const ring = await bounds();
  assert(ring.width >= 38 && ring.width <= 42, 'The active control cursor should expand to a 40px ring');
  assert.equal(await head.evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)', 'The ring center should be open');

  await page.keyboard.press('Shift');
  assert.equal(await overlay.getAttribute('data-visible'), 'false', 'Keyboard navigation should hide the decorative pointer');
  await page.mouse.move(start.x, start.y);
  await page.clock.runFor(32);
  assert.equal(await overlay.getAttribute('data-visible'), 'true', 'A mouse move should restore the comet');
  await page.mouse.move(-4, -4);
  assert.equal(await page.locator('html[data-tm-comet-active]').count(), 0, 'Leaving the page should restore the native cursor');

  await page.locator('#about').getByRole('button', {name:'Start a project'}).evaluate(button => button.click());
  await page.clock.runFor(160);
  const dialog = page.getByRole('dialog', {name:'Start a project'});
  const close = dialog.getByRole('button', {name:'Close project inquiry'});
  const closeBox = await close.boundingBox();
  await page.mouse.move(closeBox.x + closeBox.width / 2, closeBox.y + closeBox.height / 2);
  await page.clock.runFor(160);
  assert.notEqual(await close.evaluate(el => getComputedStyle(el).cursor), 'none',
    'Top-layer dialog buttons should keep a visible native cursor');
  const field = dialog.getByLabel('Name', {exact:true});
  await field.evaluate(el => el.scrollIntoView({block:'nearest', behavior:'instant'}));
  const fieldBox = await field.boundingBox();
  await page.mouse.move(fieldBox.x + fieldBox.width / 2, fieldBox.y + fieldBox.height / 2);
  await page.clock.runFor(320);
  assert(['auto', 'text'].includes(await field.evaluate(el => getComputedStyle(el).cursor)), 'Keep native text editing');
  assert.equal(await overlay.getAttribute('data-visible'),'false','Hide the comet inside editable fields');
  await page.close();
}

async function swipe(session, from, to) {
  const dispatch = (type, points) => session.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  await dispatch('touchStart', [from]);
  for (let step = 1; step <= 8; step++) {
    await dispatch('touchMove', [{
      x: from.x + (to.x - from.x) * step / 8,
      y: from.y + (to.y - from.y) * step / 8,
    }]);
  }
  await dispatch('touchEnd', []);
}

// Use the measured scene and cover to seek through the first screen of scroll.
async function seekHeroScroll(page, fraction) {
  await page.locator('.tm-camera-sequence').evaluate(async (scene, progress) => {
    const destination = () => Math.round(scene.getBoundingClientRect().top + scrollY +
      scene.querySelector('#home').offsetHeight * progress);
    let target = destination(), stable = 0;
    window.scrollTo({top:target, behavior:'instant'});
    const deadline = performance.now() + 5000;
    do {
      await new Promise(resolve => requestAnimationFrame(resolve));
      const next = destination();
      if (Math.abs(next - target) > 1 || Math.abs(scrollY - next) > 1) {
        target = next;
        stable = 0;
        window.scrollTo({top:target, behavior:'instant'});
      } else stable++;
    } while (stable < 3 && performance.now() < deadline);
    if (stable < 3) throw new Error('Opening capture could not settle at ' + progress);
  }, fraction);
}

async function checkOpeningCamera(page, width) {
  const scene = page.locator('.tm-camera-sequence');
  const position = () => scene.evaluate(el => {
    const hero = el.querySelector('.tm-explorer-hero');
    const project = el.querySelector('#project');
    const space = el.querySelector('.tm-camera-space');
    const cover = hero.getBoundingClientRect(), work = project.getBoundingClientRect();
    const moon = hero.querySelector('.tm-explorer-moon').getBoundingClientRect();
    const card = project.querySelector('.tm-hung-paper').getBoundingClientRect();
    const nextCard = project.querySelectorAll('.tm-hung-paper')[1].getBoundingClientRect();
    const headingRange = document.createRange();
    headingRange.selectNodeContents(project.querySelector('.tm-hung-heading'));
    const heading = headingRange.getBoundingClientRect();
    const surface = node => {
      const style = getComputedStyle(node);
      return {color:style.backgroundColor, image:style.backgroundImage};
    };
    return {hero:cover.toJSON(), project:work.toJSON(), card:card.toJSON(), nextCard:nextCard.toJSON(),
      heading:heading.toJSON(), headerHeight:document.querySelector('[data-editorial-nav]')?.offsetHeight ?? 0, scrollY,
      moon:{left:moon.left-cover.left, top:moon.top-cover.top, width:moon.width, height:moon.height, right:moon.right},
      sceneHeight:el.getBoundingClientRect().height,
      surfaces:[hero,project].map(surface), backdrop:surface(space),
      space:{...space.getBoundingClientRect().toJSON(), display:getComputedStyle(space).display},
      heroSkyDisplay:getComputedStyle(hero.querySelector('.tm-explorer-sky')).display,
      overflow:document.documentElement.scrollWidth-innerWidth};
  });
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.locator('.tm-camera-sequence[data-camera-mode="pan"]').waitFor();
  await seekHeroScroll(page, 0);
  const original = await position();
  assert(Math.abs(original.hero.left) < 2 && Math.abs(original.project.left-width) < 2,
    'The camera should open on the main page with Projects immediately to its right');
  assert(Math.abs(original.sceneHeight-original.hero.height-original.project.height) < 3,
    'The opening and vertical project stack should retain their combined document height');
  let midpoint, settled, arrival, previous = original;
  for (const progress of [0,.25,.5,.75,.8,.9,1,1.02,1.15]) {
    await seekHeroScroll(page, progress);
    const actual = await position();
    assert(['left','top','width','height'].every(key => Math.abs(actual.moon[key]-original.moon[key]) < 1),
      'The moon must stay in its original position within the main page');
    assert.deepEqual(actual.surfaces[1], actual.surfaces[0], 'Both panels should share the same paper surface');
    assert(actual.space.display !== 'none' && actual.backdrop.color === 'rgb(241, 226, 206)' &&
      actual.backdrop.image.includes('soft-paper-grain') && Math.abs(actual.space.left) < 2 &&
      Math.abs(actual.space.width-width) < 2 && actual.space.top <= 1 && actual.space.bottom >= page.viewportSize().height-1,
      'One continuous paper backdrop should fill the view through the pan and release');
    assert(actual.overflow <= 2, 'The camera must not create a horizontal document scrollbar');
    if (progress <= 1) {
      assert(Math.abs(actual.hero.top-original.hero.top) < 2 && Math.abs(actual.project.top-original.project.top) < 2 &&
        Math.abs(actual.card.top-original.card.top) < 2,
        'Scrolling into Projects should move the scene only horizontally on a level line');
      assert(Math.abs(actual.hero.right-actual.project.left) < 2,
        'The main page and Projects should remain adjacent in the same scene');
      assert(actual.hero.left <= previous.hero.left+1 && actual.project.left <= previous.project.left+1,
        'Scrolling down should reveal Projects from the right');
    } else {
      assert(Math.abs(actual.project.left-arrival.project.left) < 2 && Math.abs(actual.card.left-arrival.card.left) < 2 &&
        Math.abs(actual.project.top+actual.scrollY-arrival.project.top-arrival.scrollY) < 2 &&
        Math.abs(actual.card.top+actual.scrollY-arrival.card.top-arrival.scrollY) < 2,
        'After the full-screen hold, the project column should scroll vertically without further horizontal movement or a jump');
    }
    if (progress === .5) {
      midpoint = actual;
      assert(actual.hero.left < -width*.2 && actual.project.left > width*.2 && actual.project.left < width*.8,
        'The middle of the entry should show the camera moving to the right side of the scene');
    }
    if (progress >= .8 && progress <= 1) {
      assert(actual.moon.right <= 1 && Math.abs(actual.project.left) < 2 && Math.abs(actual.project.right-width) < 2 &&
        Math.abs(actual.project.top) < 2,
        'Projects should fill the screen before downward movement begins');
      assert(actual.heading.top >= actual.headerHeight+4 && actual.heading.bottom < actual.card.top &&
        actual.card.left >= -1 && actual.card.right <= width+1 && actual.card.bottom <= page.viewportSize().height+1 &&
        actual.nextCard.top >= page.viewportSize().height-1,
        'The arrival screen should show its heading and complete first project, with the next project below the fold: ' +
          JSON.stringify({heading:actual.heading, card:actual.card, nextTop:actual.nextCard.top, header:actual.headerHeight}));
      if (!settled) settled = actual;
      else {
        assert(actual.scrollY-settled.scrollY > 25 &&
          ['left','top'].every(key => Math.abs(actual.project[key]-settled.project[key]) < 2 &&
            Math.abs(actual.card[key]-settled.card[key]) < 2),
          'The complete Projects screen should remain still through a clear arrival interval before vertical scrolling');
      }
    }
    if (progress === 1) {
      arrival = actual;
      await page.waitForFunction(() => document.querySelector('.tm-explorer-moon')?.dataset.animating === 'false');
    }
    if ([0,.5,.9,1,1.15].includes(progress)) {
      await page.screenshot({path:'editorial-snapshots/camera-' + width + '-' + String(Math.round(progress*100)).padStart(3,'0') + '.png'});
    }
    previous = actual;
  }
  await seekProjectGallery(page.locator('#project'), .5);
  const galleryMiddle = await position();
  assert(Math.abs(galleryMiddle.project.left) < 2 && Math.abs(galleryMiddle.card.left-arrival.card.left) < 2 &&
    Math.abs(galleryMiddle.card.top+galleryMiddle.scrollY-arrival.card.top-arrival.scrollY) < 2,
    'Further project scrolling should continue downward in the same column');
  await seekHeroScroll(page, .9);
  const reverseArrival = await position();
  assert(['left','top'].every(key => Math.abs(reverseArrival.project[key]-settled.project[key]) < 2 &&
    Math.abs(reverseArrival.card[key]-settled.card[key]) < 2),
    'Scrolling back up should return to the same full-screen Projects view before the reverse horizontal move');
  await seekHeroScroll(page, .5);
  const reverse = await position();
  assert(Math.abs(reverse.hero.left-midpoint.hero.left) < 2 && Math.abs(reverse.project.left-midpoint.project.left) < 2 &&
    Math.abs(reverse.hero.top-midpoint.hero.top) < 2 && Math.abs(reverse.project.top-midpoint.project.top) < 2,
    'Scrolling back up through Projects should retrace the horizontal opening smoothly');

  // Keyboard entry must reveal the offscreen project panel before its cards receive focus.
  await seekHeroScroll(page, 0);
  const next = page.getByRole('link',{name:'Explore selected projects',exact:true});
  await next.focus({preventScroll:true});
  await page.keyboard.press('Tab');
  await page.waitForFunction(() => document.activeElement === document.querySelector('#project .tm-hung-strip'));
  await page.keyboard.press('Tab');
  await checkGalleryFocus(page.locator('#project .tm-hung-paper').first());
  assert(Math.abs((await position()).project.left) < 2, 'Keyboard entry should complete the horizontal camera transition');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  await page.waitForFunction(() => document.activeElement === document.querySelector('.tm-explorer-next') &&
    Math.abs(document.querySelector('.tm-explorer-hero').getBoundingClientRect().left) < 2);

  await seekHeroScroll(page, .5);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.locator('.tm-camera-sequence[data-camera-mode="native"]').waitFor();
  await seekHeroScroll(page, .5);
  const reduced = await position();
  assert(Math.abs(reduced.hero.left) < 2 && Math.abs(reduced.project.left) < 2 &&
    reduced.hero.top < -reduced.hero.height*.2 && reduced.project.top > reduced.hero.height*.2 &&
    Math.abs(reduced.project.top-reduced.hero.bottom) < 2 &&
    reduced.space.display === 'none' && reduced.heroSkyDisplay !== 'none',
    'Reduced motion should replace the sideways opening with ordinary vertical sections');
  assert(['left','top','width','height'].every(key => Math.abs(reduced.moon[key]-original.moon[key]) < 1),
    'Changing the motion preference must keep the moon in its cover position');
  await seekHeroScroll(page, 1);
  const reducedArrival = await position();
  assert(Math.abs(reducedArrival.project.top-arrival.project.top) < 2 &&
    Math.abs(reducedArrival.project.left-arrival.project.left) < 2 &&
    Math.abs(reducedArrival.project.height-arrival.project.height) < 2,
    'The vertical showcase should start in the same place with either motion preference');
}

async function seekProjectGallery(section, fraction) {
  const state = await section.evaluate(async (el, progress) => {
    const track = el.querySelector('.tm-hung-strip');
    const first = el.querySelector('.tm-hung-paper');
    const scene = el.closest('.tm-camera-sequence');
    const home = scene.querySelector('#home');
    const sample = () => {
      const start = scene.getBoundingClientRect().top + scrollY + home.offsetHeight;
      const end = start + el.offsetHeight - innerHeight;
      const travel = Math.max(0, end-start);
      const targetY = Math.min(document.documentElement.scrollHeight-innerHeight, Math.max(0, start+travel*progress));
      const bounds = first.getBoundingClientRect();
      return {pageY:scrollY, targetY, travel, first:bounds.top, left:bounds.left,
        transform:getComputedStyle(track).transform, trackOverflow:track.scrollWidth-track.clientWidth};
    };
    let reading = sample(), stableFrames = 0;
    window.scrollTo({top:reading.targetY, behavior:'instant'});
    const deadline = performance.now() + 5000;
    do {
      await new Promise(resolve => requestAnimationFrame(resolve));
      reading = sample();
      if (Math.abs(reading.pageY-reading.targetY) >= 1.1) {
        stableFrames = 0;
        window.scrollTo({top:reading.targetY, behavior:'instant'});
      } else stableFrames++;
    } while (stableFrames < 3 && performance.now() < deadline);
    return {...reading, stableFrames};
  }, fraction);
  assert.equal(state.stableFrames, 3, 'Project showcase failed to settle at ' + fraction + ': ' + JSON.stringify(state));
  return state;
}

async function checkGalleryFocus(target) {
  const state = await target.evaluate(async button => {
    const section = document.querySelector('#project');
    const track = section.querySelector('.tm-hung-strip');
    const label = el => el?.getAttribute('aria-label') || el?.textContent?.trim().slice(0, 80) || el?.tagName;
    const deadline = performance.now() + 5000;
    let result, stableFrames = 0;
    do {
      await new Promise(resolve => requestAnimationFrame(resolve));
      const rect = button.getBoundingClientRect();
      const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
      const focused = document.activeElement === button;
      const aperture = section.querySelector('.tm-hung-window').getBoundingClientRect();
      const inRail = !track.contains(button) || (x >= aperture.left && x <= aperture.right);
      const reachable = button.contains(document.elementFromPoint(x, y));
      stableFrames = focused && inRail && reachable ? stableFrames + 1 : 0;
      result = {intended:label(button), active:label(document.activeElement), rect:rect.toJSON(), aperture:aperture.toJSON(),
        trackScrollLeft:track.scrollLeft, sectionTop:section.getBoundingClientRect().top, scrollY, stableFrames};
    } while (stableFrames < 3 && performance.now() < deadline);
    return result;
  });
  assert.equal(state.stableFrames, 3, `Keyboard focus must reach the visible gallery control: ${JSON.stringify(state)}`);
}

async function checkProjectShowcase(covers, viewportWidth) {
  assert.equal(await covers.count(), 4, 'Each of the four projects needs a showcase card');
  const cards = await covers.evaluateAll(buttons => Promise.all(buttons.map(async button => {
    const box = button.getBoundingClientRect();
    const style = getComputedStyle(button);
    const title = button.querySelector('.tm-box-title');
    const category = button.querySelector('.tm-box-category');
    const description = button.querySelector('.tm-box-description');
    const content = button.querySelector('.tm-box-content');
    const action = button.querySelector('.tm-box-action');
    if (!title || !category || !description || !content || !action?.querySelector('svg')) {
      throw new Error('Missing project details or open arrow on ' + button.getAttribute('aria-label'));
    }
    const visibleInside = node => {
      const rect = node.getBoundingClientRect(), nodeStyle = getComputedStyle(node);
      return rect.width > 0 && rect.height > 0 && nodeStyle.display !== 'none' &&
        nodeStyle.visibility === 'visible' && Number(nodeStyle.opacity) > 0 &&
        rect.left >= box.left - 1 && rect.top >= box.top - 1 &&
        rect.right <= box.right + 1 && rect.bottom <= box.bottom + 1;
    };
    const textGroup = content.getBoundingClientRect();
    const cover = button.querySelector('.tm-box-cover');
    if (!cover?.src) throw new Error('Missing project photograph on ' + button.getAttribute('aria-label'));
    // Decode each source independently so offscreen, lazily loaded covers are
    // checked without changing their loading behavior in the actual gallery.
    const photograph = new Image();
    photograph.src = cover.currentSrc || cover.src;
    await photograph.decode();
    const photographBox = cover.getBoundingClientRect();
    const photographStyle = getComputedStyle(cover);
    return {title:title.textContent.trim(), expected:button.closest('article').dataset.galleryTitle,
      category:category.textContent.trim(), description:description.textContent.trim(),
      detailsVisible:[title,category,description,action].every(visibleInside),
      width:box.width, height:box.height, radius:parseFloat(style.borderTopLeftRadius),
      clipsImage:['hidden','clip'].includes(style.overflowX) && ['hidden','clip'].includes(style.overflowY),
      source:photograph.src, artworkSource:cover.dataset.artworkSource,
      imageWidth:photograph.naturalWidth, imageHeight:photograph.naturalHeight,
      visibleImage:photographStyle.display !== 'none' && photographStyle.visibility === 'visible' &&
        parseFloat(photographStyle.opacity) > 0 && photographBox.left <= box.left + 2 && photographBox.top <= box.top + 2 &&
        photographBox.right >= box.right - 2 && photographBox.bottom >= box.bottom - 2,
      centerX:textGroup.left + textGroup.width/2 - box.left - box.width/2,
      centerY:textGroup.top + textGroup.height/2 - box.top - box.height/2};
  })));
  for (const box of cards) {
    checkImageCandidate(box);
    assert(box.title && box.title === box.expected && box.category && box.description && box.detailsVisible,
      'Each card should show its project name, category, short description and open arrow: ' + JSON.stringify(box));
    assert(box.imageWidth > 0 && box.imageHeight > 0 && box.visibleImage && box.clipsImage && box.radius > 0,
      'Each project photograph should fill a rounded, clipped showcase card: ' + JSON.stringify(box));
    assert(box.width >= viewportWidth * (viewportWidth < 600 ? .75 : .5) && box.height > 200 &&
      Math.abs(box.centerX) < 3 && Math.abs(box.centerY) < 5,
      'The large showcase card should center its project details: ' + JSON.stringify(box));
  }
  assert.equal(new Set(cards.map(box => box.source)).size, 4, 'Each project should have its own cover artwork');
}

async function checkProjectGallery(page, width) {
  await page.emulateMedia({reducedMotion:'no-preference'});
  const section = page.locator('#project');
  const stage = section.locator('.tm-hung-shell');
  const covers = section.locator('.tm-hung-paper');
  await page.locator('#project[data-gallery-mode="vertical"]').waitFor();
  await page.evaluate(() => window.scrollTo({top:0, behavior:'instant'}));
  await page.getByRole('link',{name:'Explore selected projects',exact:true}).focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => {
    const heading = document.querySelector('#project .tm-hung-heading').getBoundingClientRect();
    const project = document.querySelector('#project').getBoundingClientRect();
    return Math.abs(project.left) < 2 && Math.abs(project.top) < 2 &&
      heading.top >= 0 && heading.bottom < innerHeight &&
      !document.querySelector('#project.section-reveal-active') && !document.querySelector('.tm-page-turn-flash');
  });
  await seekProjectGallery(section, 0);
  await checkProjectShowcase(covers, width);
  const hasRules = await section.locator('.tm-hung-heading, .tm-hung-footer').evaluateAll(nodes =>
    nodes.some(el => ['borderTopWidth', 'borderBottomWidth'].some(edge => parseFloat(getComputedStyle(el)[edge]) > 0)));
  assert.equal(hasRules, false, 'The gallery should have no horizontal dividers');
  const layout = () => stage.evaluate(el => {
    const cards = [...el.querySelectorAll('.tm-hung-paper')].map(node => node.getBoundingClientRect().toJSON());
    const track = el.querySelector('.tm-hung-strip');
    const heading = el.querySelector('.tm-hung-heading').getBoundingClientRect();
    const footer = el.querySelector('.tm-hung-footer').getBoundingClientRect();
    return {cards, heading:heading.toJSON(), footer:footer.toJSON(), scrollY,
      stagePosition:getComputedStyle(el).position, transform:getComputedStyle(track).transform,
      railOverflow:track.scrollWidth-track.clientWidth,
      overflow:document.documentElement.scrollWidth-innerWidth};
  });
  let initial;
  for (const [name,fraction] of [['start',0],['middle',.5],['end',1]]) {
    await seekProjectGallery(section, fraction);
    const frame = await layout();
    if (!initial) initial = frame;
    assert(!['sticky','fixed'].includes(frame.stagePosition) && frame.transform === 'none' && frame.railOverflow <= 2,
      'Projects should use a naturally scrolling vertical stack without a pinned horizontal rail');
    assert(frame.cards.every((card,index) => Math.abs(card.left-frame.cards[0].left) < 2 &&
      Math.abs(card.right-frame.cards[0].right) < 2 && (index === 0 || card.top >= frame.cards[index-1].bottom+16)),
      'All project cards should stack below one another with clear spacing');
    assert(Math.abs(frame.heading.left-frame.cards[0].left) < 2 && Math.abs(frame.footer.right-frame.cards[0].right) < 2,
      'The heading, covers and footer should share one column');
    assert(frame.cards.every((card,index) => Math.abs(card.left-initial.cards[index].left) < 2 &&
      Math.abs(card.top+frame.scrollY-initial.cards[index].top-initial.scrollY) < 2),
      'Scrolling should move each card vertically with the document and keep its horizontal position fixed');
    assert(frame.overflow <= 2, 'The vertical showcase should never widen the page');
    await page.screenshot({path:'editorial-snapshots/projects-' + width + '-' + name + '.png', animations:'disabled'});
    if (fraction === 0) {
      await section.locator('.tm-hung-study').first().screenshot({
        path:'editorial-snapshots/project-box-' + width + '.png', animations:'disabled',
      });
    }
  }
  // From the final project the page should travel straight down into Posters, then retrace the same path.
  const height = page.viewportSize().height;
  const endOfProjects = await page.evaluate(() => scrollY);
  for (const [name, progress] of [['end', 0], ['middle', .5], ['arrival', 1], ['reverse', .5]]) {
    const frame = await section.evaluate(async (el, top) => {
      window.scrollTo({top, behavior:'instant'});
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const rect = node => node.getBoundingClientRect().toJSON();
      return {
        project:rect(el), poster:rect(document.querySelector('#posters')),
        card:rect(el.querySelector('.tm-hung-study:last-child .tm-hung-paper')),
        index:rect(el.querySelector('.tm-hung-footer button')),
        overflow:document.documentElement.scrollWidth-innerWidth,
      };
    }, endOfProjects + progress * height);
    assert(Math.abs(frame.project.left) < 2 && Math.abs(frame.poster.left) < 2 &&
      Math.abs(frame.poster.right-width) < 2 && frame.overflow <= 2,
      'Projects and Posters should stay aligned with the viewport throughout the vertical handoff');
    assert(Math.abs(frame.project.bottom-frame.poster.top) < 2 &&
      Math.abs(frame.poster.top-height*(1-progress)) < 2,
      'The poster section should follow immediately beneath the final project in both directions: ' +
      JSON.stringify(frame));
    if (progress === 0) {
      assert(frame.card.top >= -1 && frame.card.bottom <= frame.index.top+1 && frame.index.bottom <= height+1,
        'The entire last project cover and index should be visible before the poster section enters');
    }
    if (name !== 'reverse') {
      await page.screenshot({path:`editorial-snapshots/project-exit-${width}-${name}.png`, animations:'disabled'});
    }
  }
  const footerButton = section.getByRole('button',{name:/view index/i});
  await footerButton.focus({preventScroll:true});
  await page.keyboard.press('Tab');
  await page.waitForFunction(() => {
    const button = document.querySelector('#posters .tm-poster-card');
    const rect = button.getBoundingClientRect();
    return button === document.activeElement && button.contains(document.elementFromPoint(rect.left+rect.width/2, rect.top+rect.height/2));
  });
  await page.keyboard.press('Shift+Tab');
  await checkGalleryFocus(footerButton);

  await seekProjectGallery(section, 0);
  const firstCover = section.getByRole('button',{name:'Open LUMERA case study',exact:true});
  const lastCover = section.getByRole('button',{name:'Open Poster Typography case study',exact:true});
  await firstCover.focus();
  await page.keyboard.press('Enter');
  const caseStudy = page.locator('.tm-brand-showcase');
  await caseStudy.waitFor({state:'visible'});
  await caseStudy.locator('img').first().evaluate(image => image.decode());
  await page.keyboard.press('Escape');
  await caseStudy.waitFor({state:'hidden'});
  await checkGalleryFocus(firstCover);
  await page.keyboard.press('ArrowDown');
  await checkGalleryFocus(covers.nth(1));
  await page.keyboard.press('ArrowUp');
  await checkGalleryFocus(firstCover);
  await page.keyboard.press('End');
  await checkGalleryFocus(lastCover);
  await page.keyboard.press('Enter');
  const posterStudy = page.locator('.tm-epok-study-overlay');
  await posterStudy.waitFor({state:'visible'});
  const thumbs = posterStudy.locator('.tm-epok-study-thumbnails button');
  assert.equal(await thumbs.count(),3,'Grouped posters changed');
  await page.keyboard.press('ArrowRight');
  assert.equal(await thumbs.nth(1).getAttribute('aria-pressed'),'true','The next poster plate must open with the keyboard');
  await page.keyboard.press('Escape');
  await posterStudy.waitFor({state:'hidden'});
  await checkGalleryFocus(lastCover);

  const beforePreference = await layout();
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.locator('.tm-camera-sequence[data-camera-mode="native"]').waitFor();
  await checkGalleryFocus(lastCover);
  const afterPreference = await layout();
  assert(afterPreference.cards.every((card,index) =>
    Math.abs(card.top+afterPreference.scrollY-beforePreference.cards[index].top-beforePreference.scrollY) < 2 &&
    Math.abs(card.height-beforePreference.cards[index].height) < 2),
    'Reduced motion should keep the same vertical card layout and focused project');
  await page.keyboard.press('Home');
  for (const cover of await covers.all()) {
    await checkGalleryFocus(cover);
    await page.keyboard.press('Tab');
  }
  const indexButton = section.getByRole('button',{name:/view index/i});
  await checkGalleryFocus(indexButton);
  await page.keyboard.press('Enter');
  const index = page.locator('.tm-epok-overlay[role="dialog"]');
  await index.waitFor({state:'visible'});
  assert.equal(await index.locator('.tm-epok-index-row').count(),4,'The index should include all four studies');
  await page.keyboard.press('Tab');
  assert(await index.locator('.tm-epok-index-row').first().evaluate(el => el === document.activeElement), 'Tab should reach the first index entry');
  await page.keyboard.press('Escape');
  await index.waitFor({state:'hidden'});
  await checkGalleryFocus(indexButton);

  // Opening from the index should retain its trigger through artwork and project navigation.
  await page.keyboard.press('Enter');
  await index.waitFor({state:'visible'});
  await index.getByRole('button', {name:/RIWAQ Fragrances/}).click();
  await index.waitFor({state:'hidden'});
  await caseStudy.getByRole('heading', {name:'RIWAQ', exact:true}).waitFor();
  const galleryPage = caseStudy.locator('.tm-brand-showcase__page');
  const artwork = caseStudy.locator('.tm-brand-showcase__gallery').getByRole('button').first();
  await artwork.scrollIntoViewIfNeeded();
  await artwork.locator('img').evaluate(image => image.decode());
  await artwork.focus();
  const artworkLabel = await artwork.getAttribute('aria-label');
  const beforeArtwork = await artwork.evaluate(button => ({
    scrollTop:button.closest('.tm-brand-showcase__page').scrollTop,
    source:button.querySelector('img').currentSrc,
    artworkSource:button.querySelector('img').dataset.artworkSource,
  }));
  checkImageCandidate(beforeArtwork);
  assert(beforeArtwork.scrollTop > 0, 'The artwork check should exercise a scrolled gallery');
  await page.keyboard.press('Enter');
  const artworkViewer = caseStudy.locator('.tm-brand-artwork-viewer[role="dialog"]');
  await artworkViewer.waitFor({state:'visible'});
  await artworkViewer.locator('img').evaluate(image => image.decode());
  const expandedImage = await readArtworkImage(artworkViewer.locator('img'));
  checkImageCandidate(expandedImage);
  assert.equal(expandedImage.artworkSource, beforeArtwork.artworkSource,
    'Expanding a gallery crop should open the complete original artwork');
  await artworkViewer.getByRole('button', {name:'Zoom in',exact:true}).click();
  await artworkViewer.locator('img').evaluate(image => image.decode());
  const zoomedImage = await readArtworkImage(artworkViewer.locator('img'));
  checkImageCandidate(zoomedImage, true);
  assert.equal(imagePath(zoomedImage.source), beforeArtwork.artworkSource,
    'Zooming should retain access to the full-resolution original');
  await artworkViewer.getByRole('button', {name:'Fit artwork',exact:true}).click();
  await artworkViewer.locator('img').evaluate(image => image.decode());
  checkImageCandidate(await readArtworkImage(artworkViewer.locator('img')));
  await page.keyboard.press('Escape');
  await artworkViewer.waitFor({state:'hidden'});
  await page.waitForFunction(label => document.activeElement?.getAttribute('aria-label') === label, artworkLabel);
  assert(await caseStudy.isVisible(), 'Escape from artwork should keep the branding gallery open');
  assert(Math.abs(await galleryPage.evaluate(el => el.scrollTop) - beforeArtwork.scrollTop) < 2,
    'Closing artwork should preserve the gallery scroll position');

  const identityDetails = caseStudy.locator('.tm-brand-showcase__details');
  await identityDetails.locator('summary').click();
  assert(await identityDetails.evaluate(el => el.open), 'Identity details should expand before changing projects');
  await caseStudy.getByRole('button', {name:/^Next project/}).click();
  await caseStudy.getByRole('heading', {name:'Roast & Rhythm', exact:true}).waitFor();
  assert.equal(await galleryPage.evaluate(el => el.scrollTop), 0, 'The next project should begin at the top');
  assert.equal(await identityDetails.evaluate(el => el.open), false, 'The next project should start with identity details closed');
  await page.keyboard.press('Escape');
  await caseStudy.waitFor({state:'hidden'});
  await checkGalleryFocus(indexButton);
}

// A native downward gesture should pan from Home to Projects, then continue vertically into Posters.
async function checkProjectScrollInput(page, width) {
  await page.emulateMedia({reducedMotion:'no-preference'});
  const section = page.locator('#project[data-gallery-mode="vertical"]');
  await section.waitFor();
  const {height} = page.viewportSize();
  const gesture = async () => {
    if (width === 375) {
      const touch = await page.context().newCDPSession(page);
      await swipe(touch, {x:width/2,y:height*.65}, {x:width/2,y:height*.47});
      await touch.detach();
    } else {
      await page.mouse.move(width/2, height*.6);
      await page.mouse.wheel(0, 160);
    }
  };
  const startProbe = phase => page.evaluate(phase => {
    const home = document.querySelector('#home');
    const projects = document.querySelector('#project');
    const scene = projects.closest('.tm-camera-sequence');
    const projectStart = scene.getBoundingClientRect().top + scrollY + home.offsetHeight;
    const panels = {
      opening: [home, projects],
      gallery: [projects, projects.querySelector('.tm-hung-paper')],
      exit: [projects, document.querySelector('#posters')],
      posters: [document.querySelector('.tm-poster-stage'), document.querySelector('.tm-poster-track')],
    };
    const [first, next] = panels[phase];
    const end = phase === 'opening' ? projectStart : phase === 'posters' ? Infinity : projectStart + projects.offsetHeight;
    const probe = window.cameraMotionProbe = {end, samples:[], frame:0};
    const record = () => {
      const a = first.getBoundingClientRect(), b = next.getBoundingClientRect();
      probe.samples.push({scrollY, firstTop:a.top, firstLeft:a.left, nextTop:b.top, nextLeft:b.left});
      probe.frame = requestAnimationFrame(record);
    };
    record();
  }, phase);
  const settle = () => page.evaluate(async () => {
    let previous = scrollY, still = 0;
    const deadline = performance.now() + 5000;
    do {
      await new Promise(resolve => requestAnimationFrame(resolve));
      still = Math.abs(scrollY-previous) < .5 ? still+1 : 0;
      previous = scrollY;
    } while (still < 8 && performance.now() < deadline);
    if (still < 8) throw new Error('The vertical scroll gesture did not settle');
  });
  for (const phase of ['opening','gallery','exit','posters']) {
    if (phase === 'opening') await seekHeroScroll(page, .1);
    else if (phase === 'posters') {
      await page.locator('#posters').evaluate(async el => {
        const travel = el.offsetHeight-el.querySelector('.tm-poster-stage').offsetHeight;
        window.scrollTo({top:scrollY+el.getBoundingClientRect().top+travel*.25, behavior:'instant'});
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
    } else await seekProjectGallery(section, phase === 'gallery' ? .1 : 1);
    await startProbe(phase);
    await gesture();
    await page.waitForFunction(() => {
      const samples = window.cameraMotionProbe.samples;
      return samples.some(sample => sample.scrollY - samples[0].scrollY > 20);
    });
    await settle();
    const samples = await page.evaluate(() => {
      const probe = window.cameraMotionProbe;
      cancelAnimationFrame(probe.frame);
      delete window.cameraMotionProbe;
      return probe.samples.filter(sample => sample.scrollY <= probe.end);
    });
    const first = samples[0];
    assert(samples.length >= 2 && samples.some(sample => sample.scrollY-first.scrollY > 20),
      phase + ' should capture downward wheel or touch input');
    if (phase === 'posters') {
      assert(samples.some(sample => sample.nextLeft < first.nextLeft-10) &&
        samples.every(sample => Math.abs(sample.firstTop-first.firstTop) < 2),
        'Vertical input should carry the poster cards sideways inside the pinned stage');
    } else if (phase !== 'opening') {
      for (const sample of samples) {
        assert(['first','next'].every(item => Math.abs(sample[item+'Left']-first[item+'Left']) < 1.1 &&
          Math.abs(sample[item+'Top']+sample.scrollY-first[item+'Top']-first.scrollY) < 1.1),
          phase + ' should move vertically with the page: ' + JSON.stringify(sample));
      }
    } else {
      assert(samples.some(sample => sample.nextLeft < first.nextLeft-20),
        phase + ' should bring the incoming section in from the right during a downward gesture');
      assert(samples.every(sample => Math.abs(sample.firstTop-first.firstTop) < 1.1 &&
        Math.abs(sample.nextTop-first.nextTop) < 1.1 && Math.abs(sample.nextLeft-sample.firstLeft-width) < 1.1),
        phase + ' should keep both panels on a level horizontal line during the gesture');
    }
  }
}

async function checkPosterDeck(page, width) {
  await page.emulateMedia({reducedMotion:'no-preference'});
  const archive = page.locator('#posters');
  await Promise.all([
    page.locator('.tm-camera-sequence[data-camera-mode="pan"]').waitFor(),
    page.locator('#posters[data-layout="moving"]').waitFor(),
  ]);
  const seek = fraction => archive.evaluate(async (section, fraction) => {
    const stage = section.querySelector('.tm-poster-stage');
    const destination = () => Math.round(scrollY + section.getBoundingClientRect().top +
      (section.offsetHeight - stage.offsetHeight)*fraction);
    let target = destination();
    let settled = 0;
    const deadline = performance.now()+5000;
    window.scrollTo({top:target, behavior:'instant'});
    while (settled < 4 && performance.now() < deadline) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      const next = destination();
      if (Math.abs(next-target) > 1 || Math.abs(scrollY-next) > 1) {
        target = next;
        settled = 0;
        window.scrollTo({top:target, behavior:'instant'});
      } else settled++;
    }
    if (settled < 4) throw new Error(`Poster deck failed to settle at ${fraction}: target=${target} scrollY=${scrollY}`);
  }, fraction);
  const read = () => archive.evaluate(section => {
    const stage = section.querySelector('.tm-poster-stage');
    const cards = Array.from(section.querySelectorAll('.tm-poster-card'), card => {
      const style = getComputedStyle(card);
      const transform = new DOMMatrixReadOnly(style.transform === 'none' ? undefined : style.transform);
      const angle = Math.atan2(transform.b, transform.a)*180/Math.PI + (parseFloat(style.rotate) || 0);
      const rect = card.getBoundingClientRect();
      return {center:rect.left+rect.width/2, top:rect.top, bottom:rect.bottom, angle};
    });
    const stageRect = stage.getBoundingClientRect();
    return {cards, stageTop:stageRect.top, stageWidth:stageRect.width, stageCenter:stageRect.left+stageRect.width/2,
      sectionTop:section.getBoundingClientRect().top, scrollY, trackLeft:section.querySelector('.tm-poster-track').getBoundingClientRect().left,
      overflow:document.documentElement.scrollWidth-innerWidth};
  });
  const {height} = page.viewportSize();
  const frames = [];
  for (const [name, progress] of [['first',0],['turn',.07],['middle',.5],['last',1],['return',.5]]) {
    await seek(progress);
    const frame = await read();
    frames.push(frame);
    assert(Math.abs(frame.stageTop) < 2 && frame.overflow <= 2, 'The poster stage should pin inside a vertical page');
    if (name !== 'return') await page.screenshot({path:`editorial-snapshots/poster-deck-${width}-${name}.png`});
  }
  const [first, turning, middle, last, reverse] = frames;
  for (const [name, frame, card] of [['first',first,first.cards[0]],['last',last,last.cards.at(-1)]]) {
    const {stageWidth, stageCenter, stageTop, sectionTop, scrollY, trackLeft} = frame;
    assert(Math.abs(stageWidth-width) < 2 && Math.abs(card.center-stageCenter) < 4 && card.top >= -1 && card.bottom <= height+1,
      'The complete ' + name + ' print should be centered on arrival: ' +
      JSON.stringify({width,height,stageWidth,stageCenter,stageTop,sectionTop,scrollY,trackLeft,card}));
  }
  assert(first.trackLeft > turning.trackLeft+10 && turning.trackLeft > middle.trackLeft+10 && middle.trackLeft > last.trackLeft+10,
    'Vertical scroll should carry the poster track horizontally across the stage');
  assert(Math.abs(turning.cards[0].angle-first.cards[0].angle) > 1 && Math.abs(first.cards[0].angle) < 1 &&
    Math.abs(last.cards.at(-1).angle) < 1, 'Posters should tilt as they pass through the centered viewing position');
  assert(Math.abs(middle.trackLeft-reverse.trackLeft) < 2 && middle.cards.every((card, i) =>
    Math.abs(card.center-reverse.cards[i].center) < 2 && Math.abs(card.angle-reverse.cards[i].angle) < .3),
    'Scrolling back should retrace the same poster positions and angles');

  const insideHold = await archive.evaluate(section =>
    32 / (section.offsetHeight-section.querySelector('.tm-poster-stage').offsetHeight));
  for (const [progress, resting, index] of [[insideHold,first,0],[1-insideHold,last,last.cards.length-1]]) {
    await seek(progress);
    const within = await read();
    assert(Math.abs(within.trackLeft-resting.trackLeft) < 2 &&
      Math.abs(within.cards[index].center-resting.cards[index].center) < 2 &&
      Math.abs(within.cards[index].angle-resting.cards[index].angle) < .3,
      'Each end of the archive should briefly hold the full, upright poster');
  }
  await seek(0);
  await page.locator('#project .tm-hung-footer button').focus({preventScroll:true});
  const buttons = archive.locator('.tm-poster-card');
  const centeredStops = [];
  for (let index = 0; index < await buttons.count(); index++) {
    await page.keyboard.press('Tab');
    await page.waitForFunction(index => {
      const card = document.querySelectorAll('.tm-poster-card')[index];
      const rect = card.getBoundingClientRect();
      return document.activeElement === card && Math.abs(rect.left+rect.width/2-innerWidth/2) < 4 &&
        card.contains(document.elementFromPoint(rect.left+rect.width/2, rect.top+rect.height/2));
    }, index);
    if (index < 2) centeredStops.push(await archive.evaluate(section =>
      -section.getBoundingClientRect().top / (section.offsetHeight-section.querySelector('.tm-poster-stage').offsetHeight)));
  }
  const finalCard = buttons.last();
  await page.keyboard.press('Enter');
  await page.getByRole('dialog').waitFor();
  const finalImage = page.locator('.tm-ma-viewer-picture img');
  await finalImage.evaluate(image => image.decode());
  checkImageCandidate(await readArtworkImage(finalImage));
  assert.equal(await finalImage.getAttribute('data-artwork-source'),
    await finalCard.locator('img').getAttribute('data-artwork-source'), 'Keyboard should open the last featured print');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({state:'hidden'});
  assert(await finalCard.evaluate(card => card === document.activeElement), 'Restore focus to the featured print');
  await seek(1);
  await page.evaluate(() => scrollBy({top:120, behavior:'instant'}));
  await page.waitForFunction(() => document.querySelector('.tm-poster-stage').getBoundingClientRect().top < -90);
  assert(await page.locator('#process').evaluate(section => section.getBoundingClientRect().top < innerHeight &&
    section.getBoundingClientRect().top > innerHeight-155), 'Finishing the last card should scroll directly into Process');

  // Use the same responsive-screenshot artifact for a short, looping review of the first two cards.
  if (width === 1440 && spawnSync('ffmpeg', ['-version'], {stdio:'ignore'}).status === 0) {
    const images = [];
    for (let i = 0; i <= 24; i++) {
      await seek(centeredStops[0]+(centeredStops[1]-centeredStops[0])*i/24);
      images.push(await page.screenshot({type:'jpeg',quality:75}));
    }
    const capture = spawnSync('ffmpeg', ['-hide_banner','-loglevel','error','-y','-framerate','12',
      '-f','image2pipe','-c:v','mjpeg','-i','pipe:0','-vf','scale=768:-2','-threads','1','-plays','0',
      '-f','apng','editorial-snapshots/poster-deck-motion.png'], {input:Buffer.concat(images)});
    if (capture.status !== 0) console.warn('Poster motion preview:', capture.stderr?.toString());
  }
  if (width === 375) {
    await page.setViewportSize({width:812,height:375});
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.tm-poster-track')).display === 'grid');
    assert(await archive.locator('.tm-poster-card').evaluateAll(cards => cards.every(card =>
      getComputedStyle(card).transform === 'none' && card.getBoundingClientRect().right <= innerWidth+1)),
      'Short landscape screens should use the readable, untransformed grid');
    const shortProcess = await page.locator('#process').evaluate(section => {
      const tabs = [...section.querySelectorAll('[role="tab"]')];
      const panels = [...section.querySelectorAll('[role="tabpanel"]')].filter(panel => !panel.hidden);
      const rect = node => node.getBoundingClientRect().toJSON();
      return {tabs:tabs.map(rect), panels:panels.map(rect),
        stage:getComputedStyle(section.querySelector('.tm-process-stage')).position,
        overflow:document.documentElement.scrollWidth-innerWidth};
    });
    assert(shortProcess.tabs.length === 5 && shortProcess.panels.length === 1 &&
      !['fixed','sticky'].includes(shortProcess.stage) && shortProcess.overflow<=2 &&
      [...shortProcess.tabs,...shortProcess.panels].every(box => box.width>0 && box.height>0 && box.left>=-1 && box.right<=812+1),
      'Short landscape screens should retain all five tabs and one readable Process panel in normal flow');
    await page.setViewportSize({width,height});
    await page.waitForFunction(() => document.querySelector('.tm-camera-sequence').dataset.cameraMode === 'pan' &&
      document.querySelector('#posters').dataset.layout === 'moving' &&
      getComputedStyle(document.querySelector('.tm-poster-stage')).position === 'sticky');
  }
}

async function checkProcessArchive(page, width) {
  await page.emulateMedia({reducedMotion:'no-preference'});
  const section = page.getByRole('region', {name:'Process', exact:true});
  assert.equal(await section.getByRole('heading', {level:2, name:'Process', exact:true}).count(), 1,
    'Process should retain its accessible chapter heading');
  const names = ['Discovery','Direction','Design','Refine','Launch'];
  const tabs = section.getByRole('tab');
  const panels = section.locator('[role="tabpanel"]');
  const tablist = section.getByRole('tablist', {name:'Design process stages'});
  assert.equal(await tablist.count(), 1);
  assert.equal(await tabs.count(), 5, 'Keep every Process stage visible as a named tab');
  assert.equal(await panels.count(), 5, 'Each tab should own a corresponding panel');
  assert.deepEqual(await tabs.allTextContents().then(labels => labels.map((label,index) => label.includes(names[index]))),
    [true,true,true,true,true], 'Keep the five stages in their intended order');
  assert.equal(await section.locator('video').count(), 0, 'Process should use still images throughout');
  assert.equal(await section.getByRole('button', {name:/^(Previous|Next) process step$/}).count(), 0,
    'The archive should use its five tabs instead of slideshow controls');
  const {height} = page.viewportSize();
  const showArchive = async () => {
    // Keep scrolling and screenshot positioning separate from hover activation.
    await page.mouse.move(0, 0);
    await section.evaluate(el => el.scrollIntoView({block:'start', behavior:'instant'}));
  };
  await showArchive();
  const within = (inner, outer) => inner.width>0 && inner.height>0 &&
    inner.left>=outer.left-2 && inner.top>=outer.top-2 && inner.right<=outer.right+2 && inner.bottom<=outer.bottom+2;
  const apart = (a,b) => a.right<=b.left+1 || b.right<=a.left+1 || a.bottom<=b.top+1 || b.bottom<=a.top+1;
  const verifyPanel = async i => {
    await page.waitForFunction(index => document.querySelector('#process').dataset.activeStep === String(index+1), i);
    assert.equal(await section.getByRole('tabpanel').count(), 1, 'Only the selected Process panel should be exposed');
    assert.equal(await section.getByRole('tabpanel', {name:names[i],exact:true}).count(), 1,
      'The selected panel should be named by its corresponding stage tab');
    assert.equal(await section.getByRole('tab', {selected:true}).count(), 1);
    const linkage = await tabs.evaluateAll((items,index) => items.map((tab,i) => {
      const panel = document.getElementById(tab.getAttribute('aria-controls'));
      return {selected:tab.getAttribute('aria-selected'), tabIndex:tab.tabIndex,
        linked:Boolean(panel && panel.getAttribute('role') === 'tabpanel' && panel.getAttribute('aria-labelledby') === tab.id),
        hidden:panel?.hidden, panelTabIndex:panel?.tabIndex, expected:i===index};
    }), i);
    assert(linkage.every(item => item.linked && item.selected === String(item.expected) &&
      item.tabIndex === (item.expected ? 0 : -1) && item.hidden === !item.expected &&
      (!item.expected || item.panelTabIndex === 0)), 'Keep tab selection, roving focus and panel ownership synchronized');
    const info = await panels.nth(i).evaluate(async frame => {
      const image = frame.querySelector('img');
      await image.decode();
      const rect = node => node.getBoundingClientRect().toJSON();
      const imageStyle = getComputedStyle(image);
      const section = frame.closest('#process');
      const tabs = [...section.querySelectorAll('[role="tab"]')];
      return {src:image.currentSrc, artworkSource:image.dataset.artworkSource,
        width:image.naturalWidth, height:image.naturalHeight, alt:image.alt,
        frame:rect(frame), panel:rect(frame.querySelector('.tm-process-picture')), img:rect(image),
        fit:imageStyle.objectFit, transform:imageStyle.transform,
        title:frame.querySelector('h3').textContent.trim(),
        description:frame.querySelector('.tm-process-description').textContent.trim(),
        outcome:frame.querySelector('.tm-process-outcome strong').textContent.trim(),
        caption:rect(frame.querySelector('.tm-process-caption')),
        copy:[...frame.querySelectorAll('.tm-process-kicker,h3,.tm-process-description,.tm-process-outcome')].map(rect),
        tabs:tabs.map(tab => ({box:rect(tab), fits:tab.scrollWidth<=tab.clientWidth+2})),
        stage:getComputedStyle(section.querySelector('.tm-process-stage')).position,
        overflow:document.documentElement.scrollWidth-innerWidth,
        contentFits:frame.scrollHeight<=frame.clientHeight+2};
    });
    assert(info.title && info.description && info.outcome && info.alt,
      'Every stage needs a heading, explanation, outcome and image description');
    assert.equal(info.artworkSource, `assets/process/archive-${names[i].toLowerCase()}.webp`,
      'Each selected stage should show its corresponding archive illustration');
    checkImageCandidate({source:info.src, artworkSource:info.artworkSource});
    assert(info.width > info.height && info.height > 0 && info.fit === 'contain' && info.transform === 'none' &&
      within(info.img, info.panel) && within(info.panel, info.frame) &&
      info.panel.width < info.frame.width-2,
      'Show the complete landscape artwork inside its folder, without cropping or overscan: '+JSON.stringify(info));
    assert(apart(info.panel,info.caption) && info.copy.every(box => within(box,info.frame)),
      'The active explanation and outcome should fit the folder and stay separate from the artwork');
    assert(info.overflow<=2 && info.contentFits && info.frame.left>=-1 && info.frame.right<=width+1 &&
      info.tabs.every(tab => tab.fits && tab.box.width>=44 && tab.box.height>=44 &&
        tab.box.left>=-1 && tab.box.right<=width+1 && apart(tab.box,info.caption) && apart(tab.box,info.panel)),
      'All five tabs and the selected content should fit without clipping or horizontal overflow: '+JSON.stringify(info));
    assert(!['fixed','sticky'].includes(info.stage), 'The Process folder should stay in normal page flow');
    return info;
  };
  const sources = [], descriptions = [], outcomes = [];
  for (let i=0; i<names.length; i++) {
    await tabs.nth(i).click();
    const info = await verifyPanel(i);
    sources.push(info.src);
    descriptions.push(info.description);
    outcomes.push(info.outcome);
    if (width === 375 || width === 1440) {
      await showArchive();
      await page.screenshot({path:`editorial-snapshots/process-${width}-${names[i].toLowerCase()}.png`, animations:'disabled'});
    }
  }
  assert.equal(new Set(sources).size, 5, 'Every stage should show distinct artwork');
  assert.equal(new Set(descriptions).size, 5, 'Every stage should show its own explanation');
  assert.equal(new Set(outcomes).size, 5, 'Every stage should show its own outcome');
  assert.equal(await tablist.getAttribute('aria-orientation'), width<=767 ? 'horizontal' : 'vertical');
  if (width === 375 || width === 1440) {
    await tabs.first().click();
    await tabs.first().focus();
    for (const [key,index] of [['ArrowDown',1],['ArrowRight',2],['End',4],['ArrowDown',0],['ArrowLeft',4],['Home',0],['ArrowUp',4]]) {
      await page.keyboard.press(key);
      await verifyPanel(index);
      assert(await tabs.nth(index).evaluate(tab => tab === document.activeElement), key+' should activate and focus the expected tab');
    }
    await page.keyboard.press('Tab');
    assert(await panels.last().evaluate(panel => panel === document.activeElement),
      'Tab should enter the selected panel instead of visiting inactive stages');
    await page.keyboard.press('Shift+Tab');
    assert(await tabs.last().evaluate(tab => tab === document.activeElement), 'Shift+Tab should return to the selected tab');
  }
  await tabs.first().click();
  await showArchive();
  await page.evaluate(() => scrollBy({top:120,behavior:'instant'}));
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await section.getAttribute('data-active-step'), '1', 'Ordinary page scrolling must not change the selected folder');
  if (width === 375) {
    await page.setViewportSize({width,height:640});
    await tabs.last().click();
    await verifyPanel(4);
    await showArchive();
    await page.screenshot({path:'editorial-snapshots/process-375-short.png', animations:'disabled'});
    await page.setViewportSize({width,height});
  }
  await tabs.first().click();
  await verifyPanel(0);
}

async function checkInquiry(page, width) {
  const about = page.locator('#about');
  const start = about.getByRole('button', {name:'Start a project', exact:true});
  const dialog = page.getByRole('dialog', {name:'Start a project', exact:true});
  const close = dialog.getByRole('button', {name:'Close project inquiry'});
  const menu = page.getByRole('button', {name:'Open navigation', exact:true});
  assert.equal(await page.locator('section#contact-form').count(), 0, 'The inquiry should open from About');
  assert.equal(await dialog.isVisible(), false);
  await about.evaluate(el => el.scrollIntoView({block:'start', behavior:'instant'}));
  await start.evaluate(el => el.scrollIntoView({block:'nearest', behavior:'instant'}));
  await page.screenshot({path:`editorial-snapshots/inquiry-${width}-about.png`});
  await start.click();
  await dialog.waitFor();
  assert(await dialog.evaluate(el => el.matches(':modal') && el.contains(document.activeElement)),
    'Opening the inquiry should move focus inside a modal dialog');
  const sheet = dialog.locator('.tm-inquiry-sheet');
  assert(await sheet.evaluate(el => {
    const paper = el.closest('.tm-inquiry-dialog');
    if (!paper) return false;
    const style = getComputedStyle(paper);
    return style.backgroundImage.includes('soft-paper-grain') &&
      style.backgroundSize === '512px 512px' && style.backgroundRepeat === 'repeat' &&
      !paper.querySelector('.tm-paper-grain');
  }), 'The native dialog should use the shared paper background behind its content');
  await page.screenshot({path:`editorial-snapshots/inquiry-${width}-open.png`});

  const form = dialog.locator('form');
  const name = form.getByLabel('Name', {exact:true});
  const email = form.getByLabel('Email', {exact:true});
  assert.equal(await form.evaluate(el => el.checkValidity()), false, 'An empty inquiry should fail validation');
  await name.fill('Preview');
  await email.fill('invalid');
  assert.equal(await form.evaluate(el => el.checkValidity()), false, 'An invalid email should fail validation');
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  await page.waitForFunction(() => document.querySelector('#about').contains(document.activeElement));
  assert(await start.evaluate(el => el === document.activeElement), 'Escape should return to the About button');

  await menu.click();
  await page.getByRole('navigation', {name:'Portfolio navigation'}).getByRole('button', {name:'Contact', exact:true}).click();
  await dialog.waitFor();
  assert.equal(await name.inputValue(), 'Preview', 'Reopening the inquiry should retain its draft');
  if (width === 1440) {
    const box = await dialog.boundingBox();
    await page.mouse.click(box.x / 2, box.y + box.height / 2);
  } else {
    await close.click();
  }
  await dialog.waitFor({state:'hidden'});

  await start.click();
  await dialog.waitFor();
  const packaging = form.getByRole('button', {name:'Packaging', exact:true});
  await packaging.click();
  assert.equal(await packaging.getAttribute('aria-pressed'), 'true', 'The About inquiry should accept a project type');
  await email.fill('preview@example.com');
  assert.equal(await form.evaluate(el => el.checkValidity()), true, 'The required inquiry fields should accept valid input');

  // Exercise retry and confirmation without delivering a live inquiry.
  const payloads = [];
  await page.route('https://formsubmit.co/ajax/**', async route => {
    assert.equal(route.request().url(), 'https://formsubmit.co/ajax/tumaneenstudio@gmail.com');
    payloads.push(route.request().postDataJSON());
    await route.fulfill({status:200, json:{success:payloads.length > 1 ? 'true' : 'false'}});
  });
  const send = form.getByRole('button', {name:'Send inquiry', exact:true});
  await send.click();
  await dialog.getByRole('alert').waitFor();
  assert.equal(await email.inputValue(), 'preview@example.com', 'The failed draft should remain available to retry');
  await page.screenshot({path:`editorial-snapshots/inquiry-${width}-retry.png`});
  await send.click();
  await dialog.getByRole('button', {name:'Write another note'}).click();
  assert.equal(payloads.length, 2);
  assert.equal(payloads[1].email, 'preview@example.com');
  assert.match(payloads[1].scope, /Packaging/);
  await close.click();
  await dialog.waitFor({state:'hidden'});
  await page.unroute('https://formsubmit.co/ajax/**');

  if (width === 1440) {
    const cover = page.getByRole('button', {name:'Open LUMERA case study', exact:true});
    await cover.click();
    const gallery = page.locator('.tm-brand-showcase');
    await gallery.getByRole('button', {name:'Start a similar project', exact:true}).click();
    await dialog.waitFor();
    assert.equal(await form.getByRole('button', {name:'Packaging', exact:true}).getAttribute('aria-pressed'), 'true');
    assert.match(await form.locator('textarea').inputValue(), /LUMERA/);
    await close.click();
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Open LUMERA case study');

    // A live hash change must replace the gallery, so its keyboard trap cannot interfere with inquiry.
    await cover.click();
    await gallery.waitFor({state:'visible'});
    await page.evaluate(() => { window.location.hash = '#contact-form'; });
    await gallery.waitFor({state:'hidden'});
    await dialog.waitFor();
    assert(await dialog.evaluate(el => el.contains(document.activeElement)), 'Hash inquiry should receive focus after closing the gallery');
    await page.keyboard.press('Tab');
    assert(await dialog.evaluate(el => el.contains(document.activeElement)), 'Tab should remain inside the active inquiry dialog');
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    await page.waitForURL('**/#about');
    await page.waitForFunction(() => document.activeElement?.id === 'tm-start-project');

    await page.goto(base+'#contact-form');
    await dialog.waitFor();
    await page.keyboard.press('Escape');
    await page.waitForURL('**/#about');
    await page.waitForFunction(() => document.activeElement?.id === 'tm-start-project');
  }
}

async function checkInquiryTimeout() {
  const page = await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
  const endpoint = 'https://formsubmit.co/ajax/tumaneenstudio@gmail.com';
  const brief = 'Packaging for A&B / چائے\nA second line with ? and #.';
  // Keep the response open after headers so native fetch must abort the body read.
  const server = createServer((request, response) => {
    response.setHeader('Access-Control-Allow-Origin', '*');
    response.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
    response.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    if (request.method === 'OPTIONS') {
      response.writeHead(204);
      response.end();
      return;
    }
    response.writeHead(200, {'Content-Type':'application/json'});
    response.write('{"success":');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    await page.clock.install();
    await page.goto(base, {waitUntil:'networkidle'});
    await waitForHero(page);
    const about = page.locator('#about');
    await about.evaluate(el => el.scrollIntoView({block:'start',behavior:'instant'}));
    await about.getByRole('button', {name:'Start a project',exact:true}).click();
    const dialog = page.getByRole('dialog', {name:'Start a project',exact:true});
    const form = dialog.locator('form');
    const name = form.getByLabel('Name', {exact:true});
    const email = form.getByLabel('Email', {exact:true});
    const notes = form.locator('#tm-project-brief');
    const packaging = form.getByRole('button', {name:'Packaging',exact:true});
    const send = form.getByRole('button', {name:'Send inquiry',exact:true});
    await packaging.click();
    await name.fill('Timeout Preview');
    await email.fill('preview@example.com');
    await notes.fill(brief);

    // Pausing this real request exercises AbortController, without contacting FormSubmit.
    let attempts = 0;
    await page.route(endpoint, () => { attempts++; });
    const stalled = page.waitForRequest(endpoint);
    const aborted = page.waitForEvent('requestfailed', {predicate:request => request.url() === endpoint});
    await send.click();
    await stalled;
    assert.equal(await form.getAttribute('aria-busy'), 'true');
    assert.equal(await name.isEnabled(), false);
    await page.screenshot({path:'editorial-snapshots/inquiry-1440-pending.png'});
    await page.clock.fastForward(15_100);
    await dialog.getByRole('alert').waitFor();
    await aborted;
    assert.equal(attempts, 1, 'A timed-out inquiry must not submit again automatically');
    assert.match(await dialog.getByRole('alert').innerText(), /taking too long.*could not confirm delivery/i);
    assert.equal(await form.getAttribute('aria-busy'), 'false');
    assert(await send.isEnabled() && await name.isEnabled() && await email.isEnabled() && await notes.isEnabled());
    assert.equal(await name.inputValue(), 'Timeout Preview');
    assert.equal(await email.inputValue(), 'preview@example.com');
    assert.equal(await notes.inputValue(), brief);
    assert.equal(await packaging.getAttribute('aria-pressed'), 'true');
    const draft = new URL(await dialog.getByRole('link', {name:'Open email draft',exact:true}).getAttribute('href'));
    assert.equal(draft.protocol, 'mailto:');
    assert.equal(draft.pathname, 'tumaneenstudio@gmail.com');
    assert.match(draft.searchParams.get('subject'), /TUMANEEN Inquiry.*Packaging/);
    for (const detail of ['Timeout Preview','preview@example.com','Packaging',brief]) {
      assert(draft.searchParams.get('body').includes(detail), 'The email draft should retain '+detail);
    }
    await page.screenshot({path:'editorial-snapshots/inquiry-1440-timeout.png'});

    await page.unroute(endpoint);
    await page.route(endpoint, route => {
      attempts++;
      return route.fulfill({status:200,json:{success:true}});
    });
    await send.click();
    await dialog.getByRole('heading', {name:'Thank you, Timeout Preview.',exact:true}).waitFor();
    await page.clock.fastForward(15_100);
    assert.equal(attempts, 2, 'Only the visitor retry should create a second submission');
    assert(await dialog.getByRole('heading', {name:'Thank you, Timeout Preview.',exact:true}).isVisible(),
      'An earlier request or timer must not overwrite the successful retry');
    await dialog.getByRole('button', {name:'Write another note',exact:true}).click();
    await name.fill('Body Timeout Preview');
    await email.fill('preview@example.com');
    await notes.fill(brief);
    await page.evaluate(({endpoint, local}) => {
      const nativeFetch = window.fetch;
      window.inquiryResponseHeadersReceived = false;
      window.fetch = async (input, options) => {
        const response = await nativeFetch(input === endpoint ? local : input, options);
        if (input === endpoint) window.inquiryResponseHeadersReceived = true;
        return response;
      };
    }, {endpoint,local:`http://127.0.0.1:${server.address().port}/inquiry`});
    await send.click();
    await page.waitForFunction(() => window.inquiryResponseHeadersReceived);
    await page.clock.fastForward(15_100);
    await dialog.getByRole('alert').waitFor();
    assert.match(await dialog.getByRole('alert').innerText(), /taking too long.*could not confirm delivery/i);
    assert.equal(await form.getAttribute('aria-busy'), 'false');
    assert(await send.isEnabled());
    assert.equal(await name.inputValue(), 'Body Timeout Preview');
    assert.equal(await notes.inputValue(), brief);
    console.log('PASS: inquiry timeouts preserve the draft and allow a successful retry.');
  } finally {
    await page.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
}

async function checkMobileInquiry() {
  for (const [width, height] of [[320,568],[844,390],[375,812]]) {
    const page = await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
    try {
      await page.addInitScript(() => {
        const viewport = window.visualViewport;
        const overrides = window.inquiryViewportOverrides = {};
        for (const key of ['height','offsetTop','scale']) {
          const read = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(viewport), key).get;
          Object.defineProperty(viewport, key, {get:() => overrides[key] ?? read.call(viewport)});
        }
      });
      await page.route('https://formsubmit.co/**', route => route.fulfill({status:200,json:{success:true}}));
      await page.goto(base, {waitUntil:'networkidle'});
      await waitForHero(page);
      const about = page.locator('#about');
      await about.evaluate(el => el.scrollIntoView({block:'start',behavior:'instant'}));
      await about.getByRole('button', {name:'Start a project',exact:true}).click();
      const dialog = page.getByRole('dialog', {name:'Start a project',exact:true});
      await dialog.waitFor();
      const close = dialog.getByRole('button', {name:'Close project inquiry',exact:true});
      const name = dialog.locator('#tm-client-name');
      const email = dialog.locator('#tm-client-email');
      const notes = dialog.locator('#tm-project-brief');
      const bounds = await dialog.boundingBox();
      assert(bounds.x >= 0 && bounds.x+bounds.width <= width+1 && bounds.y >= 0 && bounds.y+bounds.height <= height+1,
        'The inquiry should fit its mobile viewport: '+JSON.stringify({width,height,bounds}));
      for (const button of [close, dialog.getByRole('button', {name:'Copy tumaneenstudio@gmail.com',exact:true})]) {
        const box = await button.boundingBox();
        assert(box.width >= 44 && box.height >= 44, 'Inquiry utility buttons should have a full touch target');
      }
      if (width <= 600) {
        const n = await name.boundingBox(), e = await email.boundingBox();
        assert(e.y >= n.y+n.height, 'Mobile name and email fields should stack');
        const buttons = await dialog.locator('.tm-inquiry-types button').evaluateAll(nodes =>
          nodes.map(el => ({x:el.getBoundingClientRect().x,y:el.getBoundingClientRect().y})));
        assert(buttons[0].y === buttons[1].y && buttons[2].y > buttons[0].y && buttons[2].y === buttons[3].y,
          'Mobile project choices should form two rows');
      }
      await page.screenshot({path:`editorial-snapshots/inquiry-mobile-${width}-open.png`});
      const longName = 'Fatimah'.repeat(16);
      const longEmail = 'project.'.repeat(7)+'brief@example.com';
      const brief = 'A mobile inquiry with a full project brief.\nKeep these details while the keyboard opens.';
      await name.fill(longName);
      await email.fill(longEmail);
      await notes.fill(brief);
      if (width === 375) {
        await notes.focus();
        const pageScroll = await page.evaluate(() => scrollY);
        await page.evaluate(() => {
          Object.assign(window.inquiryViewportOverrides, {height:300,offsetTop:80,scale:1});
          visualViewport.dispatchEvent(new Event('resize'));
          visualViewport.dispatchEvent(new Event('scroll'));
        });
        await page.waitForFunction(() => {
          const dialog = document.querySelector('#contact-form').getBoundingClientRect();
          const field = document.querySelector('#tm-project-brief').getBoundingClientRect();
          return dialog.top >= 80 && dialog.bottom <= 381 && field.top >= dialog.top && field.bottom <= dialog.bottom;
        });
        assert.equal(await page.evaluate(() => innerHeight), height, 'The keyboard fixture should preserve the layout viewport');
        assert.equal(await page.evaluate(() => scrollY), pageScroll, 'Keyboard adaptation should scroll the dialog without moving the portfolio');
        assert(await notes.evaluate(el => document.activeElement === el), 'Resizing should preserve the focused field');
        assert.equal(await notes.inputValue(), brief);
        await page.screenshot({path:'editorial-snapshots/inquiry-mobile-keyboard.png'});
        await page.evaluate(() => {
          Object.assign(window.inquiryViewportOverrides, {height:innerHeight,offsetTop:0,scale:1});
          visualViewport.dispatchEvent(new Event('resize'));
        });
        await page.waitForFunction(() => document.querySelector('#contact-form').getBoundingClientRect().height > 300);
        const beforePinch = await dialog.getAttribute('style');
        await page.evaluate(() => {
          Object.assign(window.inquiryViewportOverrides, {height:160,offsetTop:100,scale:2});
          visualViewport.dispatchEvent(new Event('resize'));
          visualViewport.dispatchEvent(new Event('scroll'));
        });
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.equal(await dialog.getAttribute('style'), beforePinch, 'Pinch zoom should not resize the form to keyboard dimensions');
        await page.evaluate(() => {
          Object.assign(window.inquiryViewportOverrides, {height:innerHeight,offsetTop:0,scale:1});
          visualViewport.dispatchEvent(new Event('resize'));
        });
      }
      assert.equal(await name.inputValue(), longName);
      assert.equal(await email.inputValue(), longEmail);
      assert(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth+1), 'The mobile draft should have no horizontal overflow');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1), 'The mobile inquiry should not widen the page');
      await dialog.getByRole('button', {name:'Send inquiry',exact:true}).click();
      await dialog.getByRole('heading', {name:'Thank you, '+longName+'.',exact:true}).waitFor();
      assert(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth+1), 'Long receipt details should wrap inside the mobile dialog');
      assert.equal(await dialog.locator('.tm-inquiry-result dd').first().innerText(), longEmail);
      await page.screenshot({path:`editorial-snapshots/inquiry-mobile-${width}-receipt.png`});
      await close.click();
      await dialog.waitFor({state:'hidden'});
      await page.evaluate(() => visualViewport.dispatchEvent(new Event('resize')));
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
      assert(await page.locator('#contact-form').evaluate(el => ['top','height','bottom'].every(key =>
        el.style.getPropertyValue('--tm-inquiry-viewport-'+key) === '')), 'Closing the inquiry should remove its viewport overrides');
    } finally {
      await page.close();
    }
  }
  console.log('PASS: mobile inquiry layouts, keyboard viewport, long receipts and touch controls.');
}

async function checkEnding(page, width) {
  const about = page.locator('#about');
  const footer = page.locator('footer.tm-site-footer');
  assert.equal(await footer.count(), 1, 'Use one site footer');
  await about.evaluate(el => el.scrollIntoView({block:'start', behavior:'instant'}));
  const aboutBounds = await about.boundingBox();
  const height = page.viewportSize().height;
  assert(Math.abs(aboutBounds.y)<2 && Math.abs(aboutBounds.x)<2 && Math.abs(aboutBounds.width-width)<2 &&
    aboutBounds.height>=height-2, 'About should fill at least one viewport and grow with its content: '+JSON.stringify(aboutBounds));
  const print = await about.locator('.tm-about-print').boundingBox();
  const bio = await about.locator('.tm-about-bio').boundingBox();
  if (width <= 700) {
    assert(print.y + print.height <= bio.y + 1, 'The framed print should sit above the mobile bio');
  } else {
    assert(print.x + print.width <= bio.x + 1, 'The framed print should sit to the left of the desktop bio');
  }
  const start = await about.getByRole('button', {name:'Start a project', exact:true}).boundingBox();
  assert([print,bio,start].every(box => box.x>=aboutBounds.x-1 && box.x+box.width<=aboutBounds.x+aboutBounds.width+1 &&
    box.y>=aboutBounds.y-1 && box.y+box.height<=aboutBounds.y+aboutBounds.height+1),
    'The complete profile, artwork and inquiry action should fit inside the About section without clipping');
  assert(await about.evaluate(el => !document.elementFromPoint(innerWidth/2, innerHeight-2)?.closest('footer.tm-site-footer') &&
    !!(el.compareDocumentPosition(document.querySelector('footer.tm-site-footer')) & Node.DOCUMENT_POSITION_FOLLOWING)),
    'The footer should follow the full About screen');
  await about.screenshot({path:`editorial-snapshots/ending-${width}-about.png`});

  await page.evaluate(() => window.scrollTo({top:document.scrollingElement.scrollHeight, behavior:'instant'}));
  const footerBounds = await footer.boundingBox();
  assert(Math.abs(footerBounds.y+footerBounds.height-height) < 3 && footerBounds.y < height-1,
    'The footer should end at the bottom of the document: '+JSON.stringify(footerBounds));
  const signature = footer.getByRole('img', {name:'TUMANEEN', exact:true});
  const sign = await signature.boundingBox();
  assert(sign && sign.x >= -1 && sign.x+sign.width <= width+1 && sign.y >= 0 && sign.y+sign.height <= height+1,
    'The full footer wordmark should be visible at the end of the page');
  const ink = await signature.locator('.tm-footer-glyph i').evaluateAll(glyphs => glyphs.map(glyph => ({
    mask:getComputedStyle(glyph).maskImage,
    painted:glyph.offsetWidth>0 && glyph.offsetHeight>0 && Number(getComputedStyle(glyph.parentElement).opacity)>0,
  })));
  assert(ink.length === 8 && ink.every(glyph => glyph.mask.includes('url(') && glyph.painted),
    'All eight painted letters should appear with reduced motion');
  const links = await footer.getByRole('link').evaluateAll(nodes => nodes.map(node => node.getAttribute('href')));
  for (const target of ['#project','#about','#home','mailto:tumaneenstudio@gmail.com',
    'https://www.behance.net/fatimahghani','https://www.linkedin.com/in/fatimahghani/','https://www.instagram.com/tumaneen/']) {
    assert(links.includes(target), 'Missing footer destination '+target);
  }
  assert(!links.includes('#services'));
  await page.screenshot({path:`editorial-snapshots/ending-${width}-footer.png`});
  if (width === 1440) {
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.waitForFunction(() => document.querySelector('.tm-camera-sequence').dataset.cameraMode === 'pan');
    await page.evaluate(() => window.scrollTo({top:document.scrollingElement.scrollHeight, behavior:'instant'}));
    await footer.locator('.tm-footer-reveal').waitFor();
    assert(await signature.locator('.tm-footer-glyph').first().evaluate(el => getComputedStyle(el).animationName !== 'none'),
      'The desktop signature should reveal its letters on arrival');
    await signature.hover();
    assert(await signature.locator('.tm-footer-glyph').evaluateAll(letters =>
      letters.some(el => parseFloat(el.style.getPropertyValue('--lift')) < 0)),
      'Hovering the desktop signature should lift the nearby ink');
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.waitForFunction(() => document.querySelector('.tm-camera-sequence').dataset.cameraMode === 'native');
  }
  await footer.getByRole('link', {name:'About me', exact:true}).click();
  await page.waitForURL('**/#about');
  await page.waitForFunction(() => Math.abs(document.getElementById('about').getBoundingClientRect().top) < 2);
  assert(await about.evaluate(el => el === document.activeElement),
    'The footer About link should place keyboard focus at the complete profile');
  await footer.locator('a[href="#project"]').first().click();
  await page.waitForFunction(() => Math.abs(document.getElementById('project').getBoundingClientRect().top) < 2);
  const up = footer.getByRole('link', {name:/back to top/i});
  assert.equal(await up.getAttribute('href'), '#home');
  await up.click();
  await page.waitForFunction(() => window.scrollY < 2);
}

async function checkPaperGrain(page, width) {
  const about = page.locator('#about');
  const showAbout = () => about.evaluate(el => el.scrollIntoView({block:'start', behavior:'instant'}));
  assert.equal(await page.locator('.tm-paper-grain').count(), 0,
    'Paper texture should stay in the background without a grain overlay above content');
  const surfaces = [];
  for (const preference of ['no-preference', 'reduce']) {
    await page.emulateMedia({reducedMotion:preference});
    await page.locator(`.tm-camera-sequence[data-camera-mode="${preference === 'reduce' ? 'native' : 'pan'}"]`).waitFor();
    await showAbout();
    const surface = await about.evaluate(el => {
      const style = getComputedStyle(el);
      return {image:style.backgroundImage, size:style.backgroundSize, repeat:style.backgroundRepeat,
        position:style.backgroundPosition, animation:style.animationName};
    });
    assert(surface.image.includes('soft-paper-grain') && surface.size === '512px 512px' &&
      surface.repeat === 'repeat' && surface.animation === 'none',
      'Fine paper should repeat at a consistent scale and remain static: ' + JSON.stringify(surface));
    surfaces.push(surface);
  }
  assert.deepEqual(surfaces[1], surfaces[0], 'The same paper should remain visible with reduced motion');
  const source = surfaces[0].image.match(/url\("([^"]*soft-paper-grain[^"]*)"\)/)?.[1];
  assert(source, 'The shared paper texture should resolve to an image asset');
  await page.evaluate(async url => {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('Empty paper texture: ' + url);
  }, source);

  if (width === 1440) {
    const bio = await about.locator('.tm-about-bio').boundingBox();
    const clip = {x:Math.max(0,Math.floor(bio.x)-35), y:Math.max(0,Math.floor(bio.y)-54), width:460, height:245};
    await page.screenshot({clip, path:'editorial-snapshots/paper-soft-detail.png'});
  }
}

async function checkChapters(page, width) {
  // Inspect section palettes in their native layout; the moving opening shares one backdrop.
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.evaluate(() => window.scrollTo({top:0,behavior:'instant'}));
  await page.waitForFunction(() => matchMedia('(prefers-reduced-motion: reduce)').matches &&
    document.querySelector('.tm-camera-sequence').dataset.cameraMode === 'native' &&
    document.querySelector('#posters').dataset.layout === 'grid' &&
    Math.abs(document.querySelector('.tm-explorer-hero').getBoundingClientRect().top) < 2 &&
    getComputedStyle(document.querySelector('.tm-explorer-hero')).backgroundImage !== 'none');
  const paper = 'rgb(241, 226, 206)';
  const surface = await page.locator('.tm-explorer-hero').evaluate(hero => {
    const style = getComputedStyle(hero);
    return {color:style.backgroundColor, grain:style.backgroundImage, size:style.backgroundSize, repeat:style.backgroundRepeat};
  });
  assert.equal(surface.color, paper, 'The cover should establish the warm paper color at '+width+'px: '+JSON.stringify(surface));
  assert(surface.grain.includes('soft-paper-grain') && surface.size === '512px 512px' && surface.repeat === 'repeat',
    'The cover should use the shared fine paper texture at its consistent repeat size');
  const chapters = ['project', 'posters', 'process', 'about'];
  const orbitSources = new Set();
  const menu = page.getByRole('button', {name:'Open navigation', exact:true});
  const initialMenu = await menu.boundingBox();
  for (const id of chapters) {
    const section = page.locator('#' + id);
    await section.evaluate(el => {
      window.scrollTo({top:el.getBoundingClientRect().top + scrollY, behavior:'instant'});
    });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const control = await menu.boundingBox();
    const header = await page.locator('[data-editorial-nav]').boundingBox();
    assert(control && Math.abs(control.x-initialMenu.x) < 1 && Math.abs(control.y-initialMenu.y) < 1 &&
      header.width <= 64 && header.height <= 64 && await menu.getAttribute('aria-expanded') === 'false',
      'The closed menu should keep the same compact corner button in ' + id);
    const presentation = await section.evaluate(el => {
      const bounds = el.getBoundingClientRect();
      const tone = (value, background) => {
        const ctx = document.createElement('canvas').getContext('2d');
        if (background) {
          ctx.fillStyle = background;
          ctx.fillRect(0, 0, 1, 1);
        }
        ctx.fillStyle = value;
        ctx.fillRect(0, 0, 1, 1);
        const [r,g,b] = [...ctx.getImageData(0, 0, 1, 1).data].map(channel => {
          const s = channel / 255;
          return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4;
        });
        return .2126*r + .7152*g + .0722*b;
      };
      const style = getComputedStyle(el);
      const background = style.backgroundColor;
      const contrast = (foreground, surface) => {
        const a = tone(surface), b = tone(foreground, surface);
        return (Math.max(a,b) + .05) / (Math.min(a,b) + .05);
      };
      const backgroundLayer = el.id === 'project' ? el.querySelector('.tm-hung-shell') : el;
      const orbitStyle = getComputedStyle(backgroundLayer, '::before');
      const headings = [...el.querySelectorAll('h2,h3')].filter(title => {
        const rect = title.getBoundingClientRect();
        return rect.width>1 && rect.height>1;
      });
      const processPanel = el.id === 'process' ? el.querySelector('[role="tabpanel"]:not([hidden])') : null;
      const heading = processPanel ? processPanel.querySelector('.tm-process-caption h3') : el.querySelector('h2');
      const processCopy = el.id === 'process'
        ? ['.tm-process-description','.tm-process-outcome strong','.tm-process-outcome > span','.tm-process-kicker'].map(selector => {
          const node = processPanel.querySelector(selector), textStyle = getComputedStyle(node);
          return {selector, text:node.textContent.trim(), contrast:contrast(textStyle.color, background),
            size:parseFloat(textStyle.fontSize)};
        }) : [];
      return {surface:{color:background, grain:style.backgroundImage, size:style.backgroundSize, repeat:style.backgroundRepeat},
        contrast:contrast(getComputedStyle(heading).color, background), font:getComputedStyle(heading).fontFamily,
        titleSize:parseFloat(getComputedStyle(heading).fontSize), processCopy,
        h2Count:headings.filter(title => title.tagName === 'H2').length,
        largestHeading:Math.max(...headings.map(title => parseFloat(getComputedStyle(title).fontSize))),
        orbitImage:orbitStyle.backgroundImage, orbitVisible:orbitStyle.content !== 'none' && Number(orbitStyle.opacity) > 0,
        orbitEvents:orbitStyle.pointerEvents,
        left: bounds.left, right: bounds.right, overflow: document.documentElement.scrollWidth - innerWidth};
    });
    assert.deepEqual(presentation.surface, surface, id + ' must use the same paper color and grain as the cover');
    assert.equal(presentation.h2Count, id === 'process' ? 0 : 1, id + ' visible chapter headings');
    assert(presentation.titleSize >= (id === 'process' ? 32 : 24) && presentation.largestHeading <= (id === 'process' ? 64.1 : id === 'about' ? 44.1 : 32.1),
      id + ' heading sizes should be readable and restrained: ' + JSON.stringify(presentation));
    assert(presentation.font.includes('Lora'), id + ' chapter typography');
    assert(presentation.contrast >= 4.5, id + ' chapter heading should be readable against the paper');
    if (id === 'process') {
      const selectedStep = await section.getByRole('tabpanel').evaluate(frame => {
        const rect = node => node.getBoundingClientRect().toJSON();
        return {frame:rect(frame), panel:rect(frame.querySelector('.tm-process-picture')),
          caption:rect(frame.querySelector('.tm-process-caption'))};
      });
      const start = await section.boundingBox();
      assert(selectedStep.frame.top>=start.y-1 && selectedStep.frame.bottom<=start.y+start.height+1 &&
        [selectedStep.panel,selectedStep.caption].every(box => box.width>0 && box.height>0 &&
          box.left>=selectedStep.frame.left-1 && box.right<=selectedStep.frame.right+1 &&
          box.top>=selectedStep.frame.top-1 && box.bottom<=selectedStep.frame.bottom+1),
        'Reduced motion should keep the selected folder’s complete artwork and explanation inside the section');
      assert(presentation.processCopy.every(copy => copy.text && copy.contrast>=4.5) &&
        presentation.processCopy[0].size>=16 && presentation.processCopy[1].size>=14,
        'Process descriptions, outcomes and labels should stay readable against the paper: '+JSON.stringify(presentation.processCopy));
    }
    if (id === 'project' || id === 'posters') {
      assert(!presentation.orbitVisible && presentation.orbitImage === 'none',
        id + ' should use paper grain without the circular galaxy image');
    } else if (id === 'about') {
      const orbit = presentation.orbitImage.match(/url\("([^"]*lunar-paper-[^"]+)"\)/);
      assert(orbit && presentation.orbitVisible && presentation.orbitEvents === 'none',
        id + ' should have a visible, passive lunar backdrop');
      orbitSources.add(orbit[1]);
    }
    assert(presentation.left >= -1 && presentation.right <= width + 1 && presentation.overflow <= 2,
      id + ' must fit the viewport');
    await page.screenshot({path: `editorial-snapshots/chapter-${width}-${id}.png`, animations: 'disabled'});
  }
  await page.evaluate(async sources => {
    for (const url of sources) {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (!image.naturalWidth) throw new Error('Empty lunar artwork: ' + url);
    }
  }, [...orbitSources]);

  const process = page.locator('#process');
  assert.equal(await process.getByRole('tab').count(), 5, 'Reduced motion should retain all five stage tabs');
  await process.getByRole('tab').last().click();
  await page.waitForFunction(() => document.querySelector('#process').dataset.activeStep === '5');
  assert.equal(await process.getByRole('tabpanel').count(), 1);
  assert.equal(await process.getByRole('tabpanel', {name:'Launch',exact:true}).count(), 1,
    'Reduced motion should still allow selecting another folder');
  assert(await process.getByRole('tabpanel').evaluate(panel =>
    getComputedStyle(panel).transform === 'none' && panel.getAnimations({subtree:true}).every(animation => animation.playState !== 'running')),
    'Reduced motion should show the chosen panel without an animated transition');
  await process.getByRole('tab').first().click();
  await page.waitForFunction(() => document.querySelector('#process').dataset.activeStep === '1');
  const profile = page.locator('#about .tm-about-bio');
  assert(await profile.getByRole('heading', {name:'What I design',exact:true}).isVisible() &&
    await profile.getByRole('heading', {name:'How I work',exact:true}).isVisible(),
    'The About profile should explain the designer’s focus and approach');
  assert(await profile.locator('p, li').evaluateAll(nodes => nodes.length>0 && nodes.every(node =>
    node.textContent.trim() && parseFloat(getComputedStyle(node).fontSize)>=16)),
    'The complete About profile should keep body copy readable on desktop and mobile');
  assert.equal(await page.locator('#services, [data-editorial-services], .tm-service-card').count(), 0,
    'Remove the separate Services chapter and its cards');

  await checkPaperGrain(page, width);
  await checkEnding(page, width);
  await checkInquiry(page, width);

  const posterCards = page.locator('#posters .tm-poster-card');
  const viewer = page.locator('.tm-ma-viewer-panel');
  const artwork = viewer.locator('.tm-ma-viewer-picture img');
  const staticLayout = await posterCards.evaluateAll(cards => ({
    stage:getComputedStyle(document.querySelector('.tm-poster-stage')).position,
    track:getComputedStyle(document.querySelector('.tm-poster-track')).transform,
    cards:cards.map(card => ({left:card.getBoundingClientRect().left, right:card.getBoundingClientRect().right,
      top:card.getBoundingClientRect().top, transform:getComputedStyle(card).transform})),
  }));
  assert(!['fixed','sticky'].includes(staticLayout.stage) && staticLayout.track === 'none' &&
    staticLayout.cards.every(card => card.left >= -1 && card.right <= width+1 && card.transform === 'none') &&
    staticLayout.cards.at(-1).top > staticLayout.cards[0].top, 'Reduced motion should show a normal wrapping poster gallery');
  for (const [index, trigger] of (await posterCards.all()).entries()) {
    const source = await trigger.locator('img').getAttribute('data-artwork-source');
    await trigger.click();
    await viewer.waitFor({state:'visible'});
    assert.equal(await artwork.getAttribute('data-artwork-source'), source, 'Each poster should open its own original image');
    await artwork.evaluate(image => image.decode());
    checkImageCandidate(await readArtworkImage(artwork));
    if (index === 0) {
      assert.equal(await viewer.evaluate(el => getComputedStyle(el).backgroundColor), paper, 'Poster viewer palette');
      assert(await viewer.evaluate(el => el.contains(document.activeElement)), 'Poster viewer should receive focus');
      assert.equal(await artwork.evaluate(el => getComputedStyle(el).filter), 'none', 'Keep the original artwork colors');
      await page.screenshot({path:`editorial-snapshots/poster-viewer-${width}.png`, animations:'disabled'});
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction(previous => document.querySelector('.tm-ma-viewer-picture img').dataset.artworkSource !== previous, source);
      await page.keyboard.press('ArrowLeft');
      await page.waitForFunction(previous => document.querySelector('.tm-ma-viewer-picture img').dataset.artworkSource === previous, source);
    }
    await page.keyboard.press('Escape');
    await viewer.waitFor({state:'hidden'});
    assert(await trigger.evaluate(el => el === document.activeElement), 'Closing the poster should restore focus');
  }
  await menu.click();
  const navigation = page.getByRole('navigation', {name:'Portfolio navigation'});
  await navigation.getByRole('link', {name:'About me', exact:true}).click();
  await navigation.waitFor({state:'hidden'});
  await page.waitForURL('**/#about');
  await page.waitForFunction(() => Math.abs(document.getElementById('about').getBoundingClientRect().top) < 2);
  assert(await page.locator('#about').evaluate(el => el === document.activeElement),
    'The header About link should close its menu and focus the complete profile');
  await page.reload({waitUntil:'networkidle'});
  await page.waitForFunction(() => Math.abs(document.getElementById('about').getBoundingClientRect().top) < 2);
  assert(await page.locator('#about').evaluate(el => el === document.activeElement),
    'A direct About link should survive reload and focus its profile after layout settles');
}

try {
  await checkInitialImageLoading();
  await checkMobileInquiry();
  await checkInquiryTimeout();
  let brushAtlasUrl;
  for (const [width,height] of sizes) {
    const page = await browser.newPage({viewport:{width,height},reducedMotion:'reduce',deviceScaleFactor:1,hasTouch:width===375});
    if (width === 375 || width === 1440) {
      // Record submitted particle footprints before antialiasing and overlapping
      // neighbors change their apparent dimensions in a screenshot.
      await page.addInitScript(() => {
        const nativeRect = CanvasRenderingContext2D.prototype.rect;
        const samples = window.lunarGrainSample = {count: 0, min: Infinity, max: 0};
        CanvasRenderingContext2D.prototype.rect = function(x, y, w, h) {
          if (this.canvas.classList.contains('tm-lunar-dust')) {
            samples.count++;
            samples.min = Math.min(samples.min, w, h);
            samples.max = Math.max(samples.max, w, h);
            if (samples.count === 2048) CanvasRenderingContext2D.prototype.rect = nativeRect;
          }
          return nativeRect.call(this, x, y, w, h);
        };
      });
    }
    const errors=[];
    page.on('pageerror', error=>errors.push(error.message));
    await page.goto(base,{waitUntil:'networkidle'});
    await waitForHero(page);
    await page.waitForFunction(()=>document.querySelector('.tm-explorer-moon')?.dataset.renderMode==='webgl');
    const layout=await page.evaluate(()=>{
      const hero=document.querySelector('.tm-explorer-hero'),moon=document.querySelector('.tm-explorer-moon');
      const image=document.querySelector('.tm-explorer-foreground'),title=document.querySelector('.tm-explorer-heading');
      const tag=document.querySelector('.tm-explorer-tagline');
      const h=hero.getBoundingClientRect(),m=moon.getBoundingClientRect();
      return {width:h.width,height:h.height,overflow:document.documentElement.scrollWidth-innerWidth,
        round:Math.abs(m.width-m.height),moonWidth:m.width,moonTop:m.top-h.top,
        imageWidth:image.naturalWidth,imageSource:image.getAttribute('src'),
        titleText:title.textContent,letters:title.querySelectorAll('svg text').length,tagline:tag.textContent,
        font:getComputedStyle(title.querySelector('text')).fontFamily,
        weight:getComputedStyle(title.querySelector('text')).fontWeight,
        layers:[title,moon,image,tag].map(el=>Number(getComputedStyle(el).zIndex)),
        flatImages:hero.querySelectorAll('img').length,
        oldPoster:hero.querySelectorAll('.tm-retro-cover-art,.tm-retro-red-disc').length};
    });
    assert(Math.abs(layout.width-width)<2&&Math.abs(layout.height-height)<2,'Hero must fill viewport');
    assert(layout.overflow<=2,'Page has horizontal overflow');
    assert(layout.round<2,'Moon must remain circular');
    const portrait = height > width;
    const expectedMoon = width / height >= 2 ? .72 * height
      : portrait && width <= 760 ? Math.min(.98 * width, .60 * height)
      : portrait && width <= 1100 ? Math.min(.84 * width, .64 * height)
      : Math.min(.39 * width, .74 * height);
    assert(Math.abs(layout.moonWidth-expectedMoon)<3,'Moon should use the smaller approved diameter');
    assert(layout.moonTop>=height*.29,'Moon should leave open space below the masthead');
    assert(layout.imageWidth>=1920&&layout.imageSource.endsWith('/astronaut.webp'),'High-resolution explorer foreground failed to load');
    assert.equal(layout.flatImages,1,'No flattened hero image');
    assert.equal(layout.oldPoster,0,'Old red poster returned');
    assert.equal(layout.letters,8,'Eight editable letters required');
    assert(layout.titleText.includes('TUMANEEN'),'Accessible headline missing');
    assert.equal(layout.tagline,'VisualExplorer','Tagline wording changed');
    assert.deepEqual(layout.layers,[1,2,3,4],'Scene order changed');
    assert(layout.font.includes('Tumaneen Brush'),'Use the hand-painted TUMANEEN lettering');
    assert.equal(layout.weight,'400','Optical fitting should measure the actual display cut');
    assert(await page.evaluate(() => [...document.fonts].some(face =>
      face.family.includes('Tumaneen Brush') && face.status === 'loaded')), 'The local masthead font must load');

    // Inspect visible ink in the chosen weight, not a larger font line box.
    await page.waitForSelector('.tm-explorer-masthead[data-paint-ready="true"]');
    const typography=await page.locator('.tm-explorer-masthead').evaluate(svg=>{
      const ctx=document.createElement('canvas').getContext('2d');
      const patterns = [...svg.querySelectorAll('pattern')];
      const letters=[...svg.querySelectorAll('text')].map(el=>{
        const style=getComputedStyle(el);
        ctx.font=`${style.fontStyle} ${style.fontWeight} 100px ${style.fontFamily}`;
        ctx.textBaseline='alphabetic';
        const m=ctx.measureText(el.textContent),matrix=el.getScreenCTM();
        const x=el.x.baseVal[0]?.value || 0, y=el.y.baseVal[0]?.value || 0;
        const top=new DOMPoint(x-m.actualBoundingBoxLeft,y-m.actualBoundingBoxAscent).matrixTransform(matrix);
        const bottom=new DOMPoint(x+m.actualBoundingBoxRight,y+m.actualBoundingBoxDescent).matrixTransform(matrix);
        const baseline=new DOMPoint(x,y).matrixTransform(matrix).y;
        return {letter:el.textContent,x:top.x,y:top.y,right:bottom.x,bottom:bottom.y,width:bottom.x-top.x,height:bottom.y-top.y,
          baseline, scaleX:matrix.a, scaleY:matrix.d, ascent:m.actualBoundingBoxAscent, descent:m.actualBoundingBoxDescent,
          paintId: style.fill.match(/url\(["']?[^)"']*#([^)"']+)["']?\)/)?.[1]};
      });
      const m=document.querySelector('.tm-explorer-moon').getBoundingClientRect();
      const menu=document.querySelector('.tm-explorer-menu-button').getBoundingClientRect();
      const atlas = svg.querySelector('image')?.href.baseVal;
      return {letters,clips:svg.querySelectorAll('clipPath').length,moon:{x:m.x,y:m.y,width:m.width},
        heading:svg.getBoundingClientRect().toJSON(), menu:{right:menu.right, bottom:menu.bottom},
        patternIds: patterns.filter(p => p.querySelector('image, use')).map(p => p.id),
        atlasUrl: atlas && new URL(atlas, document.baseURI).href};
    });
    assert.equal(typography.clips,0,'Do not clip letters');
    assert.equal(typography.letters.map(l=>l.letter).join(''),'TUMANEEN');
    const paintByLetter = new Map(typography.letters.map(l => [l.letter, l.paintId]));
    assert.equal(new Set(typography.patternIds).size, 6, 'Each distinct capital needs its own brush tile');
    assert.deepEqual(new Set(paintByLetter.values()), new Set(typography.patternIds), 'Every brush tile must paint live type');
    assert(typography.letters.every(l => l.paintId === paintByLetter.get(l.letter)), 'Repeated capitals must use the matching tile');
    assert(typography.atlasUrl, 'The SVG must reference the painted atlas');
    brushAtlasUrl = typography.atlasUrl;
    const narrow = portrait && width <= 600;
    const lines = narrow
      ? [typography.letters.slice(0, 4), typography.letters.slice(4)]
      : [typography.letters];
    const inkWidths = lines.map(line => line.at(-1).right - line[0].x);
    // Recover the natural row width in font units and measure its height from the ink.
    const nativeWidth = Math.max(...lines.map((line, i) => inkWidths[i] / line[0].scaleX));
    const capHeight = Math.max(...lines.map(line => Math.max(...line.map(l => l.ascent)) + Math.max(...line.map(l => l.descent))));
    const nativeHeight = capHeight * lines.length + 9 * (lines.length - 1);
    const heading = typography.heading;
    const clearance = Math.min(26, Math.max(11, heading.width * .024));
    const availableHeight = Math.min(heading.height, typography.moon.y - heading.top - clearance);
    const widthFit = heading.width / nativeWidth;
    const expectedY = Math.min(widthFit, availableHeight / nativeHeight);
    const expectedExpansion = Math.min(1.60, widthFit / expectedY);
    if (width === 1440 || width === 375) {
      assert(inkWidths[0] >= width * (width === 1440 ? .82 : .72),
        `The first row at ${width}px should fill the cover (actual ink width: ${inkWidths[0].toFixed(1)}px)`);
    }
    const radius=typography.moon.width/2,cx=typography.moon.x+radius,cy=typography.moon.y+radius;
    for (const line of lines) {
      const baselines = line.map(letter => letter.baseline);
      assert(Math.max(...baselines) - Math.min(...baselines) < 2, 'Each line should share a baseline');
      line.forEach((letter, i) => {
        assert(letter.width > 8 && letter.height > 20 && Math.abs(letter.scaleY - expectedY) < .02,
          'Widening the glyphs should preserve their fitted height above the moon');
        assert(Math.abs(letter.scaleX / letter.scaleY - expectedExpansion) < .02,
          'Each glyph should use the available width up to the 1.60 expansion limit');
        assert(letter.x >= 0 && letter.right <= width && letter.y >= 0, 'Letter cropped by viewport');
        assert(letter.x >= typography.menu.right || letter.y >= typography.menu.bottom,
          'Lettering must clear the navigation button');
        if (i) assert(letter.x > line[i - 1].right - .5, 'Adjacent letterforms overlap');
        const dx=Math.abs(Math.min(letter.right,Math.max(letter.x,cx))-cx);
        if(dx<radius)assert(letter.bottom<cy-Math.sqrt(radius*radius-dx*dx)-2,'Moon obscures a letter');
      });
    }
    if (narrow) {
      assert(Math.max(...lines[0].map(letter => letter.bottom)) < Math.min(...lines[1].map(letter => letter.y)),
        'The two mobile lines must clear each other');
    }
    const caption = await page.locator('.tm-explorer-tagline').evaluate(el => {
      const [label, title] = el.querySelectorAll('.tm-explorer-tagline-line');
      const small = getComputedStyle(label), large = getComputedStyle(title);
      return { label: label.innerText, sameFamily: small.fontFamily === large.fontFamily && large.fontFamily.includes('Baskerville'),
        bothItalic: small.fontStyle === 'italic' && large.fontStyle === 'italic',
        regularWeight: small.fontWeight === '400' && large.fontWeight === '400',
        small: parseFloat(small.fontSize), large: parseFloat(large.fontSize),
        gap: title.getBoundingClientRect().top - label.getBoundingClientRect().bottom };
    });
    assert(caption.label === 'Visual' && caption.sameFamily && caption.bothItalic && caption.regularWeight,
      'Visual and Explorer should share the existing regular-weight italic serif, with Visual in title case');
    assert(caption.small >= 11 && caption.small < caption.large && caption.gap >= 2,
      'Both words should remain readable on separate lines');

    const finish=await page.locator('.tm-explorer-hero').evaluate(hero=>{
      const image=getComputedStyle(hero.querySelector('.tm-explorer-foreground'));
      const moon=getComputedStyle(hero.querySelector('.tm-explorer-moon'));
      const tag=getComputedStyle(hero.querySelector('.tm-explorer-tagline'));
      const sky=hero.querySelector('.tm-explorer-sky'),skyStyle=getComputedStyle(sky);
      return {foreground:image.filter,moon:moon.filter,type:tag.filter,
        skyEvents:skyStyle.pointerEvents,skyLayer:Number(skyStyle.zIndex),skyHidden:sky.getAttribute('aria-hidden'),
        stars:sky.querySelectorAll('.tm-explorer-star').length,
        trails:sky.querySelectorAll('.tm-explorer-stardust').length,
        skyImages:sky.querySelectorAll('img,canvas,video').length,
        animatedStars:[...sky.querySelectorAll('.tm-explorer-star')].some(el=>getComputedStyle(el).animationName!=='none')};
    });
    assert(finish.foreground.includes('sepia')&&!finish.foreground.includes('blur'),'Foreground grade not sharp');
    assert(finish.moon.includes('contrast')&&!finish.moon.includes('blur'),'Moon grade not sharp');
    assert.equal(finish.type,'none','Tagline must stay clear');
    assert.equal(finish.skyEvents,'none','Sky should never intercept moon gestures');
    assert.equal(finish.skyLayer,0,'Celestial details must stay behind the scene');
    assert.equal(finish.skyHidden,'true','Decorative sky should be hidden from screen readers');
    assert.equal(finish.stars,14,'Sparse fixed star composition changed');
    assert.equal(finish.trails,2,'Use only two quiet stardust wisps');
    assert.equal(finish.skyImages,0,'Sky must be coded HTML/CSS, not a raster');
    assert.equal(finish.animatedStars,false,'Do not add flashing or distracting stars');

    const still=await angle(page);await wait(page,240);
    assert.equal(await angle(page),still,'Reduced motion must stop rotation');
    const canvas=page.locator('.tm-explorer-moon .tm-lunar-surface');
    assert.equal(await canvas.evaluate(el=>el.tabIndex),-1,'The passive moon surface should not be a keyboard control');
    await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
    await page.locator('.tm-explorer-hero').screenshot({path:`editorial-snapshots/hero-${width}.png`});

    assert.equal(await page.locator('.tm-explorer-motion').count(),0,'Remove the lunar pause control');
    assert.equal(await page.getByRole('button',{name:/(?:pause|resume).*lunar/i}).count(),0);
    const menu = page.getByRole('button',{name:'Open navigation',exact:true});
    const next = page.getByRole('link',{name:'Explore selected projects',exact:true});
    assert(await next.isVisible() && await next.getAttribute('href') === '#project','The cover arrow should lead to selected projects');
    const cursorOf = el => getComputedStyle(el).cursor;
    assert(await menu.evaluate(cursorOf) !== 'none' && await next.evaluate(cursorOf) !== 'none',
      'Reduced motion should keep native cursors over controls');
    await menu.focus();
    await page.keyboard.press('Enter');
    const nav = page.getByRole('navigation',{name:'Portfolio navigation',exact:true});
    assert(await nav.isVisible(),'Navigation failed');
    assert.equal(await nav.getByRole('link', {name:'Services', exact:true}).count(), 0);
    assert(await nav.evaluate(el => el.contains(document.activeElement)), 'Open navigation should receive keyboard focus');
    assert(await nav.getByRole('link').first().evaluate(cursorOf) !== 'none', 'Keep link cursors in the open menu');
    assert(await page.locator('.tm-explorer-menu-scrim').evaluate(cursorOf) !== 'none', 'Keep a native cursor on the open menu scrim');
    await page.keyboard.press('Escape');
    assert(await menu.evaluate(el => document.activeElement === el), 'Escape should return focus to the menu toggle');
    assert.equal(await page.locator('.tm-explorer-nav').count(),0,'Escape failed');
    const chapterIds = ['home','project','posters','process','about'];
    const renderedChapters = await page.locator(chapterIds.map(id => '#'+id).join(',')).evaluateAll(nodes => nodes.map(el => el.id));
    assert.deepEqual(renderedChapters, chapterIds, 'The cover should lead into Projects, Posters, Process and About');
    const posterSources = await page.locator('#posters .tm-poster-card img').evaluateAll(images => images.map(image => image.src));
    assert.equal(posterSources.length, 7, 'Render all seven poster cards');
    assert.equal(new Set(posterSources).size, posterSources.length, 'Each card should feature a different original poster');
    assert.equal(await page.locator('#posters .tm-poster-title').last().innerText(), 'Reality · Vol. 01');
    assert.equal(await page.locator('.tm-hung-study').count(),4,'Case studies changed');
    assert.equal(await page.locator('#project .tm-hung-clip, #project .tm-hung-wire').count(),0,
      'Project boxes should have no hanging hardware');

    if (width === 375 || width === 1440) {
      const sample = await page.evaluate(() => window.lunarGrainSample);
      assert(sample.count > 500 && sample.min > 0 && sample.max <= 1.6 && sample.max - sample.min < .025,
        'Airborne particles should share one tiny diameter: ' + JSON.stringify(sample));
    }

    if (width === 375) {
      const session = await page.context().newCDPSession(page);
      const box = await page.locator('.tm-explorer-moon').boundingBox();
      const from = { x: box.x + box.width * .4, y: box.y + box.height * .38 };
      const beforeSwipe = await angle(page);
      assert(await page.locator('.tm-explorer-hero').evaluate(cursorOf) !== 'none', 'Touch-only view should use native input');
      await swipe(session, from, { x: from.x + box.width * .22, y: from.y });
      assert.equal(await angle(page), beforeSwipe, 'A horizontal swipe must leave the surface alone');
      await swipe(session, from, { x: from.x, y: from.y - 140 });
      await page.waitForFunction(() => document.querySelector('.tm-explorer-hero').getBoundingClientRect().top < -30);
      // Start the separate tap check on the original moon after the swipe.
      await seekHeroScroll(page, 0);
      await page.emulateMedia({reducedMotion:'no-preference'});
      await page.waitForFunction(() => document.querySelector('.tm-explorer-moon')?.dataset.animating === 'true');
      await session.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x: from.x, y: from.y}]});
      await session.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
      assert.equal(await page.locator('html[data-tm-comet-active]').count(), 0, 'A real touch must not start a cursor trail');
      await session.detach();
    }

    if(width===1440){
      const dust = page.locator('.tm-lunar-dust');
      assert.equal(await dust.getAttribute('aria-hidden'), 'true');
      assert.equal(await dust.evaluate(el => getComputedStyle(el).pointerEvents), 'none');
      await checkLunarTone(page);
      const reducedDust = await page.evaluate(sampleDust);
      // This fixed viewport and DPR previously painted about 1,400 exterior pixels.
      assert(reducedDust.exterior > 2800, 'The denser particle stream should remain visible beyond the rim');
      const box=await page.locator('.tm-explorer-moon').boundingBox();
      const neutral = await sampleSurface(page, box);
      for (const [side, patch] of Object.entries(neutral)) {
        assert(patch.gaps > .025 && patch.edges > .02,
          `The unlit ${side} rim should break up into individual grains, got ${JSON.stringify(patch)}`);
      }
      const eastShare = reducedDust.rightExterior / reducedDust.exterior;
      assert(eastShare > .32 && eastShare < .68, 'Idle dust should drift from both sides of the moon');
      await page.screenshot({
        path: 'editorial-snapshots/moon-grains-detail.png',
        clip: { x: Math.floor(box.x - .14 * box.width), y: Math.floor(box.y - .08 * box.height),
          width: Math.floor(1.28 * box.width), height: Math.floor(1.09 * box.height) },
      });
      const reducedPoint = {x: Math.round(box.x + box.width * .4), y: Math.round(box.y + box.height * .3)};
      await page.mouse.move(reducedPoint.x, reducedPoint.y);
      assert.equal(await page.locator('html[data-tm-comet-active]').count(), 0, 'Reduced motion should keep the system pointer');
      await page.mouse.down();
      await page.mouse.move(box.x+box.width*.72,box.y+box.height*.45,{steps:8});
      await page.mouse.up();
      await page.keyboard.press('ArrowRight');
      assert.equal(await angle(page),still,'Pointer, drag and keyboard inputs must not turn the surface');
      assert.deepEqual(await page.evaluate(sampleDust), reducedDust, 'Reduced motion should freeze the grains');
      await page.emulateMedia({reducedMotion:'no-preference'});
      await page.waitForFunction(()=>document.querySelector('.tm-explorer-moon')?.dataset.animating==='true');
      const before=await angle(page);await wait(page,900);
      assert(delta(before,await angle(page))>1,'Automatic rotation failed');
      await page.mouse.move(box.x + box.width * .89, box.y + box.height * .30);
      await page.waitForSelector('html[data-tm-comet-active]');
      await page.emulateMedia({reducedMotion:'reduce'});
      await page.waitForFunction(()=>document.querySelector('.tm-explorer-moon')?.dataset.animating==='false');
      const stopped=await angle(page), stoppedDust=await page.evaluate(sampleDust);
      await page.mouse.move(box.x+box.width*.3,box.y+box.height*.2);
      await wait(page,250);
      assert.equal(await angle(page),stopped,'Switching to reduced motion should stop rotation');
      assert.deepEqual(await page.evaluate(sampleDust),stoppedDust,'Reduced motion should hold cursor-displaced grains still');
      await page.emulateMedia({reducedMotion:'no-preference'});
      await page.waitForFunction(()=>document.querySelector('.tm-explorer-moon')?.dataset.animating==='true');
      await menu.click();
      await nav.getByRole('link',{name:'Posters',exact:true}).click();
      await page.waitForFunction(() => {
        const rect = document.querySelector('#posters').getBoundingClientRect();
        return Math.abs(rect.left) < 2 && Math.abs(rect.top) < 2;
      });
      await page.waitForFunction(()=>document.querySelector('.tm-explorer-moon')?.dataset.animating==='false');
      const posters = page.locator('#posters');
      const posterBounds = await posters.boundingBox();
      await page.mouse.move(posterBounds.x + 3, Math.min(720, Math.max(120, posterBounds.y + 140)));
      await page.waitForSelector('.tm-comet-cursor[data-visible=true]');
      assert.equal(await posters.evaluate(cursorOf), 'none', 'The comet should continue across portfolio backgrounds');
      const offscreen=await angle(page);await wait(page,250);
      assert.equal(await angle(page),offscreen,'Offscreen suspension failed');
      await seekHeroScroll(page, 0);
    }
    await checkProcessArchive(page, width);
    if (width === 375 || width === 1440) {
      await checkOpeningCamera(page, width);
      await checkProjectGallery(page, width);
      await checkPosterDeck(page, width);
      await checkChapters(page, width);
      await checkProjectScrollInput(page, width);
    }
    assert.deepEqual(errors,[],'Browser error');
    await page.close();
  }

  await checkComet();
  const control = await replayParticles(null);
  const opposite = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' };
  for (const side of Object.keys(directions)) {
    const hovered = await replayParticles(side);
    const gain = key => hovered.surface[key].light - control.surface[key].light;
    const direct = gain(side), far = gain(opposite[side]);
    console.log(`Light on ${side}: cursor-facing grains Δ${direct.toFixed(1)}, opposite grains Δ${far.toFixed(1)}`);
    assert.equal(hovered.rotation, control.rotation, 'Cursor position must have no effect on rotation');
    assert(direct > 4 && direct > far + 4, `The light must travel to the ${side} side`);
    const dustGain = key => hovered.end.light[key] - control.end.light[key];
    assert(dustGain(side) > 3 && dustGain(side) > dustGain(opposite[side]) + 3,
      `Airborne grains should catch the light on the ${side} side, got ${JSON.stringify(hovered.end.light)}`);
    assert.notEqual(hovered.end.checksum, control.end.checksum, `Brush motion should displace nearby ${side} dust`);
    for (const key of Object.keys(directions)) {
      assert(Math.abs(hovered.released[key].light - control.released[key].light) < 2,
        `After leaving from ${side}, the ${key} side should return to its neutral light`);
    }
  }

  // Keep the title and moon readable when the brush artwork and WebGL are unavailable.
  const fallback=await browser.newPage({viewport:{width:1280,height:800}});
  let blockedAtlas = false;
  await fallback.route(brushAtlasUrl, route => { blockedAtlas = true; return route.abort(); });
  await fallback.route('**/fonts.googleapis.com/**',route=>route.abort());
  await fallback.route('**/fonts.gstatic.com/**',route=>route.abort());
  await fallback.addInitScript(()=>{
    const get=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(type,...args){
      return type==='webgl'||type==='webgl2'?null:get.call(this,type,...args);
    };
  });
  await fallback.goto(base,{waitUntil:'networkidle'});
  await waitForHero(fallback);
  await fallback.waitForFunction(()=>document.querySelector('.tm-explorer-moon')?.dataset.renderMode==='fallback');
  assert(await fallback.locator('.tm-retro-moon-fallback').isVisible(),'Moon fallback missing');
  await checkLunarTone(fallback);
  await fallback.waitForFunction(() => document.querySelector('.tm-explorer-moon')?.dataset.animating === 'true');
  assert((await fallback.evaluate(sampleDust)).exterior > 20, 'Dust should work with the CSS fallback');
  assert(await fallback.locator('.tm-explorer-masthead').isVisible(),'Font fallback missing');
  assert(blockedAtlas, 'The fallback must exercise a failed brush atlas request');
  const fallbackInk = await fallback.locator('.tm-explorer-masthead text').evaluateAll(letters =>
    letters.map(el => el.textContent).join('') === 'TUMANEEN' && letters.every(el => {
      const fill = getComputedStyle(el).fill;
      return CSS.supports('color', fill) && fill !== 'transparent' && !fill.endsWith(', 0)') && el.getBoundingClientRect().height > 20;
    }));
  assert(fallbackInk, 'All eight letters should have visible solid ink when the atlas fails');
  assert.notEqual(await fallback.locator('.tm-explorer-masthead').getAttribute('data-paint-ready'), 'true');
  const fallbackSky = fallback.locator('.tm-explorer-sky:visible').first();
  assert(await fallbackSky.isVisible() && await fallbackSky.locator('.tm-explorer-star').count() >= 14,
    'The visible CSS sky should work without WebGL in either opening mode');
  await fallback.screenshot({path:'editorial-snapshots/hero-fallback.png'});
  const fallbackBox = await fallback.locator('.tm-explorer-moon').boundingBox();
  const unlit = await sampleSurface(fallback, fallbackBox);
  for (const side of ['left', 'right']) {
    const [x] = directions[side];
    await fallback.mouse.move(fallbackBox.x + fallbackBox.width * (.5 + .46 * x), fallbackBox.y + fallbackBox.height * .5);
    await wait(fallback, 350);
    const lit = await sampleSurface(fallback, fallbackBox);
    assert(lit[side].light > unlit[side].light + 4, 'The 2D lunar grains should follow the cursor on the ' + side);
  }
  await fallback.close();
  console.log('PASS: locally served editorial lettering, pointer-following comet and hover ring, fine lunar grains, cursor lighting on all four sides, neutral light on exit, independent rotation, responsive portfolio and motion preferences.');
}finally{await browser.close();}


