import type { Wire, routeWire } from "./route";

/*
 * Routing the wire is the costliest thing the page does in script (100 to 200 ms on a mid-range
 * laptop, on load and again after every resize), and it is pure arithmetic on what EnergyFlow
 * measured, so it runs in a worker, kept for the page's life. Where a worker cannot start, or fails,
 * the router runs here instead, as it always did.
 */

export type RouteArgs = Parameters<typeof routeWire>;

type Reply = { id: number; wire?: Wire; error?: string };

let worker: Worker | null | undefined;
let next = 0;
const waiting = new Map<number, { resolve: (wire: Wire) => void; reject: (error: Error) => void }>();

function start(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = typeof Worker === "undefined" ? null : new Worker(new URL("./route.worker.ts", import.meta.url), { type: "module", name: "energy-route" });
  } catch {
    worker = null;
  }
  if (!worker) return null;
  worker.onmessage = (event: MessageEvent<Reply>) => {
    const { id, wire, error } = event.data;
    const job = waiting.get(id);
    waiting.delete(id);
    if (!job) return;
    if (wire) job.resolve(wire);
    else job.reject(new Error(error ?? "no route"));
  };
  worker.onerror = () => {
    // The worker is unusable: fail what is waiting (each falls back below) and stop using it.
    worker?.terminate();
    worker = null;
    for (const job of waiting.values()) job.reject(new Error("route worker failed"));
    waiting.clear();
  };
  return worker;
}

async function onThisThread(args: RouteArgs): Promise<Wire> {
  const { routeWire } = await import("./route");
  return routeWire(...args);
}

export function routeOffThread(args: RouteArgs): Promise<Wire> {
  const w = start();
  if (!w) return onThisThread(args);
  const id = ++next;
  return new Promise<Wire>((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    w.postMessage({ id, args });
  }).catch(() => onThisThread(args));
}
