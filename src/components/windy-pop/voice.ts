/*
 * Plays a spoken reply and says how loud it is right now, for the dog's mouth. Pieces come in while the reply is
 * still being written and their sound is fetched ahead, so speech starts as soon as the first one is ready. Browsers only allow sound after a tap or a key press:
 * unlock() runs inside the visitor's own send or button press.
 */
/** Words nobody hears by now come too late: the first piece, then a gap between pieces (ms). */
const FIRST_MS = 8_000;
const GAP_MS = 6_000;
/** After this many replies in a row without a voice, stop asking for a while. */
const GIVE_UP = 2;
const PAUSE_MS = 120_000;

/** The next piece is asked for this long after the one before it: the voice makes one at a time, and the first must be first. */
const STAGGER_MS = 150;
const AHEAD = 2;
const BUSY_MS = 700;

type Handlers = { onStart: () => void; onEnd: () => void };
type Piece = { text: string; voice: string; clip?: string; audio?: Promise<AudioBuffer> };
/** One reply being spoken: pieces are added as they are written, then finish(). */
export type Talk = { add: (text: string, voice: string, clip?: string) => void; finish: () => void };

export function createVoice() {
  let context: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let samples = new Float32Array(1024);
  let run = 0;
  let playing: AudioBufferSourceNode | null = null;
  let abort: AbortController | null = null;
  let peak = 0.12;
  let failed = 0;
  let pausedUntil = 0;
  /** From the first sound to the last, the pauses between pieces included. */
  let talking = false;
  /** Wakes the reply that waits for its next piece. */
  let nudge: (() => void) | null = null;

  function unlock() {
    if (!context) {
      if (typeof AudioContext === "undefined") return;
      context = new AudioContext();
      analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      samples = new Float32Array(analyser.fftSize);
      analyser.connect(context.destination);
    }
    if (context.state !== "running") void context.resume().catch(() => {});
  }

  function stop() {
    run += 1;
    talking = false;
    abort?.abort();
    abort = null;
    const source = playing;
    playing = null;
    try {
      source?.stop();
    } catch {}
    nudge?.();
  }

  async function fetchPiece({ text, voice, clip }: Piece, signal: AbortSignal, retry = true): Promise<AudioBuffer> {
    if (clip) {
      // Recorded in advance: a small file of the site itself, much nearer than the voice service.
      const res = await fetch(`/windy-pop/openers/${clip}.mp3`, { signal }).catch(() => null);
      if (res?.ok && context) return context.decodeAudioData(await res.arrayBuffer());
      if (signal.aborted) throw new Error("stopped");
    }
    const res = await fetch("/api/windy-pop/speak", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, voice }), signal });
    if ((res.status === 429 || res.status === 502) && retry) {
      // Busy with somebody else's sentence, or the line dropped: once more, a moment later.
      await new Promise((resolve) => setTimeout(resolve, BUSY_MS));
      if (!signal.aborted) return fetchPiece({ text, voice }, signal, false);
    }
    if (!res.ok || !context) throw new Error("no voice");
    return context.decodeAudioData(await res.arrayBuffer());
  }

  /** A question was sent: gets the voice ready while the reply is being thought up. */
  const warm = () => void fetch("/api/windy-pop/speak", { cache: "no-store" }).catch(() => {});

  /** False while the voice has been failing: replies stay silent, and nothing waits for it. */
  const ready = () => performance.now() >= pausedUntil;

  /** Rejects when a piece is not here in time, and stops waiting for it. */
  function inTime<T>(work: Promise<T>, ms: number, controller: AbortController): Promise<T> {
    let timer: ReturnType<typeof setTimeout>;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error("late"));
        controller.abort();
      }, ms);
    });
    return Promise.race([work, late]).finally(() => clearTimeout(timer));
  }

  /** Starts a reply. onEnd runs once it is said or could not be made, but not after stop(): the caller knows then. */
  function start(handlers: Handlers): Talk {
    stop();
    const mine = run;
    const controller = new AbortController();
    abort = controller;
    const queue: Piece[] = [];
    let finished = false;
    let askedAt = -Infinity;

    const fetchAhead = () => {
      for (const piece of queue.slice(0, queue[0]?.clip ? AHEAD + 1 : AHEAD)) {
        if (piece.audio) continue;
        if (piece.clip) {
          piece.audio = fetchPiece(piece, controller.signal);
          piece.audio.catch(() => {});
          continue;
        }
        const wait = Math.max(0, askedAt + STAGGER_MS - performance.now());
        askedAt = performance.now() + wait;
        piece.audio = new Promise<void>((resolve) => setTimeout(resolve, wait)).then(() => fetchPiece(piece, controller.signal));
        piece.audio.catch(() => {});
      }
    };
    void play(mine, controller, queue, fetchAhead, () => finished, handlers);
    return {
      add(text, voice, clip) {
        if (mine !== run || finished) return;
        queue.push({ text, voice, clip });
        fetchAhead();
        nudge?.();
      },
      finish() {
        finished = true;
        if (mine === run) nudge?.();
      },
    };
  }

  async function play(mine: number, controller: AbortController, queue: Piece[], fetchAhead: () => void, isFinished: () => boolean, { onStart, onEnd }: Handlers) {
    let started = false;
    try {
      unlock();
      if (!context || !analyser) return;
      for (;;) {
        while (!queue.length && !isFinished() && mine === run) await new Promise<void>((resolve) => (nudge = resolve));
        const piece = queue[0];
        if (mine !== run || !piece?.audio) return;
        const audio = await inTime(piece.audio, started ? GAP_MS : FIRST_MS, controller);
        if (mine !== run) return;
        queue.shift();
        fetchAhead();
        // Still locked (no tap yet, or the tab was put away): stay silent rather than speak late.
        if (context.state !== "running") return;
        const source = context.createBufferSource();
        source.buffer = audio;
        source.connect(analyser);
        playing = source;
        const ended = new Promise<void>((resolve) => (source.onended = () => resolve()));
        source.start();
        if (!started) {
          started = true;
          talking = true;
          failed = 0;
          onStart();
        }
        await ended;
        if (mine !== run) return;
        playing = null;
      }
    } catch {
      // The reply is on the screen; a voice that fails is only silence.
      if (mine === run && !started && ++failed >= GIVE_UP) {
        failed = 0;
        pausedUntil = performance.now() + PAUSE_MS;
      }
    } finally {
      if (mine === run) {
        // Later pieces of this reply are not wanted any more.
        run += 1;
        controller.abort();
        talking = false;
        playing = null;
        abort = null;
        onEnd();
      }
    }
  }

  /** 0..1 while Windy speaks (0, mouth shut, in a pause between pieces), -1 when silent. */
  function level(): number {
    if (!talking || !analyser) return -1;
    if (!playing) return 0;
    analyser.getFloatTimeDomainData(samples);
    let sum = 0;
    for (let i = 0; i < samples.length; i += 1) sum += samples[i] * samples[i];
    const rms = Math.sqrt(sum / samples.length);
    // Against the voice's own loud moments, so any voice opens the mouth the same.
    peak = Math.max(rms, peak * 0.9985, 0.04);
    const share = rms / peak;
    return share < 0.12 ? 0 : Math.min(1, Math.pow(share, 0.8));
  }

  function dispose() {
    stop();
    void context?.close().catch(() => {});
    context = null;
    analyser = null;
  }

  return { ready, unlock, warm, start, stop, level, dispose };
}

export type Voice = ReturnType<typeof createVoice>;
