const $ = id => document.getElementById(id);
let activating = false;

const say = text => { loader(false); $('msg').className = /✅|تمت|جارٍ|تم التأجيل/.test(text) ? 'box' : 'box bad'; $('msg').textContent = text; $('msg').hidden = false; };

function setMode(isNew) {
  activating = isNew;
  $('code').hidden = !isNew;
  $('code').required = isNew;
  $('tabNew').className = isNew ? 'on' : '';
  $('tabLogin').className = isNew ? '' : 'on';
  $('send').textContent = isNew ? 'تفعيل' : 'دخول';
  $('msg').hidden = true;
}
$('tabLogin').onclick = () => setMode(false);
$('tabNew').onclick = () => setMode(true);

async function showRole() {
  const admin = await db.from('admins').select('user_id').maybeSingle();
  if (admin.error) return say('خطأ: ' + admin.error.message);
  if (admin.data) return setTimeout(() => location.assign('admin.html'), 800);
  const { data: { user } } = await db.auth.getUser();
  const me = await db.from('students').select('full_name').eq('user_id', user.id).maybeSingle();
  if (me.error) return say('خطأ: ' + me.error.message);
  if (me.data) return setTimeout(() => location.assign('student.html'), 800);
  say('حسابك غير مفعل. استخدم "تفعيل حساب".');
}

$('form').onsubmit = async e => {
  e.preventDefault();
  $('send').disabled = true;
  loader(true);
  const creds = { email: $('user').value.trim(), password: $('pass').value };
  try {
    if (activating) {
      let res = await db.auth.signUp(creds);
      // محاولة تفعيل سابقة أنشأت الحساب ولم تكتمل
      if (res.error) res = await db.auth.signInWithPassword(creds);
      if (res.error) return say('تعذر إنشاء الحساب: ' + res.error.message);
      const { data, error } = await db.rpc('activate', { p_code: $('code').value });
      if (error) return say(error.message);
      if (!data) return say('رمز التفعيل غير صحيح أو مستخدم.');
    } else {
      const { error } = await db.auth.signInWithPassword(creds);
      if (error) return say(error.code === 'invalid_credentials' || error.message === 'Invalid login credentials'
        ? 'البريد أو كلمة السر غير صحيحة.'
        : 'تعذر الدخول: ' + error.message);
    }
    await showRole();
  } catch (err) {
    say('حدث خطأ: ' + err.message);
  } finally {
    $('send').disabled = false;
  }
};

// إخفاء التحميل عند الرجوع للصفحة
window.addEventListener('pageshow', () => loader(false));