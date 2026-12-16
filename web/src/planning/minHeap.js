/**
 * Binary Min-Heap for priority-queue operations in Dijkstra and A*.
 * Pure JavaScript — zero Three.js dependencies.
 */
export class MinHeap {
  constructor() {
    this.indices = [];
    this.priorities = [];
  }

  get size() {
    return this.indices.length;
  }

  push(index, priority) {
    this.indices.push(index);
    this.priorities.push(priority);
    this._bubbleUp(this.indices.length - 1);
  }

  pop() {
    const n = this.indices.length;
    if (n === 0) return null;
    const topIndex = this.indices[0];
    const topPriority = this.priorities[0];

    const lastIndex = this.indices.pop();
    const lastPriority = this.priorities.pop();
    if (n > 1) {
      this.indices[0] = lastIndex;
      this.priorities[0] = lastPriority;
      this._sinkDown(0);
    }
    return { index: topIndex, priority: topPriority };
  }

  _bubbleUp(i) {
    const idx = this.indices[i];
    const prio = this.priorities[i];
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (prio >= this.priorities[parent]) break;
      this.indices[i] = this.indices[parent];
      this.priorities[i] = this.priorities[parent];
      i = parent;
    }
    this.indices[i] = idx;
    this.priorities[i] = prio;
  }

  _sinkDown(i) {
    const n = this.indices.length;
    const idx = this.indices[i];
    const prio = this.priorities[i];
    while (true) {
      const left = (i << 1) + 1;
      const right = left + 1;
      let smallest = i;
      let smallestPrio = prio;

      if (left < n && this.priorities[left] < smallestPrio) {
        smallest = left;
        smallestPrio = this.priorities[left];
      }
      if (right < n && this.priorities[right] < smallestPrio) {
        smallest = right;
        smallestPrio = this.priorities[right];
      }
      if (smallest === i) break;

      this.indices[i] = this.indices[smallest];
      this.priorities[i] = this.priorities[smallest];
      i = smallest;
    }
    this.indices[i] = idx;
    this.priorities[i] = prio;
  }
}
