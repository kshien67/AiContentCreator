import Phaser from 'phaser'

export interface GridPoint {
  x: number
  y: number
}

const TILE = 32
const SOLID_OBJECT_LAYERS = [
  'Wall',
  'ObjectsOnCollide',
  'GenericObjectsOnCollide',
  'Basement',
  'VendingMachine',
  'Computer',
]

/**
 * 58x34 A* navigation & physics occupancy grid built directly from the Tiled map.
 * Prevents agents and Mochi the cat from cutting corners or walking through walls/furniture.
 */
export class NavGrid {
  readonly width: number
  readonly height: number
  private blocked: Uint8Array
  private extraCost: Uint8Array

  constructor(map: Phaser.Tilemaps.Tilemap, groundLayer: Phaser.Tilemaps.TilemapLayer) {
    this.width = map.width
    this.height = map.height
    this.blocked = new Uint8Array(this.width * this.height)
    this.extraCost = new Uint8Array(this.width * this.height)

    // 1. Mark colliding/void ground tiles (walls, door frames, exterior sky)
    for (let ty = 0; ty < this.height; ty++) {
      for (let tx = 0; tx < this.width; tx++) {
        const tile = groundLayer.getTileAt(tx, ty)
        if (!tile || tile.index <= 0 || tile.properties?.collides) {
          this.blocked[ty * this.width + tx] = 1
        }
      }
    }

    // 2. Mark all solid Tiled object footprints (Tiled gid objects anchor at bottom-left)
    for (const layerName of SOLID_OBJECT_LAYERS) {
      const layer = map.getObjectLayer(layerName)
      if (!layer) continue
      for (const obj of layer.objects) {
        const w = obj.width || TILE
        const h = obj.height || TILE
        const left = obj.x ?? 0
        const bottom = obj.y ?? 0
        const top = obj.gid ? bottom - h : bottom
        // Leave slight 2px inset so narrow adjacent tiles stay crisp
        const tx0 = Math.max(0, Math.floor((left + 2) / TILE))
        const tx1 = Math.min(this.width - 1, Math.floor((left + w - 3) / TILE))
        const ty0 = Math.max(0, Math.floor((top + 2) / TILE))
        const ty1 = Math.min(this.height - 1, Math.floor((top + h - 3) / TILE))
        for (let ty = ty0; ty <= ty1; ty++) {
          for (let tx = tx0; tx <= tx1; tx++) {
            // For tall 64px desks/counters/vending machines, only collide lower solid footprint if computer/wall
            if (layerName === 'Computer' && ty === ty0 && ty1 > ty0) continue
            this.blocked[ty * this.width + tx] = 1
          }
        }
      }
    }

    // 3. Soft penalty for chairs so walking agents naturally route around seating
    const chairLayer = map.getObjectLayer('Chair')
    if (chairLayer) {
      for (const obj of chairLayer.objects) {
        const tx = Math.floor(((obj.x ?? 0) + (obj.width || TILE) * 0.5) / TILE)
        const ty = Math.floor(((obj.y ?? 0) - 8) / TILE)
        if (this.inBounds(tx, ty)) {
          this.extraCost[ty * this.width + tx] = 5
        }
      }
    }
  }

  inBounds(tx: number, ty: number): boolean {
    return tx >= 0 && tx < this.width && ty >= 0 && ty < this.height
  }

  isBlocked(tx: number, ty: number): boolean {
    if (!this.inBounds(tx, ty)) return true
    return this.blocked[ty * this.width + tx] === 1
  }

  worldToTile(wx: number, wy: number): { tx: number; ty: number } {
    return {
      tx: Phaser.Math.Clamp(Math.floor(wx / TILE), 0, this.width - 1),
      ty: Phaser.Math.Clamp(Math.floor(wy / TILE), 0, this.height - 1),
    }
  }

  tileToWorld(tx: number, ty: number): GridPoint {
    return { x: tx * TILE + TILE * 0.5, y: ty * TILE + TILE * 0.5 }
  }

  nearestWalkable(tx: number, ty: number, maxRadius = 6): { tx: number; ty: number } {
    if (!this.isBlocked(tx, ty)) return { tx, ty }
    for (let r = 1; r <= maxRadius; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue
          const nx = tx + dx
          const ny = ty + dy
          if (!this.isBlocked(nx, ny)) return { tx: nx, ty: ny }
        }
      }
    }
    return { tx, ty }
  }

  private hasLineOfSight(a: { tx: number; ty: number }, b: { tx: number; ty: number }): boolean {
    const steps = Math.max(Math.abs(b.tx - a.tx), Math.abs(b.ty - a.ty)) * 2
    if (steps === 0) return true
    for (let i = 1; i < steps; i++) {
      const fx = a.tx + ((b.tx - a.tx) * i) / steps
      const fy = a.ty + ((b.ty - a.ty) * i) / steps
      if (this.isBlocked(Math.round(fx), Math.round(fy))) return false
    }
    return true
  }

  findPath(startX: number, startY: number, goalX: number, goalY: number): GridPoint[] {
    const rawStart = this.worldToTile(startX, startY)
    const rawGoal = this.worldToTile(goalX, goalY)
    const start = this.nearestWalkable(rawStart.tx, rawStart.ty)
    const goal = this.nearestWalkable(rawGoal.tx, rawGoal.ty)

    if (start.tx === goal.tx && start.ty === goal.ty) {
      return [{ x: goalX, y: goalY }]
    }

    const total = this.width * this.height
    const gScore = new Float32Array(total).fill(Infinity)
    const fScore = new Float32Array(total).fill(Infinity)
    const cameFrom = new Int32Array(total).fill(-1)
    const closed = new Uint8Array(total)

    const startIdx = start.ty * this.width + start.tx
    const goalIdx = goal.ty * this.width + goal.tx
    gScore[startIdx] = 0
    fScore[startIdx] = Math.hypot(goal.tx - start.tx, goal.ty - start.ty)

    const open: number[] = [startIdx]
    const dirs = [
      [1, 0, 1],
      [-1, 0, 1],
      [0, 1, 1],
      [0, -1, 1],
      [1, 1, 1.414],
      [1, -1, 1.414],
      [-1, 1, 1.414],
      [-1, -1, 1.414],
    ]

    while (open.length > 0) {
      // Pop lowest fScore
      let bestPos = 0
      for (let i = 1; i < open.length; i++) {
        if (fScore[open[i]] < fScore[open[bestPos]]) bestPos = i
      }
      const cur = open[bestPos]
      open[bestPos] = open[open.length - 1]
      open.pop()

      if (cur === goalIdx) {
        const tiles: Array<{ tx: number; ty: number }> = []
        let k = cur
        while (k !== -1 && k !== startIdx) {
          tiles.push({ tx: k % this.width, ty: Math.floor(k / this.width) })
          k = cameFrom[k]
        }
        tiles.reverse()
        if (tiles.length === 0) return [{ x: goalX, y: goalY }]

        // String-pull smoothing while avoiding all obstacles
        const smoothed: Array<{ tx: number; ty: number }> = []
        let anchor = start
        let i = 0
        while (i < tiles.length) {
          let furthest = i
          while (furthest + 1 < tiles.length && this.hasLineOfSight(anchor, tiles[furthest + 1])) {
            furthest++
          }
          smoothed.push(tiles[furthest])
          anchor = tiles[furthest]
          i = furthest + 1
        }

        const pts = smoothed.map((t) => this.tileToWorld(t.tx, t.ty))
        pts[pts.length - 1] = { x: goalX, y: goalY }
        return pts
      }

      closed[cur] = 1
      const cx = cur % this.width
      const cy = Math.floor(cur / this.width)

      for (const [dx, dy, stepCost] of dirs) {
        const nx = cx + dx
        const ny = cy + dy
        if (this.isBlocked(nx, ny)) continue
        // Strict corner-cutting guard for diagonal moves
        if (dx !== 0 && dy !== 0) {
          if (this.isBlocked(cx + dx, cy) || this.isBlocked(cx, cy + dy)) continue
        }
        const nIdx = ny * this.width + nx
        if (closed[nIdx]) continue

        const tentativeG = gScore[cur] + stepCost + (nIdx === goalIdx ? 0 : this.extraCost[nIdx])
        if (tentativeG < gScore[nIdx]) {
          cameFrom[nIdx] = cur
          gScore[nIdx] = tentativeG
          fScore[nIdx] = tentativeG + Math.hypot(goal.tx - nx, goal.ty - ny)
          if (!open.includes(nIdx)) {
            open.push(nIdx)
          }
        }
      }
    }

    // Safe fallback if completely boxed in
    return [{ x: goalX, y: goalY }]
  }
}
