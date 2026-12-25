// Crisp pixel-art sprites for characters, gift box, props, and seasonal photo placeholders
import { getMediaUrl } from './storage.js';

const customImageCache = new Map();

export function invalidateCustomSprite(mediaId) {
  if (mediaId) customImageCache.delete(mediaId);
  else customImageCache.clear();
}

export async function preloadCharacterSprites(characters) {
  for (const ch of characters) {
    if (ch.customSpriteId && !customImageCache.has(ch.customSpriteId)) {
      const url = await getMediaUrl(ch.customSpriteId);
      if (url) {
        const img = new Image();
        img.src = url;
        await new Promise((res) => {
          img.onload = res;
          img.onerror = res;
        });
        customImageCache.set(ch.customSpriteId, img);
      }
    }
  }
}

function px(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function darken(hex, amount = 0.25) {
  const c = (hex || '#444444').replace('#', '');
  const n = parseInt(c.length === 3 ? c.split('').map(ch => ch + ch).join('') : c, 16);
  const r = Math.max(0, Math.round(((n >> 16) & 255) * (1 - amount)));
  const g = Math.max(0, Math.round(((n >> 8) & 255) * (1 - amount)));
  const b = Math.max(0, Math.round((n & 255) * (1 - amount)));
  return `rgb(${r},${g},${b})`;
}

/**
 * Draw a single customizable pixel-art character on an integer pixel grid.
 * Footprint is roughly 16x24 logical pixels centered at bottom (0, 0).
 */
export function drawCharacter(ctx, char, opts = {}) {
  const {
    x = 0,
    y = 0,
    scale = 2,
    facing = 1, // 1 = right, -1 = left
    walkPhase = 0,
    isWalking = false,
    showName = false,
    nameOffsetY = 0,
    nameOffsetX = 0,
    blinkSeed = 0,
    frame = 0
  } = opts;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(x), Math.round(y));

  const bob = isWalking
    ? Math.abs(Math.sin(walkPhase)) * -2.0
    : Math.sin(frame * 0.06 + blinkSeed) * 0.45;
  const squashX = isWalking ? 1 + Math.sin(walkPhase * 2) * 0.045 : 1;
  const squashY = isWalking ? 1 - Math.sin(walkPhase * 2) * 0.04 : 1;

  // Dynamic ground shadow (shrinks slightly when character hops mid-step)
  const shScale = Math.max(0.75, 1 + bob * 0.05);
  ctx.fillStyle = 'rgba(20, 16, 36, 0.34)';
  ctx.beginPath();
  ctx.ellipse(0, 1 * scale, 6.8 * scale * shScale, 2.3 * scale * shScale, 0, 0, Math.PI * 2);
  ctx.fill();

  // If user uploaded a custom sprite image, draw it cleanly inside the footprint
  if (char.customSpriteId && customImageCache.has(char.customSpriteId)) {
    const img = customImageCache.get(char.customSpriteId);
    if (img.complete && img.naturalWidth > 0) {
      ctx.save();
      ctx.translate(0, bob * scale);
      ctx.scale(facing * squashX, squashY);
      const dw = 18 * scale;
      const dh = 24 * scale;
      ctx.drawImage(img, -dw / 2, -dh, dw, dh);
      ctx.restore();
      if (showName && char.name) {
        drawNameTag(ctx, char.name, nameOffsetX, -26.5 * scale + nameOffsetY);
      }
      ctx.restore();
      return;
    }
  }

  ctx.save();
  ctx.scale(scale * facing * squashX, scale * squashY);
  ctx.translate(-8, -24 + bob);

  const outline = '#211a2b';
  const hair = char.hair || '#2a2433';
  const hairShade = darken(hair, 0.28);
  const skin = char.skin || '#f2cbb0';
  const skinShade = darken(skin, 0.14);
  const top = char.top || '#3e7f7c';
  const topShade = char.topShade || darken(top, 0.26);
  const pants = char.pants || '#444b6e';
  const pantsShade = darken(pants, 0.25);
  const shoes = char.shoes || '#2b2434';
  const blush = char.blush || '#f29aa7';
  const style = char.hairStyle || 'short';
  const acc = char.accessory || 'none';
  const accCol = char.accessoryColor || '#f28b82';

  const stride = isWalking ? Math.sin(walkPhase) * 1.9 : 0;
  const hairSway = isWalking ? Math.sin(walkPhase - 0.9) * 0.9 : 0;
  const blinkTick = (frame + Math.round(blinkSeed * 97)) % 190;
  const isBlinking = blinkTick > 181;

  // High-detail sub-pixel helper (draws crisp 0.5-unit pixels => 32x48 pixel resolution!)
  const hp = (x, y, w, h, col) => {
    ctx.fillStyle = col;
    ctx.fillRect(Math.round(x * 2) / 2, Math.round(y * 2) / 2, Math.round(w * 2) / 2, Math.round(h * 2) / 2);
  };
  const hairHi = darken(hair, -0.34);
  const topHi = darken(top, -0.22);
  const skinHi = darken(skin, -0.14);
  const pantsHi = darken(pants, -0.16);
  const shoeHi = darken(shoes, -0.28);

  // Back long hair layers (drawn behind body) with rich layered shading, stray strands & walking sway
  const hairDeep = darken(hair, 0.44);
  const hairSpec = darken(hair, -0.48);
  if (style === 'long') {
    hp(0.5 - hairSway, 6.2, 5.2, 13.0, outline);
    hp(1.0 - hairSway, 6.8, 4.2, 12.0, hairDeep);
    hp(1.5 - hairSway, 7.2, 3.4, 11.2, hairShade);
    hp(2.0 - hairSway, 8.8, 2.6, 8.8, hair);
    hp(2.4 - hairSway, 10.2, 1.2, 6.2, hairHi);
    hp(2.6 - hairSway, 11.5, 0.6, 3.0, hairSpec);
    // Individual strand grooves
    hp(1.8 - hairSway, 12.0, 0.5, 5.8, hairDeep);
    hp(3.4 - hairSway, 11.0, 0.5, 6.2, hairDeep);
    // Layered tapered tips
    hp(1.0 - hairSway, 18.6, 1.4, 1.2, outline);
    hp(2.6 - hairSway, 18.2, 2.2, 1.3, outline);
    hp(1.5 - hairSway, 18.2, 0.8, 0.8, hairShade);
    hp(3.2 - hairSway, 17.8, 0.9, 0.8, hair);
  } else if (style === 'ponytail') {
    hp(-0.8 - hairSway, 5.8, 4.4, 9.2, outline);
    hp(-0.2 - hairSway, 6.2, 3.4, 8.2, hairDeep);
    hp(0.2 - hairSway, 6.6, 2.8, 7.2, hairShade);
    hp(0.7 - hairSway, 7.2, 2.0, 5.6, hair);
    hp(1.1 - hairSway, 8.0, 1.0, 3.6, hairHi);
    hp(1.3 - hairSway, 8.8, 0.5, 1.6, hairSpec);
    // Tapered bouncing ponytail tail wisps
    hp(-0.5 - hairSway, 14.0, 1.4, 1.4, outline);
    hp(0.0 - hairSway, 13.8, 0.8, 1.0, hairShade);
    hp(1.2 - hairSway, 14.4, 1.2, 1.0, outline);
    // Detailed ribbon hair tie with trailing bow ends
    hp(1.8, 4.8, 2.6, 2.2, outline);
    hp(2.2, 5.2, 1.8, 1.4, accCol);
    hp(2.4, 5.3, 0.7, 0.6, darken(accCol, -0.32));
    hp(1.0 - hairSway * 0.5, 6.4, 1.0, 2.2, darken(accCol, 0.2));
    hp(0.4 - hairSway * 0.5, 7.0, 0.7, 1.8, accCol);
  } else if (style === 'wavy') {
    hp(0.2 - hairSway, 7.6, 5.0, 10.6, outline);
    hp(0.7 - hairSway, 8.0, 4.0, 9.6, hairDeep);
    hp(1.0 - hairSway, 8.4, 3.4, 8.8, hairShade);
    hp(1.5 - hairSway, 9.6, 2.4, 6.6, hair);
    // Distinct S-wave ridges
    hp(0.4 - hairSway, 10.2, 1.2, 2.2, hair);
    hp(1.6 - hairSway, 12.6, 1.6, 2.4, hairHi);
    hp(0.6 - hairSway, 14.4, 1.3, 2.2, hairShade);
    hp(2.1 - hairSway, 11.2, 0.8, 1.6, hairSpec);
    hp(1.5 - hairSway, 15.8, 0.8, 1.4, hairHi);
    hp(1.0 - hairSway, 17.6, 1.4, 1.0, outline);
    hp(2.8 - hairSway, 17.2, 1.5, 1.0, outline);
  } else if (style === 'bob') {
    hp(0.8, 6.8, 4.4, 8.4, outline);
    hp(1.2, 7.2, 3.6, 7.6, hairDeep);
    hp(1.6, 7.6, 3.0, 6.8, hairShade);
    hp(2.0, 8.4, 2.2, 5.2, hair);
    hp(2.4, 9.2, 0.8, 3.2, hairHi);
    hp(2.6, 9.8, 0.4, 1.4, hairSpec);
    // Curved tucked-in lower edge
    hp(1.8, 14.4, 2.6, 1.0, hairDeep);
  }

  // Back arm (subtle depth)
  const backArmShift = isWalking ? stride * 0.5 : 0;
  hp(11.5 + backArmShift, 13, 2, 4.5, outline);
  hp(12 + backArmShift, 13.5, 1, 3, topShade);
  hp(12 + backArmShift, 16.5, 1, 1, skinShade);

  // Legs + Detailed Shoes (cuffs, stitching, laces, midsole & soles)
  // Back leg
  hp(4 - stride, 18, 4, 4, outline);
  hp(4.5 - stride, 18.5, 3, 2.5, pantsShade);
  hp(5 - stride, 18.5, 1, 2, pants);
  hp(4.5 - stride, 20.5, 3, 0.5, '#2b2434'); // cuff
  hp(4 - stride, 21, 5, 3, outline);
  hp(4.5 - stride, 21.5, 4, 1.5, shoes);
  hp(5 - stride, 21.5, 2, 0.5, shoeHi); // toe highlight
  hp(5.5 - stride, 22.0, 1.5, 0.4, '#d8d0e0'); // lace bar
  hp(4.5 - stride, 23, 4, 0.5, '#d9d3df'); // sneaker sole

  // Front leg
  hp(8 + stride, 18, 4, 4, outline);
  hp(8.5 + stride, 18.5, 3, 2.5, pants);
  hp(9.5 + stride, 18.5, 1.5, 2, pantsHi);
  hp(9.0 + stride, 19.2, 0.5, 1.3, pantsShade); // subtle leg crease
  hp(8.5 + stride, 20.5, 3, 0.5, '#2b2434'); // cuff
  hp(8 + stride, 21, 5, 3, outline);
  hp(8.5 + stride, 21.5, 4, 1.5, shoes);
  hp(9.5 + stride, 21.5, 2, 0.5, shoeHi); // toe highlight
  hp(10 + stride, 21.5, 0.5, 0.5, '#f2edf7'); // lace glint
  hp(10.8 + stride, 21.8, 0.5, 0.4, '#f2edf7'); // lower lace
  hp(8.5 + stride, 23, 4, 0.5, '#ebe6f0'); // sneaker sole
  hp(8.5 + stride, 22.6, 4, 0.4, '#a69fb0'); // midsole stripe

  // Torso (layered jacket/sweater with collar lapels, knit rib texture, pocket, buttons/zipper & belt)
  hp(3, 12, 10, 7, outline);
  hp(3.5, 12.5, 9, 6, top);
  hp(3.5, 12.5, 3, 6, topShade);
  hp(6.5, 12.5, 5, 1.5, topHi); // shoulder highlight
  hp(3.5, 17, 9, 1.5, darken(top, 0.2)); // bottom ribbed hem
  // Ribbed hem vertical stitch marks
  for (let hx = 4.2; hx <= 11.4; hx += 1.4) {
    hp(hx, 17.2, 0.4, 1.1, darken(top, 0.34));
  }
  // Subtle fabric fold / shading on side
  hp(5.2, 14.2, 0.5, 2.2, darken(top, 0.24));
  // Shirt collar / neckline V + lapel fold
  hp(6.6, 12.4, 3.6, 1.1, '#f4efe6');
  hp(7.5, 13, 2, 0.5, skinShade);
  hp(6.5, 13.1, 0.8, 0.9, topHi);
  hp(9.7, 13.1, 0.8, 0.9, topHi);
  // Center jacket seam / brass zipper teeth & buttons
  hp(8.5, 13.5, 0.5, 4.5, darken(top, 0.35));
  hp(9, 13.9, 0.5, 0.5, '#fff3d6');
  hp(9, 15.0, 0.5, 0.5, '#fff3d6');
  hp(9, 16.1, 0.5, 0.5, '#fff3d6');
  // Tiny front pocket with flap & stitch
  hp(9.5, 15.3, 2.6, 2.0, topShade);
  hp(9.8, 15.3, 2.0, 0.5, topHi);
  hp(10.5, 15.7, 0.5, 0.4, '#ffe89c'); // pocket button
  // Subtle belt buckle peeking at waist + rivets
  hp(5.8, 17.5, 4.4, 0.6, '#3b2c2e');
  hp(7.8, 17.4, 1.2, 0.8, '#f0c75e');
  hp(8.1, 17.5, 0.5, 0.4, '#fff7cc');

  // Front arm swinging with rolled cuff, stripe & tiny hand highlight
  const armShift = isWalking ? -stride * 0.65 : 0;
  hp(4.5 + armShift, 13, 3.5, 5, outline);
  hp(5 + armShift, 13.5, 2.5, 3.5, topShade);
  hp(5.5 + armShift, 14, 1.5, 2.5, top);
  hp(5 + armShift, 15.6, 2.5, 0.5, darken(top, 0.25)); // sleeve fold
  hp(5 + armShift, 16.5, 2.5, 0.5, topHi); // sleeve cuff
  hp(5.5 + armShift, 17, 1.5, 1, skin);
  hp(6 + armShift, 17, 0.5, 0.5, skinHi);

  // Head outline & sculpted base
  hp(2, 2, 12, 11, outline);
  hp(2.5, 2.5, 11, 10, skin);
  // Left cheek/temple shade + forehead soft highlight
  hp(2.5, 2.5, 2, 10, skinShade);
  hp(6.5, 3.5, 5, 1, skinHi);
  // Cute visible ear on side
  hp(3.5, 7, 1.5, 2.5, outline);
  hp(4, 7.5, 1, 1.5, skin);
  hp(4, 8, 0.5, 0.5, blush);
  // Neck/chin shadow
  hp(4, 12, 8, 1, outline);
  hp(6.5, 11.5, 4, 0.5, skinShade);

  // Delicate eyebrows
  hp(6.5, 5.8, 2.2, 0.6, hairShade);
  hp(10.5, 5.8, 2.2, 0.6, hairShade);

  // Eyes (facing right) with crisp 3-tone iris, highlight, eyelashes & blinking
  if (isBlinking) {
    hp(6.5, 8, 2.5, 0.8, '#1f1826');
    hp(10.5, 8, 2.5, 0.8, '#1f1826');
    hp(6.5, 8.5, 0.5, 0.4, '#1f1826');
    hp(12.5, 8.5, 0.5, 0.4, '#1f1826');
  } else {
    // Upper lash bar
    hp(6.5, 6.7, 2.5, 0.6, '#1c1522');
    hp(10.5, 6.7, 2.5, 0.6, '#1c1522');
    // Dark pupil + bottom lighter iris band
    hp(7, 7, 2, 2, '#1f1826');
    hp(11, 7, 2, 2, '#1f1826');
    hp(7, 8.5, 2, 0.5, '#594a69');
    hp(11, 8.5, 2, 0.5, '#594a69');
    // Crisp specular sparkles
    hp(7.2, 7.2, 0.7, 0.7, '#ffffff');
    hp(11.2, 7.2, 0.7, 0.7, '#ffffff');
    hp(8.3, 8.3, 0.4, 0.4, '#ffffff');
    hp(12.3, 8.3, 0.4, 0.4, '#ffffff');
  }

  // Tiny sculpted nose pixel
  hp(9.5, 8.5, 0.8, 0.8, skinShade);

  // Soft two-pixel rosy blush
  hp(5.5, 9.2, 1.5, 0.8, blush);
  hp(11.5, 9.2, 1.5, 0.8, blush);
  hp(5.5, 9.2, 0.6, 0.4, '#ffd4db');

  // Cute tiny smile
  hp(8.5, 10.2, 2.2, 0.6, '#b66e6e');
  hp(9, 10.6, 1.2, 0.4, '#d98a8a');

  // Ultra-detailed multi-tone hair front/top depending on style
  if (style === 'buzz') {
    hp(2.2, 1.8, 11.6, 2.9, outline);
    hp(2.8, 2.3, 10.4, 2.2, hair);
    hp(2.8, 4.2, 2.0, 3.2, hairDeep);
    hp(3.2, 4.4, 1.4, 2.6, hairShade);
    // Subtle stippled fade texture
    for (let bx = 3.5; bx < 12.2; bx += 1.5) {
      hp(bx, 3.9, 0.7, 0.5, hairShade);
      hp(bx + 0.5, 2.7, 0.5, 0.4, hairHi);
    }
    hp(5.0, 2.3, 4.2, 0.7, hairHi);
    hp(6.2, 2.4, 1.8, 0.4, hairSpec);
  } else if (style === 'short') {
    hp(1.3, 0.6, 13.4, 3.8, outline);
    hp(2.0, 1.2, 12.0, 3.3, hairDeep);
    hp(2.4, 1.4, 11.2, 2.9, hair);
    hp(2.3, 4.2, 3.0, 4.4, hair);
    hp(2.6, 4.6, 1.5, 3.8, hairShade);
    // Sideburn taper
    hp(4.6, 6.2, 0.9, 2.4, hairShade);
    // Layered spiky textured bangs & cowlick tuft
    hp(5.2, 3.6, 2.6, 1.5, hair);
    hp(7.4, 3.8, 2.4, 1.6, hair);
    hp(9.4, 3.8, 3.8, 1.9, hair);
    hp(11.4, 4.8, 1.2, 1.2, hairShade);
    hp(6.8, 4.7, 1.0, 0.8, hairShade);
    hp(10.0, 4.9, 0.9, 0.8, hair);
    // Crown flyaway tuft
    hp(6.0, 0.1, 2.0, 1.0, outline);
    hp(6.5, 0.4, 1.4, 0.8, hair);
    hp(6.8, 0.5, 0.6, 0.4, hairHi);
    // Multi-layered glossy hair shine arc & strand grooves
    hp(4.6, 1.9, 4.8, 0.8, hairHi);
    hp(5.6, 2.0, 2.2, 0.4, hairSpec);
    hp(10.0, 2.3, 1.8, 0.6, hairHi);
    hp(4.5, 3.0, 0.7, 1.4, hairDeep);
    hp(7.9, 3.3, 0.7, 1.5, hairDeep);
    hp(10.6, 3.4, 0.6, 1.2, hairDeep);
    hp(12.2, 4.4, 0.7, 1.4, hairHi);
  } else if (style === 'curly') {
    // Rich voluminous cloud of distinct tight curls
    hp(0.4, -0.5, 15.2, 4.8, outline);
    hp(1.0, 0.2, 14.0, 4.4, hairDeep);
    hp(1.4, 0.6, 13.0, 3.8, hair);
    // Individual puffy curl bumps around crown
    hp(2.2, -0.9, 2.8, 2.0, outline);
    hp(2.6, -0.4, 2.0, 1.4, hair);
    hp(6.0, -1.2, 3.2, 2.2, outline);
    hp(6.5, -0.7, 2.2, 1.6, hair);
    hp(10.2, -0.7, 2.6, 1.8, outline);
    hp(10.6, -0.2, 1.8, 1.2, hair);
    // Side curl cascades
    hp(0.5, 2.8, 4.4, 6.8, outline);
    hp(1.0, 3.2, 3.6, 6.0, hair);
    hp(1.4, 3.8, 1.6, 4.8, hairShade);
    hp(0.7, 5.2, 1.4, 1.5, hair);
    hp(1.8, 7.2, 1.4, 1.5, hairDeep);
    // Right temple curl framing face
    hp(10.8, 2.2, 3.8, 3.4, hair);
    hp(12.4, 3.8, 1.6, 1.6, hairShade);
    hp(11.4, 4.2, 1.2, 1.2, hair);
    // Deep coil shadows & bright specular highlights
    hp(3.0, 0.1, 1.4, 0.8, hairSpec);
    hp(7.0, -0.3, 1.6, 0.8, hairSpec);
    hp(10.8, 0.3, 1.1, 0.6, hairHi);
    hp(3.6, 1.2, 1.8, 0.9, hairHi);
    hp(7.2, 1.1, 1.8, 0.8, hairHi);
    hp(9.8, 2.0, 1.8, 0.8, hairHi);
    hp(2.2, 2.2, 1.0, 1.0, hairDeep);
    hp(5.4, 3.8, 1.6, 1.1, hairDeep);
    hp(8.4, 3.8, 1.6, 1.1, hairDeep);
    hp(1.6, 4.6, 0.9, 0.9, hairHi);
    hp(12.2, 3.0, 0.9, 0.9, hairSpec);
  } else if (style === 'bun') {
    // High voluminous sculpted bun with swirl & scrunchie ribbon
    hp(-0.6, 0.3, 5.2, 5.0, outline);
    hp(0.0, 0.8, 4.0, 4.0, hairDeep);
    hp(0.4, 1.2, 3.2, 3.2, hair);
    // Swirl depth arcs inside bun
    hp(0.9, 1.6, 1.4, 1.2, hairHi);
    hp(1.1, 1.8, 0.6, 0.6, hairSpec);
    hp(0.8, 3.1, 1.8, 0.7, hairShade);
    hp(2.4, 2.2, 0.8, 1.4, hairDeep);
    // Decorative pleated scrunchie with tails
    hp(2.6, 3.8, 1.6, 1.4, outline);
    hp(2.9, 4.0, 1.0, 1.0, accCol);
    hp(3.0, 4.1, 0.5, 0.4, darken(accCol, -0.35));
    // Sleek pulled-back crown + delicate face-framing tendrils
    hp(1.8, 0.8, 12.4, 4.2, outline);
    hp(2.3, 1.3, 11.4, 3.4, hairDeep);
    hp(2.6, 1.5, 10.8, 3.0, hair);
    hp(2.4, 4.3, 3.0, 5.0, hair);
    hp(3.2, 4.8, 1.2, 4.2, hairShade);
    hp(4.6, 5.6, 0.8, 2.6, hair); // wispy cheek tendril
    hp(5.4, 3.8, 5.2, 1.2, hair);
    hp(9.2, 3.8, 3.8, 1.4, hair);
    hp(11.8, 4.6, 0.8, 2.0, hairShade); // delicate front wisp
    hp(5.2, 1.9, 4.4, 0.8, hairHi);
    hp(6.2, 2.0, 2.0, 0.4, hairSpec);
    hp(7.2, 3.2, 0.6, 1.3, hairDeep);
    hp(10.0, 2.3, 1.6, 0.6, hairHi);
  } else if (style === 'long') {
    hp(1.4, 0.6, 13.2, 4.4, outline);
    hp(2.1, 1.2, 11.8, 3.5, hairDeep);
    hp(2.5, 1.4, 11.0, 3.2, hair);
    // Long flowing side-locks framing cheek
    hp(2.3, 4.0, 3.2, 8.2, hair);
    hp(2.8, 4.5, 1.4, 7.2, hairShade);
    hp(3.2, 5.5, 0.8, 4.5, hairHi);
    hp(3.4, 6.5, 0.4, 2.0, hairSpec);
    // Straight sleek bangs with crisp center part
    hp(5.0, 3.7, 3.4, 1.6, hair);
    hp(8.8, 3.7, 4.2, 1.6, hair);
    hp(8.3, 3.6, 0.6, 1.0, skinShade); // delicate parting glimpse
    hp(12.0, 4.8, 1.0, 2.2, hairShade);
    hp(12.2, 6.4, 0.7, 1.6, hair);
    // Strand separation grooves
    hp(5.7, 3.3, 0.5, 1.7, hairDeep);
    hp(7.1, 3.5, 0.5, 1.6, hairDeep);
    hp(10.4, 3.4, 0.5, 1.7, hairDeep);
    // Glossy anime-inspired angel halo shine band
    hp(4.4, 1.9, 5.0, 0.8, hairHi);
    hp(5.4, 2.0, 2.4, 0.4, hairSpec);
    hp(10.2, 2.2, 2.0, 0.6, hairHi);
    hp(10.8, 2.3, 0.8, 0.3, hairSpec);
  } else if (style === 'wavy') {
    hp(1.1, 0.4, 13.8, 4.6, outline);
    hp(1.8, 1.1, 12.4, 3.6, hairDeep);
    hp(2.1, 1.3, 11.8, 3.3, hair);
    // Lush S-curve wavy side locks with highlighted crests
    hp(1.9, 4.2, 3.3, 7.6, hair);
    hp(1.2, 5.6, 1.4, 2.4, hair);
    hp(2.3, 8.0, 1.6, 2.4, hairShade);
    hp(1.5, 10.2, 1.4, 1.8, hair);
    hp(3.1, 5.9, 0.9, 2.2, hairHi);
    hp(3.2, 6.4, 0.5, 1.1, hairSpec);
    hp(2.8, 9.2, 0.8, 1.4, hairHi);
    // Soft wavy curtain bangs
    hp(5.0, 3.5, 3.6, 1.6, hair);
    hp(8.7, 3.3, 4.2, 1.7, hair);
    hp(6.7, 4.3, 1.3, 0.9, hairHi);
    hp(11.4, 4.4, 1.4, 2.0, hairShade);
    hp(12.2, 5.8, 1.0, 1.6, hair);
    hp(6.2, 3.3, 0.5, 1.5, hairDeep);
    hp(9.8, 3.4, 0.5, 1.6, hairDeep);
    hp(4.2, 1.8, 3.4, 0.8, hairHi);
    hp(5.0, 1.9, 1.4, 0.4, hairSpec);
    hp(8.9, 2.0, 2.6, 0.7, hairHi);
    hp(9.5, 2.1, 1.0, 0.3, hairSpec);
  } else if (style === 'bob') {
    hp(1.3, 0.6, 13.4, 4.4, outline);
    hp(2.0, 1.2, 12.0, 3.5, hairDeep);
    hp(2.3, 1.4, 11.4, 3.2, hair);
    // Classic rounded chin-length bob curving inward
    hp(1.9, 4.2, 3.4, 6.2, hair);
    hp(2.5, 9.2, 3.0, 1.6, hairDeep);
    hp(2.9, 9.0, 2.4, 1.2, hairShade);
    hp(2.4, 5.0, 1.0, 3.8, hairHi);
    hp(2.6, 5.6, 0.5, 1.8, hairSpec);
    // Thick crisp blunt bangs with subtle shine notches
    hp(4.9, 3.5, 7.9, 1.8, hair);
    hp(5.2, 4.8, 7.2, 0.7, hairDeep);
    hp(6.2, 3.7, 1.6, 0.7, hairHi);
    hp(9.4, 3.7, 1.6, 0.7, hairHi);
    hp(7.8, 3.5, 0.5, 1.6, hairDeep);
    hp(4.5, 1.9, 5.6, 0.8, hairHi);
    hp(5.8, 2.0, 2.4, 0.4, hairSpec);
  } else if (style === 'ponytail') {
    // Sleek pulled-back crown (no loose side curtains) with combed strands
    hp(1.6, 0.7, 12.8, 3.8, outline);
    hp(2.2, 1.3, 11.6, 3.0, hairDeep);
    hp(2.5, 1.5, 11.0, 2.8, hair);
    hp(2.3, 3.9, 2.3, 3.6, hair);
    hp(2.7, 4.3, 1.1, 2.8, hairShade);
    // Subtle combed-back diagonal tension lines
    hp(4.0, 1.9, 5.6, 0.7, hairHi);
    hp(5.2, 2.0, 2.4, 0.4, hairSpec);
    hp(4.6, 2.9, 4.6, 0.5, hairDeep);
    hp(6.0, 3.6, 3.8, 0.5, hairShade);
    hp(10.0, 2.2, 2.2, 0.6, hairHi);
    hp(11.3, 3.6, 1.6, 1.2, hair);
    // Delicate temple wisp
    hp(11.8, 4.6, 0.7, 1.6, hairShade);
  }

  // Ultra-detailed Multi-Tone Accessories
  if (acc === 'glasses') {
    const frameCol = accCol || '#2b2434';
    const frameHi = darken(frameCol, -0.35);
    // Outer rims & bridge
    hp(5.8, 5.8, 4.2, 0.8, outline);
    hp(5.8, 9.0, 4.2, 0.8, outline);
    hp(9.7, 7.0, 1.0, 0.8, outline);
    hp(10.2, 5.8, 3.4, 0.8, outline);
    hp(10.2, 9.0, 3.4, 0.8, outline);
    hp(5.8, 5.8, 0.8, 4.0, outline);
    hp(9.2, 5.8, 0.8, 4.0, outline);
    hp(10.2, 5.8, 0.8, 4.0, outline);
    hp(12.8, 5.8, 0.8, 4.0, outline);
    // Colored frame inner highlight
    hp(6.2, 6.0, 3.4, 0.4, frameCol);
    hp(10.5, 6.0, 2.8, 0.4, frameCol);
    hp(6.2, 6.0, 1.2, 0.3, frameHi);
    hp(10.5, 6.0, 1.0, 0.3, frameHi);
    // Temple arm to ear + hinge rivet
    hp(3.0, 6.9, 3.0, 0.8, outline);
    hp(3.4, 7.1, 2.4, 0.4, frameCol);
    hp(5.6, 6.6, 0.5, 0.5, '#ffd85b');
    // Subtle cyan glass tint & diagonal dual glints
    hp(6.5, 6.6, 2.7, 2.4, 'rgba(180,235,255,0.20)');
    hp(10.9, 6.6, 2.0, 2.4, 'rgba(180,235,255,0.20)');
    hp(6.7, 6.7, 0.9, 0.6, 'rgba(255,255,255,0.75)');
    hp(7.3, 7.3, 0.6, 0.5, 'rgba(255,255,255,0.45)');
    hp(11.1, 6.7, 0.8, 0.6, 'rgba(255,255,255,0.75)');
    hp(11.6, 7.3, 0.5, 0.5, 'rgba(255,255,255,0.45)');
  } else if (acc === 'beanie') {
    const accDark = darken(accCol, 0.30);
    const accDeep = darken(accCol, 0.44);
    const accHi = darken(accCol, -0.28);
    // Slouchy knit dome with layered shading
    hp(1.4, -0.6, 13.2, 4.9, outline);
    hp(2.1, 0.0, 11.8, 3.6, accCol);
    hp(2.1, 0.0, 3.0, 3.6, accDark);
    hp(3.8, 0.3, 5.4, 0.9, accHi);
    hp(4.6, 0.4, 2.6, 0.5, '#ffffff');
    // Knit crown seams
    for (let kx = 3.2; kx <= 12.2; kx += 2.2) {
      hp(kx, 0.4, 0.5, 2.6, accDark);
    }
    // Folded ribbed cuff
    hp(1.6, 2.8, 12.8, 2.3, outline);
    hp(2.0, 3.0, 12.0, 1.9, accDark);
    for (let kx = 2.6; kx <= 12.8; kx += 1.6) {
      hp(kx, 3.1, 0.8, 1.7, accCol);
      hp(kx + 0.8, 3.1, 0.6, 1.7, accDeep);
    }
    // Fluffy textured pom-pom
    hp(6.1, -2.1, 3.8, 2.6, outline);
    hp(6.6, -1.7, 2.8, 1.9, '#fff5e0');
    hp(7.0, -1.5, 1.4, 0.8, '#ffffff');
    hp(8.0, -0.6, 1.2, 0.7, '#e6d8be');
  } else if (acc === 'cap') {
    const accDark = darken(accCol, 0.28);
    const accDeep = darken(accCol, 0.42);
    const accHi = darken(accCol, -0.30);
    // Dome crown with panels & top button
    hp(1.5, 0.4, 13.0, 3.7, outline);
    hp(2.1, 1.0, 11.8, 2.8, accCol);
    hp(2.1, 1.0, 3.0, 2.8, accDark);
    hp(4.2, 1.2, 4.8, 0.8, accHi);
    hp(5.2, 1.3, 2.2, 0.4, '#ffffff');
    // Panel seam + tiny front emblem
    hp(6.8, 0.8, 0.5, 2.8, accDeep);
    hp(9.8, 1.6, 1.4, 1.2, '#fff5d6');
    hp(10.2, 1.9, 0.6, 0.6, accCol);
    // Top crown button
    hp(6.5, 0.0, 1.4, 0.8, outline);
    hp(6.8, 0.2, 0.8, 0.5, accHi);
    // Curved shaded visor
    hp(8.6, 2.8, 8.0, 2.2, outline);
    hp(9.2, 3.2, 6.8, 1.3, accDark);
    hp(9.4, 3.2, 4.4, 0.5, accCol);
    hp(10.4, 3.3, 2.4, 0.3, accHi);
  } else if (acc === 'captain') {
    // Deluxe White & Navy Officer's Captain Hat with gold braids, cord & anchor badge
    hp(0.8, -1.6, 14.4, 4.8, outline);
    // Flared crisp white crown with subtle cool shadow
    hp(1.3, -1.1, 13.4, 3.1, '#eef3fa');
    hp(1.3, -1.1, 3.2, 3.1, '#cbd6e6');
    hp(2.4, -0.9, 8.4, 1.0, '#ffffff');
    hp(4.2, -0.8, 4.2, 0.5, '#ffffff');
    // Subtle gold piping along top crown edge
    hp(1.6, -1.0, 12.8, 0.4, '#ffd24c');
    // Rich dark navy cap band with braided gold chin-cord
    hp(1.6, 1.7, 12.8, 1.9, outline);
    hp(2.0, 1.9, 12.0, 1.5, '#162442');
    hp(2.4, 2.0, 11.2, 0.5, '#263c69');
    // Gold cord + side brass buttons
    hp(2.2, 2.7, 11.6, 0.5, '#e8b93a');
    hp(3.2, 2.5, 0.8, 0.8, '#ffe680');
    hp(12.0, 2.5, 0.8, 0.8, '#ffe680');
    // Intricate embroidered gold anchor emblem on center front
    hp(6.6, -0.4, 2.8, 2.4, '#162442');
    hp(7.0, -0.2, 2.0, 2.0, '#ffd24c');
    hp(7.4, 0.0, 1.2, 0.5, '#fff4bd');
    hp(7.7, 0.4, 0.6, 1.1, '#162442'); // anchor stem detail
    hp(7.2, 1.2, 1.6, 0.4, '#ffe680'); // anchor fluke
    // Laurel gold sparks flanking emblem
    hp(5.6, 0.4, 0.8, 0.5, '#f0be40');
    hp(9.6, 0.4, 0.8, 0.5, '#f0be40');
    // Glossy patent-leather dark visor with gold "scrambled eggs" trim
    hp(8.4, 3.0, 8.2, 2.2, outline);
    hp(8.9, 3.4, 7.2, 1.3, '#0f1626');
    hp(9.6, 3.5, 4.4, 0.5, '#466196');
    hp(10.6, 3.5, 2.0, 0.3, '#9ec0ff');
    // Tiny gold leaf accents on visor edge
    hp(13.2, 3.8, 1.6, 0.5, '#ffd24c');
    hp(11.6, 4.1, 1.2, 0.4, '#e6b232');
  } else if (acc === 'bow') {
    const accDark = darken(accCol, 0.28);
    const accHi = darken(accCol, -0.34);
    // Large sculpted pleated bow with ribbon tails
    hp(1.2, 0.2, 7.6, 3.8, outline);
    // Left loop
    hp(1.8, 0.8, 2.8, 2.6, accCol);
    hp(2.1, 1.0, 1.4, 0.8, accHi);
    hp(2.0, 2.4, 2.2, 0.6, accDark);
    hp(3.2, 1.7, 1.0, 0.5, accDark); // pleat crease
    // Right loop
    hp(5.4, 0.8, 2.8, 2.6, accCol);
    hp(5.8, 1.0, 1.4, 0.8, accHi);
    hp(5.6, 2.4, 2.2, 0.6, accDark);
    hp(5.6, 1.7, 1.0, 0.5, accDark); // pleat crease
    // Satin knot center with pearl/gold glint
    hp(4.2, 1.2, 1.6, 1.8, outline);
    hp(4.5, 1.4, 1.0, 1.4, '#ffe699');
    hp(4.6, 1.5, 0.5, 0.6, '#ffffff');
    // Hanging angled ribbon tails
    hp(2.4, 3.6, 1.4, 2.0, outline);
    hp(2.7, 3.6, 0.8, 1.7, accCol);
    hp(5.8, 3.6, 1.4, 2.0, outline);
    hp(6.1, 3.6, 0.8, 1.7, accDark);
  } else if (acc === 'crown') {
    // Royal jeweled crown with velvet inner lining & filigree tips
    hp(3.2, -2.8, 9.6, 5.2, outline);
    // Inner crimson velvet cushion
    hp(4.4, -0.4, 7.2, 2.2, '#a61c3c');
    hp(5.2, -0.2, 5.6, 0.8, '#d9385a');
    // Gold prongs / spires
    hp(3.8, -1.6, 1.8, 3.4, '#ffd24c');
    hp(6.8, -2.6, 2.4, 4.4, '#ffe066');
    hp(10.4, -1.6, 1.8, 3.4, '#ffd24c');
    // Specular pearl tips
    hp(4.1, -2.2, 1.2, 1.0, '#fff7cc');
    hp(7.3, -3.2, 1.4, 1.2, '#ffffff');
    hp(10.7, -2.2, 1.2, 1.0, '#fff7cc');
    // Detailed gold base band with bevel
    hp(3.8, 0.6, 8.4, 1.6, '#d48d1e');
    hp(4.0, 0.8, 8.0, 0.7, '#ffe074');
    // Sparkling royal jewels (ruby, sapphire, emerald)
    hp(7.3, -1.0, 1.4, 1.4, '#ff2e63');
    hp(7.5, -0.9, 0.5, 0.5, '#ffd4e0');
    hp(4.6, 0.8, 1.0, 1.0, '#3be0ff');
    hp(4.8, 0.9, 0.4, 0.4, '#e0fbff');
    hp(10.4, 0.8, 1.0, 1.0, '#44f08e');
    hp(10.6, 0.9, 0.4, 0.4, '#e6fff0');
  } else if (acc === 'scarf') {
    const accDark = darken(accCol, 0.28);
    const accHi = darken(accCol, -0.32);
    // Cozy wrapped plaid knit scarf with animated-feeling fringe
    hp(2.5, 11.6, 11.0, 2.8, outline);
    hp(3.1, 12.0, 9.8, 2.0, accCol);
    hp(3.4, 12.2, 9.2, 0.6, accHi);
    // Woven stripe pattern
    for (let sx = 4.0; sx <= 11.5; sx += 2.2) {
      hp(sx, 12.0, 0.8, 2.0, accDark);
      hp(sx + 0.2, 12.7, 0.4, 0.5, '#fff5d6');
    }
    // Hanging front scarf tail with stripes & tassels
    hp(9.5, 13.8, 2.9, 4.2, outline);
    hp(10.0, 14.0, 1.9, 3.3, accCol);
    hp(10.0, 15.0, 1.9, 0.6, accDark);
    hp(10.0, 16.2, 1.9, 0.6, '#fff5d6');
    // Delicate fringe tassels
    hp(9.9, 17.3, 0.5, 0.8, accHi);
    hp(10.7, 17.3, 0.5, 0.9, accDark);
    hp(11.4, 17.3, 0.5, 0.8, accHi);
  } else if (acc === 'catears') {
    // Fluffy detailed cat ears with outer fur, inner pink tuft & ear notch highlight
    // Left ear
    hp(2.2, -2.0, 4.0, 4.0, outline);
    hp(2.7, -1.3, 3.0, 3.0, hair);
    hp(3.0, -1.0, 1.0, 1.8, hairHi);
    hp(3.4, -0.4, 1.7, 1.9, accCol);
    hp(3.7, 0.0, 0.8, 0.9, darken(accCol, -0.35));
    hp(3.2, 0.8, 0.9, 0.6, '#fff5f7'); // inner ear fluff
    // Right ear
    hp(9.6, -2.0, 4.0, 4.0, outline);
    hp(10.1, -1.3, 3.0, 3.0, hair);
    hp(10.4, -1.0, 1.0, 1.8, hairHi);
    hp(10.8, -0.4, 1.7, 1.9, accCol);
    hp(11.1, 0.0, 0.8, 0.9, darken(accCol, -0.35));
    hp(10.6, 0.8, 0.9, 0.6, '#fff5f7'); // inner ear fluff
  }

  ctx.restore();

  if (showName && char.name) {
    drawNameTag(ctx, char.name, nameOffsetX, -25.8 * scale + nameOffsetY - (bob < 0 ? 1 : 0));
  }

  ctx.restore();
}

export function drawNameTag(ctx, name, x, y) {
  ctx.save();
  ctx.font = '400 11px "Tiny5", "Press Start 2P", "Pixelify Sans", monospace';
  const tw = ctx.measureText(name).width;
  const pxPad = 5;
  const rw = Math.round(tw + pxPad * 2);
  const rh = 15;
  const rx = Math.round(x - rw / 2);
  const ry = Math.round(y - rh);

  // Subtle dark pill behind name so it never blends or looks messy
  ctx.fillStyle = 'rgba(20, 15, 32, 0.78)';
  ctx.fillRect(rx, ry, rw, rh);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = 1;
  ctx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(name, Math.round(x), Math.round(ry + rh / 2 + 0.5));
  ctx.restore();
}

/**
 * Draws the opening / final teal & coral pixel gift box.
 */
export function drawGiftBox(ctx, cx, cy, scale = 4, openProgress = 0) {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(cx), Math.round(cy));
  ctx.scale(scale, scale);

  const outline = '#1b1a29';
  const teal = '#3fa898';
  const tealHi = '#63d0bc';
  const tealSh = '#2c7c70';
  const coral = '#f0826f';
  const coralHi = '#ffad9c';
  const coralSh = '#c75948';

  // Box base
  px(ctx, -14, -6, 28, 20, outline);
  px(ctx, -13, -5, 26, 18, teal);
  px(ctx, -13, -5, 4, 18, tealHi);
  px(ctx, 9, -5, 4, 18, tealSh);
  px(ctx, -13, 10, 26, 3, tealSh);

  // Vertical ribbon on base
  px(ctx, -3, -5, 6, 18, outline);
  px(ctx, -2, -5, 4, 18, coral);
  px(ctx, -2, -5, 1, 18, coralHi);
  px(ctx, 1, -5, 1, 18, coralSh);

  // Dark inside opening when lid lifts
  if (openProgress > 0.05) {
    px(ctx, -13, -6, 26, 4, '#ffe59c');
    px(ctx, -11, -5, 22, 2, '#fff8dc');
  }

  // Lid group (lifts & tilts with openProgress)
  ctx.save();
  const lidLift = -openProgress * 12;
  const lidTilt = -openProgress * 0.25;
  ctx.translate(-14 * openProgress * 0.2, -9 + lidLift);
  ctx.rotate(lidTilt);

  // Ribbon bow
  px(ctx, -8, -8, 16, 7, outline);
  px(ctx, -7, -7, 6, 5, coral);
  px(ctx, -6, -6, 4, 2, coralHi);
  px(ctx, 1, -7, 6, 5, coral);
  px(ctx, 2, -6, 4, 2, coralHi);
  px(ctx, -2, -6, 4, 5, coralSh);
  px(ctx, -1, -5, 2, 3, coralHi);

  // Lid body
  px(ctx, -16, -2, 32, 7, outline);
  px(ctx, -15, -1, 30, 5, tealHi);
  px(ctx, -15, 2, 30, 2, teal);
  px(ctx, -3, -1, 6, 5, coral);
  px(ctx, -2, -1, 2, 5, coralHi);

  ctx.restore();
  ctx.restore();
}

/**
 * Draws a cute pixel-art photo placeholder matching the demo's mountain + sun + couple + heart scene.
 */
export function drawScenePlaceholder(canvas, season, char1, char2) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.imageSmoothingEnabled = false;

  const palettes = {
    winter: {
      skyTop: '#6b83b8',
      skyBot: '#c6d6ee',
      sun: '#fff2a6',
      m1: '#596378',
      m2: '#8996ad',
      ground: '#dce5f2',
      groundHi: '#edf3fa',
      snow: true
    },
    spring: {
      skyTop: '#61a4dc',
      skyBot: '#cde7f7',
      sun: '#ffe378',
      m1: '#6e7688',
      m2: '#959db0',
      ground: '#8bd665',
      groundHi: '#a9e67f',
      snow: false
    },
    summer: {
      skyTop: '#67b0e4',
      skyBot: '#d9effa',
      sun: '#ffeb82',
      m1: '#707b8f',
      m2: '#99a5b8',
      ground: '#95de68',
      groundHi: '#b4ee85',
      snow: false
    },
    autumn: {
      skyTop: '#e38c67',
      skyBot: '#f5cfa2',
      sun: '#fff1a8',
      m1: '#72667a',
      m2: '#9d8c9c',
      ground: '#cfa35e',
      groundHi: '#e3bb74',
      snow: false
    }
  };
  const p = palettes[season] || palettes.spring;

  // Sky gradient (banded pixel style)
  const bands = 10;
  for (let i = 0; i < bands; i++) {
    const t = i / (bands - 1);
    ctx.fillStyle = lerpHex(p.skyTop, p.skyBot, t);
    ctx.fillRect(0, Math.floor((h * 0.65 * i) / bands), w, Math.ceil((h * 0.65) / bands) + 2);
  }

  // Pixel Sun
  const sx = Math.round(w * 0.7);
  const sy = Math.round(h * 0.2);
  const sr = Math.round(w * 0.065);
  ctx.fillStyle = p.sun;
  ctx.beginPath();
  ctx.arc(sx, sy, sr, 0, Math.PI * 2);
  ctx.fill();

  // Mountains
  ctx.fillStyle = p.m2;
  ctx.beginPath();
  ctx.moveTo(w * 0.28, h * 0.66);
  ctx.lineTo(w * 0.54, h * 0.34);
  ctx.lineTo(w * 0.84, h * 0.66);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = p.m1;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.66);
  ctx.lineTo(w * 0.22, h * 0.39);
  ctx.lineTo(w * 0.5, h * 0.66);
  ctx.closePath();
  ctx.fill();

  // Ground
  ctx.fillStyle = p.ground;
  ctx.fillRect(0, Math.round(h * 0.65), w, Math.ceil(h * 0.35));
  ctx.fillStyle = p.groundHi;
  ctx.fillRect(0, Math.round(h * 0.65), w, Math.max(4, Math.round(h * 0.03)));

  // Optional snowflakes
  if (p.snow) {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 24; i++) {
      const fx = ((i * 73) % 100) / 100 * w;
      const fy = ((i * 41) % 62) / 100 * h;
      ctx.fillRect(fx, fy, 4, 4);
    }
  }

  // Tiny couple standing in the meadow
  const sc = Math.max(1.2, w / 220);
  const cy = h * 0.84;
  drawCharacter(ctx, char1, { x: w * 0.455, y: cy, scale: sc, facing: 1 });
  drawCharacter(ctx, char2, { x: w * 0.535, y: cy, scale: sc, facing: -1 });

  // Floating pink pixel heart above couple
  const hx = Math.round(w * 0.495);
  const hy = Math.round(cy - 30 * sc);
  const u = Math.max(2, Math.round(sc * 1.4));
  const heart = [
    '0110110',
    '1111111',
    '1111111',
    '0111110',
    '0011100',
    '0001000'
  ];
  ctx.fillStyle = '#ff6b98';
  heart.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) {
      if (row[rx] === '1') {
        ctx.fillRect(hx + (rx - 3.5) * u, hy + ry * u, u, u);
      }
    }
  });
}

function lerpHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ar = (pa >> 16) & 255, ag = (pa >> 8) & 255, ab = pa & 255;
  const br = (pb >> 16) & 255, bg = (pb >> 8) & 255, bb = pb & 255;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return `rgb(${r},${g},${bl})`;
}

/**
 * Draw both characters together on a small canvas (used on calendar start cell & admin preview).
 */
export function renderCoupleBadge(canvas, c1, c2, scale = 1.4, opts = {}) {
  const { facing = 1, isWalking = false, walkPhase = 0, frame = 0 } = opts;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = false;
  const midX = canvas.width / 2;
  const baseY = canvas.height - 6;
  const gap = 8.5 * scale;
  if (facing >= 0) {
    drawCharacter(ctx, c2, { x: midX - gap, y: baseY - 1, scale, facing: 1, isWalking, walkPhase, blinkSeed: 0.7, frame });
    drawCharacter(ctx, c1, { x: midX + gap * 0.85, y: baseY, scale, facing: 1, isWalking, walkPhase: walkPhase + 1.4, blinkSeed: 2.1, frame });
  } else {
    drawCharacter(ctx, c1, { x: midX - gap * 0.85, y: baseY, scale, facing: -1, isWalking, walkPhase: walkPhase + 1.4, blinkSeed: 2.1, frame });
    drawCharacter(ctx, c2, { x: midX + gap, y: baseY - 1, scale, facing: -1, isWalking, walkPhase, blinkSeed: 0.7, frame });
  }
}
