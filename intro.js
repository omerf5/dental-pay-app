// مقدمة متحركة لشعار دفعة 20: تظهر مرة واحدة، ولمسة تتخطاها
(() => {
  try {
    if (sessionStorage.getItem('intro')) return;
    sessionStorage.setItem('intro', '1');
  } catch {}
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  // سبعة أذرع حلزونية بألوان الشعار
  const colors = ['#3b82c4', '#bdb4c0', '#8fd3c5', '#fbb3c2', '#fbdca8', '#c5a3d9', '#f9b6a0'];
  let dots = '';
  colors.forEach((color, arm) => {
    for (let j = 0; j < 6; j++) {
      const a = (arm * 360 / 7 - 90 + j * 13) * Math.PI / 180;
      const d = 40 + j * 11;
      dots += `<circle class="dot" cx="${(d * Math.cos(a)).toFixed(1)}" cy="${(d * Math.sin(a)).toFixed(1)}" r="${3 + j * 1.1}" fill="${color}" style="animation-delay:${(j * .14 + arm * .04).toFixed(2)}s"/>`;
    }
  });

  const box = document.createElement('div');
  box.id = 'intro';
  box.innerHTML = `<style>
    #intro{position:fixed;inset:0;z-index:20;display:grid;place-content:center;justify-items:center;background:var(--bg,#fff);cursor:pointer;transition:opacity .7s ease}
    #intro.out{opacity:0;pointer-events:none}
    #intro svg{width:min(82vw,22rem);overflow:visible}
    #intro .spin{animation:introSpin 2.4s cubic-bezier(.2,.7,.2,1) both}
    #intro .dot,#intro .tooth{transform-box:fill-box;transform-origin:center;animation:introPop .6s cubic-bezier(.3,1.5,.5,1) both}
    #intro .tooth{animation-delay:1s;animation-duration:.8s}
    #intro p{margin:1.4rem 0 0;font:700 1.8rem 'IBM Plex Sans Arabic',Arial,sans-serif;color:var(--ink,#0a2a52);animation:introUp .8s ease 1.6s both}
    @keyframes introSpin{from{transform:rotate(-120deg)}}
    @keyframes introPop{from{opacity:0;transform:scale(0)}}
    @keyframes introUp{from{opacity:0;transform:translateY(18px)}}
  </style>
  <svg viewBox="-110 -110 220 220" aria-hidden="true">
    <g class="spin">${dots}</g>
    <g class="tooth">
      <path fill="var(--ink,#0a2a52)" d="M-22-25c10-6 16 3 22 3s12-9 22-3c14 8 10 28 3 42-5 12-5 30-14 30-7 0-5-23-11-23s-4 23-11 23c-9 0-9-18-14-30-7-14-11-34 3-42z"/>
      <text y="10" text-anchor="middle" font-family="Arial" font-weight="700" font-size="26" fill="var(--bg,#fff)">20</text>
    </g>
  </svg>
  <p dir="ltr">Batch 20 Family</p>`;
  document.body.append(box);

  const close = () => {
    box.classList.add('out');
    setTimeout(() => box.remove(), 700);
  };
  box.onclick = close;
  setTimeout(close, 4200);
})();
