// زر تفعيل الإشعارات
(async () => {
  const box = document.createElement('div');
  box.className = 'box';
  box.hidden = true;
  document.querySelector('main').children[1].before(box);
  const show = (text, button) => {
    box.textContent = text;
    box.hidden = false;
    if (button) box.append(document.createElement('br'), button);
  };
  const { data: { session } } = await db.auth.getSession();
  if (!session) return;
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return show(/iPhone|iPad/.test(navigator.userAgent)
      ? 'لتصلك الإشعارات: افتح الموقع في Safari، اضغط مشاركة ثم "إضافة إلى الشاشة الرئيسية"، وافتحه من الأيقونة.'
      : 'متصفحك لا يدعم الإشعارات. افتح الموقع في Chrome.');
  }
  await navigator.serviceWorker.register('sw.js');
  const reg = await navigator.serviceWorker.ready;

  async function subscribe() {
    const { data: key, error } = await db.rpc('push_public_key');
    if (error || !key) throw new Error(error?.message || 'المفتاح لم يُنشأ بعد، حاول بعد دقيقة');
    const raw = atob(key.replace(/-/g, '+').replace(/_/g, '/'));
    const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: Uint8Array.from(raw, c => c.charCodeAt(0))
    });
    const { endpoint, keys } = sub.toJSON();
    const saved = await db.rpc('save_push', { p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth });
    if (saved.error) throw new Error(saved.error.message);
  }

  if (Notification.permission === 'denied') return show('الإشعارات محظورة. اسمح بها من إعدادات المتصفح لهذا الموقع.');
  if (Notification.permission === 'granted') return subscribe().catch(e => show('تعذر تفعيل الإشعارات: ' + e.message));
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'go';
  button.textContent = '🔔 تفعيل الإشعارات';
  button.onclick = async () => {
    try {
      if (await Notification.requestPermission() !== 'granted') return;
      await subscribe();
      show('تم تفعيل الإشعارات ✅');
    } catch (e) {
      show('تعذر التفعيل: ' + e.message, button);
    }
  };
  show('فعّل الإشعارات لتصلك التنبيهات حتى والموقع مغلق.', button);
})();
