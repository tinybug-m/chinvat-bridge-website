/**
 * The site's theme: <html data-theme="light|dark">, which the dark tokens (styles/tokens.css) and `dark:`
 * key on. It follows the device until the visitor picks one with the ThemeToggle pill; that choice is
 * remembered, and picking the device's own theme again goes back to following it.
 *
 * THEME_RUNTIME is an inline script for <head>, so the theme is set before first paint. Without
 * JavaScript the page is light.
 */
const THEME_KEY = "cb-theme";

/** Fired on window after the theme changes, for what reads the tokens from JavaScript (the bridge's fog). */
export const THEME_EVENT = "cb:theme";

export const THEME_RUNTIME = `(function(){
var d=document.documentElement,m=matchMedia("(prefers-color-scheme: dark)"),k=${JSON.stringify(THEME_KEY)};
function device(){return m.matches?"dark":"light";}
function stored(){try{var v=localStorage.getItem(k);return v==="dark"||v==="light"?v:null;}catch(e){return null;}}
function apply(t){if(d.getAttribute("data-theme")===t)return;d.setAttribute("data-theme",t);dispatchEvent(new Event(${JSON.stringify(THEME_EVENT)}));}
function sync(){apply(stored()||device());}
window.__cbToggleTheme=function(){var t=d.getAttribute("data-theme")==="dark"?"light":"dark";
try{if(t===device())localStorage.removeItem(k);else localStorage.setItem(k,t);}catch(e){}apply(t);};
sync();
if(m.addEventListener)m.addEventListener("change",sync);
addEventListener("storage",function(e){if(e.key===k||e.key===null)sync();});
})();`;

declare global {
  interface Window {
    __cbToggleTheme?: () => void;
  }
}

export function toggleTheme() {
  window.__cbToggleTheme?.();
}
