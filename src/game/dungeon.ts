import type { DungeonLayout, Leaf, Room, RoomType } from "./types";
import { randomInt, shuffle } from "./utils";

export function generateDungeonLayout(width: number, height: number, floor: number): DungeonLayout {
  const grid = Array.from({ length: height }, () => Array<number>(width).fill(0));
  const root: Leaf = { x: 1, y: 1, w: width - 2, h: height - 2 };
  splitLeaf(root, 0);

  const leaves: Leaf[] = [];
  collectLeaves(root, leaves);

  const rooms: Room[] = [];
  let roomId = 0;

  for (const leaf of leaves) {
    const room = carveRoom(leaf, grid, roomId);
    if (!room) {
      continue;
    }
    rooms.push(room);
    roomId += 1;
  }

  if (rooms.length < 2) {
    throw new Error("Dungeon generation failed: insufficient rooms");
  }

  const allEdges: Array<{ a: number; b: number; dist: number }> = [];
  for (let i = 0; i < rooms.length; i += 1) {
    for (let j = i + 1; j < rooms.length; j += 1) {
      const a = rooms[i];
      const b = rooms[j];
      const dist = Math.hypot(a.centerX - b.centerX, a.centerY - b.centerY);
      allEdges.push({ a: i, b: j, dist });
    }
  }

  const mst = buildMst(rooms.length, allEdges);
  for (const edge of mst) {
    carveCorridor(grid, rooms[edge.a], rooms[edge.b]);
  }

  const extras = allEdges.filter((edge) => !mst.some((item) => sameEdge(item, edge)));
  shuffle(extras);
  const extraCount = Math.max(1, Math.floor(rooms.length * 0.2));
  for (let i = 0; i < Math.min(extraCount, extras.length); i += 1) {
    carveCorridor(grid, rooms[extras[i].a], rooms[extras[i].b]);
  }

  const startRoomId = randomInt(0, rooms.length - 1);
  const start = rooms[startRoomId];
  let bossRoomId = 0;
  let farthest = -1;

  for (const room of rooms) {
    const distance = Math.hypot(room.centerX - start.centerX, room.centerY - start.centerY);
    if (distance > farthest) {
      farthest = distance;
      bossRoomId = room.id;
    }
  }

  for (const room of rooms) {
    room.type = "normal";
  }

  const startRoom = rooms.find((room) => room.id === startRoomId);
  const bossRoom = rooms.find((room) => room.id === bossRoomId);
  if (startRoom) {
    startRoom.type = "start";
  }
  if (bossRoom) {
    bossRoom.type = "boss";
  }

  const candidateIds = rooms
    .filter((room) => room.type === "normal")
    .map((room) => room.id);
  shuffle(candidateIds);

  assignType(rooms, candidateIds, "shop");
  assignType(rooms, candidateIds, "chest");
  assignType(rooms, candidateIds, "event");

  const eliteCount = Math.min(candidateIds.length, 1 + Math.floor(floor / 2));
  for (let i = 0; i < eliteCount; i += 1) {
    assignType(rooms, candidateIds, "elite");
  }

  return {
    width,
    height,
    grid,
    rooms,
    startRoomId,
    bossRoomId,
  };
}

export function hasAdjacentFloor(grid: number[][], x: number, y: number): boolean {
  const offsets = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (const [dx, dy] of offsets) {
    if (grid[y + dy][x + dx] === 1) {
      return true;
    }
  }
  return false;
}

export function getRoomColor(type: RoomType): string {
  switch (type) {
    case "start":
      return "#7ee3b8";
    case "elite":
      return "#ffd87d";
    case "shop":
      return "#78f7d1";
    case "chest":
      return "#7dc2ff";
    case "event":
      return "#d6a4ff";
    case "boss":
      return "#ff7272";
    case "normal":
    default:
      return "#7f94b8";
  }
}

function splitLeaf(leaf: Leaf, depth: number): void {
  if (depth >= 6) {
    return;
  }

  const minLeafSize = 12;
  const canSplitVertical = leaf.w >= minLeafSize * 2;
  const canSplitHorizontal = leaf.h >= minLeafSize * 2;
  if (!canSplitVertical && !canSplitHorizontal) {
    return;
  }

  let vertical = Math.random() > 0.5;
  if (canSplitVertical && !canSplitHorizontal) {
    vertical = true;
  } else if (!canSplitVertical && canSplitHorizontal) {
    vertical = false;
  } else {
    const ratio = leaf.w / leaf.h;
    if (ratio > 1.25) {
      vertical = true;
    }
    if (ratio < 0.8) {
      vertical = false;
    }
  }

  if (vertical) {
    const split = randomInt(minLeafSize, leaf.w - minLeafSize);
    leaf.left = { x: leaf.x, y: leaf.y, w: split, h: leaf.h };
    leaf.right = { x: leaf.x + split, y: leaf.y, w: leaf.w - split, h: leaf.h };
  } else {
    const split = randomInt(minLeafSize, leaf.h - minLeafSize);
    leaf.left = { x: leaf.x, y: leaf.y, w: leaf.w, h: split };
    leaf.right = { x: leaf.x, y: leaf.y + split, w: leaf.w, h: leaf.h - split };
  }

  if (leaf.left) {
    splitLeaf(leaf.left, depth + 1);
  }
  if (leaf.right) {
    splitLeaf(leaf.right, depth + 1);
  }
}

function collectLeaves(node: Leaf, out: Leaf[]): void {
  if (!node.left && !node.right) {
    out.push(node);
    return;
  }
  if (node.left) {
    collectLeaves(node.left, out);
  }
  if (node.right) {
    collectLeaves(node.right, out);
  }
}

function carveRoom(leaf: Leaf, grid: number[][], id: number): Room | null {
  const minSize = 5;
  const maxSize = 11;

  const roomW = randomInt(minSize, Math.min(maxSize, leaf.w - 2));
  const roomH = randomInt(minSize, Math.min(maxSize, leaf.h - 2));

  const minX = leaf.x + 1;
  const maxX = leaf.x + leaf.w - roomW - 1;
  const minY = leaf.y + 1;
  const maxY = leaf.y + leaf.h - roomH - 1;

  if (maxX <= minX || maxY <= minY) {
    return null;
  }

  const x = randomInt(minX, maxX);
  const y = randomInt(minY, maxY);

  for (let yy = y; yy < y + roomH; yy += 1) {
    for (let xx = x; xx < x + roomW; xx += 1) {
      grid[yy][xx] = 1;
    }
  }

  return {
    id,
    x,
    y,
    w: roomW,
    h: roomH,
    centerX: Math.floor(x + roomW * 0.5),
    centerY: Math.floor(y + roomH * 0.5),
    type: "normal",
  };
}

function buildMst(roomCount: number, edges: Array<{ a: number; b: number; dist: number }>) {
  const visited = new Set<number>([0]);
  const result: Array<{ a: number; b: number; dist: number }> = [];

  while (visited.size < roomCount) {
    let best: { a: number; b: number; dist: number } | null = null;
    for (const edge of edges) {
      const aVisited = visited.has(edge.a);
      const bVisited = visited.has(edge.b);
      if (aVisited === bVisited) {
        continue;
      }
      if (!best || edge.dist < best.dist) {
        best = edge;
      }
    }

    if (!best) {
      break;
    }

    result.push(best);
    visited.add(best.a);
    visited.add(best.b);
  }

  return result;
}

function carveCorridor(grid: number[][], a: Room, b: Room): void {
  const x1 = a.centerX;
  const y1 = a.centerY;
  const x2 = b.centerX;
  const y2 = b.centerY;
  const horizontalFirst = Math.random() > 0.5;

  if (horizontalFirst) {
    carveLine(grid, x1, y1, x2, y1);
    carveLine(grid, x2, y1, x2, y2);
  } else {
    carveLine(grid, x1, y1, x1, y2);
    carveLine(grid, x1, y2, x2, y2);
  }
}

function carveLine(grid: number[][], x1: number, y1: number, x2: number, y2: number): void {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);

  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      for (let oy = -1; oy <= 1; oy += 1) {
        for (let ox = -1; ox <= 1; ox += 1) {
          const xx = x + ox;
          const yy = y + oy;
          if (yy < 0 || yy >= grid.length || xx < 0 || xx >= grid[0].length) {
            continue;
          }
          grid[yy][xx] = 1;
        }
      }
    }
  }
}

function assignType(rooms: Room[], candidateIds: number[], type: RoomType): void {
  const id = candidateIds.shift();
  if (id === undefined) {
    return;
  }
  const room = rooms.find((item) => item.id === id);
  if (!room) {
    return;
  }
  room.type = type;
}

function sameEdge(
  a: { a: number; b: number },
  b: { a: number; b: number },
): boolean {
  return (a.a === b.a && a.b === b.b) || (a.a === b.b && a.b === b.a);
}
