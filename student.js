const $ = id => document.getElementById(id);
const say = text => { $('msg').className = /✅|تمت|جارٍ|تم التأجيل/.test(text) ? 'box' : 'box bad'; $('msg').textContent = text; $('msg').hidden = false; $('msg').scrollIntoView({ block: 'nearest' }); };
const esc = t => String(t).replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';');
const money = n => '\u2066' + Number(n).toLocaleString('en') + ' SDG\u2069';
// أول اسمين، مع اعتبار "عبد الله" و"أبو بكر" اسماً واحداً
const shortName = full => (full.trim().match(/(?:(?:عبد|أبو|ابو|أم|ام)\s+)?\S+/g) || []).slice(0, 2).join(' ');
// تحويل الأرقام العربية إلى إنجليزية
const digits = v => v.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\s/g, '');
const labels = { postponed: 'مؤجل', pending: 'قيد المراجعة', approved: 'تم الدفع ✅', rejected: 'مرفوض، أعد الإرسال' };
let userId, view = 'due';

async function load() {
  const [claims, pays] = await Promise.all([
    db.from('claims').select('*').order('id', { ascending: false }),
    db.from('payments').select('*')
  ]);
  const error = claims.error || pays.error;
  if (error) return say('خطأ: ' + error.message);
  const mine = new Map(pays.data.map(p => [p.claim_id, p]));
  const unpaid = claims.data.filter(c => mine.get(c.id)?.status !== 'approved');
  $('total').textContent = money(unpaid.reduce((t, c) => t + Number(c.amount), 0));
  $('late').hidden = !unpaid.some(c => mine.get(c.id)?.status !== 'pending'
    && Date.now() - new Date(c.created_at) > 30 * 864e5);

  $('list').innerHTML = claims.data.filter(c => (mine.get(c.id)?.status === 'approved') === (view === 'paid')).map(c => {
    const p = mine.get(c.id);
    const open = !p || p.status === 'postponed' || p.status === 'rejected';
    const state = p?.status === 'approved' ? 'ok' : p?.status === 'pending' || p?.status === 'postponed' ? 'wait' : 'bad';
    const line = (name, value) => value ? `<div><span class="mute">${name}:</span> <b>${value}</b></div>` : '';
    return `<details class="box fold" style="font-size:1.15rem" open>
      <summary>طلب رقم ${claims.data.length - claims.data.indexOf(c)}: ${esc(c.reason)}</summary>
      ${line('المبلغ', money(c.amount))}
      ${line('رقم الحساب', esc(c.pay_details))}
      ${line('اسم الحساب', esc(c.account_name || ''))}
      ${line('نوع الحساب', esc(c.account_type || ''))}
      ${line('آخر موعد', esc(c.due_date || ''))}
      <button type="button" data-copy="${esc(c.pay_details)}">نسخ رقم الحساب</button>
      <div class="status ${state}">${p ? labels[p.status] : 'لم يدفع'}${p?.status === 'rejected' && p.reject_reason ? '<br>السبب: ' + esc(p.reject_reason) : ''}</div>
      ${p?.status === 'approved' && p.reviewed_at ? line('تاريخ تأكيد الدفع', p.reviewed_at.slice(0, 10)) + line('رقم العملية', esc(p.ref || '')) : ''}
      ${open ? `<input type="file" accept="image/*" id="file${c.id}" data-preview="img${c.id}" hidden>
      <button type="button" data-pick="file${c.id}" style="width:100%"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;margin-inline-end:.4rem"><path d="M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z"/></svg>إضافة صورة الإشعار</button>
      <img id="img${c.id}" alt="معاينة الإشعار" hidden style="max-width:100%;max-height:20rem;border-radius:.8rem">
      <input id="ref${c.id}" inputmode="numeric" maxlength="6" placeholder="آخر 6 أرقام من رقم العملية">
      <div class="row"><button class="go" data-send="${c.id}">إرسال الإشعار</button>
      <button data-later="${c.id}">تأجيل</button></div>` : ''}
    </details>`;
  }).join('') || '<div class="box mute">لا يوجد شيء هنا.</div>';
}

// تصغير الصورة قبل رفعها لتوفير المساحة
async function compress(file) {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 1200 / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = img.width * scale;
  canvas.height = img.height * scale;
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise(done => canvas.toBlob(done, 'image/jpeg', 0.7));
}

async function send(id) {
  const file = $('file' + id).files[0];
  const ref = digits($('ref' + id).value);
  if (!file || !/^[0-9]{6}$/.test(ref)) return say('أرفق صورة الإشعار واكتب آخر 6 أرقام من رقم العملية.');
  if (!await ask(`إرسال إشعار الدفع للمشرف؟\nرقم العملية: ${ref}`)) return;
  say('جارٍ الإرسال…');
  loader(true);
  const path = `${userId}/${id}-${Date.now()}.jpg`;
  const up = await db.storage.from('receipts').upload(path, await compress(file), { contentType: 'image/jpeg' });
  if (up.error) return say('تعذر رفع الصورة: ' + up.error.message);
  const { error } = await db.rpc('submit_payment', { p_claim: id, p_ref: ref, p_path: path });
  if (error) return say(error.message);
  say('أُرسل طلبك للمشرف ✅');
  await load();
}

// عرض الصورة المختارة قبل الإرسال
$('list').onchange = e => {
  const id = e.target.dataset.preview;
  if (!id) return;
  const img = $(id), file = e.target.files[0];
  const pick = document.querySelector(`[data-pick="${e.target.id}"]`);
  pick.innerHTML = file
    ? '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;margin-inline-end:.4rem"><path d="M20 11a8 8 0 0 0-14-5L4 8M4 3v5h5M4 13a8 8 0 0 0 14 5l2-2M20 21v-5h-5"/></svg>تغيير الصورة'
    : '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;margin-inline-end:.4rem"><path d="M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z"/></svg>إضافة صورة الإشعار';
  if (img.src) URL.revokeObjectURL(img.src);
  img.hidden = !file;
  if (file) img.src = URL.createObjectURL(file);
  else img.removeAttribute('src');
};

$('list').onclick = async e => {
  const button = e.target.closest('button');
  if (!button || button.dataset.copy) return;
  if (button.dataset.pick) return $(button.dataset.pick).click();
  button.disabled = true;
  try {
    if (button.dataset.send) await send(Number(button.dataset.send));
    else {
      if (!await ask('تأجيل الدفع؟ المبلغ يبقى عليك.')) return;
      const { error } = await db.rpc('postpone', { p_claim: Number(button.dataset.later) });
      if (error) return say(error.message);
      say('تم التأجيل. المبلغ يبقى عليك.');
      await load();
    }
  } catch (err) {
    say('حدث خطأ: ' + err.message);
  } finally {
    loader(false);
    button.disabled = false;
  }
};

$('views').onclick = e => {
  const button = e.target.closest('button');
  if (!button) return;
  view = button.dataset.view;
  for (const b of $('views').children) b.className = b === button ? 'on' : '';
  load();
};

$('out').onclick = async () => {
  await db.auth.signOut();
  location.replace('index.html');
};

async function start() {
  loader(true);
  const { data: { session } } = await db.auth.getSession();
  if (!session) return location.replace('index.html');
  userId = session.user.id;
  const me = await db.from('students').select('full_name, must_change_password').eq('user_id', userId).maybeSingle();
  if (me.error || !me.data) return location.replace('index.html');
  $('name').textContent = shortName(me.data.full_name);
  await load();
  loader(false);
  if (me.data.must_change_password) openSettings(true);
}
start();

// ===== الإعدادات: تغيير كلمة السر =====
function openSettings(forced = false) {
  const box = document.createElement('dialog');
  box.className = 'ask';
  box.style.maxHeight = '90vh';
  const pass = (id, hint) => `<input id="${id}" type="password" placeholder="${hint}" autocomplete="${id === 'oldPass' ? 'current-password' : 'new-password'}">`;
  box.innerHTML = `<div id="note" class="status" role="status"></div>
    <h2>تغيير كلمة السر</h2>
    ${pass('oldPass', 'كلمة السر الحالية')}${pass('new1', 'كلمة السر الجديدة')}${pass('new2', 'أعد كتابة الجديدة')}
    <button type="button" class="go" id="savePass">حفظ كلمة السر</button>
    <hr><button type="button" id="closeSet">إغلاق</button>`;
  document.body.append(box);
  const val = id => box.querySelector('#' + id).value;
  const note = (text, good) => {
    const n = box.querySelector('#note');
    n.textContent = text;
    n.className = 'status ' + (good ? 'ok' : 'bad');
    n.scrollIntoView({ block: 'nearest' });
  };

  async function change(current, update, question) {
    // التأكد من كلمة السر الحالية قبل أي تغيير
    const { data: { user } } = await db.auth.getUser();
    const check = await db.auth.signInWithPassword({ email: user.email, password: current });
    if (check.error) return note('كلمة السر الحالية غير صحيحة.');
    if (!await ask(question)) return;
    const { data, error } = await db.auth.updateUser(update);
    if (error) return note('خطأ: ' + error.message);
    box.querySelectorAll('input').forEach(i => i.value = '');
    note('تم الحفظ ✅', true);
    if (forced) {
      await db.rpc('password_changed');
      forced = false;
      box.querySelector('#closeSet').hidden = false;
    }
  }

  box.querySelector('#savePass').onclick = () => {
    if (val('new1').length < 8) return note('كلمة السر الجديدة 8 خانات على الأقل.');
    if (val('new1') !== val('new2')) return note('كلمتا السر الجديدتان غير متطابقتين.');
    change(val('oldPass'), { password: val('new1') }, 'تغيير كلمة السر؟');
  };
  box.querySelector('#closeSet').onclick = () => box.close();
  box.onclose = () => box.remove();
  box.showModal();
  if (forced) {
    box.querySelector('#closeSet').hidden = true;
    box.oncancel = e => { if (forced) e.preventDefault(); };
    note('كلمة سرك مؤقتة. اكتبها في "الحالية"، ثم اختر كلمة جديدة.');
  }
}

const headerRow = $('name').closest('.row');
if (headerRow) headerRow.classList.add('student-header');

const settingsButton = document.createElement('button');
settingsButton.type = 'button';
settingsButton.className = 'settings-inline';
settingsButton.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 2h3.4l.5 2.600 1.6.700 2.2-1.500 2.400 2.400-1.500 2.200.700 1.600 2.600.500v3.400l-2.600.500-.700 1.600 1.500 2.200-2.400 2.400-2.200-1.500-1.600.700-.500 2.600h-3.400l-.500-2.600-1.600-.700-2.200 1.500-2.400-2.400 1.500-2.200-.700-1.600-2.600-.500v-3.400l2.600-.500.700-1.600-1.500-2.200 2.400-2.400 2.200 1.500 1.600-.700zM12 15.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7z"/></svg>الإعدادات';
settingsButton.onclick = () => openSettings();

$('out').classList.add('logout-corner');
$('out').before(settingsButton);
