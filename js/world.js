// Procedural 4-season, 12-month pixel-art world map and renderer
import { TR_MONTHS_UPPER, getMonthUpper } from './data.js';
import { drawCharacter, drawGiftBox } from './sprites.js';

export const WORLD_W = 6200;
export const WORLD_H = 720;

// Path centerline points (14 anchors: start, 12 months, final gift)
export function getPathY(x) {
  return 390 + Math.sin(x * 0.0029 + 0.4) * 95 + Math.cos(x * 0.0011) * 40;
}

export function buildWorldLayout() {
  const startX = 240;
  const startY = getPathY(startX);

  const spacing = 420;
  const stations = [];
  for (let i = 0; i < 12; i++) {
    const x = 620 + i * spacing;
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

  const finalX = 620 + 12 * spacing + 40;
  const finalY = getPathY(finalX);

  // Deterministic pseudo-random helper
  let seed = 421337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Biome x boundaries
  // winter1: 0..1360, spring: 1360..2680, summer: 2680..3960, autumn: 3960..4950, rain: 4950..5400, winter2: 5400..WORLD_W
  const props = [];

  // Iconic landmarks matching the screen recording
  props.push({ type: 'sign2026', x: 350, y: getPathY(350) - 52 });
  props.push({ type: 'cabin', x: 240, y: 165, snow: true });
  props.push({ type: 'cabin', x: 370, y: 610, snow: true });
  props.push({ type: 'snowman', x: 590, y: getPathY(590) + 75 });
  props.push({ type: 'icepond', x: 830, y: getPathY(830) - 20 });
  props.push({ type: 'bench', x: 1090, y: getPathY(1090) - 52, heart: true });
  props.push({ type: 'cabin', x: 1210, y: 580, snow: false });

  // Streams + wooden bridges (Mart, Nisan, Temmuz, Ekim/Kasım)
  const streams = [
    { x: 1690, w: 72, ice: false },
    { x: 2070, w: 68, ice: false },
    { x: 3320, w: 74, ice: false },
    { x: 4670, w: 76, ice: false }
  ];

  // Spring landmarks
  props.push({ type: 'tulips', x: 2340, y: getPathY(2340) - 120 });
  props.push({ type: 'windmill', x: 2360, y: 185 });
  props.push({ type: 'well', x: 2560, y: getPathY(2560) + 75 });
  props.push({ type: 'picnic', x: 2410, y: getPathY(2410) + 65 });

  // Summer landmarks
  props.push({ type: 'pondBoat', x: 2800, y: getPathY(2800) + 95 });
  props.push({ type: 'umbrella', x: 2950, y: getPathY(2950) - 130 });
  props.push({ type: 'sunflowers', x: 3170, y: getPathY(3170) + 88 });
  props.push({ type: 'tent', x: 3650, y: getPathY(3650) - 96 });
  props.push({ type: 'campfire', x: 3720, y: getPathY(3720) - 42 });

  // Autumn landmarks
  props.push({ type: 'pumpkins', x: 4220, y: getPathY(4220) + 72 });
  props.push({ type: 'scarecrow', x: 4320, y: getPathY(4320) - 110 });
  props.push({ type: 'pumpkins', x: 4470, y: getPathY(4470) - 98 });
  props.push({ type: 'cabin', x: 4840, y: 215, snow: false });
  props.push({ type: 'cabin', x: 5060, y: 585, snow: false });
  props.push({ type: 'cabin', x: 5220, y: 265, snow: false });

  // Winter finale landmarks
  props.push({ type: 'cabin', x: 5470, y: 245, snow: true });
  props.push({ type: 'cabin', x: 5560, y: 615, snow: true });
  props.push({ type: 'xmasTree', x: finalX - 72, y: finalY - 125 });
  props.push({ type: 'giftPile', x: finalX - 118, y: finalY + 52 });

  // Street lamps along winter sections (kept well clear of the 2026 sign at x=350)
  const lampXs = [475, 585, 930, 1140, 5390, 5580, 5810];
  for (const lx of lampXs) {
    props.push({ type: 'lamp', x: lx, y: getPathY(lx) - 34 });
  }

  // Extra storytelling props (fences, mailboxes, woodpiles, mossy rocks, logs)
  props.push({ type: 'fence', x: 185, y: 205 });
  props.push({ type: 'fence', x: 245, y: 205 });
  props.push({ type: 'woodpile', x: 302, y: 175 });
  props.push({ type: 'mailbox', x: 425, y: 605 });
  props.push({ type: 'fence', x: 2290, y: getPathY(2290) - 96 });
  props.push({ type: 'fence', x: 2350, y: getPathY(2350) - 96 });
  props.push({ type: 'log', x: 3695, y: getPathY(3695) - 18 });
  props.push({ type: 'fence', x: 4185, y: getPathY(4185) + 96 });
  props.push({ type: 'fence', x: 4245, y: getPathY(4245) + 96 });
  props.push({ type: 'woodpile', x: 4902, y: 222 });
  props.push({ type: 'mailbox', x: 5115, y: 588 });
  props.push({ type: 'woodpile', x: 5532, y: 254 });
  props.push({ type: 'fence', x: 5415, y: 278 });

  // Scatter trees, bushes, rocks, flowers, mushrooms cleanly away from path & chests
  for (let i = 0; i < 290; i++) {
    const x = 60 + rand() * (WORLD_W - 120);
    const y = 60 + rand() * (WORLD_H - 100);
    const py = getPathY(x);

    // Keep clear of the road
    if (Math.abs(y - py) < 76) continue;
    // Keep clear of chest areas & final gift
    if (stations.some(s => Math.hypot(x - s.x, y - s.chestY) < 92)) continue;
    if (Math.hypot(x - finalX, y - finalY) < 120) continue;
    // Keep clear of streams
    if (streams.some(st => Math.abs(x - st.x) < st.w * 0.9)) continue;

    let type = 'pine';
    let tint = 'winter';
    const r = rand();
    if (x < 1300 || x > 5320) {
      type = r < 0.62 ? 'pineSnow' : (r < 0.78 ? 'bareTree' : (r < 0.9 ? 'bushSnow' : 'rockSnow'));
      tint = 'winter';
    } else if (x < 2680) {
      type = r < 0.46 ? 'leafTree' : (r < 0.64 ? 'flower' : (r < 0.82 ? 'bush' : 'rock'));
      tint = 'spring';
    } else if (x < 3940) {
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
    [1080, '#8f92aa'],
    [1460, '#6fad60'],
    [2600, '#72b45d'],
    [3400, '#79ae57'],
    [3850, '#8c835e'],
    [4500, '#8e7757'],
    [5050, '#747589'],
    [5460, '#8f92ab'],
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
  if (x < 1200 || x > 5380) return '#7c7d96';
  if (x < 2680) return '#b69870';
  if (x < 3950) return '#c2a475';
  if (x < 5000) return '#a98a64';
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

  // Subtle ground patches / tufts / snow drifts
  for (let gx = Math.floor(leftEdge / 90) * 90; gx < rightEdge; gx += 90) {
    const h = Math.sin(gx * 0.13) * 0.5 + 0.5;
    const gy = 80 + ((gx * 37) % 560);
    if (gx < 1300 || gx > 5320) {
      ctx.fillStyle = 'rgba(225, 232, 248, 0.22)';
      ctx.fillRect(gx, gy, 34 + h * 26, 8);
      ctx.fillRect(gx + 8, gy - 4, 18 + h * 12, 4);
    } else if (gx > 3900 && gx < 5000) {
      ctx.fillStyle = 'rgba(210, 140, 62, 0.26)';
      ctx.fillRect(gx, gy, 6, 4);
      ctx.fillRect(gx + 22, gy + 18, 6, 4);
    } else {
      ctx.fillStyle = 'rgba(65, 118, 52, 0.25)';
      ctx.fillRect(gx, gy, 4, 8);
      ctx.fillRect(gx + 6, gy + 2, 4, 6);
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
    const thumb = thumbImages.get(st.index) || null;
    items.push({
      y: st.chestY + 12,
      draw: () => drawChestStation(ctx, st, isDone, thumb, time, tourMode && st.index <= activeTourIdx, getMonthUpper(config, st.index))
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
            accent = c1.top || '#3e7f7c';
          } else if (speechSpeaker === 'p2') {
            bx = facing >= 0 ? frontX : backX;
            by = coupleY - (facing >= 0 ? 94 : 110);
            speakerLabel = c2.name || '';
            accent = c2.top || '#ea7aa2';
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
  const inWinter = camX < 1320 || camX > 5280;
  const inAutumn = camX >= 3900 && camX <= 5000;
  const inRain = camX >= 4920 && camX <= 5440;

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

  // Roadside pebbles, snow mounds, and grass/leaf tufts for rich RPG detail
  const detStep = 44;
  const d0 = Math.max(80, Math.floor(left / detStep) * detStep);
  for (let x = d0; x < x1; x += detStep) {
    const py = getPathY(x);
    const side = ((x / detStep) % 2 === 0) ? -1 : 1;
    const jitter = Math.sin(x * 0.17) * 6;
    const ry = py + side * (36 + jitter);
    if (x < 1260 || x > 5340) {
      ctx.fillStyle = 'rgba(232, 240, 255, 0.55)';
      ctx.fillRect(x, ry, 10, 4);
      ctx.fillRect(x + 2, ry - 2, 6, 2);
    } else if (x > 3920 && x < 5000) {
      ctx.fillStyle = (x % 88 === 0) ? '#d66d3c' : '#e8b24f';
      ctx.fillRect(x, ry, 5, 3);
      ctx.fillRect(x + 12, py - side * 34, 4, 3);
    } else {
      ctx.fillStyle = '#477d42';
      ctx.fillRect(x, ry, 3, 6);
      ctx.fillRect(x + 4, ry + 1, 3, 5);
      if (x % 132 === 0) {
        ctx.fillStyle = (x % 264 === 0) ? '#ff88a8' : '#ffe478';
        ctx.fillRect(x + 2, ry - 2, 4, 4);
      }
    }
    // Tiny path cobble stone
    if (x % 66 === 0) {
      ctx.fillStyle = 'rgba(255, 250, 235, 0.22)';
      ctx.fillRect(x + 6, py + side * 11, 6, 4);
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

function drawChestStation(ctx, st, isDone, thumbImg, time, isTourHighlight, customLabel) {
  const { x, chestY } = st;
  const label = customLabel || st.label;
  const bob = Math.sin(time * 2.4 + st.index) * 1.5;

  // Stone platform
  ctx.fillStyle = '#272235';
  ctx.beginPath();
  ctx.ellipse(x, chestY + 12, 34, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#8b8ca0';
  ctx.beginPath();
  ctx.ellipse(x, chestY + 10, 30, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  // Glowing aura (violet for unopened, soft gold for completed)
  const auraR = 54 + Math.sin(time * 3 + st.index) * 7;
  const g = ctx.createRadialGradient(x, chestY - 8, 6, x, chestY - 8, auraR);
  if (isDone) {
    g.addColorStop(0, 'rgba(255, 224, 130, 0.55)');
    g.addColorStop(1, 'rgba(255, 200, 90, 0)');
  } else {
    g.addColorStop(0, 'rgba(210, 140, 255, 0.72)');
    g.addColorStop(0.5, 'rgba(165, 110, 255, 0.25)');
    g.addColorStop(1, 'rgba(140, 90, 255, 0)');
  }
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, chestY - 8, auraR, 0, Math.PI * 2);
  ctx.fill();

  // Treasure Chest pixel sprite
  const cx = Math.round(x - 22);
  const cy = Math.round(chestY - 26 + (isDone ? 0 : bob));
  // Outline
  ctx.fillStyle = '#211926';
  ctx.fillRect(cx - 2, cy - 2, 48, 36);
  // Base wood
  ctx.fillStyle = '#9c5a2c';
  ctx.fillRect(cx, cy + 12, 44, 20);
  ctx.fillStyle = '#c47b3f';
  ctx.fillRect(cx + 2, cy + 14, 40, 16);
  // Lid
  if (isDone) {
    ctx.fillStyle = '#562f18';
    ctx.fillRect(cx, cy + 4, 44, 10);
    ctx.fillStyle = '#ffe27a';
    ctx.fillRect(cx + 6, cy + 8, 32, 6);
    ctx.fillStyle = '#9c5a2c';
    ctx.fillRect(cx - 2, cy - 8, 48, 12);
    ctx.fillStyle = '#d48d48';
    ctx.fillRect(cx, cy - 6, 44, 8);
  } else {
    ctx.fillStyle = '#b46c36';
    ctx.fillRect(cx, cy, 44, 14);
    ctx.fillStyle = '#e09b52';
    ctx.fillRect(cx + 2, cy + 2, 40, 8);
  }
  // Gold straps & lock
  ctx.fillStyle = '#f2c44d';
  ctx.fillRect(cx + 8, cy + (isDone ? 12 : 0), 5, isDone ? 20 : 32);
  ctx.fillRect(cx + 31, cy + (isDone ? 12 : 0), 5, isDone ? 20 : 32);
  ctx.fillStyle = '#fff0a0';
  ctx.fillRect(cx + 18, cy + 11, 8, 9);
  ctx.fillStyle = '#211926';
  ctx.fillRect(cx + 20, cy + 14, 4, 3);

  // Sparkle pixels around unopened chest
  if (!isDone) {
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
  ctx.font = '400 12px "Tiny5", "Press Start 2P", "Pixelify Sans", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#1b1526';
  ctx.strokeText(label, x, chestY + 24);
  ctx.fillStyle = isDone ? '#8ef0c0' : '#ffffff';
  ctx.fillText(label, x, chestY + 24);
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

  // Top color accent strip showing who is speaking
  if (hasLabel) {
    ctx.fillStyle = accentColor;
    ctx.fillRect(bx + 2, by + 2, bw - 4, 4);
    ctx.font = '400 10px "Tiny5", "Press Start 2P", "Pixelify Sans", monospace';
    ctx.fillStyle = accentColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(speakerName, x, by + 13);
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
      // Soft ground shadow
      ctx.fillStyle = 'rgba(18,14,32,0.28)';
      ctx.beginPath(); ctx.ellipse(0, 4, 24, 8, 0, 0, Math.PI * 2); ctx.fill();
      // Bark-textured trunk
      ctx.fillStyle = '#241a24'; ctx.fillRect(-6, -12, 12, 16);
      ctx.fillStyle = '#6f4830'; ctx.fillRect(-4, -10, 8, 13);
      ctx.fillStyle = '#8b5c3d'; ctx.fillRect(-2, -10, 3, 12);
      // 4 layered scalloped pixel tiers
      const leaf = snow ? '#31565a' : '#2f6e45';
      const mid = snow ? '#457075' : '#439058';
      const hi = snow ? '#dce8f8' : '#65bc6d';
      const tiers = [[-32, -10, 64, 22], [-26, -28, 52, 22], [-18, -46, 36, 22], [-10, -60, 20, 18]];
      for (const [tx, ty, tw, th] of tiers) {
        ctx.fillStyle = '#1f1b2b';
        ctx.beginPath(); ctx.moveTo(tx - 3, ty + th); ctx.lineTo(0, ty - 4); ctx.lineTo(tx + tw + 3, ty + th); ctx.closePath(); ctx.fill();
        ctx.fillStyle = leaf;
        ctx.beginPath(); ctx.moveTo(tx, ty + th - 2); ctx.lineTo(0, ty); ctx.lineTo(tx + tw, ty + th - 2); ctx.closePath(); ctx.fill();
        // Mid foliage band
        ctx.fillStyle = mid;
        ctx.beginPath(); ctx.moveTo(tx + 5, ty + th - 6); ctx.lineTo(0, ty + 2); ctx.lineTo(tx + tw - 8, ty + th - 6); ctx.closePath(); ctx.fill();
        // Crisp pixel highlights or snow caps
        ctx.fillStyle = hi;
        ctx.fillRect(Math.round(tx * 0.55), ty + 4, Math.round(tw * 0.42), 5);
        ctx.fillRect(Math.round(tx * 0.35), ty + 1, Math.round(tw * 0.25), 3);
        if (snow) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(Math.round(tx * 0.45), ty + 2, 7, 3);
          ctx.fillRect(Math.round(-tx * 0.25), ty + 8, 6, 3);
        }
      }
      break;
    }
    case 'bareTree': {
      ctx.fillStyle = 'rgba(18,14,32,0.22)';
      ctx.beginPath(); ctx.ellipse(0, 4, 14, 5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2a2232';
      ctx.fillRect(-5, -46, 10, 48);
      ctx.fillStyle = '#7e6f7a';
      ctx.fillRect(-3, -44, 6, 44);
      ctx.fillStyle = '#a0919c';
      ctx.fillRect(-2, -44, 2, 42);
      ctx.fillStyle = '#6c5d69';
      ctx.fillRect(-18, -34, 16, 4);
      ctx.fillRect(3, -26, 16, 4);
      ctx.fillRect(-13, -18, 11, 3);
      ctx.fillStyle = '#e5edf8';
      ctx.fillRect(-17, -36, 11, 2);
      ctx.fillRect(5, -28, 11, 2);
      break;
    }
    case 'leafTree':
    case 'autumnTree': {
      const isAut = type === 'autumnTree';
      const dark = isAut ? ['#8f3f21', '#9c601e', '#7f2a22'][p.variant || 0] : '#295e35';
      const c1 = isAut ? ['#c46233', '#d48d33', '#b34638'][p.variant || 0] : '#3f8a4c';
      const c2 = isAut ? ['#e88a48', '#f0b84f', '#d9694c'][p.variant || 0] : '#63b85e';
      const hi = isAut ? ['#ffb46e', '#ffe07a', '#f29577'][p.variant || 0] : '#90dc74';
      const sway = Math.round(Math.sin(time * 1.4 + p.x * 0.03) * 1.1);
      ctx.fillStyle = 'rgba(18,14,32,0.26)';
      ctx.beginPath(); ctx.ellipse(0, 4, 25, 9, 0, 0, Math.PI * 2); ctx.fill();
      // Bark-textured trunk + roots
      ctx.fillStyle = '#231926';
      ctx.fillRect(-7, -20, 14, 24);
      ctx.fillRect(-10, -2, 20, 6);
      ctx.fillStyle = '#6f482e';
      ctx.fillRect(-5, -18, 10, 20);
      ctx.fillStyle = '#926444';
      ctx.fillRect(-3, -18, 4, 19);
      // Multi-lobed pixel canopy (no flat box!)
      ctx.save();
      ctx.translate(sway, 0);
      ctx.fillStyle = '#231926';
      ctx.fillRect(-28, -46, 56, 26);
      ctx.fillRect(-22, -58, 44, 42);
      ctx.fillRect(-12, -63, 24, 10);
      // Underside shade
      ctx.fillStyle = dark;
      ctx.fillRect(-25, -36, 50, 14);
      ctx.fillRect(-20, -24, 40, 6);
      // Main crown puffs
      ctx.fillStyle = c1;
      ctx.fillRect(-25, -45, 50, 20);
      ctx.fillRect(-20, -55, 40, 22);
      ctx.fillRect(-10, -60, 20, 10);
      // Bright sunward leaf clusters
      ctx.fillStyle = c2;
      ctx.fillRect(-20, -50, 26, 15);
      ctx.fillRect(-8, -58, 18, 10);
      ctx.fillRect(4, -46, 16, 11);
      // Tiny sparkling leaf pixels
      ctx.fillStyle = hi;
      ctx.fillRect(-15, -52, 8, 5);
      ctx.fillRect(-4, -57, 7, 4);
      ctx.fillRect(6, -47, 5, 4);
      ctx.fillRect(-18, -38, 4, 3);
      ctx.restore();
      break;
    }
    case 'bush':
    case 'bushSnow':
    case 'bushAutumn': {
      ctx.fillStyle = '#231c2e';
      ctx.fillRect(-17, -11, 34, 15);
      ctx.fillRect(-11, -16, 22, 8);
      ctx.fillStyle = type === 'bushSnow' ? '#4a6b6e' : (type === 'bushAutumn' ? '#9e5c34' : '#356e3f');
      ctx.fillRect(-15, -9, 30, 11);
      ctx.fillRect(-9, -14, 18, 8);
      ctx.fillStyle = type === 'bushSnow' ? '#dde6f5' : (type === 'bushAutumn' ? '#d49048' : '#63b85e');
      ctx.fillRect(-12, -10, 22, 5);
      ctx.fillRect(-6, -13, 12, 4);
      if (type === 'bush' && p.variant === 1) {
        ctx.fillStyle = '#ff6b8b';
        ctx.fillRect(-7, -7, 3, 3); ctx.fillRect(4, -9, 3, 3); ctx.fillRect(1, -4, 3, 3);
      }
      break;
    }
    case 'rock':
    case 'rockSnow': {
      ctx.fillStyle = 'rgba(18,14,32,0.22)';
      ctx.beginPath(); ctx.ellipse(0, 3, 14, 5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#231d2c';
      ctx.fillRect(-12, -9, 24, 12);
      ctx.fillRect(-8, -13, 16, 6);
      ctx.fillStyle = '#6f7386';
      ctx.fillRect(-10, -7, 20, 8);
      ctx.fillStyle = '#9aa0b4';
      ctx.fillRect(-7, -11, 13, 5);
      if (type === 'rockSnow') {
        ctx.fillStyle = '#eef4ff';
        ctx.fillRect(-7, -12, 12, 4);
      } else {
        ctx.fillStyle = '#5ca65a';
        ctx.fillRect(-9, -6, 6, 3);
      }
      break;
    }
    case 'fence': {
      ctx.fillStyle = '#231a24';
      ctx.fillRect(-26, -14, 8, 18);
      ctx.fillRect(18, -14, 8, 18);
      ctx.fillRect(-28, -11, 56, 5);
      ctx.fillRect(-28, -3, 56, 5);
      ctx.fillStyle = '#8b5c3d';
      ctx.fillRect(-24, -12, 4, 14);
      ctx.fillRect(20, -12, 4, 14);
      ctx.fillRect(-26, -10, 52, 3);
      ctx.fillRect(-26, -2, 52, 3);
      ctx.fillStyle = '#ad7c58';
      ctx.fillRect(-26, -10, 52, 1);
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
      ctx.fillStyle = '#211926'; ctx.fillRect(-5, -24, 10, 28);
      ctx.fillStyle = '#734a31'; ctx.fillRect(-3, -22, 6, 24);
      ctx.fillStyle = '#211926'; ctx.fillRect(-28, -46, 56, 26);
      ctx.fillStyle = '#8b5c3d'; ctx.fillRect(-25, -43, 50, 20);
      ctx.fillStyle = '#f5ecd8';
      ctx.font = '400 12px "Press Start 2P", "Tiny5", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('2026', 0, -29);
      break;
    }
    case 'snowman': {
      ctx.fillStyle = 'rgba(20,16,32,0.25)';
      ctx.beginPath(); ctx.ellipse(0, 4, 18, 7, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#282236'; ctx.beginPath(); ctx.arc(0, -8, 15, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#eef3fa'; ctx.beginPath(); ctx.arc(0, -8, 12, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#282236'; ctx.beginPath(); ctx.arc(0, -28, 11, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f6f9ff'; ctx.beginPath(); ctx.arc(0, -28, 9, 0, Math.PI * 2); ctx.fill();
      // Scarf & hat
      ctx.fillStyle = '#d95342'; ctx.fillRect(-9, -20, 18, 5);
      ctx.fillStyle = '#4a9e8b'; ctx.fillRect(-9, -40, 18, 7);
      ctx.fillStyle = '#fff'; ctx.fillRect(-3, -44, 6, 4);
      // Eyes & carrot nose
      ctx.fillStyle = '#221b2b'; ctx.fillRect(-4, -30, 2, 2); ctx.fillRect(2, -30, 2, 2);
      ctx.fillStyle = '#f28b3b'; ctx.fillRect(0, -27, 7, 3);
      break;
    }
    case 'cabin': {
      // Cozy wooden cabin with chimney, rising animated smoke puffs, and warm glowing windows
      ctx.fillStyle = 'rgba(18,14,32,0.32)'; ctx.fillRect(-44, 2, 88, 12);
      // Chimney
      ctx.fillStyle = '#221a28'; ctx.fillRect(18, -68, 14, 24);
      ctx.fillStyle = '#784e4c'; ctx.fillRect(20, -66, 10, 20);
      // Rising animated smoke puffs
      for (let s = 0; s < 3; s++) {
        const sp = ((time * 0.45 + s * 0.33 + p.x * 0.01) % 1);
        const sx = 24 + Math.sin(sp * 5 + p.x) * 6 + sp * 8;
        const sy = -70 - sp * 32;
        const sr = 4 + sp * 6;
        ctx.fillStyle = `rgba(235, 232, 245, ${(1 - sp) * 0.42})`;
        ctx.fillRect(Math.round(sx - sr / 2), Math.round(sy - sr / 2), Math.round(sr), Math.round(sr * 0.8));
      }
      ctx.fillStyle = '#221a28'; ctx.fillRect(-42, -38, 84, 46);
      ctx.fillStyle = p.snow ? '#78687a' : '#8a644a'; ctx.fillRect(-38, -34, 76, 38);
      // Horizontal wood siding accents
      ctx.fillStyle = 'rgba(20,12,24,0.16)';
      ctx.fillRect(-38, -24, 76, 2);
      ctx.fillRect(-38, -12, 76, 2);
      // Roof
      ctx.fillStyle = '#221a28';
      ctx.beginPath(); ctx.moveTo(-48, -34); ctx.lineTo(0, -68); ctx.lineTo(48, -34); ctx.closePath(); ctx.fill();
      ctx.fillStyle = p.snow ? '#cbd6eb' : '#9c4c3c';
      ctx.beginPath(); ctx.moveTo(-44, -36); ctx.lineTo(0, -63); ctx.lineTo(44, -36); ctx.closePath(); ctx.fill();
      if (p.snow) {
        ctx.fillStyle = '#eef4ff';
        ctx.beginPath(); ctx.moveTo(-36, -42); ctx.lineTo(0, -63); ctx.lineTo(24, -48); ctx.closePath(); ctx.fill();
      }
      // Door
      ctx.fillStyle = '#4e3226'; ctx.fillRect(-8, -16, 16, 20);
      ctx.fillStyle = '#e5bd60'; ctx.fillRect(4, -7, 2, 2);
      // Glowing windows with subtle warm flicker
      const wGlow = 0.88 + Math.sin(time * 3.1 + p.x) * 0.12;
      ctx.fillStyle = `rgba(255, 226, 130, ${wGlow})`;
      ctx.fillRect(-28, -22, 12, 12); ctx.fillRect(16, -22, 12, 12);
      ctx.fillStyle = '#221a28'; ctx.fillRect(-23, -22, 2, 12); ctx.fillRect(21, -22, 2, 12);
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
