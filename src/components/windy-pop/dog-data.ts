import type { QualityProfile } from "@/components/three/core/types";
import type { DogArrays } from "./parts";

/*
 * The dog's geometry, once per page: building it takes a second or more of solid arithmetic, so it
 * runs in a worker, and the hero, corner and contact stages share the one result. Without workers
 * (or if the worker fails) it is built here instead, as it always was.
 */

/** 1 on capable devices, 0.5 on phones and weak GPUs. */
export const dogDensity = (quality: Pick<QualityProfile, "tier" | "mobile">) => (quality.tier === "low" || quality.mobile ? 0.5 : 1);

const built = new Map<number, Promise<DogArrays>>();

function inWorker(density: number): Promise<DogArrays> {
  return new Promise((resolve, reject) => {
    if (typeof Worker === "undefined") {
      reject(new Error("no Worker"));
      return;
    }
    const worker = new Worker(new URL("./dog.worker.ts", import.meta.url), { type: "module", name: "windy-pup-build" });
    worker.onmessage = (event: MessageEvent<DogArrays>) => {
      worker.terminate();
      resolve(event.data);
    };
    worker.onerror = (event) => {
      worker.terminate();
      reject(new Error(event.message || "worker failed"));
    };
    worker.postMessage({ density });
  });
}

export function loadDog(density: number): Promise<DogArrays> {
  let arrays = built.get(density);
  if (!arrays) {
    arrays = inWorker(density).catch(async (error) => {
      if (process.env.NODE_ENV !== "production") console.warn("[windy-pop] building the dog on the main thread:", error);
      const { dogArrays } = await import("./parts");
      return dogArrays(density);
    });
    built.set(density, arrays);
  }
  return arrays;
}
