"use client";

import { useState } from "react";
import type { Look } from "./looks";
import { WindyPopStage } from "./WindyPopStage";

/*
 * Dev-only (/windy-pup-capture): the hero dog standing as it stands in the hero's window, alone on a
 * transparent page, in colour or wholly in ink. The viewport is the stills' frame: 1.8 by 1.3 of its
 * height, its feet 0.9 of its height from the left and 1.2 from the top (duo.module.css .windowPoster).
 * <body data-capture="ready"> once it is drawn and standing.
 */
export function PupCapture({ ink, height, look }: { ink: boolean; height: number; look: Look }) {
  const [live, setLive] = useState(false);
  const [arrived, setArrived] = useState(false);
  const ready = live && arrived;
  return (
    <>
      <style>{`html,body{background:transparent!important}`}</style>
      <div data-capture-root="" data-capture={ready ? "ready" : "loading"} style={{ position: "fixed", inset: 0 }}>
        <WindyPopStage
          id="windy-pop-capture"
          intro={false}
          eager
          palette="duo"
          window={ink ? { x: -10, y: -10, width: 0, height: 0 } : { x: 0, y: 0, width: height * 1.8, height: height * 1.3 }}
          place={{ x: height * 0.9, y: height * 1.2, height, anchor: "capture" }}
          heading={-1}
          skin={look}
          className="absolute inset-0"
          onStateChange={(state) => state === "live" && setLive(true)}
          onArrivedChange={setArrived}
        />
      </div>
    </>
  );
}
