import Script from 'next/script';
import { MODES, THEMES, THEME_STORAGE_KEY } from '@/lib/theme';

const script = `(function(){try{
var d=document.documentElement;
var stored=null;
try{stored=JSON.parse(localStorage.getItem('${THEME_STORAGE_KEY}')||'null')}catch(e){}
if(!stored||typeof stored!=='object'){
  var m=document.cookie.match(/(?:^|; )${THEME_STORAGE_KEY}=([^;]*)/);
  if(m){try{stored=JSON.parse(decodeURIComponent(m[1]))}catch(e){}}
}
var THEMES=${JSON.stringify(THEMES)};
var MODES=${JSON.stringify(MODES)};
var o={};
if(stored&&typeof stored==='object'){
  if(THEMES.indexOf(stored.theme)>=0)o.theme=stored.theme;
  if(MODES.indexOf(stored.mode)>=0)o.mode=stored.mode;
}
if(o.theme)d.setAttribute('data-k-theme',o.theme);
if(o.mode){
  var dark=o.mode==='dark'||(o.mode==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);
  d.setAttribute('data-k-mode',dark?'dark':'light');
  d.style.colorScheme=dark?'dark':'light';
}
}catch(e){}})();`;

/** Applies the stored theme before first paint so there is no flash. */
export function ThemeScript({ nonce }: { nonce?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-before-interactive-script-outside-document -- inline bootstrap must run before hydration; next/script is the supported App Router way here
    <Script id="kilder-theme" strategy="beforeInteractive" nonce={nonce}>
      {script}
    </Script>
  );
}
