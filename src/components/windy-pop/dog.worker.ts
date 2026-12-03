import { buffersOf, dogArrays } from "./parts";

/* Builds the dog's geometry off the main thread (dog-data.ts starts it); the arrays are transferred, not copied. */
self.onmessage = (event: MessageEvent<{ density: number }>) => {
  const arrays = dogArrays(event.data.density);
  (self as unknown as Worker).postMessage(arrays, buffersOf(arrays));
};
