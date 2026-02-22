export interface GridPoint {
  x: number;
  y: number;
}

interface NodeState extends GridPoint {
  g: number;
  h: number;
  f: number;
  parentKey: string | null;
}

interface CachedRoute {
  key: string;
  startKey: string;
  goalKey: string;
  path: GridPoint[];
  expiresAt: number;
  lastUsedAt: number;
}

const ORTHO_DIRS: GridPoint[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

export function findPathAStar(
  grid: number[][],
  start: GridPoint,
  goal: GridPoint,
  maxIterations = 6000,
): GridPoint[] | null {
  if (!isPassable(grid, start.x, start.y)) {
    return null;
  }

  let resolvedGoal = goal;
  if (!isPassable(grid, goal.x, goal.y)) {
    const fallback = findNearestPassable(grid, goal);
    if (!fallback) {
      return null;
    }
    resolvedGoal = fallback;
  }

  const startKey = toKey(start.x, start.y);
  const goalKey = toKey(resolvedGoal.x, resolvedGoal.y);

  const openMap = new Map<string, NodeState>();
  const closed = new Set<string>();
  const nodeLookup = new Map<string, NodeState>();

  const startNode: NodeState = {
    x: start.x,
    y: start.y,
    g: 0,
    h: manhattan(start, resolvedGoal),
    f: manhattan(start, resolvedGoal),
    parentKey: null,
  };

  openMap.set(startKey, startNode);
  nodeLookup.set(startKey, startNode);

  let iterations = 0;
  while (openMap.size > 0 && iterations < maxIterations) {
    iterations += 1;
    const current = getLowestFNode(openMap);
    if (!current) {
      break;
    }
    const currentKey = toKey(current.x, current.y);
    if (currentKey === goalKey) {
      return rebuildPath(nodeLookup, currentKey);
    }

    openMap.delete(currentKey);
    closed.add(currentKey);

    for (const dir of ORTHO_DIRS) {
      const nx = current.x + dir.x;
      const ny = current.y + dir.y;
      if (!isPassable(grid, nx, ny)) {
        continue;
      }

      const neighborKey = toKey(nx, ny);
      if (closed.has(neighborKey)) {
        continue;
      }

      const tentativeG = current.g + 1;
      const existing = openMap.get(neighborKey);
      if (existing && tentativeG >= existing.g) {
        continue;
      }

      const h = manhattan({ x: nx, y: ny }, resolvedGoal);
      const node: NodeState = {
        x: nx,
        y: ny,
        g: tentativeG,
        h,
        f: tentativeG + h,
        parentKey: currentKey,
      };

      openMap.set(neighborKey, node);
      nodeLookup.set(neighborKey, node);
    }
  }

  return null;
}

export class AStarPathCache {
  private readonly routes = new Map<string, CachedRoute>();
  private readonly goalIndex = new Map<string, Set<string>>();
  private lastCleanupAt = -999;

  public constructor(
    private readonly maxEntries = 240,
    private readonly ttlSeconds = 2.5,
    private readonly goalScanLimit = 28,
  ) {}

  public clear(): void {
    this.routes.clear();
    this.goalIndex.clear();
    this.lastCleanupAt = -999;
  }

  public getPath(grid: number[][], start: GridPoint, goal: GridPoint, nowSeconds: number): GridPoint[] | null {
    const startKey = toKey(start.x, start.y);
    const goalKey = toKey(goal.x, goal.y);
    const routeKey = `${startKey}>${goalKey}`;

    this.cleanup(nowSeconds);

    const exact = this.routes.get(routeKey);
    if (exact && exact.expiresAt > nowSeconds) {
      exact.lastUsedAt = nowSeconds;
      return exact.path;
    }

    const goalRoutes = this.goalIndex.get(goalKey);
    if (goalRoutes) {
      let scanned = 0;
      for (const cachedKey of goalRoutes) {
        if (scanned >= this.goalScanLimit) {
          break;
        }
        scanned += 1;
        const route = this.routes.get(cachedKey);
        if (!route || route.expiresAt <= nowSeconds) {
          continue;
        }
        const startIndex = route.path.findIndex((point) => point.x === start.x && point.y === start.y);
        if (startIndex >= 0 && startIndex < route.path.length - 1) {
          const sliced = route.path.slice(startIndex);
          this.store(routeKey, startKey, goalKey, sliced, nowSeconds);
          return sliced;
        }
      }
    }

    const path = findPathAStar(grid, start, goal);
    if (!path) {
      return null;
    }
    this.store(routeKey, startKey, goalKey, path, nowSeconds);
    return path;
  }

  private cleanup(nowSeconds: number): void {
    if (nowSeconds - this.lastCleanupAt < 1) {
      return;
    }
    this.lastCleanupAt = nowSeconds;

    for (const [key, route] of this.routes) {
      if (route.expiresAt <= nowSeconds) {
        this.remove(key);
      }
    }

    if (this.routes.size <= this.maxEntries) {
      return;
    }

    const sorted = [...this.routes.values()].sort((a, b) => a.lastUsedAt - b.lastUsedAt);
    const removeCount = this.routes.size - this.maxEntries;
    for (let i = 0; i < removeCount; i += 1) {
      this.remove(sorted[i].key);
    }
  }

  private store(
    key: string,
    startKey: string,
    goalKey: string,
    path: GridPoint[],
    nowSeconds: number,
  ): void {
    const route: CachedRoute = {
      key,
      startKey,
      goalKey,
      path,
      expiresAt: nowSeconds + this.ttlSeconds,
      lastUsedAt: nowSeconds,
    };
    this.routes.set(key, route);

    if (!this.goalIndex.has(goalKey)) {
      this.goalIndex.set(goalKey, new Set());
    }
    this.goalIndex.get(goalKey)?.add(key);
  }

  private remove(key: string): void {
    const route = this.routes.get(key);
    if (!route) {
      return;
    }
    this.routes.delete(key);
    const bucket = this.goalIndex.get(route.goalKey);
    if (!bucket) {
      return;
    }
    bucket.delete(key);
    if (bucket.size === 0) {
      this.goalIndex.delete(route.goalKey);
    }
  }
}

function getLowestFNode(openMap: Map<string, NodeState>): NodeState | null {
  let best: NodeState | null = null;
  for (const node of openMap.values()) {
    if (!best || node.f < best.f || (node.f === best.f && node.h < best.h)) {
      best = node;
    }
  }
  return best;
}

function rebuildPath(nodeLookup: Map<string, NodeState>, goalKey: string): GridPoint[] {
  const path: GridPoint[] = [];
  let currentKey: string | null = goalKey;
  while (currentKey) {
    const node = nodeLookup.get(currentKey);
    if (!node) {
      break;
    }
    path.push({ x: node.x, y: node.y });
    currentKey = node.parentKey;
  }
  path.reverse();
  return path;
}

function findNearestPassable(grid: number[][], origin: GridPoint): GridPoint | null {
  const queue: GridPoint[] = [origin];
  const seen = new Set<string>([toKey(origin.x, origin.y)]);
  let index = 0;
  while (index < queue.length && index < 1200) {
    const current = queue[index];
    index += 1;
    if (isPassable(grid, current.x, current.y)) {
      return current;
    }
    for (const dir of ORTHO_DIRS) {
      const nx = current.x + dir.x;
      const ny = current.y + dir.y;
      const key = toKey(nx, ny);
      if (seen.has(key)) {
        continue;
      }
      if (ny < 0 || ny >= grid.length || nx < 0 || nx >= grid[0].length) {
        continue;
      }
      seen.add(key);
      queue.push({ x: nx, y: ny });
    }
  }
  return null;
}

function manhattan(a: GridPoint, b: GridPoint): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function isPassable(grid: number[][], x: number, y: number): boolean {
  if (y < 0 || y >= grid.length || x < 0 || x >= grid[0].length) {
    return false;
  }
  return grid[y][x] === 1;
}

function toKey(x: number, y: number): string {
  return `${x},${y}`;
}
