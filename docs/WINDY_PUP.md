# Windy Pup

The dog hero and chat assistant.

## Where it shows

- `/`: the homepage. The dog is the hero (`variants/open/OpenHero.tsx`), trots out to the bottom corner as the
  page scrolls, and sits in the contact section (`variants/contact/HomeContact.tsx`). `/windy-pup` redirects here.

The chat is offered only where `isChatAvailable()` says the API will answer: in development, or in production
with `WINDY_POP_LAB_ENABLED=1` and a model key. Otherwise the pages show the dog and the plain enquiry form.

## Code

| Part | Where |
|---|---|
| Dog (3D) | `src/components/windy-pop/{WindyPopStage.tsx,scene,shaders,pose,anatomy,build}`; geometry built once per page in a worker: `parts.ts`, `dog.worker.ts`, `dog-data.ts` |
| Page behaviour | `src/components/windy-pop/variants/{duo,open,contact}/` |
| Chat | `variants/minimal-chat/`, `useWindyChat.ts`, `Handoff.tsx`, `Markdown.tsx` |
| Chat server | `src/app/api/windy-pop/chat/route.ts`, `src/lib/windy-pop/` |
| Looks | `looks.ts`: the hologram (the homepage's, `DEFAULT_LOOK`) and the original, via `<WindyPopSkin>` or the stage's `skin` prop |
| Stills | `public/windy-pop/duo/stand-{ink,colour}.webp`: the hero dog in place, drawn and built (the intro, the pup loader, the no-WebGL hero). `node scripts/windy-pop/capture-stills.mjs` with a dev server running (dev-only page `/windy-pup-capture`); recapture after changing the dog's look (`--look` for another than the default). Phones get the `-680` files (`src/components/windy-pop/stills.ts`). `ink.webp` is the corner dog's no-WebGL still. Where WebGL is drawn by the CPU (no usable GPU) the stills are shown too (`three/core/quality.ts`); `?quality=low` forces 3D |

## How the page opens

Every full load opens with the site loader (`components/site/loader/`): Windy Pup drawn in ink, crossed by the
seam into colour. On the homepage (`<html data-intro="pup">`, set by `loader-runtime.ts`) the hero dog, once
drawn, stands exactly on the loader's drawing (its layer lifted over the paper, `DuoDog`), the drawing gives way
to it, and as the loader goes the paper fades and the dog trots into the hero. Without 3D the drawing flies to
the hero instead. Until the live dog is drawn the hero shows the same drawing in place (`DuoHero`, `.drawn`).

## Run it

`./scripts/windy-pop/dev.sh` serves http://localhost:3011 with a content stub (no Supabase needed). Without a model
key in `.env.local` the chat gives labelled mock replies. `LLM_API_KEY` (any OpenAI-compatible API) wins over
`GEMINI_API_KEY`; see `.env.example`.

## The voice

Replies are also spoken when `VOICE_BASE_URL` and `VOICE_API_KEY` are set (`src/lib/windy-pop/speech.ts`). The voice is our
own service (Kitten TTS 2 nano, Apache-2.0) on the main server, reached through its Cloudflare tunnel, so a new server address
changes nothing here. The chat cuts the reply into pieces while the model is still
writing (`speech-text.ts`), signs each and sends it as a `say` event; `/api/windy-pop/speak` turns signed pieces into sound and runs
in Frankfurt, near the voice (`vercel.json`). Long replies are read to about 420 characters.
Replies begin with an opener recorded in advance (`OPENERS`, files in `public/windy-pop/openers`), so the first words play at once and
cover the time the next sentence takes. `record_openers.py` of the voice service makes the files again. `components/windy-pop/voice.ts` plays it; its loudness moves the mouth (the scene's `lip` input).

When the voice service is slow, busy or down, the reply is on the screen as usual and only the sound is missing:

| Where | What it does |
|---|---|
| Service | One sentence at a time, first words first, five waiting, then `503` at once (the browser tries once more); a memory cap; restarted if it stops or gets stuck |
| Website server | 12 s limit a request; after 3 failures in a row it rests for 60 s and tells new chats there is no voice |
| Browser | Waits 8 s for the first words, 6 s between pieces; after 2 silent replies it stops asking for 2 minutes |

## Before turning the chat on in production

A paid model key with a budget cap, a shared rate limit (today's is in memory, one per instance), a privacy page
note and owner approval of the "What happens next" copy.
