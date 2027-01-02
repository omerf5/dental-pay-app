const $ = id => document.getElementById(id);
const say = text => { $('msg').className = /✅|تمت|جارٍ/.test(text) ? 'box' : 'box bad'; $('msg').textContent = text; $('msg').hidden = false; $('msg').scrollIntoView({ block: 'nearest' }); };
const esc = t => String(t).replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';');
const money = n => '\u2066' + Number(n).toLocaleString('en') + ' SDG\u2069';
const labels = { pending: 'قيد المراجعة', approved: 'تم الدفع ✅', rejected: 'مرفوض', partial: 'لم يكتمل' };
let archived = [];

let students = [], claims = [], pays = [], userId;
let emails = new Map(), pushOn = new Set();
let openClaim = null, filter = 'all', isMain = false, editId = null;
// المطالبة لا تشمل من أضيف بعدها
// ومطالبة سابقة تشمله إذا اختارها المشرف
let joined = new Map();
const memberKey = (s, c) => s.id + ':' + c.id;
const older = (s, c) => new Date(c.created_at) < new Date(s.created_at);
const applies = (s, c) => !older(s, c) || joined.has(memberKey(s, c));
const since = (s, c) => joined.get(memberKey(s, c)) || c.created_at;
const sum = list => list.reduce((t, x) => t + Number(x), 0);

// Supabase يعيد 1000 صف كحد أقصى، لذلك نقرأ على دفعات
async function fetchAll(table) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from(table).select('*').order('id').range(from, from + 999);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

async function load() {
  try {
    [students, claims, pays] = await Promise.all(['students', 'claims', 'payments'].map(fetchAll));
    const members = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db.from('claim_members').select('*').order('student_id').order('claim_id').range(from, from + 999);
      if (error) throw error;
      members.push(...data);
      if (data.length < 1000) break;
    }
    joined = new Map(members.map(m => [m.student_id + ':' + m.claim_id, m.added_at]));
    archived = claims.filter(c => c.deleted_at);
    claims = claims.filter(c => !c.deleted_at);
    students = students.filter(s => s.active).sort((a, b) => a.full_name.localeCompare(b.full_name, 'ar'));
    const mails = await db.rpc('student_emails');
    pushOn = new Set((await db.rpc('push_students')).data || []);
    emails = new Map((mails.data || []).map(x => [x.student_id, x.email]));
    showClaims();
    showStudents();
    await showPending();
  } catch (err) {
    say('خطأ: ' + err.message);
  }
}

// ملخص دفعات الطالب في مطالبة: المدفوع المعتمد والطلب المفتوح
function payOf(s, c) {
  const mine = pays.filter(p => p.student_id === s.id && p.claim_id === c.id);
  const done = mine.filter(p => p.status === 'approved');
  const paid = sum(done.map(p => p.amount || 0));
  const open = mine.find(p => p.status !== 'approved');
  const status = paid >= Number(c.amount) ? 'approved' : open?.status || (paid ? 'partial' : undefined);
  return { status, paid, left: Math.max(0, c.amount - paid), ref: done.map(p => p.ref).join(' / '),
    reviewed_at: done.at(-1)?.reviewed_at };
}
const paidText = (x, c) => x.status === 'approved'
  ? 'مكتمل ✅' + (x.paid > c.amount ? ` (زيادة ${money(x.paid - c.amount)})` : '')
  : [x.paid ? `دفع ${money(x.paid)} من ${money(c.amount)}` : '', x.status === 'partial' ? '' : labels[x.status] || (x.paid ? '' : 'لم يدفع')].filter(Boolean).join(' | ');
const student = id => students.find(s => s.id === id);
const claim = id => claims.find(c => c.id === id);
const nameOf = p => student(p.student_id)?.full_name || 'طالب موقوف';

async function showPending() {
  const list = pays.filter(p => p.status === 'pending' && claim(p.claim_id)).sort((a, b) => a.updated_at.localeCompare(b.updated_at));
  $('badge').textContent = list.length ? `(${list.length})` : '';
  const cards = await Promise.all(list.map(async (p, i) => {
    const img = await db.storage.from('receipts').createSignedUrl(p.receipt_path, 3600);
    const url = img.data?.signedUrl;
    const c = claim(p.claim_id);
    const same = pays.filter(x => x.id !== p.id && x.ref === p.ref && ['pending', 'approved'].includes(x.status));
    return `<div class="box card">
      ${isMain ? menu(`<button type="button" data-fix="${p.id}">تعديل</button><button type="button" class="bad" data-drop="${p.id}">حذف</button>`) : ''}
      <b>${i + 1}. ${esc(nameOf(p))}</b>
      <div class="mute">${esc(c.reason)} | ${money(c.amount)}</div>
      ${student(p.student_id) && payOf(student(p.student_id), c).paid ? `<div>دفع سابقاً ${money(payOf(student(p.student_id), c).paid)} من ${money(c.amount)}</div>` : ''}
      <label class="mute">المبلغ المحول (صححه إن اختلف)<input id="sum${p.id}" inputmode="decimal" value="${Number(p.amount ?? c.amount)}" ${isMain ? '' : 'readonly'}></label>
      <div class="total">${esc(p.ref)}</div>
      ${same.length ? `<div class="box warn">تحذير: نفس الرقم موجود عند: ${esc(same.map(nameOf).join('، '))}</div>` : ''}
      ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener"><img src="${esc(url)}" alt="إشعار الدفع" style="max-width:100%;max-height:22rem"></a>` : '<div class="bad">تعذر عرض الصورة</div>'}
      <input id="why${p.id}" placeholder="سبب الرفض (عند الرفض)">
      ${isMain ? `<div class="row"><button type="button" class="go" data-ok="${p.id}">تم الدفع</button>
      <button type="button" data-no="${p.id}">رفض</button></div>` : '<div class="wait">بانتظار مراجعة المشرف الرئيسي</div>'}
    </div>`;
  }));
  $('pending').innerHTML = cards.join('') || '<div class="box mute">لا توجد طلبات تنتظر المراجعة.</div>';
}

const menu = items => `<details class="menu"><summary aria-label="خيارات">⋮</summary><div class="menu-list">${items}</div></details>`;

function showClaims() {
  const field = (name, value, extra = '') => value
    ? `<div class="field"><span class="mute">${name}</span><span class="value"><b>${value}</b>${extra}</span></div>` : '';
  $('claimList').innerHTML = (claims.map((c, i) => `<div class="box card">
      ${menu(`<button type="button" data-info="${c.id}">معلومات المطالبة</button>
        <button type="button" data-edit="${c.id}">تعديل</button>
        <button type="button" class="bad" data-del="${c.id}">حذف</button>`)}
      <details class="fold" open><summary>${i + 1}. ${esc(c.reason)}</summary>
      ${field('المبلغ', money(c.amount))}
      ${field('رقم الحساب', esc(c.pay_details), `<button type="button" class="copy-icon" data-clip="${esc(c.pay_details)}" aria-label="نسخ رقم الحساب"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M9 9h11v11H9zM5 15H4V4h11v1"/></svg></button>`)}
      ${field('اسم الحساب', esc(c.account_name || ''))}
      ${field('نوع الحساب', esc(c.account_type || ''))}${field('آخر موعد', c.due_date || '')}
      <button type="button" data-claim="${c.id}">عرض القائمة</button>
      </details></div>`).reverse().join('') || '<div class="box mute">لا توجد مطالبات.</div>')
    + (archived.length ? `<details class="box"><summary>المحذوفة (${archived.length})</summary>${archived.map(c =>
      `<div class="field"><span>${esc(c.reason)} | ${money(c.amount)}</span><button type="button" data-restore="${c.id}">استرجاع</button></div>`).join('')}</details>` : '');
  $('claimsHome').hidden = openClaim !== null;
  $('claimView').hidden = openClaim === null;
  if (openClaim !== null) showClaimRows();
}

function showClaimRows() {
  const c = claim(openClaim), q = $('claimSearch').value.trim();
  if (!c) { openClaim = null; return showClaims(); }
  const all = students.filter(s => applies(s, c)).map(s => ({ s, ...payOf(s, c) }));
  const done = all.filter(x => x.status === 'approved').length;
  $('summary').innerHTML = `<b>${esc(c.reason)}</b> | ${money(c.amount)}<div class="mute">مكتمل: ${done} من ${all.length} | المحصّل: ${money(sum(all.map(x => x.paid)))}</div>`;
  const shown = all.filter(x => x.s.full_name.includes(q) && (
    filter === 'all' || (filter === 'paid' && x.status === 'approved') ||
    (filter === 'unpaid' && x.status !== 'approved')));
  $('claimRows').innerHTML = shown.map((x, i) => `<div class="box row">
    <span>${i + 1}. ${esc(x.s.full_name)}</span><span class="${x.status === 'approved' ? 'ok' : x.status === 'pending' ? 'wait' : 'bad'}">${paidText(x, c)}</span></div>`).join('')
    || '<div class="mute">لا توجد نتائج.</div>';
  for (const b of $('filters').children) b.className = b.dataset.f === filter ? 'on' : '';
}

// جرس الإشعارات: مشطوب إذا لم يفعّلها الطالب
const bell = on => {
  const label = on ? 'الإشعارات مفعلة' : 'الإشعارات غير مفعلة';
  return `<svg class="bell" role="img" aria-label="${label}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><title>${label}</title><path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 8H4c0-1 2-2 2-8M10 21h4"/>${on ? '' : '<path d="M3 3l18 18"/>'}</svg>`;
};

function showStudents() {
  const q = $('search').value.trim();
  $('rows').innerHTML = `<div class="mute">العدد الكلي: ${students.length}</div>` + students.map((s, i) => {
    const unpaid = claims.filter(c => applies(s, c) && payOf(s, c)?.status !== 'approved');
    const late = unpaid.some(c => payOf(s, c)?.status !== 'pending' && Date.now() - new Date(since(s, c)) > 30 * 864e5);
    const owed = sum(unpaid.map(c => payOf(s, c).left));
    return s.full_name.includes(q) ? `<div class="box card">
      ${menu(`${s.user_id ? `<button type="button" data-reset="${s.id}">كلمة سر مؤقتة</button>`
        : `<button type="button" data-copy="${esc(s.activation_code)}">نسخ رمز التفعيل</button>`}
        <button type="button" data-receipts="${s.id}">إشعارات الطالب</button>
        <button type="button" data-rename="${s.id}">تعديل</button>
        ${claims.some(c => older(s, c)) ? `<button type="button" data-prior="${s.id}">المطالبات السابقة</button>` : ''}
        <button type="button" class="bad" data-remove="${s.id}">حذف</button>`)}
      ${bell(pushOn.has(s.id))}
      <div style="padding-left:5.5rem"><b>${i + 1}. ${esc(s.full_name)}</b> ${late ? '<b class="bad">متأخر شهراً</b>' : ''}</div>
      <div class="mute">${s.user_id ? esc(emails.get(s.id) || '') : 'لم يفعّل | الرمز: ' + esc(s.activation_code)}</div>
      <div>${owed ? 'عليه ' + money(owed) : 'لا شيء عليه ✅'}</div></div>` : '';
  }).join('');
}

// نافذة إدخال قيمة واحدة
function prompted(title, value) {
  return new Promise(done => {
    const box = document.createElement('dialog');
    box.className = 'ask';
    box.innerHTML = '<p></p><input><div class="row"><button type="button" class="go" value="yes">حفظ</button><button type="button" value="no">إلغاء</button></div>';
    box.querySelector('p').textContent = title;
    box.querySelector('input').value = value;
    box.onclick = e => { const b = e.target.closest('button'); if (b) box.close(b.value); };
    box.onclose = () => { box.remove(); done(box.returnValue === 'yes' ? box.querySelector('input').value.trim() : null); };
    document.body.append(box);
    box.showModal();
  });
}

async function finish(request, message) {
  const { data, error } = await request.select();
  if (error) return say('خطأ: ' + error.message);
  say(data.length ? message : 'لم يتغير شيء، قد لا تملك الصلاحية.');
  load();
}

async function renameStudent(s) {
  const name = await prompted('تعديل اسم الطالب', s.full_name);
  if (!name || name === s.full_name || !await ask(`تغيير الاسم إلى "${name}"؟`)) return;
  await finish(db.from('students').update({ full_name: name }).eq('id', s.id), 'تم حفظ الاسم ✅');
}

async function removeStudent(s) {
  if (!await ask(`حذف الطالب "${s.full_name}"؟`)) return;
  // من له سجل دفع يُوقف حسابه حتى لا يضيع السجل
  const keep = pays.some(p => p.student_id === s.id);
  const table = db.from('students');
  await finish((keep ? table.update({ active: false }) : table.delete()).eq('id', s.id), 'تم حذف الطالب ✅');
}

async function editRequest(p) {
  const ref = await prompted('تعديل رقم العملية (6 أرقام)', p.ref);
  if (ref === null || ref === p.ref) return;
  if (!/^[0-9]{6}$/.test(ref)) return say('خطأ: اكتب 6 أرقام.');
  if (!await ask(`تغيير رقم العملية إلى ${ref}؟`)) return;
  await finish(db.from('payments').update({ ref }).eq('id', p.id).eq('status', 'pending'), 'تم التعديل ✅');
}

async function removeRequest(p) {
  if (!await ask(`حذف طلب ${nameOf(p)}؟\nيستطيع الطالب إرساله من جديد.`)) return;
  await finish(db.from('payments').delete().eq('id', p.id).eq('status', 'pending'), 'تم حذف الطلب ✅');
}

function claimInfo(c) {
  const list = students.filter(s => applies(s, c));
  const paid = list.filter(s => payOf(s, c).status === 'approved').length;
  const got = sum(list.map(s => payOf(s, c).paid));
  const need = sum(list.map(s => payOf(s, c).left));
  const box = document.createElement('dialog');
  box.className = 'ask';
  box.innerHTML = `<h2>${esc(c.reason)}</h2><div>تاريخ الإنشاء: <b>${c.created_at.slice(0, 10)}</b></div>
    <div>المطلوب: <b>${money(list.length * c.amount)}</b></div><div class="ok">المحصّل: ${money(got)}</div>
    <div class="bad">المتبقي: ${money(need)}</div><div class="mute">أكمل ${paid} من ${list.length}</div>
    <button type="button">إغلاق</button>`;
  box.querySelector('button').onclick = () => box.close();
  box.onclose = () => box.remove();
  document.body.append(box);
  box.showModal();
}

document.addEventListener('click', async e => {
  // إغلاق القوائم المفتوحة
  document.querySelectorAll('.menu[open]').forEach(m => { if (!m.contains(e.target) || e.target.closest('button')) closeMenu(m); });
  const button = e.target.closest('button');
  if (!button) return;
  const d = button.dataset;
  if (d.clip) {
    const icon = button.innerHTML;
    try { await navigator.clipboard.writeText(d.clip); button.textContent = '✓'; }
    catch { say('خطأ: تعذر النسخ.'); }
    setTimeout(() => button.innerHTML = icon, 1500);
  } else if (d.restore) await restoreClaim(archived.find(c => c.id === Number(d.restore)));
  else if (d.tab) {
    for (const b of $('tabs').children) b.className = b === button ? 'on' : '';
    for (const id of ['pending', 'claims', 'students']) $(id).hidden = id !== d.tab;
    $('msg').hidden = true;
  } else if (d.toggle === 'form') openForm(null, !$('form').hidden);
  else if (d.toggle) slide($(d.toggle), $(d.toggle).hidden);
  else if (d.menu) $(d.menu).hidden = !$(d.menu).hidden;
  else if (d.edit) openForm(claim(Number(d.edit)));
  else if (d.reset) await resetPassword(student(d.reset));
  else if (d.receipts) await showReceipts(student(d.receipts), Number(d.only) || null);
  else if (d.info) claimInfo(claim(Number(d.info)));
  else if (d.prior) await choosePrior([student(d.prior)]);
  else if (d.rename) await renameStudent(student(d.rename));
  else if (d.remove) await removeStudent(student(d.remove));
  else if (d.fix) await editRequest(pays.find(p => p.id === Number(d.fix)));
  else if (d.drop) await removeRequest(pays.find(p => p.id === Number(d.drop)));
  else if (d.del) await removeClaim(claim(Number(d.del)));
  else if (button.id === 'more') await cleanReceipts();
  else if (button.id === 'csvClaim') exportClaim();
  else if (button.id === 'csvAll') exportStudents();
  else if (d.claim) { openClaim = Number(d.claim); filter = 'all'; $('claimSearch').value = ''; showClaims(); }
  else if (button.id === 'back') { openClaim = null; showClaims(); }
  else if (d.f) { filter = d.f; showClaimRows(); }
  else if (d.ok || d.no) await review(button, Number(d.ok || d.no), Boolean(d.ok));
});

async function review(button, id, ok) {
  const p = pays.find(x => x.id === id), reason = $('why' + id).value.trim();
  if (!ok && !reason) return say('اكتب سبب الرفض أولاً.');
  const c = claim(p.claim_id);
  const value = Number($('sum' + id).value.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[,٬\s]/g, '').replace('٫', '.'));
  const left = payOf({ id: p.student_id }, c).left;
  if (ok && !(value > 0 && value <= left)) return say(`خطأ: اكتب مبلغاً صحيحاً لا يتجاوز ${money(left)}.`);
  const differs = p.amount != null && value !== Number(p.amount) ? `الطالب كتب ${money(p.amount)} وستعتمد ${money(value)}.\n` : '';
  if (!await ask(ok ? `${differs}هل تأكدت من وصول ${money(value)} من ${nameOf(p)}؟` : `رفض طلب ${nameOf(p)}؟\nالسبب: ${reason}`)) return;
  button.disabled = true;
  const now = new Date().toISOString();
  const { data, error } = await db.from('payments').update({
    status: ok ? 'approved' : 'rejected', reject_reason: ok ? null : reason, ...(ok && { amount: value }),
    reviewed_by: userId, reviewed_at: now, updated_at: now
  }).eq('id', id).eq('status', 'pending').select();
  if (error) say('خطأ: ' + error.message);
  else if (!data.length) say('هذا الطلب تمت مراجعته من قبل.');
  else say(ok ? 'تمت الموافقة ✅' : 'تم رفض الطلب.');
  load();
}

$('form').onsubmit = async e => {
  e.preventDefault();
  const row = { reason: $('reason').value.trim(), amount: $('amount').value, pay_details: $('details').value.trim(),
    account_name: $('holder').value.trim(), account_type: $('type').value.trim(), due_date: $('due').value || null };
  if (!await ask(`${editId ? 'حفظ التعديل؟' : 'نشر هذه المطالبة لكل الطلاب؟'}\n${row.reason}\n${money(row.amount)}\n${row.pay_details}`)) return;
  $('send').disabled = true;
  const { error } = editId ? await db.from('claims').update(row).eq('id', editId) : await db.from('claims').insert(row);
  $('send').disabled = false;
  if (error) return say('خطأ: ' + error.message);
  e.target.reset();
  e.target.hidden = true;
  say(editId ? 'تم حفظ التعديل ✅' : 'نُشرت المطالبة ✅');
  editId = null;
  load();
};

function openForm(c, close = false) {
  const form = $('form'), last = claims[claims.length - 1];
  form.reset();
  editId = c?.id ?? null;
  slide(form, !close);
  const source = c || last;
  $('details').value = source?.pay_details || '';
  $('holder').value = source?.account_name || '';
  $('type').value = source?.account_type || '';
  $('details').readOnly = $('holder').readOnly = $('type').readOnly = !isMain;
  if (c) { $('reason').value = c.reason; $('amount').value = c.amount; $('due').value = c.due_date || ''; }
  $('send').textContent = c ? 'حفظ التعديل' : 'نشر المطالبة';
  if (!close) form.scrollIntoView({ block: 'nearest' });
}

async function removeClaim(c) {
  const got = sum(students.map(s => payOf(s, c).paid));
  if (!await ask(`حذف المطالبة "${c.reason}"؟\nتختفي من الطلاب، ويبقى سجلها ويمكن استرجاعها.${got ? `\nالمحصّل عليها: ${money(got)}` : ''}`)) return;
  await finish(db.from('claims').update({ deleted_at: new Date().toISOString() }).eq('id', c.id), 'تم حذف المطالبة ✅');
}

async function restoreClaim(c) {
  if (!await ask(`استرجاع المطالبة "${c.reason}"؟`)) return;
  await finish(db.from('claims').update({ deleted_at: null }).eq('id', c.id), 'تم الاسترجاع ✅');
}

// المساحة وحذف صور الدفعات المقبولة الأقدم من شهر
async function cleanReceipts() {
  const { data, error } = await db.rpc('receipts_usage');
  if (error) return say('خطأ: ' + error.message);
  const old = pays.filter(p => p.status === 'approved' && p.receipt_path && Date.now() - new Date(p.reviewed_at) > 30 * 864e5).slice(0, 100);
  const info = `المساحة المستخدمة: ${(data[0].bytes / 1048576).toFixed(1)} من 1024 ميجابايت\nعدد الصور: ${data[0].files}\nصور مقبولة أقدم من شهر: ${old.length}`;
  if (!await ask(info + (old.length ? '\n\nحذف هذه الصور؟ يبقى سجل الدفع.' : '\n\nلا توجد صور قديمة للحذف.'), old.length ? 'حذف' : null)) return;
  if (!old.length) return;
  const removed = await db.storage.from('receipts').remove(old.map(p => p.receipt_path));
  if (removed.error) return say('خطأ: ' + removed.error.message);
  const marked = await db.rpc('receipts_removed', { p_ids: old.map(p => p.id) });
  if (marked.error) return say('خطأ: ' + marked.error.message);
  say('تم حذف الصور القديمة ✅');
  load();
}

async function resetPassword(s) {
  if (!await ask(`إنشاء كلمة سر مؤقتة لـ ${s.full_name}؟\nكلمته الحالية لن تعمل بعدها.`)) return;
  loader(true);
  const { data, error } = await db.functions.invoke('reset-password', { body: { student_id: s.id } });
  loader(false);
  if (error) {
    const details = await error.context?.json?.().catch(() => null);
    return say('خطأ: ' + (details?.error || error.message));
  }
  const box = document.createElement('dialog');
  box.className = 'ask';
  box.innerHTML = `<p></p><div class="total" dir="ltr">${esc(data.password)}</div>
    <div class="row"><button type="button" class="go" data-copy="${esc(data.password)}">نسخ</button><button type="button" id="closePass">إغلاق</button></div>`;
  box.querySelector('p').textContent = `كلمة السر المؤقتة لـ ${s.full_name}\nأرسلها له في رسالة خاصة، فلن تظهر مرة أخرى.`;
  box.querySelector('#closePass').onclick = () => box.close();
  box.onclose = () => box.remove();
  document.body.append(box);
  box.showModal();
}

// ملف يفتح في Excel
function download(name, rows) {
  const csv = rows.map(r => r.map(v => `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }));
  link.download = name;
  link.click();
}

function exportClaim() {
  const c = claim(openClaim);
  download('claim.csv', [['الاسم', 'السبب', 'المبلغ', 'المدفوع', 'الحالة', 'أرقام العمليات', 'آخر موافقة'],
    ...students.filter(s => applies(s, c)).map(s => {
      const x = payOf(s, c);
      return [s.full_name, c.reason, c.amount, x.paid, x.status === 'approved' ? 'مكتمل' : labels[x.status] || 'لم يدفع', x.ref, x.reviewed_at?.slice(0, 10) || ''];
    })]);
}

function exportStudents() {
  download('students.csv', [['الاسم', 'المطلوب', 'المدفوع', 'المتبقي'], ...students.map(s => {
    const mine = claims.filter(c => applies(s, c)).map(c => ({ c, ...payOf(s, c) }));
    return [s.full_name, sum(mine.map(x => x.c.amount)), sum(mine.map(x => x.paid)), sum(mine.map(x => x.left))];
  })]);
}

$('addNames').onclick = async () => {
  const names = [...new Set($('names').value.split('\n').map(n => n.trim().replace(/\s+/g, ' ')).filter(Boolean))];
  const fresh = names.filter(n => !students.some(s => s.full_name === n));
  if (!fresh.length) return say('لا توجد أسماء جديدة.');
  $('addNames').disabled = true;
  try {
    if (!await ask(`إضافة ${fresh.length} طالب؟`)) return;
    // اختيار المطالبات السابقة قبل الإضافة، والإلغاء لا يضيف أحداً
    let chosen = [];
    if (claims.length) {
      // طالب لم يُضف بعد، فكل المطالبات الحالية سابقة له
      chosen = await choosePrior(fresh.map(full_name => ({ full_name, created_at: '9999-01-01' })), true);
      if (!chosen) return;
    }
    const { data, error } = await db.from('students').insert(fresh.map(full_name => ({ full_name }))).select('id');
    if (error) return say(error.code === '23505' ? 'تشابه رمزان بالصدفة، اضغط إضافة مرة أخرى.' : 'خطأ: ' + error.message);
    $('names').value = '';
    slide($('addBox'), false);
    const members = data.flatMap(s => chosen.map(claim_id => ({ student_id: s.id, claim_id })));
    const linked = members.length ? await db.from('claim_members').insert(members) : {};
    say(linked.error ? 'خطأ: أُضيف الطلاب ولم تُحفظ المطالبات السابقة. حددها من قائمة الطالب. ' + linked.error.message : 'أُضيف الطلاب ✅');
    await load();
  } finally {
    $('addNames').disabled = false;
  }
};

// زر الإلغاء بجانب زر الإضافة: يغلق قائمة الإضافة ويمسح الأسماء
const addRow = document.createElement('div');
addRow.className = 'row';
const addCancel = document.createElement('button');
addCancel.type = 'button';
addCancel.textContent = 'إلغاء';
addCancel.onclick = () => { $('names').value = ''; slide($('addBox'), false); };
$('addNames').before(addRow);
addRow.append($('addNames'), addCancel);
for (const b of addRow.children) b.style.flex = '1';

$('search').oninput = showStudents;
$('claimSearch').oninput = showClaimRows;
$('out').onclick = async () => {
  await db.auth.signOut();
  location.replace('index.html');
};

// غير المشرف يعود لصفحة الدخول
async function start() {
  loader(true);
  const { data, error } = await db.from('admins').select('user_id, is_main').maybeSingle();
  if (error || !data) return location.replace('index.html');
  userId = data.user_id;
  isMain = data.is_main;
  await load();
  loader(false);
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

const title = document.querySelector('main h1');
const outBtn = $('out');
const settingsButton = document.createElement('button');
settingsButton.type = 'button';
settingsButton.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 2h3.4l.5 2.600 1.6.700 2.2-1.500 2.400 2.400-1.500 2.200.700 1.600 2.600.500v3.400l-2.600.500-.700 1.600 1.500 2.200-2.400 2.400-2.200-1.500-1.600.700-.500 2.600h-3.400l-.500-2.600-1.600-.700-2.200 1.500-2.400-2.400 1.500-2.200-.700-1.600-2.600-.500v-3.400l2.600-.500.700-1.600-1.500-2.200 2.400-2.400 2.200 1.500 1.600-.700zM12 15.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7z"/></svg>الإعدادات';
settingsButton.onclick = () => openSettings();

if (title && outBtn) {
  title.classList.add('admin-title');
  const topBar = document.createElement('div');
  topBar.className = 'admin-top-bar';
  title.before(topBar);
  topBar.append(outBtn, settingsButton);
}
// ===== إضافات: قائمة المكتمل، شكل الأزرار، وزر الصعود =====
const extraStyle = document.createElement('style');
extraStyle.textContent = `
  button[data-claim],#back{color:var(--on);background:linear-gradient(var(--hi),var(--low));border-color:var(--edge)}
  button[data-claim]:not(:active),#back:not(:active){box-shadow:inset 0 2px 0 #ffffff55,inset 0 -3px 6px #00000033,0 6px 0 var(--edge),0 12px 16px #00000045}  button[data-claim]{display:block;width:100%}
  #back{display:inline-flex;align-items:center;gap:.4rem}
  .theme-toggle.to-top{top:auto;color:var(--hi)}
  .theme-toggle.to-top[hidden]{display:none}
`;
document.head.append(extraStyle);

const icon = d => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

// سهم الرجوع (لليمين لأن الصفحة عربية)
$('back').innerHTML = icon('M4 12h16M14 6l6 6-6 6') + 'رجوع للمطالبات';

// زر قائمة المكتمل
const doneButton = document.createElement('button');
doneButton.type = 'button';
doneButton.dataset.f = 'done';
doneButton.textContent = 'المكتمل';
$('filters').querySelector('[data-f="paid"]').before(doneButton);
$('filters').querySelector('[data-f="postponed"]')?.remove();

const inFilter = {
  all: () => true,
  done: x => x.status === 'approved',                      // دفع كل ما عليه
  paid: x => x.paid > 0 && x.status !== 'approved',        // دفع جزءاً وبقي عليه
  unpaid: x => x.paid === 0 && x.status !== 'approved',    // لم يدفع شيئاً
};

showClaimRows = function () {
  const c = claim(openClaim), q = $('claimSearch').value.trim();
  if (!c) { openClaim = null; return showClaims(); }
  const all = students.filter(s => applies(s, c)).map(s => ({ s, ...payOf(s, c) }));
  const done = all.filter(inFilter.done).length;
  $('summary').innerHTML = `<b>${esc(c.reason)}</b> | ${money(c.amount)}<div class="mute">مكتمل: ${done} من ${all.length} | المحصّل: ${money(sum(all.map(x => x.paid)))}</div>`;
  const shown = all.filter(x => x.s.full_name.includes(q) && inFilter[filter](x));
  $('claimRows').innerHTML = shown.map((x, i) => `<div class="box row card" style="padding-left:3.4rem">
    ${pays.some(p => p.student_id === x.s.id && p.claim_id === c.id && p.status !== 'postponed') ? menu(`<button type="button" data-receipts="${x.s.id}" data-only="${c.id}">إشعارات الطالب</button>`) : ''}
    <span>${i + 1}. ${esc(x.s.full_name)}</span><span class="${x.status === 'approved' ? 'ok' : x.status === 'pending' ? 'wait' : 'bad'}">${paidText(x, c)}</span></div>`).join('')
    || '<div class="mute">لا توجد نتائج.</div>';
  for (const b of $('filters').children) b.className = b.dataset.f === filter ? 'on' : '';
};
$('claimSearch').oninput = showClaimRows;

// زر الصعود لأول الصفحة
const toTop = document.createElement('button');
toTop.type = 'button';
toTop.className = 'theme-toggle to-top';
toTop.setAttribute('aria-label', 'الصعود لأعلى الصفحة');
toTop.innerHTML = icon('M6 12l6-6 6 6M6 18l6-6 6 6');
toTop.hidden = true;
toTop.onclick = () => scrollTo({ top: 0, behavior: 'smooth' });
document.body.append(toTop);
addEventListener('scroll', () => {
  toTop.hidden = scrollY < 300;
  // يبقى فوق الشريط السفلي
  toTop.style.bottom = (document.querySelector('nav.bottom')?.offsetHeight || 0) + 12 + 'px';
}, { passive: true });


// ===== حذف المطالبة المحذوفة نهائياً (للمشرف الرئيسي) =====
async function purgeClaim(c) {
  // المطالبة التي لها سجل دفع لا تُحذف حتى لا يضيع السجل
  if (pays.some(p => p.claim_id === c.id)) return say('خطأ: لهذه المطالبة سجل دفعات، فلا يمكن حذفها نهائياً.');
  if (!await ask(`حذف "${c.reason}" نهائياً؟\nلا يمكن استرجاعها بعد ذلك.`, 'حذف')) return;
  await finish(db.from('claims').delete().eq('id', c.id), 'تم الحذف النهائي ✅');
}

const baseShowClaims = showClaims;
showClaims = function () {
  baseShowClaims();
  if (!isMain) return;
  for (const restore of $('claimList').querySelectorAll('[data-restore]')) {
    const c = archived.find(x => x.id === Number(restore.dataset.restore));
    const group = document.createElement('span');
    group.style.cssText = 'display:flex;gap:.5rem';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'حذف';
    remove.style.color = 'var(--bad)';
    remove.onclick = () => purgeClaim(c);
    restore.replaceWith(group);
    group.append(restore, remove);
  }
};

// ===== اختيار المطالبات السابقة للطالب =====
const priorStyle = document.createElement('style');
priorStyle.textContent = `
  .prior{display:flex;align-items:center;gap:.6rem;text-align:start;padding:.6rem 0;border-bottom:1px solid #8884;cursor:pointer}
  .prior span:first-child{flex:1}
  .prior input{position:absolute;opacity:0;width:1px;height:1px}
  .prior i{flex:none;display:grid;place-items:center;width:1.8rem;height:1.8rem;border:2px solid var(--hi);border-radius:.4rem}
  .prior i svg{visibility:hidden}
  .prior input:checked+i{border-color:var(--ok)}
  .prior input:checked+i svg{visibility:visible}
  .prior input:focus-visible+i{outline:3px solid var(--hi)}
  .prior input:disabled+i{opacity:.5}
`;
document.head.append(priorStyle);

function choosePrior(list, isNew = false) {
  const items = claims.filter(c => list.some(s => older(s, c)))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  if (!items.length) return;
  const has = c => list.every(s => applies(s, c));
  // من أرسل دفعاً على مطالبة لا يمكن إعفاؤه منها
  const locked = c => list.some(s => pays.some(p => p.student_id === s.id && p.claim_id === c.id && ['pending', 'approved'].includes(p.status)));
  const box = document.createElement('dialog');
  box.className = 'ask';
  box.style.maxHeight = '90vh';
  box.innerHTML = `<h2>اختر المطالبات التي يدفعها ${list.length > 1 ? 'الطلاب الجدد' : 'الطالب'}</h2>
    <p class="mute"></p><button type="button" id="allPrior">تحديد الكل</button>
    ${items.map((c, i) => `<label class="prior"><span>${i + 1}. ${esc(c.reason)}<br><b>${money(c.amount)}</b></span>
      <input type="checkbox" value="${c.id}" ${has(c) ? 'checked' : ''} ${has(c) && locked(c) ? 'disabled' : ''}>
      <i><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="var(--ok)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5"/></svg></i></label>`).join('')}
    <div id="priorTotal"></div>
    <div class="row"><button type="button" class="go" id="savePrior">حفظ</button><button type="button" id="closePrior">إلغاء</button></div>`;
  box.querySelector('p').textContent = list.map(s => s.full_name).join('، ');
  const checks = [...box.querySelectorAll('input')];
  const total = () => box.querySelector('#priorTotal').textContent =
    'المجموع على كل طالب: ' + money(sum(items.filter((c, i) => checks[i].checked).map(c => c.amount)));
  box.onchange = total;
  box.querySelector('#allPrior').onclick = () => {
    const open = checks.filter(x => !x.disabled), value = !open.every(x => x.checked);
    open.forEach(x => x.checked = value);
    total();
  };
  let picked = null;
  box.querySelector('#closePrior').onclick = () => box.close();
  box.querySelector('#savePrior').onclick = async () => {
    // طالب جديد: نعيد الاختيار فقط، والإضافة تتم بعدها
    if (isNew) {
      picked = checks.filter(x => x.checked).map(x => Number(x.value));
      return box.close();
    }
    const add = [], drop = [];
    items.forEach((c, i) => list.forEach(s => {
      if (!older(s, c) || checks[i].disabled) return;
      const chosen = joined.has(memberKey(s, c));
      if (checks[i].checked && !chosen) add.push({ student_id: s.id, claim_id: c.id });
      if (!checks[i].checked && chosen) drop.push({ student_id: s.id, claim_id: c.id });
    }));
    box.querySelector('#savePrior').disabled = true;
    let error = null;
    if (add.length) ({ error } = await db.from('claim_members').insert(add));
    for (const m of drop) if (!error) ({ error } = await db.from('claim_members').delete().match(m));
    box.close();
    if (error) return say('خطأ: ' + error.message);
    say('تم حفظ المطالبات ✅');
    load();
  };
  return new Promise(done => {
    box.onclose = () => { box.remove(); done(picked); };
    document.body.append(box);
    total();
    box.showModal();
  });
}

// إشعارات الطالب: كل ما أرفقه، أو ما يخص مطالبة واحدة
async function showReceipts(s, claimId) {
  const list = pays.filter(p => p.student_id === s.id && p.status !== 'postponed' && (!claimId || p.claim_id === claimId))
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  loader(true);
  const cards = await Promise.all(list.map(async p => {
    const url = p.receipt_path
      ? (await db.storage.from('receipts').createSignedUrl(p.receipt_path, 3600)).data?.signedUrl : null;
    const c = [...claims, ...archived].find(x => x.id === p.claim_id);
    return `<div class="box" style="text-align:start">
      <b>${esc(c?.reason || 'مطالبة')}</b>
      <div>${money(p.amount ?? c?.amount ?? 0)} | عملية ${esc(p.ref || '')}</div>
      <div class="mute">${(p.reviewed_at || p.updated_at).slice(0, 10)}</div>
      <div class="${p.status === 'approved' ? 'ok' : p.status === 'pending' ? 'wait' : 'bad'}">${labels[p.status] || ''}</div>
      ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener"><img src="${esc(url)}" alt="إشعار الدفع" style="max-width:100%;max-height:20rem"></a>`
        : `<div class="mute">${p.receipt_path ? 'تعذر عرض الصورة' : 'حُذفت الصورة'}</div>`}
    </div>`;
  }));
  loader(false);
  const box = document.createElement('dialog');
  box.className = 'ask';
  box.style.maxHeight = '85vh';
  box.innerHTML = `<h2>${esc(s.full_name)}</h2>${cards.join('') || '<div class="mute">لا توجد إشعارات.</div>'}<button type="button">إغلاق</button>`;
  box.querySelector(':scope > button').onclick = () => box.close();
  box.onclose = () => box.remove();
  document.body.append(box);
  box.showModal();
}
