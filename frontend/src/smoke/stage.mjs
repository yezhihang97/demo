import { ASH_STYLES, DEFAULT_CONFIG, STICKS, sanitizeConfig } from './catalog.mjs';

const TAU = Math.PI * 2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const finite = (value, fallback) => typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const unit = (value, fallback) => clamp(finite(value, fallback), 0, 1);
const color = (value, fallback) => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value) ? value : fallback;

function tone(hex, alpha) {
  const rgb = hex.slice(1).match(/../g).map((part) => parseInt(part, 16));
  return `rgba(${rgb.join(',')},${alpha})`;
}

function gradient(ctx, x1, y1, x2, y2, colors) {
  const brush = ctx.createLinearGradient(x1, y1, x2, y2);
  colors.forEach(([position, value]) => brush.addColorStop(position, value));
  return brush;
}

function glow(ctx, x, y, radius, hex, alpha) {
  const brush = ctx.createRadialGradient(x, y, 0, x, y, radius);
  brush.addColorStop(0, tone(hex, alpha));
  brush.addColorStop(.35, tone(hex, alpha * .6));
  brush.addColorStop(1, tone(hex, 0));
  ctx.fillStyle = brush;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function line(ctx, a, b, stroke, width = 1) {
  ctx.strokeStyle = stroke;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.stroke();
}

function rounded(ctx, x, y, w, h, radius) {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const backgrounds = {
  tide:    ['#061916', '#163c33', '#081715', '#79c2a5', '#dce5b1', '#142a26'],
  rain:    ['#0d1723', '#24344a', '#091522', '#8ba4c5', '#c0e5c8', '#1b2d3e'],
  mesa:    ['#241914', '#52312b', '#241510', '#d49978', '#ffe4ad', '#402721'],
  aurora:  ['#091a24', '#162c40', '#09131b', '#6fdab5', '#b7d6e6', '#1b3240'],
  orbit:   ['#101222', '#212846', '#111629', '#8f96d6', '#d7deb7', '#252a43'],
  garden:  ['#111a14', '#233923', '#0d1a14', '#a0b975', '#e9ce89', '#203822'],
};

const daylight = {
  tide: ['#204249', '#759890', '#24423e', '#c6e5c1', '#f9ebc5', '#365653'],
  rain: ['#26374f', '#56697e', '#1d3241', '#bac9db', '#dcf1cb', '#2a4b61'],
  mesa: ['#573f3d', '#bf8468', '#573026', '#f2b58c', '#ffeabf', '#6c4135'],
  aurora: ['#25475b', '#699eae', '#233b5b', '#90e7b9', '#e0f7f2', '#416a74'],
  orbit: ['#232741', '#50527e', '#252c46', '#a7b1e7', '#eee9c5', '#3e4468'],
  garden: ['#2b4a35', '#6f8552', '#2e4d3d', '#c4da91', '#f2dea6', '#406943'],
};

function horizon(ctx, w, h, height, rolling, seed, fill) {
  const random = seeded(seed);
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, height);
  const sections = 42;
  for (let i = 1; i <= sections; i += 1) {
    const x = (i / sections) * w;
    const y = height - rolling * (.58 + .26 * Math.cos(i * .24 + seed) + .13 * Math.sin(i * .68) + random() * .13);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function stars(ctx, w, h, horizonY, hex, number, seed) {
  const random = seeded(seed);
  for (let i = 0; i < number; i += 1) {
    const x = random() * w;
    const y = .04 * h + random() * horizonY * .79;
    const brightness = random();
    const radius = brightness > .91 ? 1.3 : .48 + random() * .60;
    ctx.fillStyle = tone(hex, .13 + brightness * .45);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fill();
    if (brightness > .965) {
      line(ctx, [x - 3.6, y], [x + 3.6, y], tone(hex, .37), .7);
      line(ctx, [x, y - 3.5], [x, y + 3.5], tone(hex, .42), .7);
    }
  }
}

function water(ctx, w, h, horizonY, base, reflection, day) {
  const random = seeded(103);
  ctx.fillStyle = gradient(ctx, 0, horizonY, 0, h, [[0, tone(base, .75)], [1, '#060e10']]);
  ctx.fillRect(0, horizonY, w, h - horizonY);
  glow(ctx, w * .49, horizonY, Math.min(w, h) * .42, reflection, day ? .24 : .14);
  for (let i = 0; i < 124; i += 1) {
    const y = horizonY + Math.pow(random(), 1.58) * ((h - horizonY) * .91);
    const distance = (y - horizonY) / (h - horizonY);
    const length = (.018 + random() * .12) * w * (distance + .24);
    const x = random() * w * 1.04 - w * .02;
    const closeness = 1 - Math.abs(x - w / 2) / (w * .53);
    const opacity = (closeness * .38 + .14) * (1 - distance * .8) * (.18 + random() * .58);
    line(ctx, [x, y], [x + length, y], tone(reflection, opacity), .5 + distance * .8);
  }
}

function paintTide(ctx, w, h, horizonY, colors, day) {
  water(ctx, w, h, horizonY, colors[1], colors[3], day);
  const random = seeded(67);
  for (const side of [0, 1]) {
    ctx.beginPath();
    ctx.moveTo(side ? w : 0, horizonY + h * .10);
    for (let i = 0; i < 17; i += 1) {
      const x = (i / 17) * w * (side ? .30 : .34);
      const falloff = 1 - i / 17;
      const bump = Math.sin(i / 3.8) * h * .05 * falloff;
      ctx.lineTo(side ? w - x : x, horizonY - (.025 + random() * .028) * h * falloff - bump);
    }
    ctx.lineTo(side ? w : 0, horizonY + h * .008);
    ctx.closePath();
    ctx.fillStyle = tone(colors[5], .95);
    ctx.fill();
  }
  const lightX = w * .23, lightY = horizonY - h * .036;
  ctx.fillStyle = tone(colors[0], .9);
  ctx.fillRect(lightX - 1.6, lightY, 3.2, h * .024);
  glow(ctx, lightX, lightY, 18, '#f0b674', .68);
  ctx.fillStyle = '#f0b674';
  ctx.fillRect(lightX - 1.6, lightY, 3.2, 1.6);
}

function paintRain(ctx, w, h, horizonY, colors) {
  const random = seeded(113);
  for (let i = 0; i < 58; i += 1) {
    const x = random() * w;
    const y = h * (.31 + random() * .48);
    const radius = (random() * .048 + .014) * Math.min(w, h);
    glow(ctx, x, y, radius * 2, i % 6 === 0 ? '#e4b782' : colors[3], .12 + random() * .24);
  }
  for (let i = 0; i < 84; i += 1) {
    const x = random() * w;
    const y = (.05 + random() * .88) * h;
    const length = .008 * h + random() * .045 * h;
    line(ctx, [x, y], [x - length * .17, y + length], tone(colors[4], .046 + random() * .14));
  }
  for (const x of [.18, .82]) {
    line(ctx, [w * x, 0], [w * x, h], tone(colors[0], .75), 8);
    line(ctx, [w * x + 4, 0], [w * x + 4, h], tone(colors[3], .17), .7);
  }
  line(ctx, [0, horizonY + h * .08], [w, horizonY + h * .08], tone(colors[0], .72), 8);
}

function paintMesa(ctx, w, h, horizonY, colors) {
  const shades = ['#7c4f43', '#604039', '#4b302a', '#38221f', '#281715'];
  glow(ctx, w * .71, horizonY - h * .09, Math.min(w, h) * .32, '#efad73', .46);
  for (let i = 0; i < shades.length; i += 1) {
    horizon(ctx, w, h, horizonY + h * (.04 + i * .068), h * (.095 + i * .019), 567 + i * 45, shades[i]);
  }
  const random = seeded(812);
  for (let i = 0; i < 36; i += 1) {
    const x = random() * w, y = h * .60 + random() * h * .27;
    line(ctx, [x, y], [x + (.015 + random() * .075) * w, y + h * .006], tone(colors[4], .06 + random() * .13), .75);
  }
}

function paintAurora(ctx, w, h, horizonY, colors) {
  for (let ribbon = 0; ribbon < 17; ribbon += 1) {
    ctx.beginPath();
    ctx.moveTo(-40, h * (.23 + ribbon * .008));
    ctx.bezierCurveTo(w * .27, h * (.015 + ribbon * .006), w * .56, h * (.47 + ribbon * .008), w * 1.04, h * (.12 + ribbon * .01));
    ctx.strokeStyle = tone(ribbon > 11 ? '#8bb4df' : '#71dbad', .04 + Math.sin(ribbon * .18) * .12);
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  horizon(ctx, w, h, horizonY + h * .05, h * .24, 88, '#4e6771');
  horizon(ctx, w, h, horizonY + h * .12, h * .17, 47, '#293d4a');
  horizon(ctx, w, h, horizonY + h * .24, h * .15, 35, colors[0]);
}

function paintOrbit(ctx, w, h, horizonY, colors) {
  const size = Math.min(w, h) * .15;
  const px = w * .75, py = h * .31;
  glow(ctx, px, py, size * 2.35, colors[3], .34);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(-.33);
  ctx.beginPath();
  ctx.ellipse(0, 0, size * 1.89, size * .41, 0, 0, TAU);
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = tone(colors[4], .46);
  ctx.stroke();
  const surface = ctx.createRadialGradient(-size * .22, -size * .40, 1, 0, 0, size);
  surface.addColorStop(0, '#b5b2da');
  surface.addColorStop(.42, '#5d679f');
  surface.addColorStop(1, '#181e36');
  ctx.beginPath();
  ctx.arc(0, 0, size, 0, TAU);
  ctx.fillStyle = surface;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, 0, size * 1.89, size * .41, 0, 0, Math.PI);
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = tone(colors[4], .61);
  ctx.stroke();
  ctx.restore();
  horizon(ctx, w, h, horizonY + h * .24, h * .13, 16, '#151a2f');
}

function paintGarden(ctx, w, h, horizonY, colors) {
  const random = seeded(211);
  horizon(ctx, w, h, horizonY + h * .07, h * .13, 2, '#29372a');
  horizon(ctx, w, h, horizonY + h * .18, h * .13, 3, '#122616');
  for (let i = 0; i < 76; i += 1) {
    const side = i % 2 === 0;
    const x = random() * w * .32 + (side ? 0 : w * .68);
    const y = h * (.83 + random() * .18);
    const length = h * (.035 + random() * .18);
    const sway = (random() - .5) * w * .06;
    ctx.strokeStyle = tone(colors[3], .18 + random() * .32);
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + sway * .28, y - length * .58, x + sway, y - length);
    ctx.stroke();
    if (i % 4 === 0) glow(ctx, x + sway, y - length, 6, colors[4], .53);
  }
}

const terrain = { tide: paintTide, rain: paintRain, mesa: paintMesa, aurora: paintAurora, orbit: paintOrbit, garden: paintGarden };

function paintAperture(ctx, w, h, hex) {
  const x = w / 2, y = h * .48;
  const r = Math.min(w * .43, h * .38);
  ctx.strokeStyle = tone(hex, .22);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = tone(hex, .095);
  ctx.beginPath();
  ctx.arc(x, y, r + 13, 0, TAU);
  ctx.stroke();
  for (let i = 0; i < 60; i += 1) {
    const angle = i / 60 * TAU;
    const length = i % 5 === 0 ? 6 : 2.6;
    line(ctx, [x + Math.cos(angle) * (r + 5), y + Math.sin(angle) * (r + 5)],
      [x + Math.cos(angle) * (r + 5 + length), y + Math.sin(angle) * (r + 5 + length)], tone(hex, i % 5 === 0 ? .37 : .20), .7);
  }
  const corner = Math.max(12, Math.min(w, h) * .049);
  const length = 12;
  for (const [px, py, signX, signY] of [[corner, corner, 1, 1], [w - corner, corner, -1, 1], [corner, h - corner, 1, -1], [w - corner, h - corner, -1, -1]]) {
    line(ctx, [px, py], [px + length * signX, py], tone(hex, .29), .9);
    line(ctx, [px, py], [px, py + length * signY], tone(hex, .29), .9);
  }
}

function paintBackground(ctx, w, h, config) {
  const day = config.light === 'day';
  const colors = (day ? daylight : backgrounds)[config.scene];
  const horizonY = h * .62;
  ctx.fillStyle = gradient(ctx, 0, 0, 0, h, [[0, colors[0]], [.61, colors[1]], [1, colors[2]]]);
  ctx.fillRect(0, 0, w, h);
  glow(ctx, w * .50, h * .38, Math.max(w * .71, h * .54), colors[3], day ? .29 : .13);
  if (day) glow(ctx, w * .78, h * .30, Math.min(w, h) * .42, colors[4], .20);
  else if (config.scene !== 'rain' && config.scene !== 'garden') stars(ctx, w, h, horizonY, colors[4], config.scene === 'orbit' ? 180 : 96, 1756);

  terrain[config.scene](ctx, w, h, horizonY, colors, day);
  if (day) {
    ctx.fillStyle = gradient(ctx, 0, 0, 0, h, [[0, tone(colors[4], .07)], [.52, tone(colors[4], .14)], [1, tone(colors[3], .06)]]);
    ctx.fillRect(0, 0, w, h);
  }

  const vignette = ctx.createRadialGradient(w * .5, h * .47, Math.min(w, h) * .18, w * .5, h * .47, Math.hypot(w, h) * .56);
  vignette.addColorStop(0, '#030b0800');
  vignette.addColorStop(1, day ? '#040a0a93' : '#020808dd');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, w, h);
  paintAperture(ctx, w, h, colors[3]);
}

function polygonPoint(t, sides, varied = false) {
  const count = varied ? sides * 2 : sides;
  const step = TAU / count;
  const index = Math.floor(t / step);
  const fraction = (t / step) - index;
  const a = index * step - Math.PI / 2;
  const b = a + step;
  const edge = (i) => !varied || i % 2 === 0 ? 1 : .45;
  return [Math.cos(a) * edge(index) * (1 - fraction) + Math.cos(b) * edge(index + 1) * fraction,
    Math.sin(a) * edge(index) * (1 - fraction) + Math.sin(b) * edge(index + 1) * fraction];
}

function shapePoint(shape, t) {
  const x = Math.cos(t), y = Math.sin(t);
  switch (shape) {
    case 'heart': return [Math.sin(t) ** 3, -(13 * x - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t) + 1.2) / 17];
    case 'star': return polygonPoint(t, 5, true);
    case 'square': return [Math.sign(x) * Math.abs(x) ** .42 * .87, Math.sign(y) * Math.abs(y) ** .42 * .87];
    case 'diamond': return polygonPoint(t, 4);
    case 'triangle': return polygonPoint(t, 3);
    case 'clover': return [x * (.72 + Math.cos(4 * t) * .23), y * (.72 + Math.cos(4 * t) * .23)];
    case 'flower': return [x * (.73 + Math.cos(5 * t) * .24), y * (.73 + Math.cos(5 * t) * .24)];
    case 'cloud': return [x * (.88 + Math.sin(5 * t) * .13), y * (.59 + Math.sin(5 * t) * .11)];
    case 'infinity': return [x, y * x * 1.15];
    case 'swirl': return [Math.cos(t * 2.2) * (t / TAU), Math.sin(t * 2.2) * (t / TAU)];
    case 'moon': {
      const outer = t < Math.PI;
      const v = outer ? t / Math.PI : 2 - t / Math.PI;
      return [Math.sin(v * Math.PI) * (outer ? .94 : .34) - .32, -Math.cos(v * Math.PI)];
    }
    case 'wave': return [t / Math.PI - 1, Math.sin(t * 1.8) * .43];
    default: return [x, y * .73];
  }
}

const ashPalettes = {
  cinder: ['#cbc9b6', '#8c8577', '#e79d6f'],
  sparks: ['#ffc68a', '#ff8460', '#fff2ab'],
  petal: ['#f1adbb', '#da8ca9', '#ffe1de'],
  snow: ['#edfaff', '#b9dced', '#c5d0fb'],
  pixels: ['#bdffc2', '#60db9e', '#4ba789'],
  leaves: ['#d0be70', '#9fac6c', '#83b586'],
  comet: ['#ffffff', '#ffc79a', '#eab4a7'],
  stardust: ['#e2c5ff', '#a49ee5', '#f9eafa'],
  rain: ['#dbf8ff', '#87bced', '#829aed'],
  confetti: ['#f5af96', '#b1dfaf', '#a8b2e2', '#f6d08f'],
  crystal: ['#d9fafd', '#acdeea', '#b0efe0'],
  pollen: ['#ffe7a6', '#debc71', '#f0ce82'],
};

function paintFilterPattern(ctx, x, y, w, h, stick) {
  const step = 7;
  ctx.strokeStyle = tone(stick.accent, .64);
  ctx.fillStyle = tone(stick.accent, .57);
  ctx.lineWidth = .7;
  ctx.beginPath();
  for (let j = -1; j <= Math.ceil(h / step); j += 1) {
    for (let i = 0; i <= Math.ceil(w / step); i += 1) {
      const tx = x + 1 + i * step + (j % 2) * step / 3;
      const ty = y + 1 + j * step;
      switch (stick.pattern) {
        case 'vines':
          ctx.moveTo(tx - 1, ty + 4);
          ctx.quadraticCurveTo(tx - 3, ty + 1, tx + 2.5, ty - 1);
          ctx.quadraticCurveTo(tx + 4, ty + 3, tx - 1, ty + 4);
          break;
        case 'tide':
          ctx.moveTo(tx - 3.5, ty);
          ctx.bezierCurveTo(tx - .8, ty - 2.8, tx + 1, ty + 2.8, tx + 3.5, ty);
          break;
        case 'diamonds':
        case 'stars':
          ctx.moveTo(tx, ty - 2.5);
          ctx.lineTo(tx + 1.9, ty);
          ctx.lineTo(tx, ty + 2.5);
          ctx.lineTo(tx - 1.9, ty);
          ctx.closePath();
          break;
        case 'sparks':
          ctx.moveTo(tx - 1.6, ty + 1.4);
          ctx.lineTo(tx + 2.3, ty - 1.6);
          break;
        case 'dots':
          ctx.moveTo(tx + 1.1, ty);
          ctx.arc(tx, ty, 1.1, 0, TAU);
          break;
        case 'stripes':
        case 'strata':
          ctx.moveTo(tx - 5, ty + 5);
          ctx.lineTo(tx + 4, ty - (stick.pattern === 'strata' ? 0 : 4));
          break;
        case 'phases':
          ctx.moveTo(tx + 1.5, ty - 1.2);
          ctx.arc(tx, ty, 2, -.65, 2.66);
          break;
        default:
          ctx.moveTo(tx - 3, ty - 1.4);
          ctx.lineTo(tx + 1, ty - 1.4);
          ctx.lineTo(tx + 1, ty + 2.8);
          if (stick.pattern === 'circuits') ctx.lineTo(tx + 3, ty + 2.8);
      }
    }
  }
  ctx.stroke();
}

const ashNoise = seeded(35173);
const ashGranules = Array.from({ length: 170 }, () => [ashNoise(), ashNoise(), ashNoise(), ashNoise()]);
const ashCrown = [0.44, 0.32, 0.09, 0.28, 0.07, 0.17, 0.03, 0.14, 0, 0.33, 0.16, 0.4, 0.48];
const charEdge = [0.22, 0.16, 0.43, 0.30, 0.57, 0.39, 0.21, 0.46, 0.24, 0.32, 0.12, 0.36, 0.23];

function retainedHeight({ stem, tip, freshTip }, ash) {
  return Math.min(ash * stem * 1.31, (tip - freshTip) * .91);
}

function scorchOffset(stem, fraction) {
  const index = fraction * (charEdge.length - 1);
  const point = Math.floor(index);
  const blend = index - point;
  return (charEdge[point] * (1 - blend) + (charEdge[point + 1] ?? charEdge[point]) * blend) * stem * .14;
}

function traceScorch(ctx, left, tip, stem, depth, reverse = false, bottom = Infinity) {
  for (let i = 0; i < charEdge.length; i += 1) {
    const fraction = (reverse ? charEdge.length - 1 - i : i) / (charEdge.length - 1);
    const x = left + stem * fraction;
    const y = Math.min(bottom, tip + scorchOffset(stem, fraction) + depth);
    if (i === 0 && !reverse) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
}

function paintAsh(ctx, { x, tip, stem }, height) {
  if (height < .45) return;
  const top = tip - height;
  const rim = stem * .48;
  const width = rim * 2;
  const left = x - rim;
  const right = x + rim;
  const crownAmplitude = Math.min(height * .39, stem * .16);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(left + .6, tip + .1);
  ctx.lineTo(left + rim * .09, top + height * .64);
  ctx.lineTo(left + rim * .06, top + height * .40);
  for (let i = 0; i < ashCrown.length; i += 1) {
    ctx.lineTo(left + .9 + (width - 1.8) * i / (ashCrown.length - 1), top + ashCrown[i] * crownAmplitude);
  }
  ctx.lineTo(right - rim * .16, top + height * .39);
  ctx.lineTo(right - rim * .05, top + height * .71);
  ctx.lineTo(right - .4, tip + .1);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = gradient(ctx, left, 0, right, 0,
    [[0, '#37362e'], [.18, '#66665d'], [.43, '#aaa598'], [.59, '#b7b1a2'], [.78, '#77756a'], [1, '#3b3a32']]);
  ctx.fillRect(left, top, width, height + 1);

  const textureHeight = Math.max(height, 5);
  for (const [u, v, brightness, span] of ashGranules) {
    const py = tip - textureHeight * v;
    if (py < top) continue;
    const grain = Math.max(.5, stem * (.018 + span * .060));
    ctx.fillStyle = brightness < .36 ? 'rgba(38,31,25,.67)' : brightness < .68 ? 'rgba(109,98,86,.66)' : 'rgba(234,231,216,.64)';
    ctx.fillRect(left + u * width, py, grain * 1.56, grain * .72);
  }

  ctx.strokeStyle = 'rgba(47,40,31,.49)';
  ctx.lineWidth = .65;
  for (let depth = 3.3; depth < height; depth += 3.7) {
    const py = tip - depth;
    const wobble = Math.sin(depth * 2.9) * stem * .07;
    ctx.beginPath();
    ctx.moveTo(left + 1.3, py + wobble * .42);
    ctx.lineTo(left + width * .28, py - wobble);
    ctx.lineTo(left + width * .49, py + wobble * .43);
    ctx.lineTo(left + width * .71, py - wobble * .69);
    ctx.lineTo(right - .9, py + .6);
    ctx.stroke();
  }
  ctx.fillStyle = gradient(ctx, 0, top, 0, tip, [[0, '#12180d00'], [.60, '#21191206'], [1, '#322019d9']]);
  ctx.fillRect(left, top, width, height + 1);
  ctx.restore();
}

function paintScorch(ctx, { x, tip, stem }, heat, lit, paperHeight) {
  const left = x - stem * .51;
  const width = stem * 1.02;
  const thickness = stem * .092;
  ctx.beginPath();
  traceScorch(ctx, left, tip, width, -thickness * .73);
  traceScorch(ctx, left, tip, width, Math.min(paperHeight * .28, thickness * .82), true);
  ctx.closePath();
  ctx.fillStyle = gradient(ctx, left, 0, left + width, 0,
    [[0, '#312622'], [.13, '#4e3128'], [.43, '#593c32'], [.67, '#432f28'], [1, '#2e2623']]);
  ctx.fill();
  if (!lit || heat < .03) return;

  ctx.save();
  ctx.beginPath();
  traceScorch(ctx, left + .5, tip, width - 1, -thickness * .62);
  traceScorch(ctx, left + .5, tip, width - 1, Math.min(paperHeight * .18, thickness * .39), true);
  ctx.closePath();
  ctx.clip();
  ctx.globalAlpha = .31 + heat * .57;
  ctx.fillStyle = gradient(ctx, left, 0, left + width, 0,
    [[0, '#542020'], [.18, '#bc4930'], [.40, '#f18348'], [.60, '#ee6940'], [.83, '#a03e29'], [1, '#572421']]);
  ctx.fillRect(left, tip - thickness, width, thickness * 3);
  for (let i = 0; i < charEdge.length; i += 1) {
    const fraction = i / (charEdge.length - 1);
    const y = tip + scorchOffset(width - 1, fraction) - thickness * .42;
    ctx.fillStyle = tone(i % 3 === 0 ? '#ffce8a' : '#ff9b58', .34 + heat * .44);
    ctx.fillRect(left + 1.1 + (width - 2) * fraction, y, 1.45, .84);
  }
  ctx.restore();
}

function paintStick(ctx, geometry, stick, burn, seconds, reducedMotion) {
  const { x, tip, filterTop, base, stem } = geometry;
  const left = x - stem / 2;
  const paperHeight = filterTop - tip;
  const filterHeight = base - filterTop;
  const nearEnd = clamp(paperHeight / (stem * .69), 0, 1);
  const flicker = reducedMotion ? .94 : .96 + .04 * Math.sin(seconds * 12.8);
  const heat = burn.lit ? (.15 + nearEnd * (.20 + burn.inhale * (.47 * burn.charging + .07))) * flicker : burn.charging * .18;

  ctx.fillStyle = tone(stick.ink, .38);
  ctx.beginPath();
  ctx.ellipse(x, base + 9, stem * 1.1, stem * .25, 0, 0, TAU);
  ctx.fill();

  if (heat > 0) {
    glow(ctx, x, tip, stem * (1.3 + burn.inhale * burn.charging * .56), '#fcb879', heat * .70);
    glow(ctx, x, tip, stem * .68, '#ff8053', heat * .52);
  }

  ctx.save();
  rounded(ctx, left, filterTop - 1, stem, filterHeight + 1, stem * .21);
  ctx.clip();
  ctx.fillStyle = gradient(ctx, left, 0, left + stem, 0,
    [[0, stick.ink], [.19, stick.filter], [.43, stick.accent], [.67, stick.filter], [1, stick.ink]]);
  ctx.fillRect(left, filterTop - 1, stem, filterHeight + 1);
  paintFilterPattern(ctx, left, filterTop, stem, filterHeight, stick);
  ctx.fillStyle = gradient(ctx, 0, filterTop, 0, base, [[0, tone(stick.ink, .1)], [.72, tone(stick.ink, 0)], [1, tone(stick.ink, .47)]]);
  ctx.fillRect(left, filterTop, stem, filterHeight);
  ctx.fillStyle = tone(stick.ink, .78);
  ctx.fillRect(left, filterTop + 5, stem, 3.2);
  ctx.fillStyle = tone(stick.accent, .90);
  ctx.fillRect(left, filterTop + 5.3, stem, .75);
  ctx.fillStyle = tone('#f9f6dc', .24);
  ctx.fillRect(left + stem * .17, filterTop + 11, 1, Math.max(1, filterHeight - 13));
  ctx.restore();

  if (paperHeight > 0) {
    ctx.save();
    if (burn.lit || burn.progress > 0) {
      ctx.beginPath();
      traceScorch(ctx, left, tip, stem, -.40, false, filterTop + .35);
      ctx.lineTo(left + stem, filterTop + .6);
      ctx.lineTo(left, filterTop + .6);
      ctx.closePath();
    } else rounded(ctx, left, tip, stem, paperHeight + .8, stem * .13);
    ctx.clip();
    ctx.fillStyle = gradient(ctx, left, 0, left + stem, 0,
      [[0, '#818783'], [.14, stick.paper], [.42, '#fffbe7'], [.67, stick.paper], [1, '#74827d']]);
    ctx.fillRect(left, tip - .4, stem, paperHeight + 1.2);
    ctx.strokeStyle = 'rgba(48,68,66,.085)';
    ctx.lineWidth = .58;
    ctx.beginPath();
    for (let row = filterTop - 2; row > tip; row -= 3.75) {
      ctx.moveTo(left, row);
      ctx.quadraticCurveTo(x, row + .72, left + stem, row);
    }
    ctx.stroke();
    if (burn.lit || burn.progress > 0) {
      const tarnish = Math.max(.5, Math.min(stem * .56, paperHeight));
      ctx.fillStyle = gradient(ctx, 0, tip, 0, tip + tarnish,
        [[0, '#4e3229db'], [.22, '#83645384'], [.58, '#bd86622e'], [1, '#d3ab7c00']]);
      ctx.fillRect(left, tip, stem, tarnish);
    }
    ctx.fillStyle = tone(stick.ink, .31);
    ctx.fillRect(left + stem * .15, filterTop - 1.5, stem * .70, .8);
    ctx.restore();
  }

  if (burn.lit || burn.progress > 0) {
    paintAsh(ctx, geometry, retainedHeight(geometry, burn.ash));
    paintScorch(ctx, geometry, heat, burn.lit, paperHeight);
  } else {
    ctx.fillStyle = tone(stick.ink, .57);
    ctx.beginPath();
    ctx.ellipse(x, tip + .9, stem * .47, Math.min(2.4, paperHeight * .4), 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = tone(stick.paper, .64);
    ctx.fillRect(left + stem * .24, tip, stem * .49, .8);
  }
}

export function createStage(canvas, { onGesture } = {}) {
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas 2D unavailable');
  const background = document.createElement('canvas');
  const back = background.getContext('2d', { alpha: false });
  let config = sanitizeConfig(DEFAULT_CONFIG);
  let stick = STICKS[0];
  let burn = { lit: false, burning: false, progress: 0, charging: 0, ash: 0 };
  let progress = 0, charging = 0, ash = 0, inhale = 0;
  let w = 1, h = 1, scale = 1, frame = 0, last = 0, ambientClock = 0;
  let pointer = null, paused = false, destroyed = false, dirty = true;
  let needsDraw = true, paintedParticles = false;
  let smoothFrameTime = 16.7, slowerDevice = false, lastQualityCheck = 0;
  const mediaMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const sprites = new Map();
  const particles = [];

  const reduced = () => config.reducedMotion || Boolean(mediaMotion?.matches);
  const quality = () => config.quality === 'low' || reduced() || (config.quality === 'auto' && slowerDevice) ? 'low' : config.quality;
  const capacity = () => quality() === 'low' ? 140 : quality() === 'high' ? 390 : 245;

  function fit() {
    const bounds = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(bounds.width));
    const height = Math.max(1, Math.round(bounds.height));
    const cap = quality() === 'low' ? 1 : quality() === 'high' ? 2 : 1.7;
    const ratio = Math.min(Math.max(.7, globalThis.devicePixelRatio || 1), cap, Math.sqrt(1750000 / (width * height)));
    if (width !== w || height !== h || ratio !== scale || canvas.width !== Math.round(width * ratio)) {
      for (const p of particles) {
        p.x *= width / w;
        p.y *= height / h;
      }
      w = width;
      h = height;
      scale = ratio;
      canvas.width = background.width = Math.max(1, Math.round(width * ratio));
      canvas.height = background.height = Math.max(1, Math.round(height * ratio));
      dirty = true;
    }
  }

  function geometry() {
    const stem = clamp(w * .056, 18, 31);
    const length = Math.min(h * .445, 265);
    const base = h * .756;
    const filterTop = base - length * .28;
    const freshTip = filterTop - length * .72;
    const tip = freshTip + length * .72 * progress;
    return { x: w / 2, stem, base, filterTop, freshTip, tip };
  }

  function smokeSprite(hex) {
    if (!sprites.has(hex)) {
      if (sprites.size >= 20) sprites.delete(sprites.keys().next().value);
      const image = document.createElement('canvas');
      image.width = image.height = 72;
      const ink = image.getContext('2d');
      const falloff = ink.createRadialGradient(36, 36, 0, 36, 36, 36);
      falloff.addColorStop(0, tone(hex, .94));
      falloff.addColorStop(.25, tone(hex, .68));
      falloff.addColorStop(.61, tone(hex, .22));
      falloff.addColorStop(1, tone(hex, 0));
      ink.fillStyle = falloff;
      ink.fillRect(0, 0, 72, 72);
      sprites.set(hex, image);
    }
    return sprites.get(hex);
  }

  function addParticle(particle) {
    if (particles.length >= capacity()) particles.shift();
    particles.push(particle);
  }

  function smoke(x, y, vx, vy, size, lifetime, hue, opacity, growth, noise = 1) {
    addParticle({ x, y, vx, vy, size, lifetime, hue, opacity, growth, noise, phase: Math.random() * TAU, ttl: lifetime });
  }

  const hueFor = (index, primary) => config.layer && index % 4 === 0 ? config.accent : primary;

  function addRing(x, y, shape, size, power, hex, sideways = 0) {
    const dots = quality() === 'low' ? 33 : quality() === 'high' ? 68 : 50;
    for (let i = 0; i < dots; i += 1) {
      const [px, py] = shapePoint(shape, TAU * i / dots);
      const jitter = (Math.random() - .5) * size * .072;
      const life = (2.1 + Math.random() * 1.4) / Math.sqrt(config.dispersion);
      smoke(x + px * size + jitter, y + py * size + jitter,
        sideways + px * (7 + power * 11), -10 - power * 7 + py * (8 + power * 8),
        size * (.099 + Math.random() * .046), life, hueFor(i, hex), .43 + Math.random() * .23, 3.5 * config.dispersion, .45);
    }
  }

  function flakes(x, y, id, powerful) {
    const palette = ashPalettes[id] || ashPalettes.cinder;
    const count = quality() === 'low' ? 15 : 27;
    for (let i = 0; i < count; i += 1) {
      const size = Math.random() * 1.95 + .55;
      const lifetime = .65 + Math.random() * 1.2;
      addParticle({ x: x + (Math.random() - .5) * 12, y: y + Math.random() * 5,
        vx: (Math.random() - .5) * (powerful ? 122 : 85), vy: Math.random() * 37 - 27,
        size, hue: palette[i % palette.length], ttl: lifetime, lifetime,
        flake: id, phase: Math.random() * TAU, spin: (Math.random() - .5) * 8 });
    }
  }

  function emit(type, value = {}) {
    const data = value && typeof value === 'object' ? value : {};
    const current = geometry();
    const { x: center, tip, stem } = current;
    const ashStart = (tip - retainedHeight(current, ash) * .52) / h;
    const defaultY = type === 'ring' ? Math.max(.21, (tip - stem * 2.5) / h) : type === 'ash' ? ashStart : tip / h;
    const x = unit(data.x, center / w) * w;
    const y = unit(data.y, defaultY) * h;
    const power = clamp(finite(data.power, .63), .1, 1.4);
    const hex = color(data.color, config.color);
    const spread = config.direction * Math.PI / 180;
    const direction = Math.sin(spread);
    if (type === 'clear') {
      particles.length = 0;
      needsDraw = true;
      return;
    }
    if (type === 'ignite' || type === 'ash') {
      const lighten = config.lighter === 'arc' ? 'rain' : config.lighter === 'match' ? 'comet' : 'sparks';
      const ash = ASH_STYLES.some(({ id }) => id === data.ash) ? data.ash : config.ash;
      flakes(x, y, type === 'ignite' ? lighten : ash, type === 'ignite');
      return;
    }
    if (type === 'drag') {
      const dx = clamp(finite(data.dx, 0), -.14, .14) * w * 5;
      const dy = clamp(finite(data.dy, 0), -.14, .14) * h * 5;
      const range = Math.min(w, h) * .24;
      for (const particle of particles) {
        if (particle.flake) continue;
        const distance = Math.hypot(particle.x - x, particle.y - y);
        const strength = (1 - Math.min(1, distance / range)) ** 2;
        particle.vx += dx * strength;
        particle.vy += dy * strength;
      }
      return;
    }
    if (type === 'ring') {
      const shape = data.shape || config.shape;
      const requestedFormation = typeof data.formation === 'string' ? data.formation : config.formation;
      const radius = clamp(Math.min(w, h) * (.066 + power * .046), 17, 55);
      const drift = direction * 38;
      const formations = {
        single: [[0, 0, 1, 0]],
        stack: [[0, -.64, .66, 0], [0, 0, .86, 0], [0, .64, .61, 0]],
        fan: [[-1.07, .19, .62, -21], [0, -.20, .84, 0], [1.07, .19, .62, 21]],
        orbit: [[-.77, -.57, .56, -22], [.79, -.49, .56, 24], [.39, .72, .64, 13]],
      };
      const rings = Object.hasOwn(formations, requestedFormation) ? formations[requestedFormation] : formations.single;
      rings.forEach(([dx, dy, scaleBy, vx]) => addRing(x + radius * dx, y + radius * dy, shape, radius * scaleBy, power, hex, drift + vx));
      return;
    }
    if (!['puff', 'draw', 'extinguish'].includes(type)) return;
    const stroke = type === 'draw';
    const count = stroke ? (quality() === 'low' ? 2 : 4) : Math.round((quality() === 'low' ? 14 : 23) * config.amount * power);
    for (let i = 0; i < count; i += 1) {
      const startSize = stroke ? 3.2 + power * 2 : 4.8 + power * 4;
      const velocityX = direction * (22 + power * 26) + (Math.random() - .5) * (stroke ? 19 : 40);
      const velocityY = (stroke ? -11 : -28) - Math.random() * (19 + power * 21);
      smoke(x + (Math.random() - .5) * startSize * 3, y + (Math.random() - .5) * startSize * 2,
        velocityX, velocityY, startSize * (.66 + Math.random() * .76),
        (2.1 + Math.random() * 2.2) / Math.sqrt(config.dispersion), hueFor(i, hex), stroke ? .48 : .26,
        (stroke ? 4.8 : 9.6) * config.dispersion);
    }
  }

  function updateSmoke(seconds, dt) {
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.ttl -= dt;
      if (p.ttl <= 0) {
        particles.splice(i, 1);
        continue;
      }
      if (p.flake) {
        p.vy += (p.flake === 'pollen' ? 18 : 63) * dt;
        p.vx *= Math.max(.70, 1 - .75 * dt);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.phase += p.spin * dt;
        continue;
      }
      const wobble = Math.sin(seconds * 1.9 + p.phase) * 8;
      p.x += (p.vx + config.wind * 22 + wobble * p.noise) * dt;
      p.y += (p.vy + Math.cos(seconds * 2.1 + p.phase) * p.noise * 5) * dt;
      p.vx *= Math.max(.88, 1 - dt * .43);
      p.vy *= Math.max(.90, 1 - dt * .29);
      p.size += p.growth * dt;
    }
  }

  function drawFlake(p, alpha) {
    ctx.fillStyle = p.hue;
    ctx.globalAlpha = alpha * .9;
    if (p.flake === 'sparks' || p.flake === 'comet' || p.flake === 'rain') {
      line(ctx, [p.x, p.y], [p.x - p.vx * .039, p.y - p.vy * .04], p.hue, p.size * .58);
    } else if (['pixels', 'confetti', 'crystal'].includes(p.flake)) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.phase);
      ctx.fillRect(-p.size, -p.size * .66, p.size * 2, p.size * 1.32);
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.size * (p.flake === 'leaves' || p.flake === 'petal' ? 1.53 : 1), p.size * .73, p.phase, 0, TAU);
      ctx.fill();
    }
  }

  function drawSmoke() {
    for (const p of particles) {
      const fraction = p.ttl / p.lifetime;
      const alpha = Math.min(1, fraction / .20) * Math.min(1, (1 - fraction) / .08);
      if (p.flake) {
        drawFlake(p, alpha);
        continue;
      }
      ctx.globalAlpha = alpha * p.opacity * (.34 + fraction * .66);
      const sprite = smokeSprite(p.hue);
      ctx.drawImage(sprite, p.x - p.size, p.y - p.size, p.size * 2, p.size * 2);
    }
    ctx.globalAlpha = 1;
  }

  function draw(seconds) {
    if (dirty) {
      back.setTransform(scale, 0, 0, scale, 0, 0);
      paintBackground(back, w, h, config);
      dirty = false;
    }
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.drawImage(background, 0, 0, w, h);
    const current = geometry();
    if (burn.lit && progress < 1 && !reduced()) {
      const hex = backgrounds[config.scene][3];
      for (let i = 0; i < 5; i += 1) {
        const x = ((i * .181 + .16 + seconds * .0038) % .89 + .05) * w;
        const y = h * (.22 + (i * .618 % .7)) + Math.sin(i + seconds * .68) * 8;
        glow(ctx, x, y, 4.5, hex, .32 + Math.sin(i + seconds * 1.3) * .13);
      }
    }
    paintStick(ctx, current, stick, { ...burn, progress, charging, ash, inhale }, seconds, reduced());
    drawSmoke();
    needsDraw = false;
    paintedParticles = particles.length > 0;
  }

  function tick(now) {
    if (destroyed || paused) return;
    frame = requestAnimationFrame(tick);
    if (last && quality() === 'low' && now - last < 31.5) return;
    if (last && now - last < 13) return;
    const elapsed = last ? now - last : 16.7;
    const dt = Math.min(.067, elapsed / 1000);
    last = now;
    smoothFrameTime = smoothFrameTime * .94 + Math.min(elapsed, 80) * .06;
    if (config.quality === 'auto' && !slowerDevice && particles.length > 45 && now - lastQualityCheck > 1400) {
      lastQualityCheck = now;
      if (smoothFrameTime > 27 && !reduced()) {
        slowerDevice = true;
        fit();
      }
    }
    const changing = Math.abs(burn.progress - progress) > .0003 || Math.abs(burn.charging - charging) > .003 ||
      Math.abs(burn.ash - ash) > .003 || Math.abs(Number(burn.burning) - inhale) > .003;
    progress += (burn.progress - progress) * (1 - Math.exp(-dt * 13.5));
    charging += (burn.charging - charging) * (1 - Math.exp(-dt * 19));
    ash += (burn.ash - ash) * (1 - Math.exp(-dt * (burn.ash < ash ? 23 : 11)));
    inhale += (Number(burn.burning) - inhale) * (1 - Math.exp(-dt * (burn.burning ? 18 : 8)));
    if (Math.abs(burn.progress - progress) < .0003) progress = burn.progress;
    if (Math.abs(burn.ash - ash) < .001) ash = burn.ash;
    ambientClock += dt;
    if (burn.lit && progress < .993 && now % 430 < Math.min(elapsed, 42) && !reduced()) {
      const { x, tip } = geometry();
      smoke(x, tip - 2, -5 + Math.random() * 10, -18 - inhale * charging * 9,
        3.8 + inhale * charging * 2.5, 2.45, config.color, .25 + inhale * charging * .13, 7.3);
    }
    updateSmoke(ambientClock, dt);
    if (dirty || needsDraw || burn.lit || changing || particles.length || paintedParticles) draw(ambientClock);
  }

  function setConfig(value) {
    const next = sanitizeConfig(value);
    const changesBackground = next.scene !== config.scene || next.light !== config.light;
    const changesQuality = next.quality !== config.quality || next.reducedMotion !== config.reducedMotion;
    if (next.stick !== config.stick) setStick(next.stick);
    config = next;
    if (changesQuality) fit();
    if (changesBackground) dirty = true;
  }

  function setStick(value) {
    const id = value && typeof value === 'object' ? value.id : value;
    const next = STICKS.find((item) => item.id === id) || STICKS[0];
    if (stick !== next) needsDraw = true;
    stick = next;
  }

  function setBurn(value = {}) {
    if (!value || typeof value !== 'object') return;
    if (typeof value.lit === 'boolean' && value.lit !== burn.lit) needsDraw = true;
    const targetProgress = unit(value.progress, burn.progress);
    const freshStick = targetProgress === 0 && burn.progress > 0;
    if (freshStick) {
      progress = 0;
      ash = 0;
      inhale = 0;
      needsDraw = true;
    }
    burn = {
      lit: typeof value.lit === 'boolean' ? value.lit : burn.lit,
      burning: typeof value.burning === 'boolean' ? value.burning : burn.burning,
      progress: targetProgress,
      charging: unit(value.charging, burn.charging),
      ash: unit(value.ash, freshStick ? 0 : burn.ash),
    };
  }

  function gesture(type, event) {
    const box = canvas.getBoundingClientRect();
    const x = clamp((event.clientX - box.left) / Math.max(1, box.width), 0, 1);
    const y = clamp((event.clientY - box.top) / Math.max(1, box.height), 0, 1);
    const move = { type, x, y, dx: x - (pointer?.x ?? x), dy: y - (pointer?.y ?? y), timestamp: event.timeStamp };
    if (type === 'down' || type === 'move') pointer = { id: event.pointerId, x, y };
    else pointer = null;
    onGesture?.(move);
  }

  function pointerDown(event) {
    if (pointer || event.button !== 0) return;
    event.preventDefault();
    if (event.isTrusted) canvas.setPointerCapture?.(event.pointerId);
    gesture('down', event);
  }

  function pointerMove(event) {
    if (pointer?.id === event.pointerId) gesture('move', event);
  }

  function pointerUp(event) {
    if (pointer?.id === event.pointerId) gesture('up', event);
  }

  function pointerCancel(event) {
    if (pointer?.id === event.pointerId) gesture('cancel', event);
  }

  function cancelPointer() {
    if (pointer) onGesture?.({ type: 'cancel', x: pointer.x, y: pointer.y, dx: 0, dy: 0, timestamp: performance.now() });
    pointer = null;
  }

  function visibility() {
    paused = document.hidden;
    if (paused) {
      cancelAnimationFrame(frame);
      frame = 0;
      cancelPointer();
    } else if (!frame) {
      last = 0;
      frame = requestAnimationFrame(tick);
    }
  }

  function exportPng() {
    draw(ambientClock);
    return new Promise((resolve, reject) => canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('图片导出失败，请重试。'));
    }, 'image/png'));
  }

  const inputs = { pointerdown: pointerDown, pointermove: pointerMove, pointerup: pointerUp, pointercancel: pointerCancel, lostpointercapture: pointerCancel };
  for (const [event, callback] of Object.entries(inputs)) canvas.addEventListener(event, callback);
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
  observer?.observe(canvas);
  if (!observer) globalThis.addEventListener('resize', fit);
  mediaMotion?.addEventListener?.('change', fit);
  document.addEventListener('visibilitychange', visibility);
  fit();
  draw(0);
  visibility();

  function destroy() {
    destroyed = true;
    cancelAnimationFrame(frame);
    cancelPointer();
    observer?.disconnect();
    if (!observer) globalThis.removeEventListener('resize', fit);
    mediaMotion?.removeEventListener?.('change', fit);
    document.removeEventListener('visibilitychange', visibility);
    for (const [event, callback] of Object.entries(inputs)) canvas.removeEventListener(event, callback);
    particles.length = 0;
    sprites.clear();
  }

  return { setConfig, setStick, setBurn, emit, exportPng, destroy };
}
