// Procedural 4-season, 12-month pixel-art world map and renderer
import { TR_MONTHS_UPPER, getMonthUpper } from './data.js';
import { drawCharacter, drawGiftBox } from './sprites.js';

const WORLD_SCALE = 1.45;
const wx = (x) => Math.round(x * WORLD_SCALE);

export const WORLD_W = 9000;
export const WORLD_H = 720;

// Path centerline points (14 anchors: start, 12 months, final gift)
export function getPathY(x) {
  return 390 + Math.sin(x * 0.0020 + 0.4) * 95 + Math.cos(x * 0.00076) * 40;
}

export function buildWorldLayout() {
  const startX = wx(240);
  const startY = getPathY(startX);

  const spacing = wx(420);
  const stations = [];
  for (let i = 0; i < 12; i++) {
    const x = wx(620) + i * spacing;
    const py = getPathY(x);
    // Chest sits just above the path centerline (alternating slightly for natural RPG feel)
    const offset = i % 2 === 0 ? -62 : -58;
    stations.push({
      index: i,
      x,
      pathY: py,
      chestY: py + offset,
      label: TR_MONTHS_UPPER[i]
    });
  }

  const finalX = wx(620) + 12 * spacing + wx(40);
  const finalY = getPathY(finalX);

  // Deterministic pseudo-random helper
  let seed = 421337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Biome x boundaries (scaled proportionally with WORLD_SCALE)
  const props = [];

  // Iconic landmarks scaled cleanly along the longer road
  props.push({ type: 'sign2026', x: wx(350), y: getPathY(wx(350)) - 52 });
  props.push({ type: 'cabin', x: wx(240), y: 165, snow: true });
  props.push({ type: 'cabin', x: wx(370), y: 610, snow: true });
  props.push({ type: 'snowman', x: wx(590), y: getPathY(wx(590)) + 75 });
  props.push({ type: 'icepond', x: wx(830), y: getPathY(wx(830)) - 20 });
  props.push({ type: 'bench', x: wx(1090), y: getPathY(wx(1090)) - 52, heart: true });
  props.push({ type: 'cabin', x: wx(1210), y: 580, snow: false });

  // Streams + wooden bridges (Mart, Nisan, Temmuz, Ekim/Kasım)
  const streams = [
    { x: wx(1690), w: 72, ice: false },
    { x: wx(2070), w: 68, ice: false },
    { x: wx(3320), w: 74, ice: false },
    { x: wx(4670), w: 76, ice: false }
  ];

  // Spring landmarks
  props.push({ type: 'tulips', x: wx(2340), y: getPathY(wx(2340)) - 120 });
  props.push({ type: 'windmill', x: wx(2360), y: 185 });
  props.push({ type: 'well', x: wx(2560), y: getPathY(wx(2560)) + 75 });
  props.push({ type: 'picnic', x: wx(2410), y: getPathY(wx(2410)) + 65 });

  // Summer landmarks
  props.push({ type: 'pondBoat', x: wx(2800), y: getPathY(wx(2800)) + 95 });
  props.push({ type: 'umbrella', x: wx(2950), y: getPathY(wx(2950)) - 130 });
  props.push({ type: 'sunflowers', x: wx(3170), y: getPathY(wx(3170)) + 88 });
  props.push({ type: 'tent', x: wx(3650), y: getPathY(wx(3650)) - 96 });
  props.push({ type: 'campfire', x: wx(3720), y: getPathY(wx(3720)) - 42 });

  // Autumn landmarks
  props.push({ type: 'pumpkins', x: wx(4220), y: getPathY(wx(4220)) + 72 });
  props.push({ type: 'scarecrow', x: wx(4320), y: getPathY(wx(4320)) - 110 });
  props.push({ type: 'pumpkins', x: wx(4470), y: getPathY(wx(4470)) - 98 });
  props.push({ type: 'cabin', x: wx(4840), y: 215, snow: false });
  props.push({ type: 'cabin', x: wx(5060), y: 585, snow: false });
  props.push({ type: 'cabin', x: wx(5220), y: 265, snow: false });

  // Winter finale landmarks
  props.push({ type: 'cabin', x: wx(5470), y: 245, snow: true });
  props.push({ type: 'cabin', x: wx(5560), y: 615, snow: true });
  props.push({ type: 'xmasTree', x: finalX - 72, y: finalY - 125 });
  props.push({ type: 'giftPile', x: finalX - 118, y: finalY + 52 });

  // Street lamps along winter & cozy autumn sections (warm stepped pixel halos!)
  const lampXs = [410, 560, 740, 930, 1140, 4880, 5120, 5390, 5580, 5810].map(wx);
  for (const lx of lampXs) {
    props.push({ type: 'lamp', x: lx, y: getPathY(lx) - 34 });
  }
  // Extra charming snowmen near winter path
  props.push({ type: 'snowman', x: wx(645), y: getPathY(wx(645)) + 52 });
  props.push({ type: 'snowman', x: wx(1090), y: getPathY(wx(1090)) - 54 });
  props.push({ type: 'snowman', x: wx(5495), y: getPathY(wx(5495)) + 58 });

  // Extra storytelling props (fences, mailboxes, woodpiles, mossy rocks, logs)
  props.push({ type: 'fence', x: wx(185), y: 205 });
  props.push({ type: 'fence', x: wx(245), y: 205 });
  props.push({ type: 'woodpile', x: wx(302), y: 175 });
  props.push({ type: 'mailbox', x: wx(425), y: 605 });
  props.push({ type: 'fence', x: wx(2290), y: getPathY(wx(2290)) - 96 });
  props.push({ type: 'fence', x: wx(2350), y: getPathY(wx(2350)) - 96 });
  props.push({ type: 'log', x: wx(3695), y: getPathY(wx(3695)) - 18 });
  props.push({ type: 'fence', x: wx(4185), y: getPathY(wx(4185)) + 96 });
  props.push({ type: 'fence', x: wx(4245), y: getPathY(wx(4245)) + 96 });
  props.push({ type: 'woodpile', x: wx(4902), y: 222 });
  props.push({ type: 'mailbox', x: wx(5115), y: 588 });
  props.push({ type: 'woodpile', x: wx(5532), y: 254 });
  props.push({ type: 'fence', x: wx(5415), y: 278 });

  // Densely scatter trees, bushes, rocks, flowers, mushrooms cleanly away from path & chests
  for (let i = 0; i < 680; i++) {
    const x = 40 + rand() * (WORLD_W - 80);
    const y = 36 + rand() * (WORLD_H - 64);
    const py = getPathY(x);

    // Keep clear of the road
    if (Math.abs(y - py) < 62) continue;
    // Keep clear of chest areas & final gift
    if (stations.some(s => Math.hypot(x - s.x, y - s.chestY) < 78)) continue;
    if (Math.hypot(x - finalX, y - finalY) < 110) continue;
    // Keep clear of streams
    if (streams.some(st => Math.abs(x - st.x) < st.w * 0.85)) continue;

    let type = 'pine';
    let tint = 'winter';
    const r = rand();
    if (x < wx(1300) || x > wx(5320)) {
      type = r < 0.62 ? 'pineSnow' : (r < 0.78 ? 'bareTree' : (r < 0.9 ? 'bushSnow' : 'rockSnow'));
      tint = 'winter';
    } else if (x < wx(2680)) {
      type = r < 0.46 ? 'leafTree' : (r < 0.64 ? 'flower' : (r < 0.82 ? 'bush' : 'rock'));
      tint = 'spring';
    } else if (x < wx(3940)) {
      type = r < 0.36 ? 'pineGreen' : (r < 0.64 ? 'leafTree' : (r < 0.82 ? 'bush' : (r < 0.92 ? 'flower' : 'rock')));
      tint = 'summer';
    } else {
      type = r < 0.46 ? 'autumnTree' : (r < 0.66 ? 'mushroom' : (r < 0.84 ? 'bushAutumn' : 'rock'));
      tint = 'autumn';
    }

    props.push({
      type,
      tint,
      x,
      y,
      scale: 0.85 + rand() * 0.38,
      variant: Math.floor(rand() * 3)
    });
  }

  // Sort by y for natural painter's order
  props.sort((a, b) => a.y - b.y);

  // Ambient weather particles (screen-space wrapped)
  const snow = Array.from({ length: 85 }, () => ({
    x: rand(), y: rand(), r: 1.5 + rand() * 2.5, sp: 0.04 + rand() * 0.06, drift: rand() * Math.PI * 2
  }));
  const leaves = Array.from({ length: 42 }, () => ({
    x: rand(), y: rand(), c: ['#e68c3e', '#d65c42', '#f0c154', '#b86a35'][Math.floor(rand() * 4)],
    sp: 0.03 + rand() * 0.04, ph: rand() * Math.PI * 2
  }));
  const rain = Array.from({ length: 110 }, () => ({
    x: rand(), y: rand(), len: 12 + rand() * 14, sp: 0.55 + rand() * 0.25
  }));
  const fireflies = Array.from({ length: 28 }, () => ({
    x: 3450 + rand() * 520, y: 120 + rand() * 480, ph: rand() * Math.PI * 2
  }));

  return {
    startX,
    startY,
    stations,
    finalX,
    finalY,
    streams,
    props,
    snow,
    leaves,
    rain,
    fireflies
  };
}

function mixHex(a, b, t) {
  t = Math.max(0, Math.min(1, t));
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ar = (pa >> 16) & 255, ag = (pa >> 8) & 255, ab = pa & 255;
  const br = (pb >> 16) & 255, bg = (pb >> 8) & 255, bb = pb & 255;
  return `rgb(${Math.round(ar + (br - ar) * t)},${Math.round(ag + (bg - ag) * t)},${Math.round(ab + (bb - ab) * t)})`;
}

function getGroundColor(x) {
  const stops = [
    [0, '#8e8ea8'],
    [wx(1080), '#8f92aa'],
    [wx(1460), '#6fad60'],
    [wx(2600), '#72b45d'],
    [wx(3400), '#79ae57'],
    [wx(3850), '#8c835e'],
    [wx(4500), '#8e7757'],
    [wx(5050), '#747589'],
    [wx(5460), '#8f92ab'],
    [WORLD_W, '#8c8da6']
  ];
  for (let i = 0; i < stops.length - 1; i++) {
    const [x0, c0] = stops[i];
    const [x1, c1] = stops[i + 1];
    if (x >= x0 && x <= x1) {
      return mixHex(c0, c1, (x - x0) / (x1 - x0));
    }
  }
  return stops[0][1];
}

function getPathColor(x) {
  if (x < wx(1200) || x > wx(5380)) return '#7c7d96';
  if (x < wx(2680)) return '#b69870';
  if (x < wx(3950)) return '#c2a475';
  if (x < wx(5000)) return '#a98a64';
  return '#7d7887';
}

export function renderWorld(ctx, world, state, viewW, viewH, time) {
  const { camX, camY, zoom, coupleX, coupleY, facing, isWalking, walkPhase, pathDots, config, completedMonths, thumbImages, speechText, speechSpeaker = 'both', teleportBeam, coupleAlpha = 1, coupleScaleX = 1, coupleScaleY = 1, frame, tourMode, activeTourIdx, particles = [], rockets = [], screenShake = 0, blastFlash = 0 } = state;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#18142a';
  ctx.fillRect(0, 0, viewW, viewH);

  // Brief harmless camera shake on rocket impact
  const shakeX = screenShake > 0 ? Math.round((Math.random() - 0.5) * screenShake * 14) : 0;
  const shakeY = screenShake > 0 ? Math.round((Math.random() - 0.5) * screenShake * 14) : 0;

  // Camera transform
  ctx.save();
  ctx.translate(viewW / 2 + shakeX, viewH / 2 + shakeY);
  ctx.scale(zoom, zoom);
  ctx.translate(-Math.round(camX), -Math.round(camY));

  const leftEdge = Math.max(0, camX - viewW / (2 * zoom) - 160);
  const rightEdge = Math.min(WORLD_W, camX + viewW / (2 * zoom) + 160);

  // 1. Ground bands (seamless biome transitions)
  const stripe = 36;
  const startStrip = Math.floor(leftEdge / stripe) * stripe;
  for (let x = startStrip; x < rightEdge; x += stripe) {
    ctx.fillStyle = getGroundColor(x + stripe * 0.5);
    ctx.fillRect(x, -200, stripe + 1, WORLD_H + 400);
  }

  // Rich speckled pixel-art ground grain, snow drifts, pebbles, clover & autumn leaves
  const gStep = 64;
  for (let gx = Math.floor(leftEdge / gStep) * gStep; gx < rightEdge; gx += gStep) {
    for (let row = 0; row < 10; row++) {
      const seed = Math.sin(gx * 0.071 + row * 12.9898) * 43758.5453;
      const frac = seed - Math.floor(seed);
      const px = Math.round(gx + (frac * (gStep - 8)));
      const py = Math.round(-60 + row * 82 + (Math.sin(gx * 0.19 + row * 2.3) * 26));
      if (px < wx(1300) || px > wx(5320)) {
        // Winter: soft snow drift patches + tiny dark stone/twig specks + crisp snow highlights
        if (frac > 0.68) {
          ctx.fillStyle = 'rgba(232, 240, 255, 0.34)';
          ctx.fillRect(px, py, 26 + Math.round(frac * 22), 7);
          ctx.fillRect(px + 6, py - 3, 14 + Math.round(frac * 10), 4);
        }
        if (frac < 0.35) {
          ctx.fillStyle = 'rgba(72, 68, 86, 0.38)';
          ctx.fillRect(px, py + 4, 3, 3);
          ctx.fillRect(px + 2, py + 2, 2, 2);
        } else if (frac > 0.48 && frac < 0.78) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
          ctx.fillRect(px + 8, py + 2, 3, 3);
        }
      } else if (px > wx(3900) && px < wx(5000)) {
        // Autumn: warm fallen leaves, twigs & earthy speckles
        if (frac < 0.42) {
          ctx.fillStyle = frac < 0.2 ? 'rgba(196, 98, 44, 0.55)' : 'rgba(224, 168, 66, 0.5)';
          ctx.fillRect(px, py, 5, 3);
          ctx.fillStyle = 'rgba(255, 224, 130, 0.4)';
          ctx.fillRect(px + 1, py, 2, 2);
        } else if (frac > 0.75) {
          ctx.fillStyle = 'rgba(84, 52, 34, 0.35)';
          ctx.fillRect(px, py + 4, 4, 2);
        }
      } else {
        // Spring / Summer: subtle grass blades, lighter turf patches & tiny meadow pebbles
        if (frac > 0.72) {
          ctx.fillStyle = 'rgba(130, 196, 96, 0.24)';
          ctx.fillRect(px, py, 22, 6);
        }
        if (frac < 0.45) {
          ctx.fillStyle = 'rgba(46, 96, 44, 0.38)';
          ctx.fillRect(px, py, 2, 6);
          ctx.fillRect(px + 4, py + 2, 2, 5);
        }
        if (frac > 0.84) {
          ctx.fillStyle = (row % 2 === 0) ? 'rgba(255, 232, 128, 0.75)' : 'rgba(255, 160, 190, 0.7)';
          ctx.fillRect(px + 6, py, 3, 3);
        }
      }
    }
  }

  // 2. Streams
  for (const st of world.streams) {
    if (st.x + st.w < leftEdge || st.x - st.w > rightEdge) continue;
    drawStream(ctx, st.x, st.w, time);
  }

  // 3. Winding Dirt Path
  drawPath(ctx, leftEdge, rightEdge, world, time);

  // 4. Bridges over streams
  for (const st of world.streams) {
    if (st.x + st.w < leftEdge || st.x - st.w > rightEdge) continue;
    drawBridge(ctx, st.x, getPathY(st.x), st.w);
  }

  // 5. Golden path dots (when walking or in tour mode)
  if (pathDots && pathDots.length > 0) {
    for (let i = 0; i < pathDots.length; i++) {
      const d = pathDots[i];
      const pulse = 0.75 + Math.sin(time * 7 - i * 0.6) * 0.25;
      ctx.fillStyle = `rgba(255, 224, 112, ${pulse})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(54, 34, 18, 0.7)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  // 6. Tour mode glowing trail
  if (tourMode) {
    const tourProgressX = activeTourIdx >= 0 ? world.stations[Math.min(11, activeTourIdx)].x : world.startX;
    for (let tx = world.startX; tx <= tourProgressX; tx += 36) {
      const ty = getPathY(tx);
      const glow = ctx.createRadialGradient(tx, ty, 2, tx, ty, 18);
      glow.addColorStop(0, 'rgba(255, 240, 170, 0.9)');
      glow.addColorStop(1, 'rgba(255, 210, 100, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(tx, ty, 18, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Build render queue for depth-sorted props, chests, couple, and final gift
  const items = [];
  for (const p of world.props) {
    if (p.x < leftEdge - 80 || p.x > rightEdge + 80) continue;
    items.push({ y: p.y, draw: () => drawProp(ctx, p, time) });
  }

  for (const st of world.stations) {
    if (st.x < leftEdge - 80 || st.x > rightEdge + 80) continue;
    const isDone = completedMonths.has(st.index);
    const isSpecial = !!(config.months[st.index] && config.months[st.index].isSpecial);
    const thumb = thumbImages.get(st.index) || null;
    items.push({
      y: st.chestY + 12,
      draw: () => drawChestStation(ctx, st, isDone, thumb, time, tourMode && st.index <= activeTourIdx, getMonthUpper(config, st.index), isSpecial)
    });
  }

  // Final giant gift box
  if (world.finalX >= leftEdge - 100 && world.finalX <= rightEdge + 100) {
    items.push({
      y: world.finalY + 14,
      draw: () => drawFinalGiftStation(ctx, world.finalX, world.finalY - 12, completedMonths.size >= 12, time)
    });
  }

  // Couple characters (if not in tourMode) — wider spacing + staggered name tags so names NEVER overlap!
  if (!tourMode && coupleAlpha > 0.02) {
    items.push({
      y: coupleY + 6,
      draw: () => {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, coupleAlpha));
        ctx.translate(Math.round(coupleX), Math.round(coupleY));
        ctx.scale(coupleScaleX, coupleScaleY);
        ctx.translate(-Math.round(coupleX), -Math.round(coupleY));
        const c1 = config.characters[0];
        const c2 = config.characters[1];
        const gap = 25;
        const backChar = facing >= 0 ? c1 : c2;
        const frontChar = facing >= 0 ? c2 : c1;
        drawCharacter(ctx, backChar, {
          x: coupleX - facing * gap,
          y: coupleY - 2,
          scale: 1.9,
          facing,
          isWalking,
          walkPhase,
          showName: coupleAlpha > 0.55,
          nameOffsetY: -18,
          blinkSeed: 0.4,
          frame
        });
        drawCharacter(ctx, frontChar, {
          x: coupleX + facing * (gap * 0.65),
          y: coupleY + 3,
          scale: 1.9,
          facing,
          isWalking,
          walkPhase: walkPhase + 1.5,
          showName: coupleAlpha > 0.55,
          nameOffsetY: 0,
          blinkSeed: 2.3,
          frame
        });
        ctx.restore();

        if (speechText && coupleAlpha > 0.85) {
          // Position bubble directly over the speaking character (or centered for 'both')
          const backX = coupleX - facing * gap;
          const frontX = coupleX + facing * (gap * 0.65);
          let bx = coupleX;
          let by = coupleY - 94;
          let speakerLabel = '';
          let accent = '#251e2e';
          if (speechSpeaker === 'p1') {
            bx = facing >= 0 ? backX : frontX;
            by = coupleY - (facing >= 0 ? 110 : 94);
            speakerLabel = c1.name || '';
            accent = '#2b6cb0'; // Mavi (erkek)
          } else if (speechSpeaker === 'p2') {
            bx = facing >= 0 ? frontX : backX;
            by = coupleY - (facing >= 0 ? 94 : 110);
            speakerLabel = c2.name || '';
            accent = '#d63b7a'; // Pembe (kız)
          }
          drawSpeechBubble(ctx, bx, by, speechText, speakerLabel, accent);
        }
      }
    });
  }

  items.sort((a, b) => a.y - b.y);
  for (const it of items) it.draw();

  // World-space particles (footstep snow/dust puffs, sparkles, rocket flames & rising smoke)
  if (particles.length > 0) {
    for (const pt of particles) {
      const a = Math.max(0, pt.life / pt.maxLife);
      ctx.globalAlpha = a;
      ctx.fillStyle = pt.color;
      ctx.fillRect(Math.round(pt.x - pt.size / 2), Math.round(pt.y - pt.size / 2), Math.round(pt.size), Math.round(pt.size));
    }
    ctx.globalAlpha = 1;
  }

  // Incoming Easter-egg pixel rockets flying toward the male character's head
  if (rockets.length > 0) {
    for (const rk of rockets) {
      const ang = Math.atan2(rk.vy, rk.vx);
      ctx.save();
      ctx.translate(Math.round(rk.x), Math.round(rk.y));
      ctx.rotate(ang);
      // Glowing pixel exhaust flame
      const flLen = 10 + Math.round((Math.sin(time * 48 + rk.seed) * 0.5 + 0.5) * 8);
      ctx.fillStyle = '#ff6a1a';
      ctx.fillRect(-18 - flLen, -5, flLen + 6, 10);
      ctx.fillStyle = '#ffe14d';
      ctx.fillRect(-14 - Math.round(flLen * 0.65), -3, Math.round(flLen * 0.75) + 2, 6);
      // Pixel rocket fins
      ctx.fillStyle = '#c83434';
      ctx.fillRect(-12, -9, 7, 5);
      ctx.fillRect(-12, 4, 7, 5);
      // Pixel rocket body
      ctx.fillStyle = '#251e2e';
      ctx.fillRect(-13, -6, 22, 12);
      ctx.fillStyle = '#f5f2eb';
      ctx.fillRect(-11, -4, 18, 8);
      ctx.fillStyle = '#d9483b';
      ctx.fillRect(-5, -4, 4, 8);
      // Rocket nose cone
      ctx.fillStyle = '#d9483b';
      ctx.fillRect(7, -4, 5, 8);
      ctx.fillRect(11, -2, 4, 4);
      ctx.fillStyle = '#251e2e';
      ctx.fillRect(14, -1, 2, 2);
      // Tiny window
      ctx.fillStyle = '#7ad4ff';
      ctx.fillRect(1, -2, 4, 4);
      ctx.restore();
    }
  }

  // Dithered warm lamp light halos drawn softly above props
  for (const p of world.props) {
    if (p.type === 'lamp' && p.x > leftEdge - 120 && p.x < rightEdge + 120) {
      drawLampGlow(ctx, p.x, p.y - 44, time);
    } else if (p.type === 'campfire' && p.x > leftEdge - 120 && p.x < rightEdge + 120) {
      drawFireGlow(ctx, p.x, p.y - 8, time);
    }
  }

  // Fireflies near Ağustos camp
  for (const ff of world.fireflies) {
    if (ff.x < leftEdge || ff.x > rightEdge) continue;
    const fx = ff.x + Math.sin(time * 1.6 + ff.ph) * 14;
    const fy = ff.y + Math.cos(time * 1.2 + ff.ph) * 10;
    const a = 0.35 + Math.sin(time * 3 + ff.ph) * 0.35;
    ctx.fillStyle = `rgba(255, 240, 140, ${a})`;
    ctx.fillRect(Math.round(fx), Math.round(fy), 4, 4);
  }

  // Fluttering pixel butterflies in spring/summer meadows
  const bCols = ['#ff88b2', '#ffe26a', '#9ad9ff', '#ffffff'];
  for (let i = 0; i < 12; i++) {
    const bxBase = 1480 + i * 195;
    if (bxBase < leftEdge - 60 || bxBase > rightEdge + 60) continue;
    const bx = bxBase + Math.sin(time * 1.3 + i * 2.1) * 32;
    const by = getPathY(bxBase) + ((i % 2 === 0) ? -90 : 88) + Math.cos(time * 1.9 + i) * 22;
    const wing = Math.sin(time * 16 + i) > 0 ? 3 : 1;
    ctx.fillStyle = bCols[i % bCols.length];
    ctx.fillRect(Math.round(bx - wing), Math.round(by), wing, 3);
    ctx.fillRect(Math.round(bx + 1), Math.round(by), wing, 3);
    ctx.fillStyle = '#2b2434';
    ctx.fillRect(Math.round(bx), Math.round(by), 1, 3);
  }

  // Magical multi-layered teleport portal beam & rune rings (vanish & arrive!)
  if (teleportBeam && teleportBeam.timer > 0) {
    const p = teleportBeam.p != null ? teleportBeam.p : Math.max(0, Math.min(1, teleportBeam.timer / 0.5));
    const isOut = teleportBeam.phase === 'vanish';
    // Intensity peaks mid-effect and tapers smoothly
    const intensity = Math.sin(p * Math.PI);
    const coreW = isOut ? (16 + (1 - p) * 34) * (0.4 + intensity * 0.6) : (14 + p * 44) * intensity;
    const outerW = coreW * 2.4;

    // Ground glowing rune ring + shockwave
    const ringR = isOut ? (58 * (1 - p * 0.65)) : (22 + p * 68);
    ctx.save();
    ctx.strokeStyle = `rgba(255, 224, 130, ${0.85 * intensity})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(teleportBeam.x, teleportBeam.y + 4, Math.max(8, ringR), Math.max(4, ringR * 0.36), 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = `rgba(195, 145, 255, ${0.72 * intensity})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(teleportBeam.x, teleportBeam.y + 4, Math.max(5, ringR * 0.62), Math.max(3, ringR * 0.22), 0, 0, Math.PI * 2);
    ctx.stroke();

    // Soft outer violet aura pillar
    const outerGrad = ctx.createLinearGradient(teleportBeam.x - outerW / 2, 0, teleportBeam.x + outerW / 2, 0);
    outerGrad.addColorStop(0, 'rgba(170, 118, 255, 0)');
    outerGrad.addColorStop(0.5, `rgba(205, 160, 255, ${0.42 * intensity})`);
    outerGrad.addColorStop(1, 'rgba(170, 118, 255, 0)');
    ctx.fillStyle = outerGrad;
    ctx.fillRect(teleportBeam.x - outerW / 2, teleportBeam.y - 680, outerW, 690);

    // Crisp bright golden-white core pillar
    const coreGrad = ctx.createLinearGradient(teleportBeam.x - coreW / 2, 0, teleportBeam.x + coreW / 2, 0);
    coreGrad.addColorStop(0, 'rgba(255, 236, 175, 0)');
    coreGrad.addColorStop(0.5, `rgba(255, 252, 240, ${0.95 * intensity})`);
    coreGrad.addColorStop(1, 'rgba(255, 236, 175, 0)');
    ctx.fillStyle = coreGrad;
    ctx.fillRect(teleportBeam.x - coreW / 2, teleportBeam.y - 680, coreW, 690);

    // Rising / descending energy ring band travelling up (vanish) or down (arrive)
    const bandY = isOut
      ? (teleportBeam.y + 2 - p * 170)
      : (teleportBeam.y - 180 + p * 182);
    ctx.strokeStyle = `rgba(255, 248, 210, ${0.9 * intensity})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(teleportBeam.x, bandY, 34 * (0.65 + intensity * 0.35), 11, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Orbiting sparkle pixel squares
    for (let i = 0; i < 8; i++) {
      const ang = time * 8 + (i / 8) * Math.PI * 2;
      const sx = teleportBeam.x + Math.cos(ang) * (24 + intensity * 12);
      const sy = teleportBeam.y - ((i * 22 + (isOut ? p * 150 : (1 - p) * 150)) % 140);
      ctx.fillStyle = i % 2 === 0 ? '#fff9d6' : '#d8b4ff';
      ctx.globalAlpha = intensity;
      ctx.fillRect(Math.round(sx), Math.round(sy), 4, 4);
    }
    ctx.restore();
  }

  ctx.restore(); // end camera transform

  // Brief warm impact flash after rocket explosion
  if (blastFlash > 0.01) {
    ctx.fillStyle = `rgba(255, 240, 175, ${Math.min(0.62, blastFlash * 0.62)})`;
    ctx.fillRect(0, 0, viewW, viewH);
  }

  // 7. Screen-space atmospheric biome tint & weather (snow, autumn leaves, November rain)
  const inWinter = camX < wx(1320) || camX > wx(5280);
  const inAutumn = camX >= wx(3900) && camX <= wx(5000);
  const inRain = camX >= wx(4920) && camX <= wx(5440);

  if (inWinter) {
    ctx.fillStyle = 'rgba(22, 26, 58, 0.14)';
    ctx.fillRect(0, 0, viewW, viewH);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    for (const s of world.snow) {
      const sx = ((s.x * viewW + Math.sin(time * 0.7 + s.drift) * 28) % viewW + viewW) % viewW;
      const sy = ((s.y * viewH + time * s.sp * viewH) % viewH);
      const sz = Math.round(s.r);
      ctx.fillRect(Math.round(sx), Math.round(sy), sz, sz);
    }
  } else if (inRain) {
    ctx.fillStyle = 'rgba(24, 30, 52, 0.22)';
    ctx.fillRect(0, 0, viewW, viewH);
    ctx.strokeStyle = 'rgba(188, 212, 240, 0.42)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const r of world.rain) {
      const rx = ((r.x * viewW - time * 140) % viewW + viewW) % viewW;
      const ry = ((r.y * viewH + time * r.sp * viewH) % viewH);
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 4, ry + r.len);
    }
    ctx.stroke();
  } else if (inAutumn) {
    ctx.fillStyle = 'rgba(92, 52, 28, 0.08)';
    ctx.fillRect(0, 0, viewW, viewH);
    for (const lf of world.leaves) {
      const lx = ((lf.x * viewW + Math.sin(time * 1.1 + lf.ph) * 45) % viewW + viewW) % viewW;
      const ly = ((lf.y * viewH + time * lf.sp * viewH) % viewH);
      ctx.fillStyle = lf.c;
      ctx.fillRect(Math.round(lx), Math.round(ly), 5, 4);
    }
  }

  ctx.restore();
}

function drawPath(ctx, left, right, world) {
  const step = 18;
  const x0 = Math.max(80, Math.floor(left / step) * step);
  const x1 = Math.min(WORLD_W - 80, Math.ceil(right / step) * step);

  // Outer path border
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let x = x0; x < x1; x += step) {
    const y0 = getPathY(x);
    const y1 = getPathY(x + step);
    ctx.strokeStyle = 'rgba(40, 32, 42, 0.25)';
    ctx.lineWidth = 66;
    ctx.beginPath();
    ctx.moveTo(x, y0);
    ctx.lineTo(x + step + 1, y1);
    ctx.stroke();
  }

  for (let x = x0; x < x1; x += step) {
    const y0 = getPathY(x);
    const y1 = getPathY(x + step);
    ctx.strokeStyle = getPathColor(x);
    ctx.lineWidth = 56;
    ctx.beginPath();
    ctx.moveTo(x, y0);
    ctx.lineTo(x + step + 1, y1);
    ctx.stroke();
  }

  // Highlight stripe along middle of path
  for (let x = x0; x < x1; x += step) {
    const y0 = getPathY(x);
    const y1 = getPathY(x + step);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.moveTo(x, y0);
    ctx.lineTo(x + step + 1, y1);
    ctx.stroke();
  }

  // Roadside cobblestones, pebbles, wildflowers, mushrooms, snow mounds & leaf piles for rich RPG detail
  const detStep = 34;
  const d0 = Math.max(80, Math.floor(left / detStep) * detStep);
  for (let x = d0; x < x1; x += detStep) {
    const py = getPathY(x);
    const side = ((x / detStep) % 2 === 0) ? -1 : 1;
    const jitter = Math.sin(x * 0.19) * 7;
    const ry = py + side * (36 + jitter);
    const hash = Math.abs(Math.sin(x * 12.9898) * 43758.5453) % 1;

    // Multi-toned cobblestones along the road surface
    if (hash > 0.25) {
      const stoneX = x + Math.round((hash - 0.5) * 14);
      const stoneY = py + Math.round((Math.cos(x * 0.31) * 16));
      ctx.fillStyle = 'rgba(30, 22, 34, 0.18)';
      ctx.fillRect(stoneX - 1, stoneY + 1, 9, 5);
      ctx.fillStyle = x < wx(1260) || x > wx(5340) ? 'rgba(225, 238, 255, 0.34)' : 'rgba(255, 248, 228, 0.26)';
      ctx.fillRect(stoneX, stoneY, 8, 4);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.fillRect(stoneX + 1, stoneY, 4, 2);
    }

    if (x < wx(1260) || x > wx(5340)) {
      // Layered snow drifts & icy pebbles
      ctx.fillStyle = 'rgba(182, 204, 235, 0.52)';
      ctx.fillRect(x - 1, ry + 2, 13, 4);
      ctx.fillStyle = 'rgba(242, 248, 255, 0.78)';
      ctx.fillRect(x, ry, 11, 4);
      ctx.fillRect(x + 2, ry - 2, 7, 2);
      if (hash > 0.65) {
        ctx.fillStyle = '#9aa8c2';
        ctx.fillRect(x + 14, py - side * 32, 5, 3);
        ctx.fillStyle = '#eef5ff';
        ctx.fillRect(x + 14, py - side * 33, 5, 2);
      }
    } else if (x > wx(3920) && x < wx(5000)) {
      // Layered autumn fallen leaf clusters & tiny acorns/mushrooms
      ctx.fillStyle = (x % 68 === 0) ? '#c95a2a' : '#e0a038';
      ctx.fillRect(x, ry, 6, 3);
      ctx.fillStyle = '#ffd175';
      ctx.fillRect(x + 1, ry, 2, 2);
      ctx.fillStyle = '#a33e2b';
      ctx.fillRect(x + 9, py - side * 34, 5, 3);
      if (hash > 0.78) {
        // Tiny red-capped pixel mushroom
        ctx.fillStyle = '#e8dcc8';
        ctx.fillRect(x + 16, ry + 2, 2, 3);
        ctx.fillStyle = '#d9483b';
        ctx.fillRect(x + 14, ry, 6, 3);
        ctx.fillStyle = '#fff5e6';
        ctx.fillRect(x + 15, ry + 1, 1, 1);
        ctx.fillRect(x + 18, ry, 1, 1);
      }
    } else {
      // Layered grass blades, clovers & multi-pixel wildflowers
      ctx.fillStyle = '#2d5c2e';
      ctx.fillRect(x - 1, ry + 2, 8, 5);
      ctx.fillStyle = '#4c8f46';
      ctx.fillRect(x, ry, 2, 6);
      ctx.fillRect(x + 3, ry + 1, 2, 5);
      ctx.fillRect(x + 6, ry + 2, 2, 4);
      ctx.fillStyle = '#7ad46a';
      ctx.fillRect(x, ry, 1, 2);
      ctx.fillRect(x + 3, ry + 1, 1, 2);
      if (hash > 0.55) {
        const fc = hash > 0.8 ? '#ff7ea6' : (hash > 0.67 ? '#ffe478' : '#b79cff');
        ctx.fillStyle = fc;
        ctx.fillRect(x + 1, ry - 3, 5, 4);
        ctx.fillStyle = '#fff9d6';
        ctx.fillRect(x + 3, ry - 2, 2, 2);
      }
      // Subtle moss stone along border
      if (hash < 0.22) {
        ctx.fillStyle = '#5c6375';
        ctx.fillRect(x + 10, py - side * 31, 7, 4);
        ctx.fillStyle = '#8b95ab';
        ctx.fillRect(x + 11, py - side * 31, 4, 2);
        ctx.fillStyle = '#4f9c54';
        ctx.fillRect(x + 10, py - side * 32, 3, 2);
      }
    }
  }
}

function drawStream(ctx, cx, w, time) {
  // Muddy grass edge & pebble bank
  ctx.fillStyle = '#3b4a3a';
  ctx.fillRect(cx - w / 2 - 7, -160, w + 14, WORLD_H + 320);
  ctx.fillStyle = '#483b36';
  ctx.fillRect(cx - w / 2 - 4, -160, w + 8, WORLD_H + 320);
  // Deep water + shallow side bands + center bright ribbon
  ctx.fillStyle = '#34618d';
  ctx.fillRect(cx - w / 2, -160, w, WORLD_H + 320);
  ctx.fillStyle = '#4c84b6';
  ctx.fillRect(cx - w / 2 + 6, -160, w - 12, WORLD_H + 320);
  ctx.fillStyle = '#62a0d2';
  ctx.fillRect(cx - w / 2 + 16, -160, w - 32, WORLD_H + 320);
  // Animated shimmer ripples & foam specks
  ctx.fillStyle = 'rgba(224, 246, 255, 0.58)';
  for (let ry = -120; ry < WORLD_H + 200; ry += 42) {
    const oy = (ry + time * 26) % (WORLD_H + 240) - 100;
    ctx.fillRect(cx - w / 4 + Math.sin(ry) * 7, oy, 12, 3);
    ctx.fillRect(cx + 5, oy + 19, 9, 3);
    ctx.fillStyle = 'rgba(255,255,255,0.32)';
    ctx.fillRect(cx - w / 2 + 2, oy + 10, 3, 8);
    ctx.fillRect(cx + w / 2 - 5, oy + 26, 3, 6);
    ctx.fillStyle = 'rgba(224, 246, 255, 0.58)';
  }
  // Tiny lily pads & shoreline reeds
  const py = getPathY(cx);
  for (let ly = 80; ly < WORLD_H - 60; ly += 130) {
    if (Math.abs(ly - py) < 70) continue;
    const lx = cx + ((ly % 260 === 0) ? -14 : 12);
    ctx.fillStyle = '#3b8d4c';
    ctx.fillRect(lx - 6, ly - 4, 12, 8);
    ctx.fillStyle = '#5bb560';
    ctx.fillRect(lx - 4, ly - 3, 7, 5);
    if (ly % 390 === 80) {
      ctx.fillStyle = '#ff9fc2';
      ctx.fillRect(lx - 1, ly - 4, 4, 4);
    }
    // Reeds on bank
    ctx.fillStyle = '#3a6e38';
    ctx.fillRect(cx - w / 2 - 5, ly - 8, 2, 12);
    ctx.fillRect(cx - w / 2 - 2, ly - 11, 2, 14);
    ctx.fillStyle = '#70492e';
    ctx.fillRect(cx - w / 2 - 3, ly - 13, 3, 5);
  }
}

function drawBridge(ctx, cx, cy, w) {
  const bw = w + 38;
  const bh = 78;
  // Water shadow beneath bridge
  ctx.fillStyle = 'rgba(18, 24, 42, 0.35)';
  ctx.fillRect(cx - bw / 2 - 2, cy + bh / 2, bw + 4, 9);
  ctx.fillStyle = '#2d201c';
  ctx.fillRect(cx - bw / 2 - 3, cy - bh / 2 - 3, bw + 6, bh + 6);
  // Textured wooden planks with nail dots
  for (let px = cx - bw / 2; px < cx + bw / 2; px += 12) {
    const even = Math.floor(px / 12) % 2 === 0;
    ctx.fillStyle = even ? '#a6764b' : '#91633e';
    ctx.fillRect(px, cy - bh / 2, 10, bh);
    ctx.fillStyle = even ? '#bc8c5d' : '#a8784e';
    ctx.fillRect(px, cy - bh / 2, 10, 4);
    // Plank gap + nails
    ctx.fillStyle = '#4f3524';
    ctx.fillRect(px + 3, cy - bh / 2 + 8, 2, 2);
    ctx.fillRect(px + 3, cy + bh / 2 - 10, 2, 2);
  }
  // Railings + corner posts
  ctx.fillStyle = '#5c3b25';
  ctx.fillRect(cx - bw / 2, cy - bh / 2 - 7, bw, 9);
  ctx.fillRect(cx - bw / 2, cy + bh / 2 - 2, bw, 9);
  ctx.fillStyle = '#8d5e3b';
  ctx.fillRect(cx - bw / 2, cy - bh / 2 - 6, bw, 3);
  ctx.fillRect(cx - bw / 2, cy + bh / 2 - 1, bw, 3);
  for (let px = cx - bw / 2; px <= cx + bw / 2 - 8; px += Math.round((bw - 8) / 3)) {
    ctx.fillStyle = '#2a1c17';
    ctx.fillRect(px - 1, cy - bh / 2 - 11, 10, 14);
    ctx.fillRect(px - 1, cy + bh / 2 - 5, 10, 14);
    ctx.fillStyle = '#a06f46';
    ctx.fillRect(px + 1, cy - bh / 2 - 9, 6, 10);
    ctx.fillRect(px + 1, cy + bh / 2 - 3, 6, 10);
  }
}

function drawChestStation(ctx, st, isDone, thumbImg, time, isTourHighlight, customLabel, isSpecial = false) {
  const { x, chestY } = st;
  const label = customLabel || st.label;
  const bob = Math.sin(time * 2.4 + st.index) * 1.5;

  // Special month: Grand unmistakable beacon, pillars, halo rings, sparkles & royal chest!
  if (isSpecial) {
    const pulse = 0.88 + Math.sin(time * 3.0 + st.index) * 0.12;
    const fastPulse = 0.5 + 0.5 * Math.sin(time * 5.2 + st.index);

    // Tall vertical skyward beacon pillar of golden-emerald light
    const beamGrad = ctx.createLinearGradient(x, chestY - 210, x, chestY + 12);
    beamGrad.addColorStop(0, 'rgba(255, 240, 160, 0)');
    beamGrad.addColorStop(0.35, 'rgba(255, 224, 110, 0.18)');
    beamGrad.addColorStop(0.75, 'rgba(130, 255, 195, 0.24)');
    beamGrad.addColorStop(1, 'rgba(255, 240, 150, 0.42)');
    ctx.fillStyle = beamGrad;
    ctx.fillRect(Math.round(x - 26 * pulse), Math.round(chestY - 210), Math.round(52 * pulse), 222);
    ctx.fillStyle = 'rgba(255, 252, 210, 0.22)';
    ctx.fillRect(Math.round(x - 8), Math.round(chestY - 190), 16, 200);

    // Wide multi-layered radiant aura
    const outerR = 112 * pulse;
    const sg = ctx.createRadialGradient(x, chestY - 10, 8, x, chestY - 10, outerR);
    sg.addColorStop(0, 'rgba(255, 250, 195, 0.92)');
    sg.addColorStop(0.32, 'rgba(255, 210, 95, 0.52)');
    sg.addColorStop(0.65, 'rgba(90, 235, 160, 0.22)');
    sg.addColorStop(1, 'rgba(255, 195, 70, 0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(x, chestY - 10, outerR, 0, Math.PI * 2);
    ctx.fill();

    // Rotating crisp golden sunbeams
    ctx.save();
    ctx.translate(x, chestY - 12);
    ctx.rotate(time * 0.42 + st.index);
    for (let r = 0; r < 8; r++) {
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = (r % 2 === 0) ? 'rgba(255, 248, 190, 0.26)' : 'rgba(130, 255, 190, 0.14)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-8, -82 * pulse);
      ctx.lineTo(8, -82 * pulse);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Pulsing enchanted ground rune rings
    ctx.save();
    ctx.strokeStyle = `rgba(255, 224, 102, ${0.55 + fastPulse * 0.35})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(x, chestY + 11, 44 + Math.sin(time * 2.5) * 4, 19 + Math.sin(time * 2.5) * 2, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = `rgba(110, 240, 165, ${0.45 + (1 - fastPulse) * 0.35})`;
    ctx.beginPath();
    ctx.ellipse(x, chestY + 11, 56 + Math.cos(time * 2.2) * 5, 24 + Math.cos(time * 2.2) * 2, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Twin ornate golden lantern pillars flanking the special station
    for (const side of [-1, 1]) {
      const px = Math.round(x + side * 42);
      const py = Math.round(chestY + 8);
      ctx.fillStyle = '#201829';
      ctx.fillRect(px - 5, py - 24, 10, 26);
      ctx.fillStyle = '#d4a33b';
      ctx.fillRect(px - 3, py - 22, 6, 22);
      ctx.fillStyle = '#fff0a0';
      ctx.fillRect(px - 2, py - 20, 4, 18);
      // Glowing crystal top
      ctx.fillStyle = '#201829';
      ctx.fillRect(px - 4, py - 32, 8, 9);
      ctx.fillStyle = side === -1 ? '#ff4d6d' : '#43e08d';
      ctx.fillRect(px - 2, py - 30, 4, 5);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(px - 1, py - 29, 2, 2);
    }
  }

  // Stone platform (ornate gold-rimmed marble for special months)
  ctx.fillStyle = isSpecial ? '#1d2d25' : '#272235';
  ctx.beginPath();
  ctx.ellipse(x, chestY + 12, isSpecial ? 39 : 34, isSpecial ? 17 : 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = isSpecial ? '#d9b14a' : '#8b8ca0';
  ctx.beginPath();
  ctx.ellipse(x, chestY + 10, isSpecial ? 35 : 30, isSpecial ? 14 : 12, 0, 0, Math.PI * 2);
  ctx.fill();
  if (isSpecial) {
    ctx.fillStyle = '#f5f0dc';
    ctx.beginPath();
    ctx.ellipse(x, chestY + 9, 29, 10, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp concentric pixel-stepped aura around chest (violet for unopened, warm gold for completed)
  const auraPulse = 1 + Math.sin(time * 2.8 + st.index) * 0.06;
  const ringRadii = [68, 52, 38, 25];
  const ringAlphas = isDone ? [0.07, 0.11, 0.16, 0.24] : [0.09, 0.14, 0.21, 0.30];
  for (let i = 0; i < ringRadii.length; i++) {
    ctx.fillStyle = isDone
      ? `rgba(255, 224, 128, ${ringAlphas[i]})`
      : `rgba(195, 138, 255, ${ringAlphas[i]})`;
    ctx.beginPath();
    ctx.arc(x, chestY - 8, ringRadii[i] * auraPulse, 0, Math.PI * 2);
    ctx.fill();
  }

  // Treasure Chest pixel sprite (Royal Emerald & Crimson Gift Chest for special months!)
  const cx = Math.round(x - 22);
  const cy = Math.round(chestY - 26 + (isDone ? 0 : bob));
  // Outline
  ctx.fillStyle = '#211926';
  ctx.fillRect(cx - 2, cy - 2, 48, 36);
  // Base wood or festive emerald lacquer
  ctx.fillStyle = isSpecial ? '#155c37' : '#9c5a2c';
  ctx.fillRect(cx, cy + 12, 44, 20);
  ctx.fillStyle = isSpecial ? '#238a52' : '#c47b3f';
  ctx.fillRect(cx + 2, cy + 14, 40, 16);
  if (isSpecial) {
    // subtle diagonal shine stripe
    ctx.fillStyle = 'rgba(170, 255, 200, 0.18)';
    ctx.fillRect(cx + 4, cy + 16, 10, 12);
    ctx.fillRect(cx + 24, cy + 16, 12, 12);
  }
  // Lid
  if (isDone) {
    ctx.fillStyle = isSpecial ? '#0f3d24' : '#562f18';
    ctx.fillRect(cx, cy + 4, 44, 10);
    ctx.fillStyle = '#ffe27a';
    ctx.fillRect(cx + 6, cy + 8, 32, 6);
    ctx.fillStyle = isSpecial ? '#1d7545' : '#9c5a2c';
    ctx.fillRect(cx - 2, cy - 8, 48, 12);
    ctx.fillStyle = isSpecial ? '#2fa363' : '#d48d48';
    ctx.fillRect(cx, cy - 6, 44, 8);
  } else {
    ctx.fillStyle = isSpecial ? '#1b7042' : '#b46c36';
    ctx.fillRect(cx, cy, 44, 14);
    ctx.fillStyle = isSpecial ? '#32a867' : '#e09b52';
    ctx.fillRect(cx + 2, cy + 2, 40, 8);
  }
  // Straps & lock (crimson satin ribbon + gold trim for special months!)
  ctx.fillStyle = isSpecial ? '#f5cf58' : '#f2c44d';
  ctx.fillRect(cx + 8, cy + (isDone ? 12 : 0), 5, isDone ? 20 : 32);
  ctx.fillRect(cx + 31, cy + (isDone ? 12 : 0), 5, isDone ? 20 : 32);
  if (isSpecial) {
    // Festive crimson vertical center ribbon + horizontal lid band
    ctx.fillStyle = '#d62839';
    ctx.fillRect(cx + 18, cy + (isDone ? 12 : 0), 8, isDone ? 20 : 32);
    ctx.fillStyle = '#ff5c7a';
    ctx.fillRect(cx + 20, cy + (isDone ? 12 : 0), 3, isDone ? 20 : 32);
    ctx.fillStyle = '#d62839';
    ctx.fillRect(cx, cy + 12, 44, 4);
    // Gold lock with glowing ruby gem
    ctx.fillStyle = '#211926';
    ctx.fillRect(cx + 17, cy + 10, 10, 11);
    ctx.fillStyle = '#ffe074';
    ctx.fillRect(cx + 18, cy + 11, 8, 9);
    ctx.fillStyle = '#e62e4d';
    ctx.fillRect(cx + 20, cy + 13, 4, 4);
    ctx.fillStyle = '#ffd1dc';
    ctx.fillRect(cx + 20, cy + 13, 2, 2);
  } else {
    ctx.fillStyle = '#fff0a0';
    ctx.fillRect(cx + 18, cy + 11, 8, 9);
    ctx.fillStyle = '#211926';
    ctx.fillRect(cx + 20, cy + 14, 4, 3);
  }

  // Floating Golden Crown / Star above special month chest
  if (isSpecial) {
    const crownY = Math.round(cy - 22 + Math.sin(time * 3.5 + st.index) * 3);
    ctx.fillStyle = '#211926';
    ctx.fillRect(x - 10, crownY - 6, 20, 12);
    ctx.fillStyle = '#ffd447';
    ctx.fillRect(x - 8, crownY - 2, 16, 6);
    ctx.fillRect(x - 8, crownY - 6, 4, 4);
    ctx.fillRect(x - 2, crownY - 8, 4, 6);
    ctx.fillRect(x + 4, crownY - 6, 4, 4);
    ctx.fillStyle = '#ff4d6d';
    ctx.fillRect(x - 1, crownY - 1, 2, 3);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x - 1, crownY - 7, 2, 2);

    // Rising sparkling light motes & orbiting 4-point pixel stars
    for (let i = 0; i < 8; i++) {
      const a = time * 2.0 + i * (Math.PI / 4) + st.index;
      const sx = Math.round(x + Math.cos(a) * (36 + (i % 2) * 10));
      const sy = Math.round(chestY - 18 + Math.sin(a * 1.4) * 24 - ((time * 18 + i * 11) % 36));
      ctx.fillStyle = i % 3 === 0 ? '#fff6a6' : (i % 3 === 1 ? '#7affc2' : '#ff99b8');
      ctx.fillRect(sx - 1, sy, 3, 1);
      ctx.fillRect(sx, sy - 1, 1, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(sx, sy, 1, 1);
    }
  } else if (!isDone) {
    // Sparkle pixels around unopened normal chest
    ctx.fillStyle = '#fff7c4';
    for (let i = 0; i < 4; i++) {
      const a = time * 2.2 + i * 1.57 + st.index;
      const sx = x + Math.cos(a) * 28;
      const sy = chestY - 12 + Math.sin(a * 1.3) * 16;
      ctx.fillRect(Math.round(sx), Math.round(sy), 4, 4);
    }
  }

  // Mini framed preview photo beside completed chest (or big floating polaroid during tour!)
  const drawThumbCover = (img, dx, dy, dw, dh) => {
    const isReady = img instanceof HTMLCanvasElement || (img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0);
    if (!isReady) return;
    const iw = img.naturalWidth || img.width || 1;
    const ih = img.naturalHeight || img.height || 1;
    const ir = iw / ih;
    const tr = dw / dh;
    let sx = 0, sy = 0, sw = iw, sh = ih;
    if (ir > tr) {
      sw = ih * tr;
      sx = (iw - sw) / 2;
    } else {
      sh = iw / tr;
      sy = (ih - sh) / 2;
    }
    ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
  };

  if (isTourHighlight && thumbImg) {
    const pw = 66, ph = 74;
    const px = x - pw / 2;
    const py = chestY - 96;
    ctx.fillStyle = '#fdf9ef';
    ctx.strokeStyle = '#211926';
    ctx.lineWidth = 3;
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeRect(px, py, pw, ph);
    drawThumbCover(thumbImg, px + 5, py + 5, pw - 10, pw - 10);
  } else if (isDone && thumbImg) {
    const px = x + 36;
    const py = chestY - 30;
    ctx.fillStyle = '#fdf9ef';
    ctx.strokeStyle = '#211926';
    ctx.lineWidth = 2;
    ctx.fillRect(px, py, 32, 34);
    ctx.strokeRect(px, py, 32, 34);
    drawThumbCover(thumbImg, px + 3, py + 3, 26, 22);
  }

  // Month label badge below pedestal
  ctx.save();
  if (isSpecial) {
    ctx.font = '400 12px "Tiny5", "Press Start 2P", "Pixelify Sans", monospace';
    const tw = Math.max(66, Math.ceil(ctx.measureText(label).width) + 20);
    const bx = Math.round(x - tw / 2);
    const by = Math.round(chestY + 21);
    // Gold & emerald ornate nameplate
    ctx.fillStyle = '#1b1526';
    ctx.fillRect(bx - 2, by - 2, tw + 4, 21);
    ctx.fillStyle = '#d9a432';
    ctx.fillRect(bx, by, tw, 17);
    ctx.fillStyle = '#144d2e';
    ctx.fillRect(bx + 2, by + 2, tw - 4, 13);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff1a8';
    ctx.fillText(label, x, by + 9);

    // Tiny "★ ÖZEL AY ★" ribbon tag underneath
    ctx.font = '400 8px "Tiny5", "Press Start 2P", "Pixelify Sans", monospace';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#1b1526';
    ctx.strokeText('★ ÖZEL AY ★', x, by + 25);
    ctx.fillStyle = '#ffd85b';
    ctx.fillText('★ ÖZEL AY ★', x, by + 25);
  } else {
    ctx.font = '400 12px "Tiny5", "Press Start 2P", "Pixelify Sans", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#1b1526';
    ctx.strokeText(label, x, chestY + 24);
    ctx.fillStyle = isDone ? '#8ef0c0' : '#ffffff';
    ctx.fillText(label, x, chestY + 24);
  }
  ctx.restore();
}

function drawFinalGiftStation(ctx, x, y, unlocked, time) {
  const pulse = unlocked ? Math.sin(time * 4) * 8 : 0;
  const g = ctx.createRadialGradient(x, y - 16, 12, x, y - 16, 90 + pulse);
  if (unlocked) {
    g.addColorStop(0, 'rgba(255, 240, 175, 0.85)');
    g.addColorStop(0.5, 'rgba(130, 225, 210, 0.35)');
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
  } else {
    g.addColorStop(0, 'rgba(170, 165, 200, 0.25)');
    g.addColorStop(1, 'rgba(170, 165, 200, 0)');
  }
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y - 16, 90 + pulse, 0, Math.PI * 2);
  ctx.fill();

  drawGiftBox(ctx, x, y - 18, 2.3, 0);

  ctx.save();
  ctx.font = '400 14px "Tiny5", "Press Start 2P", "Pixelify Sans", monospace';
  ctx.textAlign = 'center';
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#1b1526';
  ctx.strokeText('FİNAL', x, y + 24);
  ctx.fillStyle = unlocked ? '#ffe27a' : '#dcd8e8';
  ctx.fillText('FİNAL', x, y + 24);
  ctx.restore();
}

function drawSpeechBubble(ctx, x, y, text, speakerName = '', accentColor = '#251e2e') {
  ctx.save();
  const lines = String(text).split('\n');
  ctx.font = '600 13px "Mali", "Fredoka", sans-serif';
  let maxW = 0;
  for (const ln of lines) {
    maxW = Math.max(maxW, ctx.measureText(ln).width);
  }
  const hasLabel = Boolean(speakerName);
  if (hasLabel) {
    ctx.font = '400 11px "Tiny5", "Press Start 2P", "Pixelify Sans", monospace';
    maxW = Math.max(maxW, ctx.measureText(speakerName).width + 10);
  }
  const bw = Math.round(Math.max(96, maxW + 24));
  const labelH = hasLabel ? 15 : 0;
  const bh = Math.round(lines.length * 18 + 14 + labelH);
  const bx = Math.round(x - bw / 2);
  const by = Math.round(y - bh);

  // Subtle soft shadow
  ctx.fillStyle = 'rgba(20, 14, 30, 0.25)';
  ctx.fillRect(bx + 3, by + 4, bw, bh);

  // Bubble body
  ctx.fillStyle = '#fcf8ee';
  ctx.strokeStyle = '#251e2e';
  ctx.lineWidth = 3;
  ctx.fillRect(bx, by, bw, bh);
  ctx.strokeRect(bx, by, bw, bh);

  // Speaker name without header strip
  if (hasLabel) {
    ctx.font = '400 10px "Tiny5", "Press Start 2P", "Pixelify Sans", monospace';
    ctx.fillStyle = accentColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(speakerName, x, by + 11);
  }

  // Tail pointing straight down to the speaker
  ctx.fillStyle = '#fcf8ee';
  ctx.fillRect(Math.round(x - 5), by + bh - 2, 10, 6);
  ctx.fillStyle = '#251e2e';
  ctx.fillRect(Math.round(x - 6), by + bh, 3, 6);
  ctx.fillRect(Math.round(x + 3), by + bh, 3, 6);
  ctx.fillRect(Math.round(x - 3), by + bh + 6, 6, 3);

  ctx.font = '600 13px "Mali", "Fredoka", sans-serif';
  ctx.fillStyle = '#231d2c';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((ln, idx) => {
    ctx.fillText(ln, x, by + labelH + 15 + idx * 18);
  });
  ctx.restore();
}

function drawLampGlow(ctx, x, y, time) {
  const pulse = 1 + Math.sin(time * 2.5 + x) * 0.045;
  const radii = [96, 70, 48, 28, 14];
  const alphas = [0.06, 0.09, 0.13, 0.18, 0.3];
  for (let i = 0; i < radii.length; i++) {
    ctx.fillStyle = `rgba(255, 246, 200, ${alphas[i]})`;
    ctx.beginPath();
    ctx.arc(x, y, radii[i] * pulse, 0, Math.PI * 2);
    ctx.fill();
  }
  // Pixel-art crisp outer halo dots for nostalgic dithered lamp look
  ctx.fillStyle = 'rgba(255, 248, 215, 0.28)';
  for (let a = 0; a < 12; a++) {
    const ang = (a / 12) * Math.PI * 2 + time * 0.12;
    const dx = Math.round(x + Math.cos(ang) * 56 * pulse);
    const dy = Math.round(y + Math.sin(ang) * 56 * pulse);
    ctx.fillRect(dx, dy, 3, 3);
  }
}

function drawFireGlow(ctx, x, y, time) {
  const r = 68 + Math.sin(time * 9) * 8;
  const g = ctx.createRadialGradient(x, y, 4, x, y, r);
  g.addColorStop(0, 'rgba(255, 190, 90, 0.45)');
  g.addColorStop(1, 'rgba(255, 120, 40, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function drawProp(ctx, p, time) {
  const { type, x, y, scale = 1 } = p;
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.scale(scale, scale);

  switch (type) {
    case 'pineSnow':
    case 'pineGreen': {
      const snow = type === 'pineSnow';
      // Soft elliptical ground shadow with dark core
      ctx.fillStyle = 'rgba(18,14,32,0.22)';
      ctx.beginPath(); ctx.ellipse(0, 5, 29, 9, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(18,14,32,0.20)';
      ctx.beginPath(); ctx.ellipse(0, 4, 18, 6, 0, 0, Math.PI * 2); ctx.fill();
      // Detailed bark trunk with flared roots & grain fissures
      ctx.fillStyle = '#1e1622';
      ctx.fillRect(-7, -14, 14, 18);
      ctx.fillRect(-10, -1, 20, 6);
      ctx.fillStyle = '#4e3120';
      ctx.fillRect(-5, -12, 10, 15);
      ctx.fillStyle = '#734a31';
      ctx.fillRect(-4, -12, 6, 14);
      ctx.fillStyle = '#996a48';
      ctx.fillRect(-3, -12, 2, 13);
      ctx.fillStyle = '#2e1b10';
      ctx.fillRect(1, -9, 2, 4);
      ctx.fillRect(-2, -4, 1, 3);
      ctx.fillRect(-8, 1, 3, 2);
      ctx.fillRect(6, 1, 3, 2);

      // 6 handcrafted overlapping pixel-stepped evergreen bough tiers (zero flat triangles!)
      const deep = snow ? '#163033' : '#163d24';
      const dark = snow ? '#1f4246' : '#1f5432';
      const mid  = snow ? '#2e5d61' : '#317a47';
      const lit  = snow ? '#478085' : '#4fa35f';
      const tip  = snow ? '#72a8a8' : '#7dd17a';
      const boughs = [
        { y: -12, w: 30, h: 12 },
        { y: -22, w: 26, h: 12 },
        { y: -33, w: 22, h: 12 },
        { y: -43, w: 17, h: 11 },
        { y: -53, w: 12, h: 11 },
        { y: -62, w: 7,  h: 10 },
      ];
      const sway = Math.round(Math.sin(time * 1.1 + p.x * 0.04) * 0.8);
      for (let bi = 0; bi < boughs.length; bi++) {
        const b = boughs[bi];
        const sw = bi >= 2 ? sway : 0;
        const bx = sw;
        const w = b.w;
        const y = b.y;
        // Dark pixel-stepped silhouette
        ctx.fillStyle = '#191423';
        ctx.fillRect(bx - w - 2, y + 6, w * 2 + 4, 7);
        ctx.fillRect(bx - Math.round(w * 0.82) - 2, y + 2, Math.round(w * 1.64) + 4, 6);
        ctx.fillRect(bx - Math.round(w * 0.56) - 2, y - 2, Math.round(w * 1.12) + 4, 6);
        ctx.fillRect(bx - Math.round(w * 0.28) - 1, y - 6, Math.round(w * 0.56) + 2, 5);
        // Deep underside shadow & jagged hanging needle tufts
        ctx.fillStyle = deep;
        ctx.fillRect(bx - w, y + 8, w * 2, 4);
        for (let nx = -w + 2; nx < w - 1; nx += 5) {
          ctx.fillRect(bx + nx, y + 11, 3, 2);
        }
        // Main dark needle body
        ctx.fillStyle = dark;
        ctx.fillRect(bx - w, y + 6, w * 2, 4);
        ctx.fillRect(bx - Math.round(w * 0.82), y + 2, Math.round(w * 1.64), 5);
        ctx.fillRect(bx - Math.round(w * 0.56), y - 2, Math.round(w * 1.12), 5);
        ctx.fillRect(bx - Math.round(w * 0.28), y - 5, Math.round(w * 0.56), 4);
        // Mid-tone needle clusters (stepped & asymmetric)
        ctx.fillStyle = mid;
        ctx.fillRect(bx - Math.round(w * 0.88), y + 5, Math.round(w * 1.35), 4);
        ctx.fillRect(bx - Math.round(w * 0.68), y + 1, Math.round(w * 1.15), 4);
        ctx.fillRect(bx - Math.round(w * 0.42), y - 2, Math.round(w * 0.78), 3);
        // Sunlit needle tips on left/top ridges
        ctx.fillStyle = lit;
        for (let tx = -Math.round(w * 0.78); tx < Math.round(w * 0.55); tx += 6) {
          ctx.fillRect(bx + tx, y + 3, 3, 2);
        }
        ctx.fillRect(bx - Math.round(w * 0.5), y, Math.round(w * 0.65), 2);
        ctx.fillStyle = tip;
        ctx.fillRect(bx - Math.round(w * 0.35), y - 1, 3, 2);
        ctx.fillRect(bx - Math.round(w * 0.68), y + 4, 2, 2);

        // Layered natural snow cushions for winter pines
        if (snow) {
          ctx.fillStyle = '#a8bddb';
          ctx.fillRect(bx - w + 1, y + 6, Math.round(w * 0.42), 2);
          ctx.fillRect(bx + Math.round(w * 0.18), y + 6, Math.round(w * 0.5), 2);
          ctx.fillStyle = '#dbe7f8';
          ctx.fillRect(bx - Math.round(w * 0.82), y + 2, Math.round(w * 0.55), 3);
          ctx.fillRect(bx + Math.round(w * 0.1), y + 3, Math.round(w * 0.52), 3);
          ctx.fillRect(bx - Math.round(w * 0.45), y - 2, Math.round(w * 0.75), 3);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(bx - Math.round(w * 0.72), y + 1, Math.round(w * 0.36), 2);
          ctx.fillRect(bx - Math.round(w * 0.32), y - 3, Math.round(w * 0.42), 2);
          ctx.fillRect(bx + Math.round(w * 0.22), y + 2, 4, 2);
          // Tiny hanging frost crystal dot
          if (bi < 3) {
            ctx.fillStyle = '#eef6ff';
            ctx.fillRect(bx - w + 4, y + 9, 2, 2);
            ctx.fillRect(bx + w - 6, y + 8, 2, 2);
          }
        }
      }
      // Crisp pointed spruce treetop spire
      ctx.fillStyle = '#191423';
      ctx.fillRect(sway - 3, -72, 6, 10);
      ctx.fillStyle = snow ? '#eef5ff' : mid;
      ctx.fillRect(sway - 2, -70, 4, 8);
      ctx.fillStyle = snow ? '#ffffff' : tip;
      ctx.fillRect(sway - 1, -71, 2, 4);
      break;
    }
    case 'bareTree': {
      ctx.fillStyle = 'rgba(18,14,32,0.24)';
      ctx.beginPath(); ctx.ellipse(0, 4, 17, 6, 0, 0, Math.PI * 2); ctx.fill();
      // Birch-style knotted trunk with flared roots
      ctx.fillStyle = '#221c2a';
      ctx.fillRect(-6, -50, 12, 54);
      ctx.fillRect(-10, -2, 20, 6);
      ctx.fillStyle = '#7b707d';
      ctx.fillRect(-4, -48, 8, 50);
      ctx.fillStyle = '#c4bcc7';
      ctx.fillRect(-3, -48, 5, 48);
      ctx.fillStyle = '#ebe5ed';
      ctx.fillRect(-3, -47, 2, 46);
      // Birch bark horizontal dark notches
      ctx.fillStyle = '#332938';
      ctx.fillRect(-2, -42, 4, 2);
      ctx.fillRect(0, -32, 3, 2);
      ctx.fillRect(-3, -21, 5, 2);
      ctx.fillRect(-1, -11, 4, 2);
      // Natural forked branching limbs & delicate pixel twigs
      const branches = [
        [-22, -40, 18, 4], [-26, -45, 9, 3], [-16, -47, 3, 6],
        [4, -32, 18, 4], [18, -38, 9, 3], [11, -39, 3, 6],
        [-16, -24, 12, 3], [-21, -28, 7, 2],
        [3, -44, 14, 3], [14, -49, 8, 2]
      ];
      for (const [bx, by, bw, bh] of branches) {
        ctx.fillStyle = '#221c2a';
        ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
        ctx.fillStyle = '#8b7f8d';
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = '#edf3fc';
        ctx.fillRect(bx, by - 1, Math.max(2, bw - 2), 2);
      }
      break;
    }
    case 'leafTree':
    case 'autumnTree': {
      const isAut = type === 'autumnTree';
      const deep = isAut ? ['#5e2412', '#693c10', '#541814'][p.variant || 0] : '#173d21';
      const dark = isAut ? ['#8f3f21', '#9c601e', '#7f2a22'][p.variant || 0] : '#265c32';
      const c1 = isAut ? ['#c46233', '#d48d33', '#b34638'][p.variant || 0] : '#3f8a4c';
      const c2 = isAut ? ['#e88a48', '#f0b84f', '#d9694c'][p.variant || 0] : '#63b85e';
      const hi = isAut ? ['#ffc27a', '#ffe88a', '#f5a184'][p.variant || 0] : '#9be882';
      const sway = Math.round(Math.sin(time * 1.4 + p.x * 0.03) * 1.1);
      // Layered ground shadow
      ctx.fillStyle = 'rgba(18,14,32,0.20)';
      ctx.beginPath(); ctx.ellipse(0, 5, 29, 10, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(18,14,32,0.18)';
      ctx.beginPath(); ctx.ellipse(0, 4, 18, 6, 0, 0, Math.PI * 2); ctx.fill();
      // Bark-textured trunk + flared gnarled roots + branch forks
      ctx.fillStyle = '#1f1622';
      ctx.fillRect(-8, -24, 16, 28);
      ctx.fillRect(-13, -3, 26, 7);
      ctx.fillStyle = '#4f301e';
      ctx.fillRect(-6, -22, 12, 24);
      ctx.fillStyle = '#73492e';
      ctx.fillRect(-4, -22, 7, 23);
      ctx.fillStyle = '#996a48';
      ctx.fillRect(-3, -21, 3, 21);
      // Bark knot, ridges & root shading
      ctx.fillStyle = '#331e11';
      ctx.fillRect(1, -15, 2, 5);
      ctx.fillRect(-3, -7, 2, 4);
      ctx.fillRect(-10, 0, 4, 2);
      ctx.fillRect(7, 0, 4, 2);

      // Organic multi-cluster pixel-art canopy (rounded overlapping puffs — zero boxy edges!)
      const puffs = [
        [-16, -34, 12], [16, -34, 12],
        [-19, -44, 13], [19, -44, 12],
        [-9, -52, 14],  [10, -51, 13],
        [0, -58, 12],   [0, -40, 15],
        [-6, -30, 10],  [7, -30, 10]
      ];
      ctx.save();
      ctx.translate(sway, 0);
      // Outer crisp dark outline
      ctx.fillStyle = '#1c1624';
      for (const [px, py, r] of puffs) {
        ctx.beginPath(); ctx.arc(px, py, r + 2, 0, Math.PI * 2); ctx.fill();
      }
      // Deep underside shadow layer
      ctx.fillStyle = deep;
      for (const [px, py, r] of puffs) {
        ctx.beginPath(); ctx.arc(px, py + 1, r, 0, Math.PI * 2); ctx.fill();
      }
      // Dark mid foliage shifted slightly upward
      ctx.fillStyle = dark;
      for (const [px, py, r] of puffs) {
        ctx.beginPath(); ctx.arc(px, py - 1, Math.max(4, r - 1), 0, Math.PI * 2); ctx.fill();
      }
      // Main lush foliage body
      ctx.fillStyle = c1;
      for (const [px, py, r] of puffs) {
        if (py > -31) continue;
        ctx.beginPath(); ctx.arc(px - 1, py - 2, Math.max(4, r - 2), 0, Math.PI * 2); ctx.fill();
      }
      // Bright sunward leaf clusters
      ctx.fillStyle = c2;
      const litPuffs = [[-16, -46, 8], [-9, -54, 9], [0, -60, 8], [9, -52, 7], [-5, -41, 8], [13, -44, 6]];
      for (const [px, py, r] of litPuffs) {
        ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
      }
      // Hand-placed micro-leaf stipple highlights & internal shadow pockets
      ctx.fillStyle = hi;
      const dots = [[-14, -50, 4, 3], [-8, -58, 5, 3], [0, -63, 4, 3], [8, -55, 4, 3], [-19, -46, 3, 3], [14, -47, 3, 2], [-3, -44, 4, 2]];
      for (const [dx, dy, dw, dh] of dots) ctx.fillRect(dx, dy, dw, dh);
      ctx.fillStyle = deep;
      const holes = [[-11, -35, 3, 3], [4, -36, 4, 3], [-2, -48, 3, 2], [11, -39, 3, 2]];
      for (const [dx, dy, dw, dh] of holes) ctx.fillRect(dx, dy, dw, dh);
      if (isAut) {
        ctx.fillStyle = c2;
        ctx.fillRect(-15, 3, 4, 2);
        ctx.fillRect(11, 5, 4, 2);
        ctx.fillStyle = hi;
        ctx.fillRect(-4, 6, 3, 2);
      }
      ctx.restore();
      break;
    }
    case 'bush':
    case 'bushSnow':
    case 'bushAutumn': {
      ctx.fillStyle = 'rgba(18,14,32,0.22)';
      ctx.beginPath(); ctx.ellipse(0, 4, 18, 6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#231c2e';
      ctx.fillRect(-18, -12, 36, 16);
      ctx.fillRect(-12, -17, 24, 8);
      ctx.fillStyle = type === 'bushSnow' ? '#3a595c' : (type === 'bushAutumn' ? '#7d4423' : '#265430');
      ctx.fillRect(-16, -10, 32, 12);
      ctx.fillRect(-10, -15, 20, 8);
      ctx.fillStyle = type === 'bushSnow' ? '#cfe0f5' : (type === 'bushAutumn' ? '#c97c38' : '#4a9950');
      ctx.fillRect(-14, -10, 26, 7);
      ctx.fillRect(-8, -14, 16, 5);
      ctx.fillStyle = type === 'bushSnow' ? '#f5f9ff' : (type === 'bushAutumn' ? '#f2ba5c' : '#7ad46c');
      ctx.fillRect(-11, -11, 10, 3);
      ctx.fillRect(-3, -13, 8, 3);
      ctx.fillRect(6, -9, 6, 3);
      if (type === 'bush' && p.variant === 1) {
        ctx.fillStyle = '#ff4d79';
        ctx.fillRect(-8, -7, 3, 3); ctx.fillRect(4, -10, 3, 3); ctx.fillRect(1, -4, 3, 3);
        ctx.fillStyle = '#ffd1dc';
        ctx.fillRect(-8, -7, 1, 1); ctx.fillRect(4, -10, 1, 1); ctx.fillRect(1, -4, 1, 1);
      }
      break;
    }
    case 'rock':
    case 'rockSnow': {
      ctx.fillStyle = 'rgba(18,14,32,0.24)';
      ctx.beginPath(); ctx.ellipse(0, 3, 15, 6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#231d2c';
      ctx.fillRect(-13, -10, 26, 13);
      ctx.fillRect(-9, -14, 18, 6);
      // Faceted stone shading
      ctx.fillStyle = '#535769';
      ctx.fillRect(-11, -8, 22, 9);
      ctx.fillStyle = '#757a91';
      ctx.fillRect(-10, -8, 16, 6);
      ctx.fillStyle = '#9aa2ba';
      ctx.fillRect(-8, -12, 13, 5);
      ctx.fillStyle = '#c4cce0';
      ctx.fillRect(-6, -11, 7, 2);
      // Crisp stone crack
      ctx.fillStyle = '#383a4a';
      ctx.fillRect(1, -7, 2, 4);
      ctx.fillRect(3, -5, 2, 2);
      if (type === 'rockSnow') {
        ctx.fillStyle = '#eef4ff';
        ctx.fillRect(-8, -13, 13, 4);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-6, -13, 8, 2);
      } else {
        ctx.fillStyle = '#4f9c54';
        ctx.fillRect(-10, -6, 6, 3);
        ctx.fillStyle = '#7bd16d';
        ctx.fillRect(-9, -6, 3, 1);
      }
      break;
    }
    case 'fence': {
      ctx.fillStyle = 'rgba(18,14,32,0.18)';
      ctx.fillRect(-28, 3, 56, 4);
      ctx.fillStyle = '#231a24';
      ctx.fillRect(-26, -15, 8, 19);
      ctx.fillRect(18, -15, 8, 19);
      ctx.fillRect(-28, -11, 56, 5);
      ctx.fillRect(-28, -3, 56, 5);
      ctx.fillStyle = '#784c30';
      ctx.fillRect(-24, -13, 4, 15);
      ctx.fillRect(20, -13, 4, 15);
      ctx.fillRect(-26, -10, 52, 3);
      ctx.fillRect(-26, -2, 52, 3);
      // Post caps & sunlit wood grain highlights
      ctx.fillStyle = '#b5845e';
      ctx.fillRect(-24, -13, 4, 2);
      ctx.fillRect(20, -13, 4, 2);
      ctx.fillRect(-26, -10, 52, 1);
      ctx.fillRect(-26, -2, 52, 1);
      // Tiny iron nail dots
      ctx.fillStyle = '#383040';
      ctx.fillRect(-23, -9, 1, 1);
      ctx.fillRect(21, -9, 1, 1);
      ctx.fillRect(-23, -1, 1, 1);
      ctx.fillRect(21, -1, 1, 1);
      break;
    }
    case 'woodpile': {
      ctx.fillStyle = '#231a24';
      ctx.fillRect(-16, -8, 32, 14);
      for (let rx = -14; rx <= 8; rx += 8) {
        ctx.fillStyle = '#73482e'; ctx.fillRect(rx, -6, 7, 10);
        ctx.fillStyle = '#c89b6e'; ctx.fillRect(rx + 1, -5, 5, 5);
        ctx.fillStyle = '#623a22'; ctx.fillRect(rx + 3, -3, 2, 2);
      }
      ctx.fillStyle = '#c89b6e'; ctx.fillRect(-9, -11, 6, 5); ctx.fillRect(1, -11, 6, 5);
      break;
    }
    case 'mailbox': {
      ctx.fillStyle = '#231a24';
      ctx.fillRect(-3, -18, 6, 20);
      ctx.fillRect(-9, -28, 18, 12);
      ctx.fillStyle = '#6f4830'; ctx.fillRect(-1, -16, 2, 16);
      ctx.fillStyle = '#4e79b8'; ctx.fillRect(-7, -26, 14, 8);
      ctx.fillStyle = '#e05342'; ctx.fillRect(6, -28, 3, 6);
      ctx.fillStyle = '#fff5d8'; ctx.fillRect(-5, -24, 6, 2);
      break;
    }
    case 'log': {
      ctx.fillStyle = '#231a24'; ctx.fillRect(-22, -6, 44, 12);
      ctx.fillStyle = '#7a4f34'; ctx.fillRect(-20, -4, 40, 8);
      ctx.fillStyle = '#9c6c4a'; ctx.fillRect(-18, -3, 32, 3);
      ctx.fillStyle = '#d1a676'; ctx.fillRect(14, -4, 6, 8);
      break;
    }
    case 'flower': {
      ctx.fillStyle = '#48994f'; ctx.fillRect(-3, -6, 6, 8);
      ctx.fillStyle = ['#ff85a2', '#ffe066', '#9cd4ff'][p.variant || 0];
      ctx.fillRect(-5, -11, 10, 6);
      ctx.fillStyle = '#fff5be'; ctx.fillRect(-2, -9, 4, 3);
      break;
    }
    case 'mushroom': {
      ctx.fillStyle = '#f2e8d5'; ctx.fillRect(-3, -8, 6, 8);
      ctx.fillStyle = '#d14c3c'; ctx.fillRect(-8, -14, 16, 7);
      ctx.fillStyle = '#fff'; ctx.fillRect(-5, -12, 3, 3); ctx.fillRect(3, -11, 2, 2);
      break;
    }
    case 'lamp': {
      ctx.fillStyle = 'rgba(18,14,32,0.28)';
      ctx.beginPath(); ctx.ellipse(0, 3, 10, 4, 0, 0, Math.PI * 2); ctx.fill();
      // Decorative base + wrought-iron post + cap finial
      ctx.fillStyle = '#231d2c';
      ctx.fillRect(-8, -6, 16, 8);
      ctx.fillRect(-5, -50, 10, 46);
      ctx.fillStyle = '#5d556e';
      ctx.fillRect(-6, -4, 12, 4);
      ctx.fillRect(-3, -48, 6, 44);
      ctx.fillStyle = '#7e7691';
      ctx.fillRect(-2, -48, 2, 44);
      // Crossbar
      ctx.fillStyle = '#231d2c';
      ctx.fillRect(-10, -44, 20, 3);
      // Lantern head
      ctx.fillRect(-10, -60, 20, 15);
      ctx.fillStyle = '#3c344a';
      ctx.fillRect(-12, -62, 24, 4);
      ctx.fillRect(-3, -66, 6, 4);
      ctx.fillStyle = '#ffe88a'; ctx.fillRect(-7, -57, 14, 10);
      ctx.fillStyle = '#fff9d6'; ctx.fillRect(-5, -56, 10, 6);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(-2, -55, 4, 3);
      break;
    }
    case 'sign2026': {
      ctx.fillStyle = 'rgba(18,14,32,0.24)';
      ctx.beginPath(); ctx.ellipse(0, 4, 14, 5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#211926'; ctx.fillRect(-5, -24, 10, 28);
      ctx.fillStyle = '#6e452d'; ctx.fillRect(-3, -22, 6, 24);
      ctx.fillStyle = '#8f6041'; ctx.fillRect(-2, -22, 2, 23);
      // Multi-plank wooden signboard with crisp outline & snow/wood bevel
      ctx.fillStyle = '#211926'; ctx.fillRect(-30, -48, 60, 28);
      ctx.fillStyle = '#734a31'; ctx.fillRect(-27, -45, 54, 22);
      ctx.fillStyle = '#8b5c3d'; ctx.fillRect(-27, -45, 54, 10);
      ctx.fillStyle = '#5c3823'; ctx.fillRect(-27, -34, 54, 2);
      // Nail heads in corners
      ctx.fillStyle = '#2e2433';
      ctx.fillRect(-25, -43, 2, 2); ctx.fillRect(23, -43, 2, 2);
      ctx.fillRect(-25, -27, 2, 2); ctx.fillRect(23, -27, 2, 2);
      ctx.fillStyle = '#f7eed9';
      ctx.font = '400 12px "Press Start 2P", "Tiny5", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('2026', 0, -29);
      break;
    }
    case 'snowman': {
      ctx.fillStyle = 'rgba(20,16,32,0.26)';
      ctx.beginPath(); ctx.ellipse(0, 4, 18, 7, 0, 0, Math.PI * 2); ctx.fill();
      // Stick arms
      ctx.fillStyle = '#4f3322';
      ctx.fillRect(-22, -16, 10, 2);
      ctx.fillRect(-24, -19, 3, 4);
      ctx.fillRect(12, -16, 10, 2);
      ctx.fillRect(21, -20, 3, 5);
      // Bottom snowball with shaded underside
      ctx.fillStyle = '#282236'; ctx.beginPath(); ctx.arc(0, -8, 15, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#cfd9ea'; ctx.beginPath(); ctx.arc(0, -8, 12, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#eef4fc'; ctx.beginPath(); ctx.arc(-1, -10, 10, 0, Math.PI * 2); ctx.fill();
      // Coal buttons
      ctx.fillStyle = '#221b2b';
      ctx.fillRect(-1, -13, 3, 3);
      ctx.fillRect(-1, -7, 3, 3);
      ctx.fillRect(-1, -1, 3, 3);
      // Head snowball
      ctx.fillStyle = '#282236'; ctx.beginPath(); ctx.arc(0, -28, 11, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#dce5f5'; ctx.beginPath(); ctx.arc(0, -28, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(-2, -30, 6, 0, Math.PI * 2); ctx.fill();
      // Scarf with hanging tail
      ctx.fillStyle = '#282236'; ctx.fillRect(-10, -21, 20, 7);
      ctx.fillStyle = '#d95342'; ctx.fillRect(-9, -20, 18, 5);
      ctx.fillStyle = '#f2806e'; ctx.fillRect(-9, -20, 18, 2);
      ctx.fillStyle = '#b53a2b'; ctx.fillRect(4, -16, 5, 7);
      // Beanie hat with cuff & pom-pom
      ctx.fillStyle = '#282236'; ctx.fillRect(-10, -42, 20, 10);
      ctx.fillStyle = '#397d70'; ctx.fillRect(-9, -40, 18, 6);
      ctx.fillStyle = '#5ab5a3'; ctx.fillRect(-9, -36, 18, 3);
      ctx.fillStyle = '#282236'; ctx.fillRect(-4, -46, 8, 5);
      ctx.fillStyle = '#eef4fc'; ctx.fillRect(-3, -45, 6, 3);
      // Eyes, rosy cheeks & carrot nose
      ctx.fillStyle = '#221b2b'; ctx.fillRect(-4, -31, 2, 2); ctx.fillRect(2, -31, 2, 2);
      ctx.fillStyle = '#f7a8b8'; ctx.fillRect(-6, -27, 2, 2); ctx.fillRect(4, -27, 2, 2);
      ctx.fillStyle = '#f28b3b'; ctx.fillRect(0, -28, 8, 3);
      ctx.fillStyle = '#ffbe70'; ctx.fillRect(1, -28, 4, 1);
      break;
    }
    case 'cabin': {
      // Cozy wooden cabin with stone foundation, shingled roof, icicles, chimney smoke, lantern & glowing windows
      ctx.fillStyle = 'rgba(18,14,32,0.34)'; ctx.fillRect(-46, 3, 92, 12);
      // Chimney with brick pattern & snow cap
      ctx.fillStyle = '#221a28'; ctx.fillRect(17, -70, 16, 26);
      ctx.fillStyle = '#784a48'; ctx.fillRect(19, -68, 12, 22);
      ctx.fillStyle = '#996460'; ctx.fillRect(19, -64, 6, 3); ctx.fillRect(25, -58, 6, 3); ctx.fillRect(19, -52, 6, 3);
      if (p.snow) {
        ctx.fillStyle = '#eef4ff'; ctx.fillRect(17, -71, 16, 4);
      }
      // Rising animated smoke puffs
      for (let s = 0; s < 4; s++) {
        const sp = ((time * 0.42 + s * 0.25 + p.x * 0.01) % 1);
        const sx = 24 + Math.sin(sp * 5 + p.x) * 7 + sp * 10;
        const sy = -72 - sp * 38;
        const sr = 4 + sp * 7;
        ctx.fillStyle = `rgba(238, 236, 248, ${(1 - sp) * 0.45})`;
        ctx.fillRect(Math.round(sx - sr / 2), Math.round(sy - sr / 2), Math.round(sr), Math.round(sr * 0.8));
      }
      // Main wall + stone foundation
      ctx.fillStyle = '#221a28'; ctx.fillRect(-42, -38, 84, 46);
      ctx.fillStyle = p.snow ? '#78687a' : '#8a644a'; ctx.fillRect(-38, -34, 76, 38);
      // Stone foundation blocks
      ctx.fillStyle = '#535869'; ctx.fillRect(-38, -1, 76, 6);
      ctx.fillStyle = '#7b8299';
      for (let fx = -36; fx < 36; fx += 12) {
        ctx.fillRect(fx, 0, 9, 4);
      }
      // Horizontal wood siding planks with subtle bevels
      for (let wy = -28; wy < -2; wy += 6) {
        ctx.fillStyle = 'rgba(20,12,24,0.18)';
        ctx.fillRect(-38, wy, 76, 1);
        ctx.fillStyle = 'rgba(255,240,220,0.08)';
        ctx.fillRect(-38, wy + 1, 76, 1);
      }
      // Roof with stepped shingle lines & snow icicles
      ctx.fillStyle = '#221a28';
      ctx.beginPath(); ctx.moveTo(-49, -33); ctx.lineTo(0, -70); ctx.lineTo(49, -33); ctx.closePath(); ctx.fill();
      ctx.fillStyle = p.snow ? '#cbd6eb' : '#9c4c3c';
      ctx.beginPath(); ctx.moveTo(-45, -35); ctx.lineTo(0, -64); ctx.lineTo(45, -35); ctx.closePath(); ctx.fill();
      if (!p.snow) {
        ctx.fillStyle = '#783428';
        ctx.fillRect(-34, -42, 68, 2);
        ctx.fillRect(-24, -49, 48, 2);
        ctx.fillRect(-14, -56, 28, 2);
      } else {
        ctx.fillStyle = '#eef4ff';
        ctx.beginPath(); ctx.moveTo(-38, -40); ctx.lineTo(0, -64); ctx.lineTo(28, -45); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-26, -46, 14, 3);
        ctx.fillRect(-8, -56, 12, 3);
        // Hanging icy roof icicles
        ctx.fillStyle = '#b9dcff';
        for (let ix = -36; ix <= 36; ix += 14) {
          const ih = 3 + (Math.abs(ix) % 4);
          ctx.fillRect(ix, -33, 2, ih);
        }
      }
      // Detailed framed wooden door + step + brass knob + mini wreath
      ctx.fillStyle = '#2e1e18'; ctx.fillRect(-10, -18, 20, 22);
      ctx.fillStyle = '#5c3a28'; ctx.fillRect(-8, -16, 16, 19);
      ctx.fillStyle = '#784e38'; ctx.fillRect(-6, -14, 5, 15); ctx.fillRect(1, -14, 5, 15);
      ctx.fillStyle = '#f2c85b'; ctx.fillRect(4, -7, 2, 2);
      // Stone doorstep
      ctx.fillStyle = '#7f8699'; ctx.fillRect(-11, 2, 22, 4);
      // Mini green holiday wreath on door
      ctx.fillStyle = '#2f7a46'; ctx.fillRect(-3, -13, 6, 6);
      ctx.fillStyle = '#e04f5f'; ctx.fillRect(-1, -13, 2, 2);
      // Hanging warm porch lantern beside door
      ctx.fillStyle = '#221a28'; ctx.fillRect(10, -19, 5, 6);
      ctx.fillStyle = '#ffe88a'; ctx.fillRect(11, -18, 3, 4);
      // Glowing framed windows with shutters, sill & warm flicker
      const wGlow = 0.88 + Math.sin(time * 3.1 + p.x) * 0.12;
      for (const wx of [-28, 16]) {
        ctx.fillStyle = '#2e1e18'; ctx.fillRect(wx - 2, -24, 16, 16);
        ctx.fillStyle = `rgba(255, 226, 130, ${wGlow})`;
        ctx.fillRect(wx, -22, 12, 12);
        ctx.fillStyle = 'rgba(255, 252, 225, 0.65)';
        ctx.fillRect(wx + 1, -21, 4, 4);
        ctx.fillStyle = '#221a28';
        ctx.fillRect(wx + 5, -22, 2, 12);
        ctx.fillRect(wx, -17, 12, 2);
        // Wooden window sill
        ctx.fillStyle = '#5c3a28'; ctx.fillRect(wx - 2, -10, 16, 3);
        if (p.snow) {
          ctx.fillStyle = '#eef5ff'; ctx.fillRect(wx - 2, -11, 16, 2);
        }
      }
      break;
    }
    case 'icepond': {
      ctx.fillStyle = '#536f99';
      ctx.beginPath(); ctx.ellipse(0, 0, 48, 28, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#9ec4e8';
      ctx.beginPath(); ctx.ellipse(0, 0, 42, 22, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.fillRect(-18, -8, 26, 4); ctx.fillRect(-6, 4, 20, 3);
      break;
    }
    case 'bench': {
      ctx.fillStyle = '#211926'; ctx.fillRect(-24, -14, 48, 18);
      ctx.fillStyle = '#8b5a3c'; ctx.fillRect(-22, -12, 44, 6); ctx.fillRect(-22, -4, 44, 6);
      if (p.heart) {
        ctx.fillStyle = '#ff6b98';
        ctx.fillRect(-3, -26, 6, 6);
      }
      break;
    }
    case 'tulips': {
      const colors = ['#f25f7a', '#ffd25a', '#b674f5', '#ff9457'];
      for (let row = 0; row < 3; row++) {
        for (let col = -4; col <= 4; col++) {
          const sway = Math.round(Math.sin(time * 2.2 + col * 0.8 + row) * 1.6);
          ctx.fillStyle = '#4c9948';
          ctx.fillRect(col * 14, row * 12 - 10, 4, 10);
          ctx.fillStyle = colors[(row + Math.abs(col)) % colors.length];
          ctx.fillRect(col * 14 - 2 + sway, row * 12 - 16, 8, 7);
        }
      }
      break;
    }
    case 'windmill': {
      ctx.fillStyle = '#211a28'; ctx.fillRect(-22, -70, 44, 72);
      ctx.fillStyle = '#ece1cc'; ctx.fillRect(-18, -66, 36, 64);
      ctx.fillStyle = '#a8533b';
      ctx.beginPath(); ctx.moveTo(-24, -64); ctx.lineTo(0, -84); ctx.lineTo(24, -64); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#4a3225'; ctx.fillRect(-6, -20, 12, 20);
      // Spinning blades
      ctx.save();
      ctx.translate(0, -56);
      ctx.rotate(time * 0.9);
      ctx.fillStyle = '#5c3c28';
      ctx.fillRect(-42, -3, 84, 6);
      ctx.fillRect(-3, -42, 6, 84);
      ctx.fillStyle = '#f8f0dc';
      ctx.fillRect(8, -12, 30, 10);
      ctx.fillRect(-38, 2, 30, 10);
      ctx.fillRect(-12, -38, 10, 30);
      ctx.fillRect(2, 8, 10, 30);
      ctx.restore();
      break;
    }
    case 'well': {
      ctx.fillStyle = '#211926'; ctx.fillRect(-18, -22, 36, 26);
      ctx.fillStyle = '#9aa0b0'; ctx.fillRect(-15, -18, 30, 18);
      ctx.fillStyle = '#4f92c7'; ctx.fillRect(-12, -16, 24, 6);
      ctx.fillStyle = '#6f4830'; ctx.fillRect(-16, -42, 4, 24); ctx.fillRect(12, -42, 4, 24);
      ctx.fillStyle = '#b5563e'; ctx.fillRect(-20, -48, 40, 10);
      break;
    }
    case 'picnic': {
      ctx.fillStyle = '#f7f1e3'; ctx.fillRect(-30, -16, 60, 32);
      ctx.fillStyle = '#e0635a';
      for (let rx = -30; rx < 30; rx += 12) {
        for (let ry = -16; ry < 16; ry += 12) {
          if (((rx + ry) / 12) % 2 === 0) ctx.fillRect(rx, ry, 10, 10);
        }
      }
      break;
    }
    case 'pondBoat': {
      ctx.fillStyle = '#365878';
      ctx.beginPath(); ctx.ellipse(0, 0, 66, 39, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3f76a8';
      ctx.beginPath(); ctx.ellipse(0, 0, 62, 36, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#5c9cd4';
      ctx.beginPath(); ctx.ellipse(0, 0, 52, 28, 0, 0, Math.PI * 2); ctx.fill();
      // Shimmer lines
      ctx.fillStyle = 'rgba(230,248,255,0.45)';
      ctx.fillRect(-34 + Math.sin(time * 1.6) * 4, -12, 16, 3);
      ctx.fillRect(14 - Math.sin(time * 1.4) * 4, 14, 14, 3);
      // Lily pad with tiny pink lotus
      ctx.fillStyle = '#3d8f4e'; ctx.fillRect(-38, 8, 12, 8);
      ctx.fillStyle = '#ff9fc2'; ctx.fillRect(-34, 6, 4, 4);
      // Little wooden rowboat bobbing with seats & oar
      const by = Math.sin(time * 2) * 2;
      ctx.fillStyle = 'rgba(18,30,52,0.3)'; ctx.fillRect(-16, 4 + by, 34, 8);
      ctx.fillStyle = '#211926'; ctx.fillRect(-20, -9 + by, 40, 17);
      ctx.fillStyle = '#8b512c'; ctx.fillRect(-17, -6 + by, 34, 11);
      ctx.fillStyle = '#b37544'; ctx.fillRect(-14, -4 + by, 28, 7);
      ctx.fillStyle = '#623820'; ctx.fillRect(-7, -5 + by, 4, 9); ctx.fillRect(6, -5 + by, 4, 9);
      ctx.fillStyle = '#d9bc8c'; ctx.fillRect(-10, -14 + by, 18, 3);
      break;
    }
    case 'umbrella': {
      ctx.fillStyle = '#5e4630'; ctx.fillRect(-2, -26, 4, 30);
      ctx.fillStyle = '#211926';
      ctx.beginPath(); ctx.arc(0, -28, 28, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#f26a6a';
      ctx.beginPath(); ctx.arc(0, -28, 25, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#fff5e6';
      ctx.beginPath(); ctx.moveTo(0, -53); ctx.lineTo(-10, -28); ctx.lineTo(10, -28); ctx.closePath(); ctx.fill();
      break;
    }
    case 'sunflowers': {
      for (let i = -3; i <= 3; i++) {
        const sway = Math.round(Math.sin(time * 1.8 + i * 0.9) * 2);
        ctx.fillStyle = '#3f7d3a'; ctx.fillRect(i * 18, -20, 4, 24);
        ctx.fillStyle = '#ffd644'; ctx.fillRect(i * 18 - 6 + sway, -30, 16, 14);
        ctx.fillStyle = '#6e4522'; ctx.fillRect(i * 18 - 2 + sway, -26, 8, 6);
      }
      break;
    }
    case 'tent': {
      ctx.fillStyle = '#211926';
      ctx.beginPath(); ctx.moveTo(-34, 8); ctx.lineTo(0, -34); ctx.lineTo(34, 8); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ea8a54';
      ctx.beginPath(); ctx.moveTo(-29, 5); ctx.lineTo(0, -29); ctx.lineTo(29, 5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#3b241d';
      ctx.beginPath(); ctx.moveTo(-8, 5); ctx.lineTo(0, -14); ctx.lineTo(8, 5); ctx.closePath(); ctx.fill();
      break;
    }
    case 'campfire': {
      ctx.fillStyle = '#5c3b24'; ctx.fillRect(-10, 0, 20, 5); ctx.fillRect(-6, -3, 12, 5);
      const flick = Math.sin(time * 12) * 3;
      ctx.fillStyle = '#ff6b2b';
      ctx.fillRect(-7, -14 - flick, 14, 14 + flick);
      ctx.fillStyle = '#ffd94f';
      ctx.fillRect(-4, -9 - flick * 0.6, 8, 9 + flick * 0.6);
      break;
    }
    case 'pumpkins': {
      for (const ox of [-18, 0, 18]) {
        ctx.fillStyle = 'rgba(20,16,30,0.22)';
        ctx.fillRect(ox - 7, 4, 14, 4);
        ctx.fillStyle = '#211926'; ctx.fillRect(ox - 9, -8, 18, 14);
        ctx.fillStyle = '#d96c22'; ctx.fillRect(ox - 7, -6, 14, 10);
        ctx.fillStyle = '#f2953a'; ctx.fillRect(ox - 4, -6, 8, 10);
        ctx.fillStyle = '#ffd170'; ctx.fillRect(ox - 2, -5, 3, 4);
        // Ribs + stem + curled leaf vine
        ctx.fillStyle = '#a84d18'; ctx.fillRect(ox - 3, -5, 1, 9); ctx.fillRect(ox + 2, -5, 1, 9);
        ctx.fillStyle = '#4f8c3e'; ctx.fillRect(ox - 2, -11, 4, 5);
        ctx.fillStyle = '#6db356'; ctx.fillRect(ox + 2, -9, 3, 2);
      }
      break;
    }
    case 'scarecrow': {
      ctx.fillStyle = '#5c3c24'; ctx.fillRect(-3, -38, 6, 40); ctx.fillRect(-18, -28, 36, 5);
      ctx.fillStyle = '#8fa3c4'; ctx.fillRect(-7, -26, 14, 14);
      ctx.fillStyle = '#f0cc9c'; ctx.fillRect(-6, -38, 12, 11);
      ctx.fillStyle = '#b57b3c'; ctx.fillRect(-10, -44, 20, 6);
      break;
    }
    case 'xmasTree': {
      ctx.fillStyle = '#211926'; ctx.fillRect(-8, -10, 16, 18);
      ctx.fillStyle = '#6f4830'; ctx.fillRect(-6, -8, 12, 14);
      const tiers = [[-44, -10, 88, 32], [-34, -36, 68, 30], [-24, -58, 48, 28], [-12, -74, 24, 22]];
      for (const [tx, ty, tw, th] of tiers) {
        ctx.fillStyle = '#1f1b2b';
        ctx.beginPath(); ctx.moveTo(tx - 4, ty + th); ctx.lineTo(0, ty - 4); ctx.lineTo(tx + tw + 4, ty + th); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#2f7a58';
        ctx.beginPath(); ctx.moveTo(tx, ty + th - 2); ctx.lineTo(0, ty); ctx.lineTo(tx + tw, ty + th - 2); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#d8e6f5';
        ctx.fillRect(tx * 0.5, ty + 6, tw * 0.25, 4);
      }
      // Blinking ornaments
      const cols = ['#ff6b8b', '#ffe066', '#6be0ff', '#a8ff8a'];
      for (let i = 0; i < 12; i++) {
        const lx = Math.sin(i * 2.1) * (12 + (i % 4) * 7);
        const ly = -60 + (i % 6) * 11;
        ctx.fillStyle = cols[(i + Math.floor(time * 2)) % cols.length];
        ctx.fillRect(Math.round(lx), Math.round(ly), 5, 5);
      }
      // Star topper
      ctx.fillStyle = '#ffe566';
      ctx.fillRect(-5, -84, 10, 10);
      break;
    }
    case 'giftPile': {
      const boxes = [
        [-22, -6, 18, 16, '#43a895', '#f2826f'],
        [-4, -12, 22, 22, '#d95b6c', '#ffd966'],
        [18, -4, 16, 14, '#5a6cb5', '#ffe57a']
      ];
      for (const [bx, by, bw, bh, c, r] of boxes) {
        ctx.fillStyle = '#211926'; ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
        ctx.fillStyle = c; ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = r; ctx.fillRect(bx + bw / 2 - 2, by, 4, bh);
      }
      break;
    }
  }

  ctx.restore();
}
