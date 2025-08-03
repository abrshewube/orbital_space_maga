// uniform grid for "whats near this point".
//
// the belt check was a linear scan of 2600 rocks, done once per bullet
// per frame. with 60 bullets in the air that is 156k distance checks a
// frame and it showed up in the profile. this buckets everything by
// cell and only looks at the cells that overlap the query.

export class SpatialGrid {

  constructor(cellSize) {
    this.cellSize = cellSize || 2.5;
    this.cells = new Map();
    this.count = 0;

    // reused by query() so a lookup allocates nothing
    this._results = [];
  }

  // string keys. tried packing x/y/z into one integer and it was not
  // measurably faster, and it broke for negative coordinates
  _key(cx, cy, cz) {
    return cx + ',' + cy + ',' + cz;
  }

  _cellCoord(v) {
    return Math.floor(v / this.cellSize);
  }

  clear() {
    this.cells.clear();
    this.count = 0;
  }

  // payload is whatever you want back out, usually an index or an object
  insert(x, y, z, payload) {
    const key = this._key(
      this._cellCoord(x),
      this._cellCoord(y),
      this._cellCoord(z)
    );

    let bucket = this.cells.get(key);

    if (!bucket) {
      bucket = [];
      this.cells.set(key, bucket);
    }

    bucket.push(payload);
    this.count++;
  }

  insertPoint(vec, payload) {
    this.insert(vec.x, vec.y, vec.z, payload);
  }

  // everything in the cells touched by a sphere. it is approximate -
  // you get things in the corner cells that are further than `radius`,
  // so the caller still does a real distance check
  query(x, y, z, radius, out) {
    const found = out || this._results;
    found.length = 0;

    const minX = this._cellCoord(x - radius);
    const maxX = this._cellCoord(x + radius);
    const minY = this._cellCoord(y - radius);
    const maxY = this._cellCoord(y + radius);
    const minZ = this._cellCoord(z - radius);
    const maxZ = this._cellCoord(z + radius);

    for (let cx = minX; cx <= maxX; cx++) {
      for (let cy = minY; cy <= maxY; cy++) {
        for (let cz = minZ; cz <= maxZ; cz++) {
          const bucket = this.cells.get(this._key(cx, cy, cz));

          if (!bucket) {
            continue;
          }

          for (let i = 0; i < bucket.length; i++) {
            found.push(bucket[i]);
          }
        }
      }
    }

    return found;
  }

  queryPoint(vec, radius, out) {
    return this.query(vec.x, vec.y, vec.z, radius, out);
  }

  // how lumpy the grid is. if the biggest bucket has hundreds in it the
  // cell size is too big to be doing any good
  stats() {
    let biggest = 0;
    let used = 0;
    let total = 0;

    const it = this.cells.values();
    let next = it.next();

    while (!next.done) {
      const n = next.value.length;

      if (n > 0) {
        used++;
        total += n;

        if (n > biggest) {
          biggest = n;
        }
      }

      next = it.next();
    }

    return {
      cells: this.cells.size,
      used: used,
      items: total,
      biggest: biggest,
      average: used > 0 ? total / used : 0
    };
  }
}

// the belt rocks move every frame, so the grid is thrown away and
// rebuilt rather than updated. rebuilding 2600 entries is one pass and
// far simpler than tracking which cell each rock moved out of.
export class BeltIndex {

  constructor(belt, cellSize) {
    this.belt = belt;
    this.grid = new SpatialGrid(cellSize || 2.2);

    this.lastBuiltAt = -1;
    this.rebuilds = 0;
  }

  // only rebuilds once per time value, so several systems can ask in
  // the same frame without paying for it twice
  build(time) {
    if (time === this.lastBuiltAt) {
      return;
    }

    this.lastBuiltAt = time;
    this.rebuilds++;

    const belt = this.belt;

    this.grid.clear();

    for (let i = 0; i < belt.count; i++) {
      if (!belt.alive[i]) {
        continue;
      }

      const a = belt.angle[i] + belt.speed[i] * time;
      const r = belt.radius[i];

      this.grid.insert(
        Math.cos(a) * r,
        belt.height[i],
        Math.sin(a) * r,
        i
      );
    }
  }

  near(point, range, time, out) {
    this.build(time);
    return this.grid.queryPoint(point, range, out);
  }

  stats() {
    return this.grid.stats();
  }
}
