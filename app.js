// Boids Flock Painter — p5.js interactive art
// Boids with separation/alignment/cohesion + colored attractor tap mechanic
// Boids pick up the color of the attractor they're near and trail paint behind them
// Risograph/zine aesthetic: neon trails on dark navy, ink-bleed glow

// Boid count scales with viewport area so mobile doesn't feel cramped
function computeBoidCount() {
  const area = window.innerWidth * window.innerHeight;
  // ~1 boid per 6000 px², clamped so desktop stays lively and mobile stays readable
  return Math.max(60, Math.min(220, Math.round(area / 6000)));
}

let NUM_BOIDS = computeBoidCount();
const ATTRACTOR_LIFETIME = 3200; // ms before an attractor fades out

// Neon/pastel palette (HSB hues) for attractors
const ATTRACTOR_HUES = [300, 180, 60, 30, 130, 270, 15, 200];

let boids = [];
let attractors = [];
let pg; // persistent paint graphics buffer
let hueIndex = 0;
let _p; // reference to p5 instance

// -- Boid class --
class Boid {
  constructor(p) {
    this.pos = p.createVector(p.random(p.width), p.random(p.height));
    this.vel = p5.Vector.random2D().mult(p.random(1.5, 3));
    this.acc = p.createVector(0, 0);
    this.hue = p.random(360);
    this.maxSpeed = p.random(2.2, 3.8);
    this.maxForce = 0.12;
    this.trailWeight = p.random(0.6, 1.6);
    this.size = p.random(3, 5);
  }

  flock(boids, attractors, p) {
    const sep = this._separate(boids, p);
    const ali = this._align(boids, p);
    const coh = this._cohere(boids, p);
    const att = this._attract(attractors, p);

    sep.mult(1.6);
    ali.mult(1.0);
    coh.mult(1.0);
    att.mult(2.2);

    this.acc.add(sep).add(ali).add(coh).add(att);

    // Nudge hue toward nearby attractor hue
    if (attractors.length > 0) {
      let closest = null;
      let minD = 200;
      for (const a of attractors) {
        const d = p.dist(this.pos.x, this.pos.y, a.x, a.y);
        if (d < minD) { minD = d; closest = a; }
      }
      if (closest) {
        const diff = ((closest.hue - this.hue) + 360) % 360;
        const delta = diff > 180 ? diff - 360 : diff;
        this.hue = (this.hue + delta * 0.03 + 360) % 360;
      }
    }
  }

  update(p) {
    this.vel.add(this.acc);
    this.vel.limit(this.maxSpeed);
    this.pos.add(this.vel);
    this.acc.mult(0);

    // Wrap edges
    if (this.pos.x < 0) this.pos.x = p.width;
    if (this.pos.x > p.width) this.pos.x = 0;
    if (this.pos.y < 0) this.pos.y = p.height;
    if (this.pos.y > p.height) this.pos.y = 0;
  }

  paintTrail(pg, p) {
    const speed = this.vel.mag();
    const alpha = p.map(speed, 0, 4, 8, 22);
    const sat = p.map(speed, 0, 4, 55, 90);
    // Core trail dot
    pg.stroke(this.hue, sat, 100, alpha);
    pg.strokeWeight(this.trailWeight);
    pg.point(this.pos.x, this.pos.y);
    // Ink-bleed glow halo
    pg.stroke(this.hue, sat * 0.6, 100, alpha * 0.35);
    pg.strokeWeight(this.trailWeight * 3.5);
    pg.point(this.pos.x, this.pos.y);
  }

  draw(p) {
    p.noStroke();
    p.fill(this.hue, 75, 100, 88);
    p.circle(this.pos.x, this.pos.y, this.size);
  }

  _separate(boids, p) {
    const desiredSep = 28;
    const steer = p.createVector(0, 0);
    let count = 0;
    for (const other of boids) {
      const d = p.dist(this.pos.x, this.pos.y, other.pos.x, other.pos.y);
      if (d > 0 && d < desiredSep) {
        const diff = p5.Vector.sub(this.pos, other.pos).normalize().div(d);
        steer.add(diff);
        count++;
      }
    }
    if (count > 0) steer.div(count);
    if (steer.mag() > 0) {
      steer.normalize().mult(this.maxSpeed).sub(this.vel).limit(this.maxForce);
    }
    return steer;
  }

  _align(boids, p) {
    const neighborDist = 60;
    const sum = p.createVector(0, 0);
    let count = 0;
    for (const other of boids) {
      const d = p.dist(this.pos.x, this.pos.y, other.pos.x, other.pos.y);
      if (d > 0 && d < neighborDist) { sum.add(other.vel); count++; }
    }
    if (count > 0) {
      sum.div(count).normalize().mult(this.maxSpeed);
      return sum.sub(this.vel).limit(this.maxForce);
    }
    return p.createVector(0, 0);
  }

  _cohere(boids, p) {
    const neighborDist = 80;
    const sum = p.createVector(0, 0);
    let count = 0;
    for (const other of boids) {
      const d = p.dist(this.pos.x, this.pos.y, other.pos.x, other.pos.y);
      if (d > 0 && d < neighborDist) { sum.add(other.pos); count++; }
    }
    if (count > 0) {
      sum.div(count);
      return this._seek(sum, p);
    }
    return p.createVector(0, 0);
  }

  _attract(attractors, p) {
    if (attractors.length === 0) return p.createVector(0, 0);
    let nearest = null;
    let minD = Infinity;
    for (const a of attractors) {
      const d = p.dist(this.pos.x, this.pos.y, a.x, a.y);
      if (d < minD) { minD = d; nearest = a; }
    }
    if (nearest && minD < 500) {
      return this._seek(p.createVector(nearest.x, nearest.y), p);
    }
    return p.createVector(0, 0);
  }

  _seek(target, p) {
    const desired = p5.Vector.sub(target, this.pos).normalize().mult(this.maxSpeed);
    return desired.sub(this.vel).limit(this.maxForce);
  }
}

function initBoids(p) {
  NUM_BOIDS = computeBoidCount();
  boids = [];
  for (let i = 0; i < NUM_BOIDS; i++) {
    boids.push(new Boid(p));
  }
}

function placeAttractor(x, y, p) {
  const hue = ATTRACTOR_HUES[hueIndex % ATTRACTOR_HUES.length];
  hueIndex++;
  attractors.push({ x, y, hue, born: p.millis() });
}

// -- p5 sketch --
new p5(function (p) {
  _p = p;

  p.setup = function () {
    const cnv = p.createCanvas(p.windowWidth, p.windowHeight);
    cnv.style('position', 'fixed');
    cnv.style('top', '0');
    cnv.style('left', '0');
    cnv.style('z-index', '0');
    p.colorMode(p.HSB, 360, 100, 100, 100);
    p.pixelDensity(1);

    pg = p.createGraphics(p.width, p.height);
    pg.colorMode(p.HSB, 360, 100, 100, 100);
    pg.pixelDensity(1);
    pg.background(220, 40, 8);

    initBoids(p);
  };

  p.draw = function () {
    // Slow decay on the paint buffer so the background doesn't saturate to a
    // muddy color over long sessions. A very faint navy wash is applied each
    // frame (tiny alpha) which pulls trails back toward the background color.
    pg.noStroke();
    pg.fill(220, 40, 8, 1.2);
    pg.rect(0, 0, pg.width, pg.height);

    // Render persistent paint buffer as backdrop
    p.image(pg, 0, 0);

    const now = p.millis();
    attractors = attractors.filter(a => now - a.born < ATTRACTOR_LIFETIME);

    // Draw attractor halos (live layer) — bolder, more satisfying tap feedback
    for (const a of attractors) {
      const age = (now - a.born) / ATTRACTOR_LIFETIME;

      // Expanding shockwave ring in the first ~220ms after tap
      const pulseAge = (now - a.born) / 220;
      if (pulseAge < 1) {
        const r = p.map(pulseAge, 0, 1, 8, 90);
        const a2 = p.map(pulseAge, 0, 1, 95, 0);
        p.noFill();
        p.stroke(a.hue, 70, 100, a2);
        p.strokeWeight(2.5);
        p.circle(a.x, a.y, r * 2);
      }

      // Bright solid core dot
      const coreAlpha = p.map(age, 0, 1, 95, 0);
      p.noStroke();
      p.fill(a.hue, 25, 100, coreAlpha);
      p.circle(a.x, a.y, 10);
      p.fill(a.hue, 85, 100, coreAlpha * 0.75);
      p.circle(a.x, a.y, 6);

      // Slow halo rings (two layers) — breathing outward
      const alpha = p.map(age, 0, 1, 85, 0);
      const r1 = p.map(age, 0, 1, 18, 40);
      p.noFill();
      p.stroke(a.hue, 85, 100, alpha * 0.9);
      p.strokeWeight(2);
      p.circle(a.x, a.y, r1 * 2);
      p.stroke(a.hue, 55, 100, alpha * 0.35);
      p.strokeWeight(1.5);
      p.circle(a.x, a.y, r1 * 4);
    }

    // Update and draw boids
    for (const b of boids) {
      b.flock(boids, attractors, p);
      b.update(p);
      b.paintTrail(pg, p);
      b.draw(p);
    }
  };

  p.mousePressed = function () {
    // Ignore clicks on UI buttons
    const target = document.elementFromPoint(p.mouseX, p.mouseY);
    if (target && target.tagName === 'BUTTON') return;
    if (p.mouseX < 0 || p.mouseX > p.width || p.mouseY < 0 || p.mouseY > p.height) return;
    placeAttractor(p.mouseX, p.mouseY, p);
  };

  p.touchStarted = function () {
    for (const t of p.touches) {
      const target = document.elementFromPoint(t.x, t.y);
      if (target && target.tagName === 'BUTTON') continue;
      placeAttractor(t.x, t.y, p);
    }
    return false;
  };

  p.windowResized = function () {
    const oldPg = pg;
    pg = p.createGraphics(p.windowWidth, p.windowHeight);
    pg.colorMode(p.HSB, 360, 100, 100, 100);
    pg.pixelDensity(1);
    pg.background(220, 40, 8);
    pg.image(oldPg, 0, 0);
    oldPg.remove();
    p.resizeCanvas(p.windowWidth, p.windowHeight);

    // Rebalance boid density for the new viewport (e.g. phone rotation)
    const target = computeBoidCount();
    while (boids.length > target) boids.pop();
    while (boids.length < target) boids.push(new Boid(p));
    NUM_BOIDS = target;
  };
});

// -- Global controls (called from HTML) --
window.saveCanvas = function () {
  const cnv = document.querySelector('canvas');
  if (!cnv) return;
  const link = document.createElement('a');
  link.download = 'boids-painting.png';
  link.href = cnv.toDataURL('image/png');
  link.click();
};

window.resetCanvas = function () {
  if (!pg || !_p) return;
  pg.background(220, 40, 8);
  attractors = [];
  hueIndex = 0;
  initBoids(_p);
};

// Share utility
function share() {
  if (navigator.share) {
    navigator.share({ title: document.title, url: location.href });
  } else {
    navigator.clipboard.writeText(location.href)
      .then(() => alert('Link copied!'));
  }
}
