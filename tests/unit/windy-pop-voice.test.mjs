// Windy Pup's voice: what is said aloud, the signature that stops others using it, and the limits.
import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { createServer } from "node:http";
import { register } from "node:module";
import { test } from "node:test";

register(
  "data:text/javascript," +
    encodeURIComponent(`export async function resolve(s, c, next) {
  try { return await next(s, c); } catch (e) {
    if (s.startsWith(".") && !/\\.[a-z]+$/.test(s)) return next(s + ".ts", c);
    throw e;
  }
}`),
);
const base = "../../src/lib/windy-pop/";
const { OPENERS, openerClip, speakable, speechParts, PART_CHARS, SPOKEN_CHARS } = await import(base + "speech-text.ts");
const { FAILURES, REST_MS, hasVoice, isSignedReply, resetVoice, signReply, synthesize } = await import(base + "speech.ts");
const { voiceBudget } = await import(base + "budget.ts");
const on = { VOICE_BASE_URL: "http://127.0.0.1:9/v1", VOICE_API_KEY: "test-key" };

test("markdown is read as plain sentences", () => {
  assert.equal(speakable("**Yes!** See [our pricing](https://x.co/p) 🐶\n\n- Websites\n- `AI` tools\n1. Call us"), "Yes! See our pricing. Websites. AI tools. Call us.");
  assert.equal(speakable("[shout] hello <b>there</b>"), "shout hello b there /b.");
  assert.deepEqual(speechParts("🐶\n\n---"), []);
});

test("pieces fit the service, keep the order and stop at a sentence", () => {
  const long = Array.from({ length: 30 }, (_, i) => `Sentence number ${i} has a few more words in it.`).join(" ");
  const parts = speechParts(long);
  assert.ok(parts.length > 1 && parts.every((p) => p.length <= PART_CHARS && p.endsWith(".")));
  assert.ok(parts.join(" ").length <= SPOKEN_CHARS + 10 && long.startsWith(parts.join(" ")));
  const endless = speechParts("word ".repeat(900));
  assert.ok(endless.length <= 8 && endless.every((p) => p.length <= PART_CHARS));
  assert.ok(speechParts("x".repeat(3000)).every((p) => p.length <= PART_CHARS));
  assert.deepEqual(speechParts("It costs £1.50 a day. Fine? Good."), ["It costs £1.50 a day.", "Fine? Good."]);
  assert.deepEqual(speechParts("Yes, we build websites for small firms, and we connect them to the tools that your team already uses every day. Good."), [
    "Yes, we build websites for small firms,",
    "and we connect them to the tools,",
    "that your team already uses every day.",
    "Good.",
  ]);
  assert.deepEqual(speechParts("Yes! We do that. Every day."), ["Yes! We do that.", "Every day."]);
  assert.deepEqual(speechParts("Yes, we can. We build custom websites that fit the way your business works and connect them to your own tools."), [
    "Yes, we can.",
    "We build custom websites that fit the way your business works,",
    "and connect them to your own tools.",
  ]);
});

test("pieces are ready while the reply is still being written, and never change afterwards", () => {
  const replies = [
    "Yes! We build websites, and we connect them to your tools. See [our work. All of it](https://x.co/a.b) for more.\n\n- Websites\n- **AI tools.** Fast\n1. Call us. 2. Or write.\nWhat do you need? It costs £1.50 a day.",
    "Here is code.\n```js\nfoo. bar\n```\nThat is all. Anything else?",
    Array.from({ length: 30 }, (_, i) => `Sentence number ${i} has a few more words in it.`).join(" "),
    "word ".repeat(300),
  ];
  for (const reply of replies) {
    const all = speechParts(reply);
    let ready = 0;
    for (let n = 0; n <= reply.length; n += 1) {
      const parts = speechParts(reply.slice(0, n), false);
      assert.deepEqual(parts, all.slice(0, parts.length), `after ${n} characters`);
      assert.ok(parts.length >= ready);
      ready = parts.length;
    }
  }
  assert.deepEqual(speechParts("Yes, we can do that! We", false), ["Yes, we can do that!"]);
});

test("an opener is a piece of its own, exactly as it was recorded", () => {
  assert.equal(openerClip("Something else."), undefined);
  assert.equal(openerClip("Yes, we can build that for you."), openerClip("Yes, we can build that for you!"));
  assert.equal(new Set(OPENERS.map(openerClip)).size, OPENERS.length);
  for (const opener of OPENERS) {
    const { size } = statSync(new URL(`../../public/windy-pop/openers/${openerClip(opener)}.mp3`, import.meta.url));
    assert.ok(size > 3000 && size < 40000, `${opener} is recorded`);
    assert.equal(speechParts(`${opener} We build websites for small firms.`, false)[0], opener);
    assert.equal(speechParts(`${opener.replace("'", "’")} We build websites.`, false)[0], opener);
  }
});

test("the voice is off unless switched on, and only signed replies are read", () => {
  assert.equal(hasVoice({ VOICE_API_KEY: "k" }), false);
  assert.equal(hasVoice({ VOICE_BASE_URL: "http://x" }), false);
  assert.equal(hasVoice(on), true);
  const signature = signReply("Hello.", on);
  assert.ok(isSignedReply("Hello.", signature, on));
  assert.ok(!isSignedReply("Hello!", signature, on));
  assert.ok(!isSignedReply("Hello.", "nope", on));
  assert.ok(!isSignedReply("Hello.", signature, { ...on, VOICE_API_KEY: "other" }));
  assert.ok(!signature.includes("test-key"));
});

/** A stand-in for the voice service; `mode` is what it does next. */
async function withService(run) {
  const state = { mode: "ok", calls: 0, seen: null };
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const c of req) body += c;
    state.calls += 1;
    state.seen = { url: req.url, auth: req.headers.authorization, body: JSON.parse(body) };
    if (state.mode === "stuck") return;
    if (state.mode === "ok") return void res.writeHead(200, { "content-type": "audio/mpeg" }).end("sound");
    if (state.mode === "page") return void res.writeHead(200, { "content-type": "text/html" }).end("<h1>login</h1>");
    res.writeHead(state.mode, { "content-type": "text/plain" }).end("secret detail");
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  resetVoice();
  try {
    await run(state, { ...on, VOICE_BASE_URL: `http://127.0.0.1:${server.address().port}/v1/`, VOICE_NAME: "sunny" });
  } finally {
    resetVoice();
    server.closeAllConnections();
    server.close();
  }
}
const code = (c) => (e) => e.code === c && !String(e).includes("secret");

test("synthesize returns the audio, and failures become short codes", () =>
  withService(async (service, env) => {
    const { audio, type } = await synthesize("Hi.", undefined, env);
    assert.deepEqual([Buffer.from(audio).toString(), type], ["sound", "audio/mpeg"]);
    assert.deepEqual([service.seen.url, service.seen.auth, service.seen.body.voice, service.seen.body.input], ["/v1/audio/speech", "Bearer test-key", "sunny", "Hi."]);
    service.mode = 500;
    await assert.rejects(synthesize("Hi.", undefined, env), code("upstream_error"));
    service.mode = "page"; // e.g. the tunnel's own error page
    await assert.rejects(synthesize("Hi.", undefined, env), code("upstream_error"));
  }));

test("a stuck service is given up on in time", () =>
  withService(async (service, env) => {
    service.mode = "stuck";
    const t = Date.now();
    await assert.rejects(synthesize("Hi.", undefined, env, 150), code("timeout"));
    assert.ok(Date.now() - t < 1500);
  }));

test("after failures in a row the voice rests, asks nobody, then recovers", () =>
  withService(async (service, env) => {
    service.mode = 500;
    for (let i = 0; i < FAILURES; i += 1) await assert.rejects(synthesize("Hi.", undefined, env));
    assert.equal(hasVoice(env), false);
    await assert.rejects(synthesize("Hi.", undefined, env), code("not_configured"));
    assert.equal(service.calls, FAILURES);
    assert.equal(hasVoice(env, Date.now() + REST_MS + 1), true);
    const now = Date.now;
    try {
      Date.now = () => now() + REST_MS + 1;
      await assert.rejects(synthesize("Hi.", undefined, env)); // still broken: rests again after one try
      assert.equal(hasVoice(env), false);
      Date.now = () => now() + 2 * REST_MS + 2;
      service.mode = "ok";
      await synthesize("Hi.", undefined, env);
      assert.equal(hasVoice(env), true);
    } finally {
      Date.now = now;
    }
  }));

test("a busy service and a visitor who leaves are not failures", () =>
  withService(async (service, env) => {
    service.mode = 503;
    for (let i = 0; i < FAILURES + 1; i += 1) await assert.rejects(synthesize("Hi.", undefined, env), code("rate_limited"));
    service.mode = "stuck";
    for (let i = 0; i < FAILURES + 1; i += 1) await assert.rejects(synthesize("Hi.", AbortSignal.timeout(20), env));
    assert.equal(hasVoice(env), true);
  }));

test("the voice has its own address and daily limits", async () => {
  const calls = [];
  const limiter = (blocked) => async (scope, _key, windows) => (calls.push([scope, windows[0].limit]), scope === blocked);
  assert.deepEqual(await voiceBudget(limiter(""), "a", { WINDY_VOICE_DAILY_LIMIT: "50" }), { ok: true });
  assert.deepEqual(calls.at(-1), ["windy-pop-voice-global", 50]);
  assert.equal((await voiceBudget(limiter("windy-pop-voice"), "a", {})).scope, "address");
  assert.equal((await voiceBudget(limiter("windy-pop-voice-global"), "a", {})).scope, "global");
});
