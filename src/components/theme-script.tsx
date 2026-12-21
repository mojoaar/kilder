import Script from 'next/script';
import { THEME_STORAGE_KEY } from '@/lib/theme';

const script = `(function(){try{
var d=document.documentElement;
var c=null;
try{c=JSON.parse(localStorage.getItem('${THEME_STORAGE_KEY}')||'null')}catch(e){}
if(!c||typeof c!=='object'){
  var m=document.cookie.match(/(?:^|; )${THEME_STORAGE_KEY}=([^;]*)/);
  if(m){try{c=JSON.parse(decodeURIComponent(m[1]))}catch(e){}}
}
c=c||{};
var themes=['fjord','nordlys','ravn','skumring'];
var theme=themes.indexOf(c.theme)>=0?c.theme:'fjord';
var mode=(c.mode==='light'||c.mode==='dark'||c.mode==='system')?c.mode:'system';
var dark=mode==='dark'||(mode==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);
d.setAttribute('data-k-theme',theme);
d.setAttribute('data-k-mode',dark?'dark':'light');
d.style.colorScheme=dark?'dark':'light';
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
