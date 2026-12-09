/* =====================================================================
   حلقة حفظ الوحيين — منطق المنصة
   HTML/CSS/JS بسيط بدون build step. يشتغل بوضع تجربة أو بـ Supabase.
   ===================================================================== */
(function () {
  'use strict';

  var CFG = window.HALQAH_CONFIG || {};
  var DEMO = !CFG.SUPABASE_URL || !CFG.SUPABASE_ANON_KEY;
  var SB = null;
  var app = document.getElementById('app');
  var modalRoot = document.getElementById('modal-root');
  var toastEl = document.getElementById('toast');

  var S = {
    me: null,
    students: [],
    sessions: [],
    assignments: [],
    accounts: {},
    ready: false,
    busy: false,
    err: '',
    authTab: 'teacher',
    authMode: 'signin',
    prefillUser: '',
    route: { name: 'home', id: null },
    q: ''
  };

  /* ---------------- أدوات مساعدة ---------------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function todayISO() { return new Date().toISOString().slice(0, 10); }
  function fmtDate(d) {
    if (!d) return '—';
    var dt = new Date(String(d).slice(0, 10) + 'T00:00:00');
    if (isNaN(dt)) return '—';
    return dt.toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long' });
  }
  function daysBetween(a, b) { return Math.round((b - a) / 86400000); }
  function initial(name) { return (String(name || '؟').trim()[0] || '؟'); }
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { toastEl.hidden = true; }, 2600);
  }
  function attendancePill(a) {
    if (a === 'absent') return '<span class="pill pill-red">غائب</span>';
    if (a === 'excused') return '<span class="pill pill-gold">بعذر</span>';
    return '<span class="pill pill-ok">حاضر</span>';
  }
  function openModal(html) {
    modalRoot.innerHTML = '<div class="modal-backdrop" data-act="close-modal"><div class="modal" role="dialog" aria-modal="true">' + html + '</div></div>';
    var first = modalRoot.querySelector('input,select,textarea');
    if (first) first.focus();
  }
  function closeModal() { modalRoot.innerHTML = ''; }

  /* ---------------- طبقة البيانات ---------------- */
  function loadSupabaseScript() {
    return new Promise(function (resolve, reject) {
      if (window.supabase) return resolve(window.supabase);
      var s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js';
      s.onload = function () { resolve(window.supabase); };
      s.onerror = function () { reject(new Error('تعذر تحميل مكتبة Supabase. اتأكد من الاتصال بالإنترنت.')); };
      document.head.appendChild(s);
    });
  }
  async function sb() {
    if (SB) return SB;
    var lib = await loadSupabaseScript();
    SB = lib.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);
    return SB;
  }
  /* اسم المستخدم هو اللي بيدخل بيه الطالب والشيخ. تحت الغطاء بنحوّله لعنوان داخلي
     على نطاق محجوز (halqah.invalid) مش بيستقبل بريد ومحدش بيشوفه. */
  var USER_DOMAIN = '@halqah.invalid';
  var USER_RE = /^[a-z0-9_]{3,20}$/;
  function normUsername(v) { return String(v == null ? '' : v).trim().toLowerCase(); }
  function usernameEmail(v) {
    var t = String(v == null ? '' : v).trim();
    if (t.indexOf('@') > -1) return t.toLowerCase(); // حساب قديم لسه بيدخل بالبريد
    return normUsername(t) + USER_DOMAIN;
  }
  function badUsername() { return 'اسم المستخدم لازم يكون من ٣ لـ ٢٠ حرف إنجليزي صغير أو رقم أو _'; }

  function arErr(e) {
    var m = (e && e.message) || 'حصل خطأ غير متوقع.';
    if (/Invalid login credentials/i.test(m)) return 'اسم المستخدم أو كلمة المرور غير صحيحة.';
    if (/User already registered/i.test(m)) return 'اسم المستخدم ده محجوز، جرّب اسم تاني.';
    if (/username_taken/i.test(m)) return 'اسم المستخدم ده محجوز، جرّب اسم تاني.';
    if (/username_already_set/i.test(m)) return 'اسم المستخدم متسجل بالفعل.';
    if (/bad_username/i.test(m)) return badUsername();
    if (/bad_credentials/i.test(m)) return 'اسم المستخدم أو كود الشيخ مش مظبوط.';
    if (/too_many_attempts/i.test(m)) return 'محاولات كتير غلط. استنى ربع ساعة وجرّب تاني.';
    if (/password_short/i.test(m)) return 'كلمة المرور قصيرة، لازم ٦ حروف على الأقل.';
    if (/not_allowed/i.test(m)) return 'مش مسموح لك بتغيير كلمة سر الطالب ده.';
    if (/current_wrong/i.test(m)) return 'كلمة السر الحالية مش مظبوطة.';
    if (/not_teacher/i.test(m)) return 'الحساب ده مش حساب شيخ.';
    if (/self_not_allowed/i.test(m)) return 'مش مسموح توقف حسابك انت.';
    if (/bad_name/i.test(m)) return 'اكتب اسم الشيخ.';
    if (/join_failed/i.test(m)) return 'الحساب اتعمل بس مش قادر أربطه بالحلقة. جرّب تاني.';
    if (/Password should be at least/i.test(m)) return 'كلمة المرور قصيرة، لازم ٦ حروف على الأقل.';
    if (/Email not confirmed/i.test(m)) return 'لازم تأكيد البريد أولاً.';
    if (/duplicate key/i.test(m)) return 'الكود مستخدم بالفعل، جرّب تاني.';
    if (/Failed to fetch|NetworkError/i.test(m)) return 'مش قادر أوصل للسيرفر. اتأكد من الاتصال.';
    return m;
  }

  var API = {
    isDemo: function () { return DEMO; },

    me: async function () {
      if (DEMO) return window.MockAPI.currentUser();
      var c = await sb();
      var res = await c.auth.getUser();
      var user = res.data && res.data.user;
      if (!user) return null;
      var p = await c.from('profiles').select('*').eq('id', user.id).maybeSingle();
      if (p.error) throw p.error;
      if (!p.data) return null;
      var me = { id: user.id, email: user.email, role: p.data.role, full_name: p.data.full_name, phone: p.data.phone, username: p.data.username || null, status: p.data.status || 'active', is_admin: !!p.data.is_admin };
      if (me.role === 'student') {
        var st = await c.from('students').select('*').eq('user_id', user.id).maybeSingle();
        if (st.data) { me.student_id = st.data.id; me.join_code = st.data.join_code; }
      }
      return me;
    },

    signIn: async function (identifier, password) {
      if (DEMO) return window.MockAPI.signIn(identifier, password);
      var c = await sb();
      var r = await c.auth.signInWithPassword({ email: usernameEmail(identifier), password: password });
      if (r.error) throw r.error;
      return API.me();
    },

    signUp: async function (d) {
      if (DEMO) throw new Error('وضع التجربة لا ينشئ حسابات. املأ بيانات Supabase في config.js الأول.');
      var c = await sb();
      var uname = normUsername(d.username);
      var r = await c.auth.signUp({
        email: uname + USER_DOMAIN, password: d.password,
        options: { data: { role: 'teacher', full_name: d.full_name, phone: d.phone || '', username: uname } }
      });
      if (r.error) throw r.error;
      if (!r.data.session) return { needsConfirm: true };
      var t = await c.rpc('claim_teacher', { p_code: String(d.teacher_code || '') });
      if (t.error) { await c.auth.signOut(); throw new Error('مش قادر أتحقق من كود الشيخ دلوقتي. جرّب تاني بعد شوية.'); }
      if (t.data !== true) { await c.auth.signOut(); return { badTeacherCode: true }; }
      return await API.me();
    },

    joinCode: async function (code) {
      var c = await sb();
      var j = await c.rpc('join_halaqa', { p_code: code });
      if (j.error) throw j.error;
      return j.data;
    },

    setUsername: async function (u) {
      var c = await sb();
      var r = await c.rpc('set_username', { p_username: normUsername(u) });
      if (r.error) throw r.error;
      return r.data;
    },

    studentAccounts: async function () {
      if (DEMO) return {};
      var c = await sb();
      var r = await c.rpc('teacher_student_accounts');
      if (r.error) return {};
      var map = {};
      (r.data || []).forEach(function (row) { map[row.student_id] = row.username; });
      return map;
    },

    /* الشيخ بيعمل حساب طالب باسم مستخدم وكلمة سر، ويربطه بصف الطالب،
       من غير ما يخرج من حسابه: بنستخدم عميل مؤقت مش بيحفظ الجلسة. */
    createStudentAccount: async function (d) {
      if (DEMO) throw new Error('وضع التجربة لا ينشئ حسابات.');
      var lib = await loadSupabaseScript();
      var tmp = lib.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'halqah-new-student-' + Date.now() }
      });
      var uname = normUsername(d.username);
      var up = await tmp.auth.signUp({
        email: uname + USER_DOMAIN, password: d.password,
        options: { data: { full_name: d.full_name || '', username: uname } }
      });
      if (up.error) throw up.error;
      if (!up.data.session) throw new Error('مش قادر أنشئ الحساب دلوقتي. جرّب تاني.');
      var j = await tmp.rpc('join_halaqa', { p_code: String(d.join_code || '') });
      if (j.error) { await tmp.auth.signOut({ scope: 'local' }); throw j.error; }
      if (!j.data) { await tmp.auth.signOut({ scope: 'local' }); throw new Error('join_failed'); }
      await tmp.auth.signOut({ scope: 'local' });
      return uname;
    },

    /* استعادة كلمة سر الشيخ بنفسه: الكود بيتحقق منه على السيرفر، مش هنا */
    teacherResetPassword: async function (username, code, password) {
      var c = await sb();
      var r = await c.rpc('teacher_reset_password', { p_username: username, p_code: code, p_password: password });
      if (r.error) throw r.error;
      var st = r.data;
      if (st === 'ok') return true;
      if (st === 'throttled') throw new Error('too_many_attempts');
      if (st === 'short') throw new Error('password_short');
      throw new Error('bad_credentials');
    },

    resetStudentPassword: async function (studentId, password) {
      var c = await sb();
      var r = await c.rpc('teacher_set_student_password', { p_student_id: studentId, p_password: password });
      if (r.error) throw r.error;
      return r.data;
    },

    signOut: async function () {
      if (DEMO) { window.MockAPI.signOut(); return; }
      var c = await sb();
      await c.auth.signOut();
    },

    students: async function () {
      if (DEMO) return window.MockAPI.listStudents();
      var c = await sb();
      var r = await c.from('students').select('*').eq('archived', false).order('full_name');
      if (r.error) throw r.error;
      return r.data;
    },

    createStudent: async function (d) {
      if (DEMO) return window.MockAPI.createStudent(d);
      var c = await sb();
      var r = await c.from('students').insert({
        full_name: d.full_name, phone: d.phone || '', level: d.level || 'مبتدئ', notes: d.notes || ''
      }).select().single();
      if (r.error) throw r.error;
      return r.data;
    },

    updateStudent: async function (id, patch) {
      if (DEMO) return window.MockAPI.updateStudent(id, patch);
      var c = await sb();
      var r = await c.from('students').update(patch).eq('id', id).select().single();
      if (r.error) throw r.error;
      return r.data;
    },

    deleteStudent: async function (id) {
      if (DEMO) return window.MockAPI.deleteStudent(id);
      var c = await sb();
      var r = await c.from('students').delete().eq('id', id);
      if (r.error) throw r.error;
    },

    sessions: async function (studentId) {
      if (DEMO) return window.MockAPI.listSessions(studentId);
      var c = await sb();
      var q = c.from('sessions').select('*').order('session_date', { ascending: false }).order('created_at', { ascending: false }).limit(400);
      if (studentId) q = q.eq('student_id', studentId);
      var r = await q;
      if (r.error) throw r.error;
      return r.data;
    },

    createSession: async function (d) {
      if (DEMO) return window.MockAPI.createSession(d);
      var c = await sb();
      var r = await c.from('sessions').insert({
        student_id: d.student_id, session_date: d.session_date || todayISO(),
        attendance: d.attendance || 'present', new_memorization: d.new_memorization || '',
        revision: d.revision || '', notes: d.notes || ''
      }).select().single();
      if (r.error) throw r.error;
      return r.data;
    },

    assignments: async function (studentId) {
      if (DEMO) return window.MockAPI.listAssignments(studentId);
      var c = await sb();
      var q = c.from('assignments').select('*').order('created_at', { ascending: false }).limit(300);
      if (studentId) q = q.eq('student_id', studentId);
      var r = await q;
      if (r.error) throw r.error;
      return r.data;
    },

    createAssignment: async function (d) {
      if (DEMO) return window.MockAPI.createAssignment(d);
      var c = await sb();
      var row = {
        student_id: d.student_id, title: d.title, details: d.details || '', due_date: d.due_date || null
      };
      if (d.kind && d.kind !== 'free') {
        ['kind', 'surah', 'ayah_from', 'ayah_to', 'rev_surah', 'rev_from', 'rev_to', 'hadith_no', 'matn_name', 'matn_from', 'matn_to', 'session_id'].forEach(function (k) {
          if (d[k] !== undefined && d[k] !== null && d[k] !== '') row[k] = d[k];
        });
      }
      var r = await c.from('assignments').insert(row).select().single();
      if (r.error) throw r.error;
      return r.data;
    },

    changeMyPassword: async function (current, next) {
      var c = await sb();
      var r = await c.rpc('change_my_password', { p_current: current, p_new: next });
      if (r.error) throw r.error;
      var st = String(r.data || '');
      if (st === 'ok') return true;
      if (st === 'short') throw new Error('password_short');
      if (st === 'bad_current') throw new Error('current_wrong');
      throw new Error('not_authenticated');
    },

    adminTeachers: async function () {
      if (DEMO) return [];
      var c = await sb();
      var r = await c.rpc('admin_teachers');
      if (r.error) throw r.error;
      return r.data || [];
    },

    adminCreateTeacher: async function (name, username, password) {
      var c = await sb();
      var r = await c.rpc('admin_create_teacher', { p_name: name, p_username: username, p_password: password });
      if (r.error) throw r.error;
      return r.data;
    },

    adminResetTeacherPassword: async function (id, password) {
      var c = await sb();
      var r = await c.rpc('admin_reset_teacher_password', { p_user: id, p_password: password });
      if (r.error) throw r.error;
      return true;
    },

    adminSetTeacherStatus: async function (id, active) {
      var c = await sb();
      var r = await c.rpc('admin_set_teacher_status', { p_user: id, p_active: active });
      if (r.error) throw r.error;
      return r.data;
    },

    matnList: async function () {
      if (DEMO) return [];
      var c = await sb();
      var r = await c.from('matn_list').select('id,name').order('created_at', { ascending: true });
      if (r.error) return [];
      return r.data;
    },

    saveMatn: async function (name) {
      if (DEMO) return;
      var c = await sb();
      var r = await c.from('matn_list').upsert({ name: name }, { onConflict: 'teacher_id,name', ignoreDuplicates: true });
      if (r.error) throw r.error;
    },

    deleteMatn: async function (id) {
      if (DEMO) return;
      var c = await sb();
      var r = await c.from('matn_list').delete().eq('id', id);
      if (r.error) throw r.error;
    },

    evaluateAssignment: async function (id, grade, note) {
      if (DEMO) return;
      var c = await sb();
      var r = await c.from('assignments').update({
        eval_grade: grade || null, eval_note: note || null,
        evaluated_at: (grade || note) ? new Date().toISOString() : null
      }).eq('id', id);
      if (r.error) throw r.error;
    },

    setAssignmentStatus: async function (id, status) {
      if (DEMO) return window.MockAPI.setAssignmentStatus(id, status);
      var c = await sb();
      var r = await c.from('assignments').update({ status: status }).eq('id', id);
      if (r.error) throw r.error;
    }
  };

  /* ---------------- أيقونات ---------------- */
  var ICON = {
    book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 7.2C10.3 5.9 8.3 5.3 5.5 5.3v13.2c2.8 0 4.8.6 6.5 1.9 1.7-1.3 3.7-1.9 6.5-1.9V5.3c-2.8 0-4.8.6-6.5 1.9z"/><path d="M12 7.2v13.2"/></svg>',
    teacher: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l9 4.5-9 4.5-9-4.5z"/><path d="M7 10v5c0 1.5 2.2 3 5 3s5-1.5 5-3v-5"/></svg>',
    student: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="3.4"/><path d="M5 20c0-3.5 3.1-5.5 7-5.5s7 2 7 5.5"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
    close: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    back: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
    users: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M2.5 19c0-3.3 2.9-5.2 6.5-5.2s6.5 1.9 6.5 5.2"/><path d="M16 5.2A3.2 3.2 0 0 1 16 11"/><path d="M17.5 14.2c2.5.5 4 2.1 4 4.8"/></svg>',
    logout: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 12H4"/><path d="M8 8l-4 4 4 4"/><path d="M12 4h6a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6"/></svg>',
    calendar: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="16" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/></svg>',
    check: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5l5 5 11-11"/></svg>',
    key: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="12" r="4"/><path d="M12 12h9M18 12v4M15 12v3"/></svg>',
    edit: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4l10-10a2.8 2.8 0 0 0-4-4L4 16z"/></svg>'
  };

  /* ---------------- شاشة الدخول ---------------- */
  function authView() {
    var tab = S.authTab;
    var isTeacher = tab === 'teacher';
    var signup = S.authMode === 'signup' && isTeacher;
    var title = signup ? 'حساب شيخ جديد' : (isTeacher ? 'دخول الشيخ' : 'دخول الطالب');
    var sub = signup
      ? 'أنشئ حسابك عشان تبدأ تضيف طلابك وتتابع الحلقة.'
      : (isTeacher ? 'لوحة متابعة الحلقة وإسناد الواجبات.' : 'شوف واجبك وسجل متابعتك وملاحظات الشيخ.');

    return '' +
      '<div class="auth">' +
        '<div class="auth-brand">' +
          '<div class="brand-mark">' + ICON.book + '</div>' +
          '<h1>حفظ الوحيين</h1>' +
          '<div class="tagline">' + esc(CFG.ACADEMY_NAME) + ' • ' + esc(CFG.HALQA_NAME) + '</div>' +
          '<div class="motto">﴿ خَيْرُكُمْ مَنْ تَعَلَّمَ الْقُرْآنَ وَعَلَّمَهُ ﴾</div>' +
        '</div>' +
        '<div class="auth-card"><div class="card">' +
          '<div class="tabs" role="tablist">' +
            '<button type="button" role="tab" data-act="auth-tab" data-tab="teacher" aria-selected="' + (isTeacher ? 'true' : 'false') + '">' + ICON.teacher + ' دخول الشيخ</button>' +
            '<button type="button" role="tab" data-act="auth-tab" data-tab="student" aria-selected="' + (isTeacher ? 'false' : 'true') + '">' + ICON.student + ' دخول الطالب</button>' +
          '</div>' +
          '<h2>' + title + '</h2>' +
          '<p class="card-sub">' + sub + '</p>' +
          (S.err ? '<div class="alert alert-error" style="margin-bottom:12px">' + esc(S.err) + '</div>' : '') +
          '<form data-form="auth" novalidate>' +
            (signup ? '<div class="field"><label for="f-name">الاسم</label><input class="input" id="f-name" name="full_name" autocomplete="name" placeholder="الشيخ بلال السيد" required></div>' : '') +
            '<div class="field"><label for="f-user">اسم المستخدم</label><input class="input" id="f-user" name="username" dir="ltr" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="ahmed_01" value="' + esc(S.prefillUser || '') + '" required>' +
              '<div class="hint">' + (signup ? 'حروف إنجليزية صغيرة أو أرقام أو _ ، من ٣ لـ ٢٠ حرف.' : 'اللي ادّاه لك الشيخ. ولو لسه بتدخل بالبريد، اكتب البريد زي ما هو.') + '</div></div>' +
            '<div class="field"><label for="f-pass">كلمة المرور</label><input class="input" id="f-pass" name="password" type="password" autocomplete="' + (signup ? 'new-password' : 'current-password') + '" placeholder="••••••" required>' +
              (signup ? '<div class="hint">٦ حروف على الأقل.</div>' : '') + '</div>' +
            (signup ? '<div class="field"><label for="f-tcode">كود الشيخ</label><input class="input" id="f-tcode" name="teacher_code" dir="ltr" autocomplete="off" placeholder="XXXXXXXX" required><div class="hint">الكود بيجي من الشيخ بلال، ٨ حروف وأرقام.</div></div>' : '') +
            (signup ? '<div class="field"><label for="f-phone">رقم الموبايل (اختياري)</label><input class="input" id="f-phone" name="phone" dir="ltr" inputmode="tel" placeholder="01xxxxxxxxx"></div>' : '') +
            '<button class="btn btn-primary btn-block" type="submit"' + (S.busy ? ' disabled' : '') + '>' + (S.busy ? '<span class="spin"></span>' : '') + (signup ? 'إنشاء الحساب' : 'دخول') + '</button>' +
          '</form>' +
          (isTeacher
            ? '<div class="switch-line">' + (signup ? 'عندك حساب؟ ' : 'لسه معندك حساب؟ ') +
              '<button class="link-btn" type="button" data-act="auth-mode" data-mode="' + (signup ? 'signin' : 'signup') + '">' + (signup ? 'تسجيل الدخول' : 'إنشاء حساب') + '</button></div>'
            : '<div class="switch-line small">مش عندك حساب؟ اطلب من الشيخ يعملك واحد باسم مستخدم وكلمة سر.</div>') +
          (DEMO ? '<div class="demo-box">' +
            '<p>وضع التجربة: البيانات على الجهاز نفسه ومش حقيقية. عشان تحولها لبيانات حقيقية املأ config.js.</p>' +
            '<div class="row">' +
              '<button class="btn btn-ghost btn-sm" type="button" data-act="demo-login" data-role="teacher">تجربة كشيخ</button>' +
              '<button class="btn btn-ghost btn-sm" type="button" data-act="demo-login" data-role="student">تجربة كطالب</button>' +
            '</div>' +
          '</div>' : '') +
        '</div></div>' +
        '<div class="auth-foot">وَمَا تَوْفِيقِي إِلَّا بِاللَّهِ</div>' +
      '</div>';
  }

  /* ---------------- اختيار اسم مستخدم (للحسابات القديمة، مرة واحدة) ---------------- */
  function usernameView() {
    return '' +
      '<div class="auth">' +
        '<div class="auth-brand">' +
          '<div class="brand-mark">' + ICON.book + '</div>' +
          '<h1>حفظ الوحيين</h1>' +
          '<div class="tagline">' + esc(CFG.ACADEMY_NAME) + ' • ' + esc(CFG.HALQA_NAME) + '</div>' +
          '<div class="motto">﴿ خَيْرُكُمْ مَنْ تَعَلَّمَ الْقُرْآنَ وَعَلَّمَهُ ﴾</div>' +
        '</div>' +
        '<div class="auth-card"><div class="card">' +
          '<h2>اختار اسم مستخدم</h2>' +
          '<p class="card-sub">من هنا ورايح هتدخل باسم المستخدم ده بدل البريد. مرة واحدة بس، وبياناتك زي ما هي.</p>' +
          (S.err ? '<div class="alert alert-error" style="margin-bottom:12px">' + esc(S.err) + '</div>' : '') +
          '<form data-form="set-username" novalidate>' +
            '<div class="field"><label for="u-user">اسم المستخدم</label>' +
              '<input class="input" id="u-user" name="username" dir="ltr" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="ahmed_01" required>' +
              '<div class="hint">حروف إنجليزية صغيرة أو أرقام أو _ ، من ٣ لـ ٢٠ حرف.</div></div>' +
            '<button class="btn btn-primary btn-block" type="submit">حفظ ومتابعة</button>' +
          '</form>' +
          '<button class="btn btn-ghost btn-block mt" type="button" data-act="logout">خروج</button>' +
        '</div></div>' +
        '<div class="auth-foot">وَمَا تَوْفِيقِي إِلَّا بِاللَّهِ</div>' +
      '</div>';
  }

  /* ---------------- حسابات المتابعة ---------------- */
  function sinceDays(d) {
    var dt = new Date(String(d).slice(0, 10) + 'T00:00:00');
    if (isNaN(dt)) return 9999;
    return Math.floor((Date.now() - dt.getTime()) / 86400000);
  }
  function statsFor(id) {
    var all = S.sessions.filter(function (s) { return s.student_id === id; });
    var present = all.filter(function (s) { return s.attendance === 'present'; }).length;
    var absent = all.filter(function (s) { return s.attendance === 'absent'; }).length;
    var week = all.filter(function (s) { return sinceDays(s.session_date) <= 6; });
    return {
      total: all.length,
      present: present,
      absent: absent,
      week: week.length,
      weekAbsent: week.filter(function (s) { return s.attendance === 'absent'; }).length,
      rate: all.length ? Math.round((present / all.length) * 100) : 0,
      last: all[0] || null
    };
  }
  function teacherStats() {
    var t = { students: S.students.length, weekSessions: 0, weekAbsent: 0, presentToday: 0 };
    S.sessions.forEach(function (s) {
      if (sinceDays(s.session_date) <= 6) {
        t.weekSessions++;
        if (s.attendance === 'absent') t.weekAbsent++;
      }
      if (sinceDays(s.session_date) === 0 && s.attendance === 'present') t.presentToday++;
    });
    return t;
  }

  /* ---------------- لوحة الشيخ ---------------- */
  function studentCard(st) {
    var m = statsFor(st.id);
    var lastAtt = m.last ? attendancePill(m.last.attendance) : '<span class="pill pill-muted">لسه مفيش جلسات</span>';
    return '' +
      '<article class="student-card" data-act="open-student" data-id="' + esc(st.id) + '">' +
        '<div class="head">' +
          '<div class="initial">' + esc(initial(st.full_name)) + '</div>' +
          '<div class="who">' +
            '<div class="name">' + esc(st.full_name) + '</div>' +
            '<div class="meta">' + esc(st.level || 'مبتدئ') + (st.phone ? ' • ' + esc(st.phone) : '') + '</div>' +
          '</div>' +
          lastAtt +
        '</div>' +
        '<div class="chips">' +
          (function () {
            var L = sessionLines(m.last);
            var g = L.filter(function (x) { return x[0] === 'الحفظ الجديد'; })[0];
            var r = L.filter(function (x) { return x[0] === 'المراجعة'; })[0];
            return (g ? '<span class="chip chip-gold">حفظ: ' + esc(g[1]) + '</span>' : '<span class="chip chip-muted">مفيش حفظ مسجل</span>') +
              (r ? '<span class="chip">مراجعة: ' + esc(r[1]) + '</span>' : '');
          })() +
        '</div>' +
        '<div class="bar-line"><span>' + (m.total ? 'حضور ' + m.rate + '٪' : 'مفيش سجل') + '</span><span>' + (m.total ? m.total + ' جلسة' : '') + '</span></div>' +
        '<div class="bar"><i style="width:' + m.rate + '%"></i></div>' +
      '</article>';
  }

  function weeklySummary() {
    var rows = S.students.map(function (st) {
      var m = statsFor(st.id);
      var weekLast = S.sessions.filter(function (s) {
        return s.student_id === st.id && sinceDays(s.session_date) <= 6 && s.attendance === 'present';
      })[0];
      return { st: st, m: m, last: weekLast };
    });
    if (!rows.length) return '';
    return '<div class="card mt">' +
      '<div class="card-title">' + ICON.calendar + ' ملخص الأسبوع</div>' +
      '<div class="card-sub">آخر ٧ أيام: عدد الجلسات والغياب وآخر حفظ لكل طالب.</div>' +
      '<ul class="list-clean list-2">' +
        rows.map(function (r) {
          return '<li>' +
            '<span class="k">' + esc(r.st.full_name) + '</span>' +
            '<span class="v">' +
              (r.m.week ? r.m.week + ' جلسة' : 'بدون جلسات') +
              (r.m.weekAbsent ? ' • ' + r.m.weekAbsent + ' غياب' : '') +
            '</span>' +
          '</li>';
        }).join('') +
      '</ul></div>';
  }

  function suspendedView() {
    return '<div class="auth"><div class="auth-card"><div class="card">' +
      '<h2>الحساب موقوف</h2>' +
      '<p class="card-sub">الحساب ده موقوف دلوقتي. بياناتك وبيانات طلابك محفوظة زي ما هي، وترجع زي ما كانت أول ما الحساب يترجّع.</p>' +
      '<p class="hint">كلّم الشيخ بلال عشان يرجّع الحساب.</p>' +
      '<button class="btn btn-ghost btn-block mt" data-act="logout">خروج</button>' +
    '</div></div></div>';
  }

  function statusPill(on) {
    return '<span style="font-size:12px;padding:2px 9px;border-radius:999px;white-space:nowrap;' +
      (on ? 'background:#e7f5ec;color:#1e7d43' : 'background:#fdecec;color:#b42318') + '">' + (on ? 'شغال' : 'موقوف') + '</span>';
  }

  function teacherRow(t) {
    var on = t.status === 'active';
    return '<div class="card" style="margin:0">' +
      '<div style="display:flex;gap:10px;align-items:center">' +
        '<div class="avatar">' + esc(initial(t.full_name || t.username || '؟')) + '</div>' +
        '<div style="flex:1;min-width:0">' +
          '<div style="font-weight:700">' + esc(t.full_name || '') +
            (t.is_admin ? ' <span style="font-size:11px;padding:1px 7px;border-radius:999px;background:#f3ecd8;color:#7a5c12">مدير</span>' : '') + '</div>' +
          '<div class="hint" dir="ltr" style="text-align:right">' + esc(t.username || '—') + '</div>' +
        '</div>' + statusPill(on) +
      '</div>' +
      '<div class="hint" style="margin-top:8px">' + (t.students || 0) + ' طالب' +
        (t.last_sign_in_at ? ' • آخر دخول: ' + esc(fmtDate(t.last_sign_in_at)) : ' • لسه ما دخلش') + '</div>' +
      (t.is_admin ? '<div class="hint" style="margin-top:8px">ده حسابك انت، ومش بيتغير من هنا.</div>' +
          '<div class="hint" style="margin-top:4px">كلمة السر بتتغير من زرار «تغيير كلمة السر» في الشاشة الرئيسية، والإيقاف مش بينطبق على حسابك.</div>' :
        '<div class="row mt">' +
          '<button class="btn btn-ghost btn-sm" data-act="admin-pass" data-id="' + esc(t.id) + '">' + ICON.key + ' كلمة السر</button>' +
          '<button class="btn ' + (on ? 'btn-ghost' : 'btn-gold') + ' btn-sm" data-act="admin-toggle" data-id="' + esc(t.id) + '" data-active="' + (on ? '1' : '0') + '">' + (on ? 'إيقاف الحساب' : 'تفعيل الحساب') + '</button>' +
        '</div>') +
    '</div>';
  }

  function adminView() {
    var ts = S.teachers || [];
    var active = ts.filter(function (t) { return t.status === 'active'; }).length;
    return '' +
      '<header class="topbar"><div class="topbar-inner">' +
        '<div class="topbar-top">' +
          '<button class="btn btn-ghost btn-sm" data-act="back" title="رجوع">' + ICON.back + '</button>' +
          '<div style="flex:1;min-width:0"><h1>إدارة الشيوخ</h1><div class="sub">إضافة حساب، كلمة سر، إيقاف وتفعيل</div></div>' +
          '<button class="btn btn-ghost btn-sm" data-act="logout" title="خروج">' + ICON.logout + '</button>' +
        '</div>' +
      '</div>' +
      '</header>' +
      '<div class="stats">' +
        '<div class="stat"><div class="k">حسابات الشيوخ</div><div class="v">' + ts.length + '</div></div>' +
        '<div class="stat"><div class="k">شغالة</div><div class="v">' + active + '</div></div>' +
        '<div class="stat"><div class="k">موقوفة</div><div class="v">' + (ts.length - active) + '</div></div>' +
      '</div>' +
      '<div class="card">' +
        '<div class="card-title">' + ICON.plus + ' شيخ جديد</div>' +
        '<div class="card-sub">الحساب بيتعمل على طول، من غير بريد ولا كود.</div>' +
        '<form data-form="admin-create" style="margin-top:10px">' +
          '<div class="field"><label for="t-name">الاسم</label><input class="input" id="t-name" name="full_name" placeholder="الشيخ أحمد محمود" required></div>' +
          '<div class="field"><label for="t-user">اسم المستخدم</label><input class="input" id="t-user" name="username" dir="ltr" autocomplete="off" placeholder="ahmed_01" required>' +
            '<div class="hint">حروف إنجليزية صغيرة أو أرقام أو _ ، من ٣ لـ ٢٠ حرف.</div></div>' +
          '<div class="field"><label for="t-pass">كلمة السر</label><input class="input" id="t-pass" name="password" dir="ltr" autocomplete="new-password" placeholder="٦ حروف على الأقل" required>' +
            '<div class="hint">ادّيها للشيخ بنفسك.</div></div>' +
          '<button class="btn btn-primary btn-block" type="submit">إضافة الشيخ</button>' +
        '</form>' +
      '</div>' +
      '<div class="section-head"><h2>' + ICON.users + ' حسابات الشيوخ</h2><span class="count">' + ts.length + '</span></div>' +
      (ts.length
        ? '<div class="students">' + ts.map(teacherRow).join('') + '</div>'
        : '<div class="card"><div class="empty"><strong>مفيش شيوخ بعد</strong>ابدأ بإضافة أول شيخ من الفورم فوق.</div></div>') +
      '<div class="hint mt">إيقاف الحساب بيقطع دخوله فورًا ويمنعه من قراءة أو كتابة أي بيانات. طلابه وجلساتهم وواجباتهم بتفضل زي ما هي، وترجع زي ما كانت أول ما ترجّعه.</div>';
  }

  function changePassModal() {
    return modalHead('تغيير كلمة السر') +
      '<div class="hint" style="margin-bottom:10px">لحسابك انت: <b dir="ltr">' + esc(S.me.username || '') + '</b></div>' +
      '<form data-form="change-pass">' +
        '<div class="field"><label for="cp-cur">كلمة السر الحالية</label><input class="input" id="cp-cur" name="current" type="password" dir="ltr" autocomplete="current-password" required></div>' +
        '<div class="field"><label for="cp-new">كلمة السر الجديدة</label><input class="input" id="cp-new" name="password" type="password" dir="ltr" autocomplete="new-password" placeholder="٦ حروف على الأقل" required></div>' +
        '<div class="field"><label for="cp-new2">كلمة السر الجديدة تاني</label><input class="input" id="cp-new2" name="password2" type="password" dir="ltr" autocomplete="new-password" required></div>' +
        '<div class="hint">بعد الحفظ هتخرج من الحساب وتدخل بالكلمة الجديدة.</div>' +
        '<div class="modal-actions"><button class="btn btn-primary" type="submit">حفظ</button>' +
        '<button class="btn btn-ghost" type="button" data-act="close-modal">إلغاء</button></div>' +
      '</form>';
  }

  function adminPassModal(t) {
    return modalHead('كلمة سر جديدة') +
      '<div class="hint" style="margin-bottom:10px">الشيخ: ' + esc(t.full_name || '') + ' • <b dir="ltr">' + esc(t.username || '') + '</b></div>' +
      '<form data-form="admin-pass" data-id="' + esc(t.id) + '">' +
        '<div class="field"><label for="ap-pass">كلمة السر الجديدة</label><input class="input" id="ap-pass" name="password" dir="ltr" autocomplete="new-password" placeholder="٦ حروف على الأقل" required>' +
        '<div class="hint">ادّيها للشيخ. أي جلسة مفتوحة له بتتقفل.</div></div>' +
        '<div class="modal-actions"><button class="btn btn-primary" type="submit">حفظ</button>' +
        '<button class="btn btn-ghost" type="button" data-act="close-modal">إلغاء</button></div>' +
      '</form>';
  }

  function teacherView() {
    var t = teacherStats();
    var q = (S.q || '').trim();
    var list = S.students.filter(function (st) {
      return !q || st.full_name.indexOf(q) > -1 || (st.phone || '').indexOf(q) > -1;
    });

    return '' +
      '<header class="topbar"><div class="topbar-inner">' +
        '<div class="topbar-top">' +
          '<div class="avatar">' + esc(initial(S.me.full_name)) + '</div>' +
          '<div style="flex:1;min-width:0">' +
            '<h1>' + esc(S.me.full_name || CFG.SHEIKH_NAME) + '</h1>' +
            '<div class="sub">' + esc(CFG.ACADEMY_NAME) + ' • ' + esc(CFG.HALQA_NAME) + '</div>' +
          '</div>' +
          '<button class="btn btn-ghost btn-sm" data-act="logout" title="خروج">' + ICON.logout + '</button>' +
        '</div>' +
        '<div class="topbar-actions">' +
          '<button class="btn btn-gold" data-act="new-student">' + ICON.plus + ' إضافة طالب</button>' +
          '<button class="btn btn-ghost" data-act="new-session">' + ICON.calendar + ' تسجيل جلسة</button>' +
          (S.me.is_admin ? '<button class="btn btn-ghost" data-act="admin">' + ICON.users + ' إدارة الشيوخ</button>' : '') +
          '<button class="btn btn-ghost" data-act="my-pass">' + ICON.key + ' تغيير كلمة السر</button>' +
        '</div>' +
      '</div></header>' +

      (DEMO ? '<div class="alert mt" style="margin-top:12px">وضع التجربة — البيانات دي وهمية ومحفوظة على المتصفح ده بس.</div>' : '') +

      '<div class="stats">' +
        '<div class="stat"><div class="k">عدد الطلاب</div><div class="v">' + t.students + '</div></div>' +
        '<div class="stat"><div class="k">جلسات هذا الأسبوع</div><div class="v">' + t.weekSessions + '</div></div>' +
        '<div class="stat"><div class="k">غياب هذا الأسبوع</div><div class="v">' + t.weekAbsent + '</div></div>' +
        '<div class="stat"><div class="k">حضروا اليوم</div><div class="v">' + t.presentToday + ' <small>/ ' + t.students + '</small></div></div>' +
      '</div>' +

      '<div class="section-head"><h2>' + ICON.users + ' طلاب الحلقة</h2><span class="count">' + S.students.length + ' طالب</span></div>' +
      '<div class="search-wrap">' + ICON.search + '<input class="input" id="search" data-act="search" placeholder="ابحث بالاسم أو رقم الموبايل" value="' + esc(q) + '"></div>' +
      (list.length
        ? '<div class="students">' + list.map(studentCard).join('') + '</div>'
        : '<div class="card"><div class="empty"><strong>' + (S.students.length ? 'مفيش نتائج للبحث' : 'لسه مفيش طلاب') + '</strong>' + (S.students.length ? 'جرّب اسم تاني.' : 'ابدأ بإضافة أول طالب في الحلقة.') + '</div></div>') +

      weeklySummary() +
      (DEMO ? '<div class="center small muted mt">وضع التجربة • <button class="link-btn" data-act="reset-demo">إعادة تعيين البيانات التجريبية</button></div>' : '');
  }

  /* ---------------- ملف الطالب (عند الشيخ) ---------------- */
  function detailView(id) {
    var st = S.students.filter(function (s) { return s.id === id; })[0];
    if (!st) {
      return '<div class="card"><div class="empty"><strong>الطالب مش موجود</strong>يمكن يكون اتحذف. ارجع لقائمة الطلاب.</div>' +
        '<button class="btn btn-ghost btn-block" data-act="back">رجوع</button></div>';
    }
    var m = statsFor(id);
    var sessions = S.sessions.filter(function (s) { return s.student_id === id; });
    var assigns = S.assignments.filter(function (a) { return a.student_id === id; });
    var openAssigns = assigns.filter(function (a) { return a.status !== 'done'; });
    var acct = (S.accounts || {})[id] || null;

    return '' +
      '<button class="btn btn-ghost btn-sm" data-act="back" style="margin-bottom:12px">' + ICON.back + ' رجوع للطلاب</button>' +

      '<div class="detail-head">' +
        '<div class="avatar">' + esc(initial(st.full_name)) + '</div>' +
        '<div class="who">' +
          '<div class="name">' + esc(st.full_name) + '</div>' +
          '<div class="meta">' + esc(st.level || 'مبتدئ') + (st.phone ? ' • ' + esc(st.phone) : '') + (st.email ? ' • ' + esc(st.email) : '') + '</div>' +
        '</div>' +
        '<div class="actions">' +
          '<button class="btn btn-primary btn-sm" data-act="new-session" data-id="' + esc(id) + '">' + ICON.calendar + ' تسجيل جلسة</button>' +
          (st.user_id ? '<button class="btn btn-gold btn-sm" data-act="reset-pass" data-id="' + esc(id) + '">' + ICON.key + ' كلمة السر</button>' : '') +
          '<button class="btn btn-ghost btn-sm" data-act="edit-student" data-id="' + esc(id) + '">' + ICON.edit + ' تعديل</button>' +
        '</div>' +
      '</div>' +

      '<div class="stats">' +
        '<div class="stat"><div class="k">عدد الجلسات</div><div class="v">' + m.total + '</div></div>' +
        '<div class="stat"><div class="k">نسبة الحضور</div><div class="v">' + (m.total ? m.rate + '٪' : '—') + '</div></div>' +
        '<div class="stat"><div class="k">غياب</div><div class="v">' + m.absent + '</div></div>' +
        '<div class="stat"><div class="k">واجبات مفتوحة</div><div class="v">' + openAssigns.length + '</div></div>' +
      '</div>' +

      '<div class="detail-grid">' +
        '<div class="card">' +
          '<div class="card-title">' + ICON.calendar + ' سجل الجلسات</div>' +
          '<div class="card-sub">الحفظ الجديد والمراجعة والغياب، الأحدث الأول.</div>' +
          (sessions.length ? '<div class="timeline">' + sessions.map(function (s) {
            return '<div class="tl-item">' +
              '<div class="tl-top"><span class="tl-date">' + fmtDate(s.session_date) + '</span>' + attendancePill(s.attendance) + '</div>' +
              tlRows(s) +
              (s.notes ? '<div class="tl-note">' + esc(s.notes) + '</div>' : '') +
            '</div>';
          }).join('') + '</div>' : '<div class="empty"><strong>لسه مفيش جلسات</strong>سجّل أول جلسة للطالب.</div>') +
        '</div>' +

        '<div class="stack">' +
          '<div class="card">' +
            '<div class="card-title">حساب الطالب</div>' +
            (st.user_id
              ? (acct
                  ? '<div class="card-sub">الطالب بيدخل باسم المستخدم ده.</div>' +
                    '<div class="code-box"><span>' + esc(acct) + '</span>' +
                      '<button type="button" data-act="copy-code" data-code="' + esc(acct) + '">نسخ</button></div>'
                  : '<div class="card-sub">الطالب لسه بيدخل بالبريد القديم. أول ما يدخل هيتطلب منه يختار اسم مستخدم.</div>') +
                '<div class="pill pill-ok" style="margin-top:10px">الحساب متفعّل</div>' +
                '<button class="btn btn-gold btn-block mt" type="button" data-act="reset-pass" data-id="' + esc(id) + '">' + ICON.key + ' تعيين / تغيير كلمة السر</button>' +
                '<div class="hint" style="margin-top:8px">شغالة حتى لو الطالب لسه مختارش اسم مستخدم. مفيش استعادة بالبريد، فلو نسيها غيّرها له من هنا.</div>'
              : '<div class="card-sub">اعمل للطالب حساب باسم مستخدم وكلمة سر وادّيهم له. مفيش بريد ولا تفعيل.</div>' +
                  '<form data-form="new-account" data-id="' + esc(id) + '">' +
                    '<div class="field"><label for="ac-user">اسم المستخدم</label><input class="input" id="ac-user" name="username" dir="ltr" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="ahmed_01" required><div class="hint">حروف إنجليزية صغيرة أو أرقام أو _ ، من ٣ لـ ٢٠ حرف.</div></div>' +
                    '<div class="field"><label for="ac-pass">كلمة السر</label><input class="input" id="ac-pass" name="password" dir="ltr" autocomplete="new-password" placeholder="٦ حروف على الأقل" required></div>' +
                    '<button class="btn btn-primary btn-block" type="submit">إنشاء الحساب</button>' +
                  '</form>' +
                  '<div class="hint" style="margin-top:10px">أو ابعته كود الدخول <b dir="ltr">' + esc(st.join_code || '—') + '</b> وهو يعمل حسابه بنفسه.</div>') +
          '</div>' +

          '<div class="card">' +
            '<div class="card-title">الواجبات</div>' +
            '<div class="card-sub">اللي الطالب شايفه في حسابه.</div>' +
            (assigns.length ? '<div class="stack" style="gap:8px;margin-top:0">' + assigns.map(function (a) {
              return '<div class="assign' + (a.status === 'done' ? ' done' : '') + '">' +
                '<div class="txt">' + asgHtml(a) + '</div>' +
                '<div class="asg-btns"><button class="btn btn-ghost btn-sm" data-act="toggle-assign" data-id="' + esc(a.id) + '" data-status="' + (a.status === 'done' ? 'open' : 'done') + '">' +
                  (a.status === 'done' ? 'إرجاع' : ICON.check + ' تم') + '</button>' +
                '<button class="btn btn-gold btn-sm" data-act="eval-assign" data-id="' + esc(a.id) + '">' + (a.eval_grade || a.eval_note ? 'تعديل التقييم' : 'تقييم') + '</button></div>' +
              '</div>';
            }).join('') + '</div>' : '<div class="empty" style="padding:12px">مفيش واجبات.</div>') +
            '<div class="hint mt">الواجب بيتضاف من «تسجيل جلسة».</div>' +
          '</div>' +

          '<div class="card">' +
            '<div class="card-title">ملاحظات عامة</div>' +
            '<form data-form="notes" data-id="' + esc(id) + '">' +
              '<textarea class="textarea" name="notes" placeholder="ملاحظات عن مستوى الطالب...">' + esc(st.notes || '') + '</textarea>' +
              '<button class="btn btn-ghost btn-block mt" type="submit">حفظ الملاحظات</button>' +
            '</form>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  /* ---------------- شاشة الطالب ---------------- */
  function studentView() {
    var st = S.students.filter(function (s) { return s.id === S.me.student_id; })[0] || null;
    if (!st) {
      return '<div class="card"><div class="empty"><strong>حسابك لسه مش مربوط بحلقة</strong>' +
        'ادخل كود الحلقة اللي ادّاه لك الشيخ عشان تشوف واجباتك وسجلك.</div>' +
        '<form data-form="join"><div class="field"><label for="j-code">كود الحلقة</label>' +
        '<input class="input" id="j-code" name="join_code" dir="ltr" placeholder="ABC123" required></div>' +
        '<button class="btn btn-primary btn-block" type="submit">ربط الحساب</button></form>' +
        (S.err ? '<div class="alert alert-error" style="margin-top:12px">' + esc(S.err) + '</div>' : '') +
        '<button class="btn btn-ghost btn-block mt" data-act="logout">خروج</button></div>';
    }
    var m = statsFor(st.id);
    var sessions = S.sessions.filter(function (s) { return s.student_id === st.id; });
    var assigns = S.assignments.filter(function (a) { return a.student_id === st.id; });
    var open = assigns.filter(function (a) { return a.status !== 'done'; });
    var lastNote = sessions.filter(function (s) { return s.notes; })[0];

    return '' +
      '<div class="student-wrap"><header class="hero-mini">' +
        '<div class="topbar-top">' +
          '<div class="avatar">' + esc(initial(st.full_name)) + '</div>' +
          '<div style="flex:1;min-width:0">' +
            '<h1>' + esc(st.full_name) + '</h1>' +
            '<div class="sub">' + esc(CFG.HALQA_NAME) + ' • ' + esc(st.level || 'مبتدئ') + '</div>' +
          '</div>' +
          '<button class="btn btn-ghost btn-sm" data-act="logout">' + ICON.logout + '</button>' +
        '</div>' +
        '<div class="motto">﴿ خَيْرُكُمْ مَنْ تَعَلَّمَ الْقُرْآنَ وَعَلَّمَهُ ﴾</div>' +
      '</header>' +

      (DEMO ? '<div class="alert mt" style="margin-top:12px">وضع التجربة — البيانات دي وهمية.</div>' : '') +

      '<div class="stats">' +
        '<div class="stat"><div class="k">الجلسات</div><div class="v">' + m.total + '</div></div>' +
        '<div class="stat"><div class="k">نسبة الحضور</div><div class="v">' + (m.total ? m.rate + '٪' : '—') + '</div></div>' +
        '<div class="stat"><div class="k">واجبات مفتوحة</div><div class="v">' + open.length + '</div></div>' +
        '<div class="stat"><div class="k">آخر جلسة</div><div class="v" style="font-size:1rem">' + (m.last ? fmtDate(m.last.session_date) : '—') + '</div></div>' +
      '</div>' +

      '<div class="detail-grid">' +
        '<div class="card">' +
          '<div class="card-title">واجبي</div>' +
          '<div class="card-sub">اللي الشيخ طلبه منك.</div>' +
          (assigns.length ? '<div class="stack" style="gap:8px;margin-top:0">' + assigns.map(function (a) {
            return '<div class="assign' + (a.status === 'done' ? ' done' : '') + '">' +
              '<div class="txt">' + asgHtml(a) + '</div>' +
              (a.status === 'done' ? '<span class="pill pill-ok">تم</span>' : '<span class="pill pill-gold">مطلوب</span>') +
            '</div>';
          }).join('') + '</div>' : '<div class="empty"><strong>مفيش واجب حاليًا</strong>الشيخ هيسند لك واجب بعد الجلسة القادمة إن شاء الله.</div>') +
        '</div>' +

        '<div class="stack">' +
          (lastNote ? '<div class="card"><div class="card-title">ملاحظات الشيخ</div>' +
            '<div class="tl-note">' + esc(lastNote.notes) + '</div>' +
            '<div class="small muted mt">جلسة ' + fmtDate(lastNote.session_date) + '</div></div>' : '') +
          '<div class="card">' +
            '<div class="card-title">سجل المتابعة</div>' +
            '<div class="card-sub">آخر الجلسات.</div>' +
            (sessions.length ? '<div class="timeline">' + sessions.slice(0, 8).map(function (s) {
              return '<div class="tl-item">' +
                '<div class="tl-top"><span class="tl-date">' + fmtDate(s.session_date) + '</span>' + attendancePill(s.attendance) + '</div>' +
                tlRows(s) +
                (s.notes ? '<div class="tl-note">' + esc(s.notes) + '</div>' : '') +
              '</div>';
            }).join('') + '</div>' : '<div class="empty"><strong>لسه مفيش جلسات</strong>أول ما تحضر هتلاقي سجلك هنا.</div>') +
          '</div>' +
        '</div>' +
      '</div></div>';
  }

  /* ---------------- النوافذ ---------------- */
  function modalHead(title) {
    return '<div class="modal-head"><h3>' + title + '</h3>' +
      '<button class="icon-btn" type="button" data-act="close-modal" aria-label="إغلاق">' + ICON.close + '</button></div>';
  }
  function studentFields(st) {
    st = st || {};
    var levels = ['مبتدئ', 'متوسط', 'متقدم'];
    return '' +
      '<div class="field"><label for="s-name">اسم الطالب</label><input class="input" id="s-name" name="full_name" value="' + esc(st.full_name || '') + '" required placeholder="الاسم الكامل"></div>' +
      '<div class="row">' +
        '<div class="field"><label for="s-phone">رقم الموبايل</label><input class="input" id="s-phone" name="phone" dir="ltr" inputmode="tel" value="' + esc(st.phone || '') + '" placeholder="01xxxxxxxxx"></div>' +
        '<div class="field"><label for="s-level">المستوى</label><select class="select" id="s-level" name="level">' +
          levels.map(function (l) { return '<option value="' + l + '"' + ((st.level || 'مبتدئ') === l ? ' selected' : '') + '>' + l + '</option>'; }).join('') +
        '</select></div>' +
      '</div>' +
      '<div class="field"><label for="s-notes">ملاحظات</label><textarea class="textarea" id="s-notes" name="notes" placeholder="اختياري">' + esc(st.notes || '') + '</textarea></div>';
  }
  function newStudentModal() {
    return modalHead('إضافة طالب') +
      '<form data-form="student">' + studentFields() +
      '<div class="modal-actions"><button class="btn btn-primary" type="submit">إضافة الطالب</button>' +
      '<button class="btn btn-ghost" type="button" data-act="close-modal">إلغاء</button></div></form>' +
      '<p class="hint" style="margin-top:10px">بعد الإضافة هيظهر كود دخول للطالب، ابعته له عشان ينشئ حسابه.</p>';
  }
  function editStudentModal(id) {
    var st = S.students.filter(function (s) { return s.id === id; })[0];
    if (!st) return '';
    return modalHead('تعديل بيانات الطالب') +
      '<form data-form="student-edit" data-id="' + esc(id) + '">' + studentFields(st) +
      '<div class="modal-actions"><button class="btn btn-primary" type="submit">حفظ</button>' +
      '<button class="btn btn-ghost" type="button" data-act="close-modal">إلغاء</button></div></form>' +
      '<button class="btn btn-danger btn-block mt" type="button" data-act="delete-student" data-id="' + esc(id) + '">حذف الطالب</button>';
  }
  function forgotModal() {
    return modalHead('استعادة كلمة سر الشيخ') +
      '<div class="hint" style="margin-bottom:10px">اكتب اسم المستخدم وكود الشيخ اللي معاك، واختار كلمة سر جديدة.</div>' +
      '<form data-form="forgot">' +
        '<div class="field"><label for="fp-user">اسم المستخدم</label><input class="input" id="fp-user" name="username" dir="ltr" autocomplete="username" autocapitalize="none" spellcheck="false" value="' + esc(S.prefillUser || '') + '" required></div>' +
        '<div class="field"><label for="fp-code">كود الشيخ</label><input class="input" id="fp-code" name="code" dir="ltr" autocomplete="off" placeholder="XXXXXXXX" required></div>' +
        '<div class="field"><label for="fp-pass">كلمة السر الجديدة</label><input class="input" id="fp-pass" name="password" dir="ltr" autocomplete="new-password" placeholder="٦ حروف على الأقل" required></div>' +
        '<div class="field"><label for="fp-pass2">تأكيد كلمة السر</label><input class="input" id="fp-pass2" name="password2" dir="ltr" autocomplete="new-password" placeholder="٦ حروف على الأقل" required></div>' +
        '<div class="modal-actions"><button class="btn btn-primary" type="submit">تعيين كلمة السر</button>' +
        '<button class="btn btn-ghost" type="button" data-act="close-modal">إلغاء</button></div>' +
      '</form>' +
      '<p class="hint" style="margin-top:10px">شغالة لحسابات الشيخ بس. كلمة سر الطالب بتتغير من الشيخ اللي مسؤول عنه.</p>';
  }
  function resetPassModal(id) {
    var st = S.students.filter(function (s) { return s.id === id; })[0] || {};
    var acct = (S.accounts || {})[id];
    return modalHead('تغيير كلمة السر') +
      '<div class="hint" style="margin-bottom:10px">الطالب: ' + esc(st.full_name || '') + (acct ? ' • <b dir="ltr">' + esc(acct) + '</b>' : '') + '</div>' +
      '<form data-form="reset-pass" data-id="' + esc(id) + '">' +
        '<div class="field"><label for="rp-pass">كلمة السر الجديدة</label><input class="input" id="rp-pass" name="password" dir="ltr" autocomplete="new-password" placeholder="٦ حروف على الأقل" required>' +
        '<div class="hint">ادّيها للطالب بعد كده. ' + (acct ? 'يدخل بيها مع اسم المستخدم <b dir="ltr">' + esc(acct) + '</b>.' : 'لسه بيدخل بالبريد القديم، فالكلمة الجديدة تمشي مع البريد لحد ما يختار اسم مستخدم.') + '</div></div>' +
        '<div class="modal-actions"><button class="btn btn-primary" type="submit">حفظ</button>' +
        '<button class="btn btn-ghost" type="button" data-act="close-modal">إلغاء</button></div>' +
      '</form>';
  }
  function buildSessionAssignment(fd) {
    var num = function (k) { var v = parseInt(String(fd.get(k) || ''), 10); return isNaN(v) ? null : v; };
    var A = { student_id: String(fd.get('student_id') || ''), kind: 'mixed', due_date: String(fd.get('sa_due_date') || ''), title: '' };
    var parts = [];
    var surah = num('sa_surah'), af = num('sa_ayah_from'), at = num('sa_ayah_to');
    if (surah || af || at) {
      if (!surah || !af || !at) throw new Error('الجديد: اختر السورة واكتب من آية وإلى آية.');
      if (at < af) throw new Error('الجديد: رقم آية النهاية لازم يكون أكبر من أو يساوي البداية.');
      if (at > DATA.surahs[surah - 1].ayat) throw new Error('سورة ' + surahName(surah) + ' عدد آياتها ' + DATA.surahs[surah - 1].ayat + ' بس.');
      A.surah = surah; A.ayah_from = af; A.ayah_to = at;
      parts.push(['الحفظ الجديد', 'سورة ' + surahName(surah) + ': ' + rangeText(af, at)]);
    }
    var rs = num('sa_rev_surah'), rf = num('sa_rev_from'), rt = num('sa_rev_to');
    if (rs || rf || rt) {
      if (!rs || !rf || !rt) throw new Error('المراجعة: اختر السورة واكتب من آية وإلى آية.');
      if (rt < rf) throw new Error('المراجعة: آية النهاية لازم تكون بعد البداية.');
      if (rt > DATA.surahs[rs - 1].ayat) throw new Error('المراجعة: سورة ' + surahName(rs) + ' عدد آياتها ' + DATA.surahs[rs - 1].ayat + ' بس.');
      A.rev_surah = rs; A.rev_from = rf; A.rev_to = rt;
      parts.push(['المراجعة', 'سورة ' + surahName(rs) + ': ' + rangeText(rf, rt)]);
    }
    var mn = String(fd.get('sa_matn_name') || '').trim();
    var mf = String(fd.get('sa_matn_from') || '').trim();
    var mt = String(fd.get('sa_matn_to') || '').trim();
    if (mn || mf || mt) {
      if (!mn || !mf || !mt) throw new Error('المتن: اكتب الاسم ومن وإلى.');
      A.matn_name = mn; A.matn_from = mf; A.matn_to = mt;
      parts.push(['متن', mn + ': من ' + mf + ' إلى ' + mt]);
    }
    var h = num('sa_hadith_no');
    if (h) { A.hadith_no = h; parts.push(['حديث', 'رقم ' + h + ': ' + hadithTitle(h)]); }
    if (!parts.length) return null;
    A.title = parts.map(function (p) { return p[0] + ': ' + p[1]; }).join(' • ');
    A.details = String(fd.get('sa_details') || '').trim();
    return A;
  }

  function buildAssignment(fd, p) {
    p = p || '';
    var kind = String(fd.get(p + 'kind') || 'free');
    var num = function (k) { var v = parseInt(String(fd.get(p + k) || ''), 10); return isNaN(v) ? null : v; };
    var A = { student_id: String(fd.get('student_id') || ''), kind: kind, due_date: String(fd.get(p + 'due_date') || ''), title: '' };
    var extra = String(fd.get(p + 'details') || '').trim();
    var lines = [];
    if (kind === 'quran') {
      A.surah = num('surah'); A.ayah_from = num('ayah_from'); A.ayah_to = num('ayah_to');
      if (!A.surah || !A.ayah_from || !A.ayah_to) throw new Error('اختر السورة واكتب من آية وإلى آية.');
      if (A.ayah_to < A.ayah_from) throw new Error('رقم آية النهاية لازم يكون أكبر من أو يساوي البداية.');
      if (A.ayah_to > DATA.surahs[A.surah - 1].ayat) throw new Error('سورة ' + surahName(A.surah) + ' عدد آياتها ' + DATA.surahs[A.surah - 1].ayat + ' بس.');
      A.title = 'سورة ' + surahName(A.surah) + ': ' + rangeText(A.ayah_from, A.ayah_to);
      A.rev_surah = num('rev_surah'); A.rev_from = num('rev_from'); A.rev_to = num('rev_to');
      if (A.rev_surah || A.rev_from || A.rev_to) {
        if (!A.rev_surah || !A.rev_from || !A.rev_to) throw new Error('المراجعة: اختر السورة واكتب من آية وإلى آية.');
        if (A.rev_to < A.rev_from) throw new Error('المراجعة: آية النهاية لازم تكون بعد البداية.');
        if (A.rev_to > DATA.surahs[A.rev_surah - 1].ayat) throw new Error('المراجعة: سورة ' + surahName(A.rev_surah) + ' عدد آياتها ' + DATA.surahs[A.rev_surah - 1].ayat + ' بس.');
        lines.push('المراجعة: سورة ' + surahName(A.rev_surah) + ': ' + rangeText(A.rev_from, A.rev_to));
      } else { A.rev_surah = A.rev_from = A.rev_to = null; }
    } else if (kind === 'hadith') {
      A.hadith_no = num('hadith_no');
      if (!A.hadith_no) throw new Error('اختر رقم الحديث.');
      A.title = 'الحديث رقم ' + A.hadith_no + ': ' + hadithTitle(A.hadith_no);
    } else if (kind === 'matn') {
      A.matn_name = String(fd.get(p + 'matn_name') || '').trim();
      A.matn_from = String(fd.get(p + 'matn_from') || '').trim(); A.matn_to = String(fd.get(p + 'matn_to') || '').trim();
      if (!A.matn_name || !A.matn_from || !A.matn_to) throw new Error('اكتب اسم المتن ومن وإلى.');
      A.title = 'متن ' + A.matn_name + ': من ' + A.matn_from + ' إلى ' + A.matn_to;
    } else {
      A.title = String(fd.get(p + 'title') || '').trim();
      if (!A.title) throw new Error('اكتب الواجب.');
    }
    if (extra) lines.push(extra);
    A.details = lines.join('\n');
    return A;
  }

  function sessionModal(studentId) {
    var opts = S.students.map(function (s) {
      return '<option value="' + esc(s.id) + '"' + (s.id === studentId ? ' selected' : '') + '>' + esc(s.full_name) + '</option>';
    }).join('');
    return modalHead('تسجيل جلسة') +
      '<form data-form="session">' +
        '<div class="field"><label for="x-student">الطالب</label><select class="select" id="x-student" name="student_id" required>' + opts + '</select></div>' +
        '<div class="row">' +
          '<div class="field"><label for="x-date">التاريخ</label><input class="input" id="x-date" name="session_date" type="date" value="' + todayISO() + '" required></div>' +
          '<div class="field"><label for="x-att">الحضور</label><select class="select" id="x-att" name="attendance">' +
            '<option value="present">حاضر</option><option value="absent">غائب</option><option value="excused">بعذر</option>' +
          '</select></div>' +
        '</div>' +
        '<div class="field"><label for="x-notes">ملاحظات</label><textarea class="textarea" id="x-notes" name="notes" placeholder="اختياري"></textarea></div>' +
        '<div class="card-title" style="margin:16px 0 4px">واجب الجلسة</div>' +
        '<div class="hint" style="margin-bottom:10px">اختياري: املا اللي تحبه، وينفع أكتر من واحد مع بعض.</div>' +
        '<div class="field"><label for="s-a-surah">جديد — السورة</label><select class="select" id="s-a-surah" name="sa_surah">' + surahOptions() + '</select></div>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><div class="field"><label for="s-a-af">من آية</label><input class="input" id="s-a-af" name="sa_ayah_from" type="number" min="1" inputmode="numeric"></div>' +
        '<div class="field"><label for="s-a-at">إلى آية</label><input class="input" id="s-a-at" name="sa_ayah_to" type="number" min="1" inputmode="numeric"></div></div>' +
        '<div class="field" style="margin-top:12px"><label for="s-a-rsurah">مراجعة — السورة</label><select class="select" id="s-a-rsurah" name="sa_rev_surah">' + surahOptions() + '</select></div>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><div class="field"><label for="s-a-rf">من آية</label><input class="input" id="s-a-rf" name="sa_rev_from" type="number" min="1" inputmode="numeric"></div>' +
        '<div class="field"><label for="s-a-rt">إلى آية</label><input class="input" id="s-a-rt" name="sa_rev_to" type="number" min="1" inputmode="numeric"></div></div>' +
        '<div class="field" style="margin-top:12px"><label for="s-a-matn">متن — الاسم</label><input class="input" id="s-a-matn" name="sa_matn_name" list="matn-dl-s" placeholder="اكتب الاسم أو اختر من قائمتك" autocomplete="off">' +
          '<datalist id="matn-dl-s">' + (S.matns || []).map(function (m) { return '<option value="' + esc(m.name) + '"></option>'; }).join('') + '</datalist></div>' +
        '<label class="hint" style="display:flex;gap:8px;align-items:center;margin:0 0 8px"><input type="checkbox" name="sa_save_matn" checked> احفظ الاسم في قائمتي</label>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><div class="field"><label for="s-a-mf">من</label><input class="input" id="s-a-mf" name="sa_matn_from" placeholder="مثال: ١"></div>' +
        '<div class="field"><label for="s-a-mt">إلى</label><input class="input" id="s-a-mt" name="sa_matn_to" placeholder="مثال: ١٠"></div></div>' +
        '<div class="field" style="margin-top:12px"><label for="s-a-hadith">حديث — الرقم (الأربعين النووية)</label><select class="select" id="s-a-hadith" name="sa_hadith_no"><option value="">بدون</option>' +
          DATA.hadiths.map(function (h) { return '<option value="' + h.n + '">' + h.n + '. ' + esc(h.title) + '</option>'; }).join('') + '</select></div>' +
        '<div class="field"><label for="s-a-details">تفاصيل</label><textarea class="textarea" id="s-a-details" name="sa_details" placeholder="اختياري"></textarea></div>' +
        '<div class="field"><label for="s-a-due">تاريخ التسليم</label><input class="input" id="s-a-due" name="sa_due_date" type="date"></div>' +
        '<div class="modal-actions"><button class="btn btn-primary" type="submit">حفظ الجلسة</button>' +
        '<button class="btn btn-ghost" type="button" data-act="close-modal">إلغاء</button></div>' +
      '</form>';
  }
  var DATA = null;
  function ensureData() {
    if (window.HALQAH_DATA) { DATA = window.HALQAH_DATA; return Promise.resolve(DATA); }
    return new Promise(function (resolve, reject) {
      var sc = document.createElement('script');
      sc.src = 'assets/data.js';
      sc.onload = function () { DATA = window.HALQAH_DATA; resolve(DATA); };
      sc.onerror = function () { reject(new Error('تعذر تحميل قائمة السور والأحاديث.')); };
      document.head.appendChild(sc);
    });
  }
  function surahOptions(selId) {
    return '<option value="">اختر السورة</option>' + DATA.surahs.map(function (x) {
      return '<option value="' + x.n + '">' + x.n + '. ' + esc(x.name) + '</option>';
    }).join('');
  }
  function surahName(n) {
    var x = DATA && DATA.surahs[Number(n) - 1];
    return x ? x.name : '';
  }
  function hadithTitle(n) {
    var x = DATA && DATA.hadiths[Number(n) - 1];
    return x ? x.title : '';
  }
  function rangeText(from, to) {
    if (from && to && String(from) !== String(to)) return 'من آية ' + from + ' إلى ' + to;
    if (from) return 'آية ' + from;
    return '';
  }
  var GRADES = ['ممتاز', 'جيد جدًا', 'جيد', 'مقبول', 'يحتاج إلى إعادة'];
  function asgParts(a) {
    var out = [];
    if (a.surah && a.ayah_from && a.ayah_to) out.push(['الحفظ الجديد', 'سورة ' + (surahName(a.surah) || ('رقم ' + a.surah)) + ': ' + rangeText(a.ayah_from, a.ayah_to)]);
    if (a.rev_surah && a.rev_from && a.rev_to) out.push(['المراجعة', 'سورة ' + (surahName(a.rev_surah) || ('رقم ' + a.rev_surah)) + ': ' + rangeText(a.rev_from, a.rev_to)]);
    if (a.matn_name) out.push(['متن', a.matn_name + (a.matn_from && a.matn_to ? ': من ' + a.matn_from + ' إلى ' + a.matn_to : '')]);
    if (a.hadith_no) out.push(['حديث', 'رقم ' + a.hadith_no + ': ' + hadithTitle(a.hadith_no)]);
    return out;
  }

  function sessionLines(s) {
    var out = [];
    if (!s) return out;
    (S.assignments || []).forEach(function (a) {
      if (a.session_id && s.id && a.session_id === s.id) out = out.concat(asgParts(a));
    });
    if (s.new_memorization) out.push(['الحفظ الجديد', s.new_memorization]);
    if (s.revision) out.push(['المراجعة', s.revision]);
    return out;
  }

  function tlRows(s) {
    return sessionLines(s).map(function (p) {
      return '<div class="tl-row"><b>' + p[0] + ':</b><span>' + esc(p[1]) + '</span></div>';
    }).join('');
  }

  function asgHtml(a) {
    if (a.kind === 'mixed') {
      var parts = asgParts(a);
      var plines = String(a.details || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
      var ph = '<div class="asg-new">' +
        (parts.length
          ? '<span class="asg-lbl">' + esc(parts[0][0]) + '</span><div class="asg-t">' + esc(parts[0][1]) + '</div>'
          : '<div class="asg-t">' + esc(a.title) + '</div>') + '</div>';
      parts.slice(1).forEach(function (p) {
        ph += '<div class="asg-rev"><span class="asg-lbl asg-lbl-rev">' + esc(p[0]) + '</span><div class="asg-rt">' + esc(p[1]) + '</div></div>';
      });
      if (plines.length) ph += '<div class="d" style="white-space:pre-line">' + esc(plines.join('\n')) + '</div>';
      if (a.due_date) ph += '<div class="d">التسليم: ' + fmtDate(a.due_date) + '</div>';
      if (a.eval_grade || a.eval_note) {
        ph += '<div class="asg-eval"><div class="asg-eh">تقييم الشيخ' + (a.eval_grade ? ': <b>' + esc(a.eval_grade) + '</b>' : '') + '</div>' +
          (a.eval_note ? '<div class="asg-en">' + esc(a.eval_note) + '</div>' : '') + '</div>';
      }
      return ph;
    }
    var lines = String(a.details || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    var rev = '';
    if (a.kind === 'quran' && a.rev_surah && a.rev_from && a.rev_to) {
      rev = 'سورة ' + (surahName(a.rev_surah) || ('رقم ' + a.rev_surah)) + ': ' + rangeText(a.rev_from, a.rev_to);
      lines = lines.filter(function (l) { return l.indexOf('المراجعة:') !== 0; });
    }
    var h = '<div class="asg-new">' + (a.kind === 'quran' ? '<span class="asg-lbl">الحفظ الجديد</span>' : '') +
      '<div class="asg-t">' + esc(a.title) + '</div></div>';
    if (rev) h += '<div class="asg-rev"><span class="asg-lbl asg-lbl-rev">المراجعة</span><div class="asg-rt">' + esc(rev) + '</div></div>';
    if (lines.length) h += '<div class="d" style="white-space:pre-line">' + esc(lines.join('\n')) + '</div>';
    if (a.due_date) h += '<div class="d">التسليم: ' + fmtDate(a.due_date) + '</div>';
    if (a.eval_grade || a.eval_note) {
      h += '<div class="asg-eval"><div class="asg-eh">تقييم الشيخ' + (a.eval_grade ? ': <b>' + esc(a.eval_grade) + '</b>' : '') + '</div>' +
        (a.eval_note ? '<div class="asg-en">' + esc(a.eval_note) + '</div>' : '') + '</div>';
    }
    return h;
  }
  function evalModal(a) {
    return modalHead('تقييم الواجب') +
      '<form data-form="eval" data-id="' + esc(a.id) + '">' +
        '<div class="hint" style="margin-bottom:8px">' + esc(a.title) + '</div>' +
        '<div class="field"><label for="e-grade">التقدير</label><select class="select" id="e-grade" name="eval_grade"><option value="">بدون تقدير</option>' +
          GRADES.map(function (g) { return '<option' + (a.eval_grade === g ? ' selected' : '') + '>' + g + '</option>'; }).join('') + '</select></div>' +
        '<div class="field"><label for="e-note">ملاحظة الشيخ</label><textarea class="textarea" id="e-note" name="eval_note" maxlength="1000" placeholder="تظهر للطالب في واجبه">' + esc(a.eval_note || '') + '</textarea></div>' +
        '<div class="modal-actions"><button class="btn btn-primary" type="submit">حفظ التقييم</button>' +
        '<button class="btn btn-ghost" type="button" data-act="close-modal">إلغاء</button></div>' +
      '</form>';
  }
  function assignmentModal(studentId) {
    var opts = S.students.map(function (s) {
      return '<option value="' + esc(s.id) + '"' + (s.id === studentId ? ' selected' : '') + '>' + esc(s.full_name) + '</option>';
    }).join('');
    return modalHead('إضافة واجب') +
      '<form data-form="assignment">' +
        '<div class="field"><label for="a-student">الطالب</label><select class="select" id="a-student" name="student_id" required>' + opts + '</select></div>' +
        '<div class="field"><label for="a-kind">نوع الواجب</label><select class="select" id="a-kind" name="kind" data-act="a-kind">' +
          '<option value="quran">قرآن</option><option value="hadith">حديث</option><option value="matn">متن</option><option value="free">واجب حر (نص)</option></select></div>' +
        '<div data-sec="quran">' +
          '<div class="field"><label for="a-surah">السورة</label><select class="select" id="a-surah" name="surah">' + surahOptions() + '</select></div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><div class="field"><label for="a-af">من آية</label><input class="input" id="a-af" name="ayah_from" type="number" min="1" inputmode="numeric"></div>' +
          '<div class="field"><label for="a-at">إلى آية</label><input class="input" id="a-at" name="ayah_to" type="number" min="1" inputmode="numeric"></div></div>' +
          '<div class="hint" style="margin:6px 0">مراجعة (اختياري)</div>' +
          '<div class="field"><label for="a-rsurah">سورة المراجعة</label><select class="select" id="a-rsurah" name="rev_surah">' + surahOptions() + '</select></div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><div class="field"><label for="a-rf">من آية</label><input class="input" id="a-rf" name="rev_from" type="number" min="1" inputmode="numeric"></div>' +
          '<div class="field"><label for="a-rt">إلى آية</label><input class="input" id="a-rt" name="rev_to" type="number" min="1" inputmode="numeric"></div></div>' +
        '</div>' +
        '<div data-sec="hadith" hidden><div class="field"><label for="a-hadith">رقم الحديث (الأربعين النووية)</label><select class="select" id="a-hadith" name="hadith_no"><option value="">اختر الحديث</option>' +
          DATA.hadiths.map(function (h) { return '<option value="' + h.n + '">' + h.n + '. ' + esc(h.title) + '</option>'; }).join('') + '</select></div></div>' +
        '<div data-sec="matn" hidden>' +
          '<div class="field"><label for="a-matn">اسم المتن</label><input class="input" id="a-matn" name="matn_name" list="matn-dl" placeholder="اكتب الاسم أو اختر من قائمتك" autocomplete="off">' +
            '<datalist id="matn-dl">' + (S.matns || []).map(function (m) { return '<option value="' + esc(m.name) + '"></option>'; }).join('') + '</datalist></div>' +
          '<label class="hint" style="display:flex;gap:8px;align-items:center;margin:0 0 8px"><input type="checkbox" name="save_matn" checked> احفظ الاسم في قائمتي</label>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><div class="field"><label for="a-mf">من</label><input class="input" id="a-mf" name="matn_from" placeholder="مثال: ١"></div>' +
          '<div class="field"><label for="a-mt">إلى</label><input class="input" id="a-mt" name="matn_to" placeholder="مثال: ١٠"></div></div>' +
        '</div>' +
        '<div data-sec="free" hidden><div class="field"><label for="a-title">الواجب</label><input class="input" id="a-title" name="title" placeholder="مثال: حفظ سورة الملك ١-١٥"></div></div>' +
        '<div class="field"><label for="a-details">تفاصيل</label><textarea class="textarea" id="a-details" name="details" placeholder="اختياري"></textarea></div>' +
        '<div class="field"><label for="a-due">تاريخ التسليم</label><input class="input" id="a-due" name="due_date" type="date"></div>' +
        '<div class="modal-actions"><button class="btn btn-primary" type="submit">إضافة</button>' +
        '<button class="btn btn-ghost" type="button" data-act="close-modal">إلغاء</button></div>' +
      '</form>';
  }

  /* ---------------- العرض ---------------- */
  function render() {
    if (!S.me) { app.innerHTML = authView(); return; }
    if (!DEMO && !S.me.username) { app.innerHTML = usernameView(); return; }
    if (S.me.status === 'suspended') { app.innerHTML = suspendedView(); return; }
    if (S.me.role === 'teacher') {
      if (S.route.name === 'admin' && S.me.is_admin) { app.innerHTML = adminView(); return; }
      app.innerHTML = S.route.name === 'student' ? detailView(S.route.id) : teacherView();
    } else {
      app.innerHTML = studentView();
    }
  }

  async function refresh() {
    if (!S.me) { render(); return; }
    try {
      await ensureData();
      if (S.me.role === 'teacher') {
        var r = await Promise.all([API.students(), API.sessions(), API.assignments(), API.studentAccounts()]);
        S.students = r[0]; S.sessions = r[1]; S.assignments = r[2]; S.accounts = r[3] || {};
      } else {
        var r2 = await Promise.all([API.students(), API.sessions(S.me.student_id), API.assignments(S.me.student_id)]);
        S.students = r2[0]; S.sessions = r2[1]; S.assignments = r2[2];
      }
      S.err = '';
    } catch (e) {
      S.err = arErr(e);
    }
    render();
  }

  async function loadTeachers() { S.teachers = await API.adminTeachers(); }

  function go(route) { S.route = route; render(); window.scrollTo(0, 0); }

  /* ---------------- الأحداث ---------------- */
  document.addEventListener('click', async function (ev) {
    var el = ev.target.closest('[data-act]');
    if (!el) return;
    var act = el.getAttribute('data-act');
    if (act === 'close-modal' && el.classList.contains('modal-backdrop') && ev.target !== el) return;

    try {
      if (act === 'auth-tab') { S.authTab = el.getAttribute('data-tab'); S.err = ''; render(); return; }
      if (act === 'auth-mode') { S.authMode = el.getAttribute('data-mode'); S.err = ''; render(); return; }
      if (act === 'demo-login') {
        S.me = window.MockAPI.demoLogin(el.getAttribute('data-role'));
        S.route = { name: 'home', id: null };
        await refresh(); return;
      }
      if (act === 'logout') { await API.signOut(); S.me = null; S.students = []; S.sessions = []; S.assignments = []; S.route = { name: 'home', id: null }; render(); return; }
      if (act === 'close-modal') { closeModal(); return; }
      if (act === 'new-student') { openModal(newStudentModal()); return; }
      if (act === 'edit-student') { openModal(editStudentModal(el.getAttribute('data-id'))); return; }
      if (act === 'open-student') { go({ name: 'student', id: el.getAttribute('data-id') }); return; }
      if (act === 'back') { go({ name: 'home', id: null }); return; }
      if (act === 'new-session') {
        await ensureData();
        S.matns = await API.matnList();
        openModal(sessionModal(el.getAttribute('data-id'))); return;
      }
      if (act === 'reset-pass') { openModal(resetPassModal(el.getAttribute('data-id'))); return; }
      if (act === 'my-pass') { openModal(changePassModal()); return; }
      if (act === 'admin') { await loadTeachers(); go({ name: 'admin', id: null }); return; }
      if (act === 'admin-pass') {
        var at = (S.teachers || []).filter(function (x) { return x.id === el.getAttribute('data-id'); })[0];
        if (at) openModal(adminPassModal(at));
        return;
      }
      if (act === 'admin-toggle') {
        var tid = el.getAttribute('data-id');
        var isOn = el.getAttribute('data-active') === '1';
        if (!confirm(isOn ? 'إيقاف حساب الشيخ؟ هيتقفل فورًا وكل جلساته المفتوحة هتقطع.' : 'تفعيل حساب الشيخ تاني؟')) return;
        await API.adminSetTeacherStatus(tid, !isOn);
        await loadTeachers(); render();
        toast(isOn ? 'تم إيقاف الحساب' : 'تم تفعيل الحساب');
        return;
      }
      if (act === 'new-assignment') {
        await ensureData();
        S.matns = await API.matnList();
        openModal(assignmentModal(el.getAttribute('data-id'))); return;
      }
      if (act === 'del-matn') { await API.deleteMatn(el.getAttribute('data-id')); S.matns = await API.matnList(); toast('تم حذف المتن من القائمة'); return; }
      if (act === 'eval-assign') {
        var ea = S.assignments.filter(function (x) { return x.id === el.getAttribute('data-id'); })[0];
        if (ea) openModal(evalModal(ea));
        return;
      }
      if (act === 'toggle-assign') {
        await API.setAssignmentStatus(el.getAttribute('data-id'), el.getAttribute('data-status'));
        await refresh(); return;
      }
      if (act === 'copy-code') {
        var code = el.getAttribute('data-code');
        try { await navigator.clipboard.writeText(code); toast('تم نسخ الكود'); }
        catch (e) { toast('الكود: ' + code); }
        return;
      }
      if (act === 'delete-student') {
        if (!confirm('متأكد إنك عايز تحذف الطالب وكل سجله؟ الخطوة دي مالهاش رجوع.')) return;
        await API.deleteStudent(el.getAttribute('data-id'));
        closeModal(); go({ name: 'home', id: null }); toast('تم حذف الطالب'); return;
      }
      if (act === 'reset-demo') {
        if (!confirm('إرجاع البيانات التجريبية لأصلها؟')) return;
        window.MockAPI.reset(); S.me = null; render(); return;
      }
    } catch (e) {
      toast(arErr(e));
    }
  });

  document.addEventListener('change', function (ev) {
    var k = ev.target.closest('[data-act="a-kind"]');
    if (!k) return;
    var form = k.closest('form');
    form.querySelectorAll('[data-sec]').forEach(function (sec) {
      sec.hidden = sec.getAttribute('data-sec') !== k.value;
    });
    form.querySelectorAll('[data-when="has"]').forEach(function (x) {
      x.hidden = k.value === 'none';
    });
  });

  document.addEventListener('input', function (ev) {
    var el = ev.target.closest('[data-act="search"]');
    if (!el) return;
    S.q = el.value;
    var pos = el.selectionStart;
    render();
    var again = document.getElementById('search');
    if (again) { again.focus(); again.setSelectionRange(pos, pos); }
  });

  document.addEventListener('submit', async function (ev) {
    var form = ev.target.closest('form[data-form]');
    if (!form) return;
    ev.preventDefault();
    var kind = form.getAttribute('data-form');
    var fd = new FormData(form);
    var btn = form.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;

    try {
      if (kind === 'auth') {
        var ident = String(fd.get('username') || '').trim();
        var pass = String(fd.get('password') || '');
        var signupNow = S.authMode === 'signup' && S.authTab === 'teacher';
        var isEmail = ident.indexOf('@') > -1;
        if (signupNow && !USER_RE.test(normUsername(ident))) {
          S.busy = false; S.err = badUsername(); render(); return;
        }
        if (!signupNow && !isEmail && !USER_RE.test(normUsername(ident))) {
          S.busy = false; S.err = badUsername(); render(); return;
        }
        S.busy = true;
        if (signupNow) {
          var out = await API.signUp({
            full_name: String(fd.get('full_name') || '').trim(),
            username: ident, password: pass, phone: String(fd.get('phone') || '').trim(),
            teacher_code: String(fd.get('teacher_code') || '').trim()
          });
          if (out && out.needsConfirm) {
            S.err = ''; S.busy = false;
            toast('تم إنشاء الحساب، ادخل دلوقتي.');
            S.authMode = 'signin'; render(); return;
          }
          if (out && out.badTeacherCode) {
            S.busy = false; S.err = 'كود الشيخ غلط، فمش هينفع تفتح لوحة الشيخ.'; render(); return;
          }
          S.me = out;
        } else {
          S.me = await API.signIn(ident, pass);
        }
        S.busy = false;
        S.err = '';
        S.route = { name: 'home', id: null };
        await refresh();
        return;
      }

      if (kind === 'set-username') {
        var uname = normUsername(fd.get('username'));
        if (!USER_RE.test(uname)) { S.busy = false; S.err = badUsername(); render(); return; }
        await API.setUsername(uname);
        S.err = '';
        S.me = await API.me();
        await refresh();
        toast('تم حفظ اسم المستخدم: ' + uname);
        return;
      }

      if (kind === 'student') {
        var ns = {
          full_name: String(fd.get('full_name') || '').trim(),
          phone: String(fd.get('phone') || '').trim(),
          level: String(fd.get('level') || 'مبتدئ'),
          notes: String(fd.get('notes') || '').trim()
        };
        if (!ns.full_name) { toast('اكتب اسم الطالب'); return; }
        await API.createStudent(ns);
        closeModal(); await refresh(); toast('تمت إضافة الطالب'); return;
      }
      if (kind === 'student-edit') {
        var es = {
          full_name: String(fd.get('full_name') || '').trim(),
          phone: String(fd.get('phone') || '').trim(),
          level: String(fd.get('level') || 'مبتدئ'),
          notes: String(fd.get('notes') || '').trim()
        };
        if (!es.full_name) { toast('اكتب اسم الطالب'); return; }
        await API.updateStudent(form.getAttribute('data-id'), es);
        closeModal(); await refresh(); toast('تم حفظ بيانات الطالب'); return;
      }
      if (kind === 'new-account') {
        var un = normUsername(fd.get('username'));
        var pw = String(fd.get('password') || '');
        var sid2 = form.getAttribute('data-id');
        var stu = (S.students || []).filter(function (x) { return x.id === sid2; })[0] || {};
        if (!USER_RE.test(un)) { toast(badUsername()); return; }
        if (pw.length < 6) { toast('كلمة السر لازم ٦ حروف على الأقل'); return; }
        await API.createStudentAccount({ username: un, password: pw, full_name: stu.full_name || '', join_code: stu.join_code || '' });
        await refresh();
        toast('تم إنشاء حساب الطالب: ' + un);
        return;
      }
      if (kind === 'reset-pass') {
        var rpw = String(fd.get('password') || '');
        if (rpw.length < 6) { toast('كلمة السر لازم ٦ حروف على الأقل'); return; }
        await API.resetStudentPassword(form.getAttribute('data-id'), rpw);
        closeModal(); toast('تم تغيير كلمة السر'); return;
      }
      if (kind === 'session') {
        var sid = String(fd.get('student_id') || '');
        await ensureData();
        var A = buildSessionAssignment(fd);
        if (A) A.student_id = sid;
        var sess = await API.createSession({
          student_id: sid, session_date: String(fd.get('session_date') || todayISO()),
          attendance: String(fd.get('attendance') || 'present'),
          notes: String(fd.get('notes') || '').trim()
        });
        if (A) {
          if (sess && sess.id) A.session_id = sess.id;
          await API.createAssignment(A);
          if (A.matn_name && fd.get('sa_save_matn')) { try { await API.saveMatn(A.matn_name); } catch (e2) {} }
        }
        closeModal(); await refresh(); toast(A ? 'تم تسجيل الجلسة وإضافة الواجب' : 'تم تسجيل الجلسة'); return;
      }
      if (kind === 'assignment') {
        await ensureData();
        var A = buildAssignment(fd, '');
        await API.createAssignment(A);
        if (A.kind === 'matn' && fd.get('save_matn')) { try { await API.saveMatn(A.matn_name); } catch (e2) {} }
        closeModal(); await refresh(); toast('تمت إضافة الواجب'); return;
      }
      if (kind === 'change-pass') {
        var cur = String(fd.get('current') || '');
        var np = String(fd.get('password') || '');
        var np2 = String(fd.get('password2') || '');
        if (np.length < 6) { toast('كلمة السر الجديدة لازم ٦ حروف على الأقل'); return; }
        if (np !== np2) { toast('كلمتين السر الجداد مش متطابقين'); return; }
        await API.changeMyPassword(cur, np);
        closeModal();
        await API.signOut();
        S.me = null; S.students = []; S.sessions = []; S.assignments = []; S.accounts = {}; S.route = { name: 'home', id: null };
        S.err = ''; S.authTab = 'teacher'; S.authMode = 'signin'; S.prefillUser = '';
        render();
        toast('تم تغيير كلمة السر. ادخل بالكلمة الجديدة.');
        return;
      }
      if (kind === 'admin-create') {
        var tname = String(fd.get('full_name') || '').trim();
        var tuser = String(fd.get('username') || '').trim().toLowerCase();
        var tpass = String(fd.get('password') || '');
        await API.adminCreateTeacher(tname, tuser, tpass);
        await loadTeachers(); render();
        toast('تمت إضافة الشيخ. ادّيه اسم المستخدم وكلمة السر.');
        return;
      }
      if (kind === 'admin-pass') {
        await API.adminResetTeacherPassword(form.getAttribute('data-id'), String(fd.get('password') || ''));
        closeModal(); await loadTeachers(); render();
        toast('تم تغيير كلمة السر');
        return;
      }
      if (kind === 'eval') {
        await API.evaluateAssignment(form.getAttribute('data-id'), String(fd.get('eval_grade') || ''), String(fd.get('eval_note') || '').trim());
        closeModal(); await refresh(); toast('تم حفظ التقييم'); return;
      }
      if (kind === 'notes') {
        await API.updateStudent(form.getAttribute('data-id'), { notes: String(fd.get('notes') || '').trim() });
        await refresh(); toast('تم حفظ الملاحظات'); return;
      }
      if (kind === 'join') {
        var sid = await API.joinCode(String(fd.get('join_code') || '').trim().toUpperCase());
        if (!sid) { S.err = 'الكود غلط. راجع الشيخ.'; render(); return; }
        S.me = await API.me(); await refresh(); toast('تم ربط حسابك بالحلقة'); return;
      }
    } catch (e) {
      S.busy = false;
      if (kind === 'auth' || kind === 'set-username') { S.err = arErr(e); render(); }
      else toast(arErr(e));
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') closeModal();
  });

  /* ---------------- البداية ---------------- */
  async function init() {
    var params = new URLSearchParams(location.search);
    var demo = params.get('demo');
    if (DEMO && (demo === 'teacher' || demo === 'student')) {
      S.me = window.MockAPI.demoLogin(demo);
      var openId = params.get('open');
      if (openId) S.route = { name: 'student', id: openId };
      await refresh();
      return;
    }
    if (!DEMO) {
      try { S.me = await API.me(); } catch (e) { S.me = null; }
    }
    if (S.me) { await refresh(); } else { render(); }
  }

  init();
})();
