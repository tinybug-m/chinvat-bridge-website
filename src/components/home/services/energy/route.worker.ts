import { routeWire } from "./route";
import type { RouteArgs } from "./route-client";

/* The wire's router, off the main thread (route-client.ts sends the page as measured). */
self.onmessage = (event: MessageEvent<{ id: number; args: RouteArgs }>) => {
  const { id, args } = event.data;
  let wire = null;
  try {
    wire = routeWire(...args);
  } catch (error) {
    (self as unknown as Worker).postMessage({ id, error: String(error) });
    return;
  }
  (self as unknown as Worker).postMessage({ id, wire });
};
