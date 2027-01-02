// الوضع الليلي وأزرار النسخ
try { const t = localStorage.getItem('theme'); if (t) document.documentElement.dataset.theme = t; } catch {}

document.addEventListener('DOMContentLoaded', () => {
  const root = document.documentElement;
  const isDark = () => root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'theme-toggle';
  button.setAttribute('aria-label', 'تبديل الوضع الليلي');
  // شمس بيضاء ليلاً، وقمر كحلي نهاراً
  const sun = '<svg viewBox="0 0 24 24" fill="#fff" stroke="#fff" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.600 17.600 19 19M19 5l-1.4 1.4M6.400 17.600 5 19"/></svg>';
  const moon = '<svg viewBox="0 0 24 24" fill="#0a2f5c"><path d="M21 14.500A9 9 0 1 1 9.500 3 7 7 0 0 0 21 14.500z"/></svg>';
  const draw = () => button.innerHTML = isDark() ? sun : moon;
  button.onclick = () => {
    root.dataset.theme = isDark() ? 'light' : 'dark';
    try { localStorage.setItem('theme', root.dataset.theme); } catch {}
    draw();
  };
  draw();
  document.body.append(button);
});

document.addEventListener('click', async e => {
  const button = e.target.closest('[data-copy]');
  if (!button) return;
  const old = button.textContent;
  try { await navigator.clipboard.writeText(button.dataset.copy); button.textContent = 'تم النسخ ✓'; }
  catch { button.textContent = button.dataset.copy; }
  setTimeout(() => button.textContent = old, 1500);
});

// نافذة التأكيد المنبثقة
function ask(text, yes = text.startsWith('حذف') ? 'حذف' : 'تأكيد') {
  return new Promise(done => {
    const box = document.createElement('dialog');
    box.className = 'ask';
    box.innerHTML = '<p></p><div class="row"><button type="button" class="go" value="yes">تأكيد</button><button type="button" value="no" autofocus>إلغاء</button></div>';
    box.querySelector('p').textContent = text;
    box.onclick = e => { const b = e.target.closest('button'); if (b) box.close(b.value); };
    box.onclose = () => { box.remove(); done(box.returnValue === 'yes'); };
    const go = box.querySelector('[value=yes]'), no = box.querySelector('[value=no]');
    if (yes) go.textContent = yes;
    else { go.remove(); no.textContent = 'إغلاق'; }
    document.body.append(box);
    box.showModal();
  });
}

// زر العين لإظهار كلمة السر: تنفتح وتنغلق
(() => {
  const style = document.createElement('style');
  style.textContent = `input::-ms-reveal,input::-ms-clear{display:none}
  .pass{display:block;position:relative}.pass input{padding-left:3.6rem}
  button.eye,button.eye:active{position:absolute;left:.4rem;top:50%;translate:0 -50%;width:2.8rem;min-height:2.8rem;margin:0;padding:0;border:0;background:none;box-shadow:none;transform:none;color:var(--ink)}
  .eye svg{width:1.6rem;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;vertical-align:middle}
  .eye .open,.eye .shut{transform-origin:12px 12px;transition:transform .25s ease,opacity .25s}
  .eye .open{transform:scaleY(.05);opacity:0}.eye.on .open{transform:none;opacity:1}.eye.on .shut{transform:scaleY(.05);opacity:0}`;
  document.head.append(style);

  function addEyes() {
    document.querySelectorAll('input[type=password]:not([data-eye])').forEach(input => {
      input.dataset.eye = '1';
      // في نافذة الإعدادات: لا يملأ المتصفح كلمة السر ولا يقترحها
      if (input.closest('dialog')) {
        input.autocomplete = 'one-time-code';
        input.readOnly = true;
        const unlock = () => input.readOnly = false;
        input.addEventListener('pointerdown', unlock);
        input.addEventListener('focus', unlock);
        input.value = '';
      }
      const wrap = document.createElement('span');
      wrap.className = 'pass';
      input.before(wrap);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'eye';
      button.setAttribute('aria-label', 'إظهار كلمة السر');
      button.innerHTML = '<svg viewBox="0 0 24 24"><g class="open"><path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></g><path class="shut" d="M3 10c2 3 5 4.5 9 4.5s7-1.500 9-4.500M6 13.500 4.500 16M12 14.500V17.500M18 13.500 19.500 16"/></svg>';
      button.onclick = () => {
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        button.classList.toggle('on', show);
        button.setAttribute('aria-label', show ? 'إخفاء كلمة السر' : 'إظهار كلمة السر');
      };
      wrap.append(input, button);
    });
  }
  document.addEventListener('DOMContentLoaded', () => {
    addEyes();
    new MutationObserver(addEyes).observe(document.body, { childList: true, subtree: true });
  });
})();

// طي البطاقة وفتحها بحركة هادئة
document.addEventListener('click', e => {
  const summary = e.target.closest('.fold > summary');
  if (!summary) return;
  e.preventDefault();
  const card = summary.parentElement;
  if (card.dataset.moving) return;
  card.dataset.moving = '1';
  const opening = !card.open;
  const from = card.offsetHeight;
  card.open = true;
  const css = getComputedStyle(card);
  const closed = summary.offsetHeight + ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth']
    .reduce((t, k) => t + parseFloat(css[k]), 0);
  const to = opening ? card.offsetHeight : closed;
  card.classList.toggle('closing', !opening);
  card.style.overflow = 'hidden';
  const move = card.animate([{ height: from + 'px' }, { height: to + 'px' }],
    { duration: 550, easing: 'cubic-bezier(.4, 0, .2, 1)' });
  move.onfinish = () => {
    card.open = opening;
    card.classList.remove('closing');
    card.style.overflow = '';
    delete card.dataset.moving;
  };
});
document.head.insertAdjacentHTML('beforeend', '<style>.fold.closing>summary::after{transform:rotate(135deg)!important}.fold>summary::after{transition:transform .55s!important}</style>');
// استبدال علامات الصح النصية بأيقونة خضراء في كل الصفحات
(() => {
  const mark = /[✅✓]/;
  const icon = () => {
    const box = document.createElement('span');
    box.innerHTML = '<svg role="img" aria-label="تم" viewBox="0 0 24 24" width="1.15em" height="1.15em" fill="none" stroke="var(--ok)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-.2em"><path d="M4 12.500l5 5L20 6.500"/></svg>';
    return box.firstChild;
  };
  const swap = node => {
    if (!mark.test(node.data) || !node.parentNode || node.parentNode.closest('script,style,textarea,title')) return;
    const parts = node.data.split(mark);
    node.replaceWith(...parts.flatMap((text, i) => i ? [icon(), text] : [text]));
  };
  const scan = root => {
    if (root.nodeType === 3) return swap(root);
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), found = [];
    while (walk.nextNode()) found.push(walk.currentNode);
    found.forEach(swap);
  };
  new MutationObserver(list => list.forEach(m => m.type === 'characterData' ? swap(m.target) : m.addedNodes.forEach(scan)))
    .observe(document.documentElement, { childList: true, subtree: true, characterData: true });
})();

// ===== حركة سلسة للقوائم والنوافذ المنبثقة =====
const calm = matchMedia('(prefers-reduced-motion: reduce)');

// يشغّل حركة الخروج (بإضافة leaving) ثم ينفذ الإغلاق
function leave(el, done) {
  if (calm.matches) return done();
  if (el.classList.contains('leaving')) return;
  el.classList.add('leaving');
  setTimeout(() => { el.classList.remove('leaving'); done(); }, 170);
}

function closeMenu(menu) { if (menu.open) leave(menu, () => menu.open = false); }

// إظهار قسم أو إخفاؤه (الظهور تحركه CSS)
function slide(el, show) {
  if (show) { el.classList.remove('leaving'); el.hidden = false; }
  else if (!el.hidden) leave(el, () => el.hidden = true);
}

// كل النوافذ المنبثقة تتلاشى قبل أن تُغلق
const closeNow = HTMLDialogElement.prototype.close;
HTMLDialogElement.prototype.close = function (value) {
  if (!this.open) return;
  leave(this, () => closeNow.call(this, value));
};
// زر الرجوع أو Esc بنفس الحركة (ما عدا النافذة الإلزامية التي تمنع الإغلاق)
document.addEventListener('cancel', e => {
  const box = e.target;
  if (!box.matches?.('dialog.ask') || box.oncancel) return;
  e.preventDefault();
  box.close();
}, true);

// قائمة النقاط الثلاث: فتح وإغلاق بحركة، وتُفتح للأعلى إن كانت قرب الشريط السفلي
document.addEventListener('click', e => {
  const summary = e.target.closest('.menu > summary');
  if (!summary) return;
  e.preventDefault();
  const menu = summary.parentElement;
  if (menu.open) return closeMenu(menu);
  menu.classList.remove('up');
  menu.open = true;
  const list = menu.querySelector('.menu-list');
  const floor = innerHeight - (document.querySelector('nav.bottom')?.offsetHeight || 0);
  const top = menu.getBoundingClientRect().top;
  if (top + summary.offsetHeight + list.offsetHeight > floor && top > list.offsetHeight) menu.classList.add('up');
});
