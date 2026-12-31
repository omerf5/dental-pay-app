// شاشة التحميل: السن ثابت والنقاط تدور حوله
function loader(show) {
  let box = document.getElementById('loader');
  if (!box) {
    if (!show) return;
    const colors = ['#0b4a8b', '#f9b6a0', '#c5a3d9', '#fbdca8', '#fbb3c2', '#8fd3c5', '#bdb4c0'];
    const dots = Array.from({ length: 14 }, (_, i) => {
      const a = i / 14 * 2 * Math.PI;
      return `<circle cx="${100 + 80 * Math.cos(a)}" cy="${100 + 80 * Math.sin(a)}" r="${3 + i * 0.55}" fill="${colors[i % 7]}"/>`;
    }).join('');
    box = document.createElement('div');
    box.id = 'loader';
    box.setAttribute('role', 'status');
    box.setAttribute('aria-label', 'جارٍ التحميل');
    box.innerHTML = `<div class="spinner"><svg class="ring" viewBox="0 0 200 200">${dots}</svg>
      <svg viewBox="0 0 200 200"><path fill="#0a2f5c" stroke="#fff" stroke-width="3" d="M78 62c10-6 16 3 22 3s12-9 22-3c14 8 10 28 3 42-5 12-5 36-14 36-7 0-5-25-11-25s-4 25-11 25c-9 0-9-24-14-36-7-14-11-34 3-42z"/>
      <text x="100" y="101" text-anchor="middle" font-size="28" font-weight="700" fill="#fff" font-family="Arial">20</text></svg></div>`;
    // يكمل الدوران من نفس الزاوية عند الانتقال بين الصفحات
    box.querySelector('.ring').style.animationDelay = -(Date.now() % 2000) + 'ms';
    document.body.append(box);
    box.offsetWidth;
  }
  box.classList.toggle('show', show);
}