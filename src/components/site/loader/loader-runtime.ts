/**
 * Inline script for <head>: decides, before first paint, whether this page load opens with the
 * loader (SiteLoader), tracks what the page is still loading, and takes it away when it is ready.
 *
 * Shown on every full page load of the public site (moves between pages have MoveLoader instead): never on
 * the client portal, admin, auth or API routes, never without JavaScript (the overlay is hidden unless
 * this script marks <html>), and never to automated browsers (navigator.webdriver: tests, screenshot
 * tools). `?loader` in the address shows it regardless, for review.
 *
 * Pages with the Windy Pup hero (PUP_PAGES) are marked <html data-intro="pup">: there the hero dog first
 * stands on the loader's drawing and trots into the hero as the loader goes (DuoDog). Without 3D the
 * drawing itself flies to the hero ([data-pup-target]) instead.
 *
 * What it waits for: the window's load event, the web fonts, React having hydrated the page (the
 * LoaderGate at the end of <body> reports "app"), and anything a component holds through
 * `holdLoader()` (ready.ts): the energy wire's first route, a 3D stage on screen reaching its first
 * frame. A page ready within QUICK_MS (before the drawing has faded in) just lifts the paper; otherwise
 * the drawing stays until MIN_MS so it never flashes. It goes after MAX_MS whatever is still loading.
 * Never write text into the DOM from here: React would fail to hydrate.
 */
const QUICK_MS = 300;
const MIN_MS = 1000;
const MAX_MS = 9000;
/** Length of the exit, matching loader.css. */
const OUT_MS = 1000;
/** Paths whose hero is the Windy Pup one: the homepage, and the dev-only review looks. */
const PUP_PAGES = "^\\/($|windy-pup(\\/|$))";

export const LOADER_RUNTIME = `(function(){
var d=document.documentElement,q=/[?&]loader(=|&|$)/.test(location.search);
if(new RegExp(${JSON.stringify(PUP_PAGES)}).test(location.pathname))d.setAttribute("data-intro","pup");
if(!q&&(navigator.webdriver||/^\\/(admin|dashboard|auth|api|subscribe)(\\/|$)/.test(location.pathname)))return;
d.setAttribute("data-loading","");
var t0=Date.now(),wait={app:1,load:1,fonts:1},left=3,gone=false;
function noop(){}
function check(){if(left>0)return;var e=Date.now()-t0;setTimeout(out,e<${QUICK_MS}?0:Math.max(0,${MIN_MS}-e));}
function hold(k){if(gone||wait[k])return;wait[k]=1;left++;}
function done(k){if(gone||!wait[k])return;delete wait[k];left--;check();}
window.__cbLoader={hold:hold,done:done};
function handover(){if(d.hasAttribute("data-pup-live"))return;var a=document.querySelector("[data-pup-from]"),b=document.querySelector("[data-pup-target]");if(!a||!b)return;
var f=a.getBoundingClientRect(),t=b.getBoundingClientRect();if(!f.width||!t.width||t.bottom<0||t.top>innerHeight)return;
a.style.setProperty("--handover","translate("+(t.left+t.width/2-f.left-f.width/2)+"px,"+(t.top+t.height/2-f.top-f.height/2)+"px) scale("+t.width/f.width+")");}
function out(){if(gone||left>0&&Date.now()-t0<${MAX_MS})return;gone=true;window.__cbLoader={hold:noop,done:noop};
var quick=Date.now()-t0<${QUICK_MS};if(!quick)handover();
d.setAttribute("data-loading",quick?"quick":"out");setTimeout(function(){d.removeAttribute("data-loading");},quick?240:${OUT_MS});}
function loaded(){done("load");if(document.fonts&&document.fonts.ready)document.fonts.ready.then(function(){done("fonts");},function(){done("fonts");});else done("fonts");}
if(document.readyState==="complete")loaded();else addEventListener("load",loaded,{once:true});
setTimeout(out,${MAX_MS});
})();`;
