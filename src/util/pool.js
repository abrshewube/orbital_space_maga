// generic object pool. i wrote the same borrow/release code three times
// for bullets, enemy shots and particles before giving up and doing this.

export class Pool {

  constructor(factory, opts) {
    const o = opts || {};

    this.factory = factory;
    this.reset = o.reset || null;
    this.onBorrow = o.onBorrow || null;

    this.free = [];
    this.active = [];

    this.max = o.max || 0;
    this.created = 0;

    // when the pool is dry: 'grow' makes another, 'steal' recycles the
    // oldest active one, 'skip' returns null
    this.whenEmpty = o.whenEmpty || 'grow';

    const prefill = o.prefill || 0;

    for (let i = 0; i < prefill; i++) {
      this.free.push(this._create());
    }
  }

  _create() {
    this.created++;
    return this.factory(this.created - 1);
  }

  borrow() {
    let item = this.free.pop();

    if (!item) {
      const atCap = this.max > 0 && this.created >= this.max;

      // below the cap we always make another. whenEmpty describes what
      // to do once we are AT the cap, not merely out of free ones -
      // getting this wrong meant the gun recycled bullets that were
      // still in the air while the pool could have grown
      if (!atCap) {
        item = this._create();
      } else if (this.whenEmpty === 'steal') {
        item = this.active.shift();

        if (!item) {
          return null;
        }
      } else {
        return null;
      }
    }

    this.active.push(item);

    if (this.onBorrow) {
      this.onBorrow(item);
    }

    return item;
  }

  release(item) {
    const i = this.active.indexOf(item);

    if (i === -1) {
      return false;
    }

    return this.releaseAt(i);
  }

  // cheaper when youre already looping the active list backwards
  releaseAt(index) {
    const item = this.active[index];

    if (!item) {
      return false;
    }

    this.active.splice(index, 1);

    if (this.reset) {
      this.reset(item);
    }

    this.free.push(item);

    return true;
  }

  releaseAll() {
    for (let i = this.active.length - 1; i >= 0; i--) {
      this.releaseAt(i);
    }
  }

  // walk the active list backwards and release anything the callback
  // says is finished. the backwards walk is so splicing is safe
  sweep(fn) {
    let released = 0;

    for (let i = this.active.length - 1; i >= 0; i--) {
      if (fn(this.active[i], i)) {
        this.releaseAt(i);
        released++;
      }
    }

    return released;
  }

  each(fn) {
    for (let i = 0; i < this.active.length; i++) {
      fn(this.active[i], i);
    }
  }

  activeCount() {
    return this.active.length;
  }

  freeCount() {
    return this.free.length;
  }

  stats() {
    return {
      active: this.active.length,
      free: this.free.length,
      created: this.created,
      max: this.max
    };
  }
}
