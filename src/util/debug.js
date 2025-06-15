// little stats readout in the corner. i added this because the tube
// rings tanked the framerate and i had no idea by how much, i was just
// going "feels laggy". turns out 8 orbits at 256 segments with 3 radial
// segments each is ~12k triangles of nothing.

export class DebugStats {

  constructor(opts) {
    const o = opts || {};

    this.visible = o.visible === undefined ? false : o.visible;

    this.el = document.createElement('div');
    this.el.id = 'debug-stats';
    this.el.style.display = this.visible ? 'block' : 'none';
    document.body.appendChild(this.el);

    // rolling average, a single frame time jumps around too much to read
    this.samples = [];
    this.sampleSize = o.sampleSize || 45;

    this._last = performance.now();
    this._accum = 0;
    this._frames = 0;
    this.fps = 0;
    this.frameMs = 0;

    // filled in by whoever has access to the renderer
    this.renderInfo = null;
    this.extra = {};
  }

  // call at the top of the frame
  begin() {
    this._frameStart = performance.now();
  }

  // call at the end, after render
  end() {
    const now = performance.now();

    this.frameMs = now - this._frameStart;

    this.samples.push(now - this._last);
    if (this.samples.length > this.sampleSize) {
      this.samples.shift();
    }
    this._last = now;

    let total = 0;
    for (let i = 0; i < this.samples.length; i++) {
      total += this.samples[i];
    }

    const avg = total / this.samples.length;
    this.fps = avg > 0 ? 1000 / avg : 0;

    this._frames++;

    // dont touch the dom every frame, thats its own perf problem
    if (this._frames % 10 === 0 && this.visible) {
      this._render();
    }
  }

  attachRenderer(renderer) {
    this.renderer = renderer;
  }

  set(key, value) {
    this.extra[key] = value;
  }

  _render() {
    const lines = [];

    lines.push('fps ' + this.fps.toFixed(0));
    lines.push('frame ' + this.frameMs.toFixed(2) + 'ms');

    if (this.renderer && this.renderer.info) {
      const info = this.renderer.info;
      lines.push('calls ' + info.render.calls);
      lines.push('tris ' + info.render.triangles.toLocaleString());
      lines.push('geo ' + info.memory.geometries);
      lines.push('tex ' + info.memory.textures);
    }

    const keys = Object.keys(this.extra);
    for (let i = 0; i < keys.length; i++) {
      lines.push(keys[i] + ' ' + this.extra[keys[i]]);
    }

    this.el.textContent = lines.join('\n');
  }

  setVisible(on) {
    this.visible = on;
    this.el.style.display = on ? 'block' : 'none';
    if (on) {
      this._render();
    }
  }

  toggle() {
    this.setVisible(!this.visible);
    return this.visible;
  }
}
