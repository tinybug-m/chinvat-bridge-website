import { HEAD_CENTER, TAIL_CURVE, jawWeight, settle, type Vec3 } from "./anatomy";
import { EAR_ROOT, buildDog, type PartData, type PartName } from "./build";
import { legOf } from "./pose";

/*
 * The dog's geometry as flat arrays, ready to hand to three.js: everything about the body that does
 * not depend on the page (the build itself, the rig weights, where each particle flies in from).
 * It is pure and seeded, so it runs in a worker (dog.worker.ts) once per page and every stage on the
 * page shares the result; scene.ts only wraps the arrays in buffer attributes.
 */

/** Components per vertex of each attribute. */
export const WIDTH: Record<string, number> = {
  position: 3,
  normal: 3,
  aColour: 3,
  aNormal: 3,
  aSit: 3,
  aSitNormal: 3,
  aAlpha: 1,
  aDelay: 1,
  aSway: 1,
  aFlow: 1,
  aRig: 3,
  aTear: 1,
  aEdge: 1,
  aStart: 3,
  aSize: 1,
  aSquare: 1,
};

export type Attributes = Record<string, Float32Array>;

export interface PartArrays {
  lines: Attributes;
  points: Attributes;
  volume: Attributes;
  index: Uint32Array;
}

export interface DogArrays {
  parts: Record<PartName, PartArrays>;
  /** The scene's random state after the parts: the eyes, nose and mouth continue the same sequence. */
  seed: number;
}

/** Where each part's group sits: its origin in its data space, where data space goes in the model, and its rig. */
export const PLACEMENT: Record<PartName, { origin: Vec3; toModel: Vec3; kind: "head" | "legs" | null }> = {
  body: { origin: [0, 0, 0], toModel: [0, 0, 0], kind: "legs" },
  tail: { origin: settle(TAIL_CURVE[0]), toModel: [0, 0, 0], kind: null },
  head: { origin: [0, 0, 0], toModel: settle(HEAD_CENTER), kind: "head" },
  earL: { origin: EAR_ROOT(-1), toModel: settle(HEAD_CENTER), kind: null },
  earR: { origin: EAR_ROOT(1), toModel: settle(HEAD_CENTER), kind: null },
};

/** In the order the scene has always built them: the random sequence depends on it. */
export const PART_ORDER: PartName[] = ["body", "tail", "head", "earL", "earR"];

/**
 * One part's arrays. `origin` is the part's group origin in its data space; `toModel` places data
 * space in the model. `random` supplies where each particle flies in from.
 */
export function partArrays(part: PartData, origin: Vec3, toModel: Vec3, kind: "head" | "legs" | null, random: () => number): PartArrays {
  const hasJaw = kind === "head";
  // How much of each head vertex belongs to the lower jaw.
  const jawOf = (p: number[]) => (hasJaw ? jawWeight(p as Vec3) : 0);
  // The rig attribute: jaw weight, then which leg carries each point of the trunk and how
  // firmly (pose.ts).
  const rigFor = (p: number[], out: Float32Array, i: number) => {
    out[i * 3] = jawOf(p);
    if (kind !== "legs") return;
    const [leg, weight] = legOf(p as Vec3);
    out[i * 3 + 1] = leg;
    out[i * 3 + 2] = weight;
  };
  const attributes = (dots: PartData["points"], points: boolean): Attributes => {
    const n = dots.length;
    const position = new Float32Array(n * 3);
    const start = new Float32Array(n * 3);
    const colour = new Float32Array(n * 3);
    const normal = new Float32Array(n * 3);
    const alpha = new Float32Array(n);
    const delay = new Float32Array(n);
    const sway = new Float32Array(n);
    const flow = new Float32Array(n);
    const edge = new Float32Array(n);
    const square = new Float32Array(n);
    const size = new Float32Array(n);
    const sit = new Float32Array(n * 3);
    const sitNormals = new Float32Array(n * 3);
    const bends = new Float32Array(n * 3);
    // Strands that would span the open mouth fade out instead of stretching across it.
    const tear = new Float32Array(n);
    dots.forEach((d, i) => {
      for (let k = 0; k < 3; k += 1) position[i * 3 + k] = d.p[k] - origin[k];
      for (let k = 0; k < 3; k += 1) sit[i * 3 + k] = (d.sit ?? d.p)[k] - origin[k];
      const sitN = d.sitN ?? d.n;
      if (sitN) sitNormals.set(sitN, i * 3);
      colour.set(d.colour, i * 3);
      if (d.n) normal.set(d.n, i * 3);
      alpha[i] = d.alpha;
      delay[i] = d.delay;
      sway[i] = d.sway ?? 0;
      flow[i] = d.flow ?? 0;
      edge[i] = d.edge ?? 0;
      square[i] = d.square ?? 0;
      size[i] = d.size;
      rigFor(d.p, bends, i);
      if (!points) tear[i] = Math.abs(jawOf(d.p) - jawOf(dots[i ^ 1].p)) > 0.4 ? 1 : 0;
      if (points) {
        // Where the particle emerges: a wide, loose shell around where the dog will stand.
        const a = random() * Math.PI * 2;
        const y = random() * 2 - 1;
        const r = 0.75 + random() * 0.85;
        const ring = Math.sqrt(1 - y * y);
        const from: Vec3 = [Math.cos(a) * ring * r, 1.2 + y * r * 0.75, Math.sin(a) * ring * r];
        for (let k = 0; k < 3; k += 1) start[i * 3 + k] = from[k] - toModel[k] - origin[k];
      }
    });
    const out: Attributes = {
      position,
      aColour: colour,
      aNormal: normal,
      aSit: sit,
      aSitNormal: sitNormals,
      aAlpha: alpha,
      aDelay: delay,
      aSway: sway,
      aFlow: flow,
      aRig: bends,
      aTear: tear,
      aEdge: edge,
    };
    if (points) Object.assign(out, { aStart: start, aSize: size, aSquare: square });
    return out;
  };

  const positions = new Float32Array(part.mesh.positions.length);
  part.mesh.positions.forEach((v, i) => (positions[i] = v - origin[i % 3]));
  const rigs = new Float32Array(positions.length);
  for (let i = 0; i < positions.length / 3; i += 1) rigFor(part.mesh.positions.slice(i * 3, i * 3 + 3), rigs, i);
  const volume: Attributes = {
    position: positions,
    normal: new Float32Array(part.mesh.normals),
    aSit: new Float32Array((part.mesh.sit ?? part.mesh.positions).map((v, i) => v - origin[i % 3])),
    aSitNormal: new Float32Array(part.mesh.sitNormals ?? part.mesh.normals),
    aRig: rigs,
  };
  // Lines first, then points: the order the random sequence was always drawn in.
  const lines = attributes(part.lines, false);
  const points = attributes(part.points, true);
  return { lines, points, volume, index: new Uint32Array(part.mesh.indices) };
}

/** `density` is 1 on capable devices, 0.5 on phones and weak GPUs (buildDog). */
export function dogArrays(density: number): DogArrays {
  const dog = buildDog(density);
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

  const parts = {} as Record<PartName, PartArrays>;
  for (const name of PART_ORDER) {
    const { origin, toModel, kind } = PLACEMENT[name];
    parts[name] = partArrays(dog[name], origin, toModel, kind, random);
  }
  return { parts, seed };
}

/** Every buffer in the result, to transfer rather than copy out of the worker. */
export function buffersOf(arrays: DogArrays): ArrayBuffer[] {
  const out: ArrayBuffer[] = [];
  for (const part of Object.values(arrays.parts)) {
    for (const group of [part.lines, part.points, part.volume]) for (const array of Object.values(group)) out.push(array.buffer as ArrayBuffer);
    out.push(part.index.buffer as ArrayBuffer);
  }
  return out;
}
