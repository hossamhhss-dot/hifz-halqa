/* =====================================================================
   وضع التجربة — بيانات وهمية محفوظة على الجهاز نفسه (localStorage)
   بيشتغل لما SUPABASE_URL فاضي في config.js
   الغرض: إن المنصة تكون قابلة للتجربة الكاملة قبل ما الحساب الحقيقي يجهز
   ===================================================================== */
window.MockAPI = (function () {
  'use strict';
  var KEY = 'halqah_demo_v1';

  function uid() { return 'id-' + Math.random().toString(36).slice(2, 10); }
  function daysAgo(n) {
    var d = new Date(); d.setDate(d.getDate() - n);
    return d.toISOString().slice(0, 10);
  }
  function code() {
    var a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', s = '';
    for (var i = 0; i < 6; i++) s += a[Math.floor(Math.random() * a.length)];
    return s;
  }

  function seed() {
    var names = [
      ['عبدالله بن سعد', 'متقدم', '01001234567'],
      ['مصعب بن عمير', 'متوسط', '01002345678'],
      ['يوسف الصديق', 'متوسط', '01003456789'],
      ['خالد الوليد', 'مبتدئ', '01004567890'],
      ['أنس بن مالك', 'متوسط', '01005678901'],
      ['عمرو الفاروق', 'مبتدئ', '01006789012'],
      ['سعد بن أبي وقاص', 'متقدم', '01007890123'],
      ['بلال بن رباح', 'مبتدئ', '01008901234']
    ];
    var newHifz = ['سورة البقرة ١-٢٠', 'سورة الكهف ١-١٥', 'جزء تبارك كامل', 'سورة يس ١-٣٠', 'الأربعين النووية: ١-٥', 'سورة الرحمن ١-٢٥'];
    var rev = ['الجزء الأول', 'الجزء الثاني', 'سورة الملك', 'الأربعين النووية: ١-١٠', 'جزء قد سمع'];
    var students = [], sessions = [], assignments = [];
    names.forEach(function (n, i) {
      var sid = 'st-' + (i + 1);
      students.push({
        id: sid, full_name: n[0], level: n[1], phone: n[2],
        email: 'student' + (i + 1) + '@demo.local',
        join_code: code(), notes: i === 1 ? 'يحتاج تثبيت في المتشابهات.' : '',
        created_at: daysAgo(60 - i * 3)
      });
      var count = 4 + (i % 3);
      for (var k = 0; k < count; k++) {
        var absent = (i + k) % 7 === 0;
        sessions.push({
          id: uid(), student_id: sid,
          session_date: daysAgo(k * 3 + (i % 2)),
          attendance: absent ? 'absent' : 'present',
          new_memorization: absent ? '' : newHifz[(i + k) % newHifz.length],
          revision: absent ? '' : rev[(i + k) % rev.length],
          notes: absent ? 'لم يحضر، تم التواصل معه.' : (k === 0 && i === 0 ? 'أداء ممتاز ما شاء الله.' : ''),
          created_at: daysAgo(k * 3 + (i % 2))
        });
      }
      assignments.push({
        id: uid(), student_id: sid,
        title: 'حفظ ' + newHifz[i % newHifz.length],
        details: 'مع مراجعة ' + rev[i % rev.length] + ' قبل الحلقة القادمة.',
        due_date: daysAgo(-(2 + (i % 4))),
        status: i % 3 === 0 ? 'done' : 'open',
        created_at: daysAgo(3)
      });
    });
    return {
      teacher: { id: 't-1', role: 'teacher', full_name: 'الشيخ بلال السيد', email: 'sheikh@demo.local', phone: '01553772213' },
      students: students, sessions: sessions, assignments: assignments, session_user: null
    };
  }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    var s = seed(); save(s); return s;
  }
  function save(db) { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {} }

  function today() { return new Date().toISOString().slice(0, 10); }

  return {
    demo: true,
    reset: function () { localStorage.removeItem(KEY); },

    currentUser: function () {
      var db = load();
      if (!db.session_user) return null;
      if (db.session_user === 'teacher') return db.teacher;
      var st = db.students.filter(function (s) { return s.id === db.session_user; })[0];
      if (!st) return null;
      return { id: st.id, role: 'student', full_name: st.full_name, email: st.email, phone: st.phone, student_id: st.id };
    },

    signIn: function (email, password) {
      var db = load();
      email = String(email || '').trim().toLowerCase();
      if (!email || !password) throw new Error('اكتب البريد وكلمة المرور.');
      if (email === db.teacher.email || email === 'sheikh@demo') {
        db.session_user = 'teacher'; save(db); return db.teacher;
      }
      var st = db.students.filter(function (s) { return s.email === email; })[0];
      if (st) { db.session_user = st.id; save(db); return { id: st.id, role: 'student', full_name: st.full_name, email: st.email, phone: st.phone, student_id: st.id }; }
      throw new Error('مفيش حساب بالبريد ده في وضع التجربة. جرّب الأزرار تحت.');
    },

    demoLogin: function (role) {
      var db = load();
      if (role === 'teacher') { db.session_user = 'teacher'; save(db); return db.teacher; }
      var st = db.students[0];
      db.session_user = st.id; save(db);
      return { id: st.id, role: 'student', full_name: st.full_name, email: st.email, phone: st.phone, student_id: st.id };
    },

    signOut: function () { var db = load(); db.session_user = null; save(db); },

    listStudents: function () { return load().students.slice().sort(function (a, b) { return a.full_name.localeCompare(b.full_name, 'ar'); }); },

    createStudent: function (data) {
      var db = load();
      var st = {
        id: uid(), full_name: data.full_name, level: data.level || 'مبتدئ',
        phone: data.phone || '', email: '', join_code: code(), notes: data.notes || '',
        created_at: today()
      };
      db.students.push(st); save(db); return st;
    },

    updateStudent: function (id, patch) {
      var db = load();
      db.students = db.students.map(function (s) { return s.id === id ? Object.assign({}, s, patch) : s; });
      save(db); return db.students.filter(function (s) { return s.id === id; })[0];
    },

    deleteStudent: function (id) {
      var db = load();
      db.students = db.students.filter(function (s) { return s.id !== id; });
      db.sessions = db.sessions.filter(function (s) { return s.student_id !== id; });
      db.assignments = db.assignments.filter(function (a) { return a.student_id !== id; });
      save(db);
    },

    listSessions: function (studentId) {
      var list = load().sessions.slice();
      if (studentId) list = list.filter(function (s) { return s.student_id === studentId; });
      return list.sort(function (a, b) { return (b.session_date + b.id).localeCompare(a.session_date + a.id); });
    },

    createSession: function (data) {
      var db = load();
      var row = {
        id: uid(), student_id: data.student_id, session_date: data.session_date || today(),
        attendance: data.attendance || 'present',
        new_memorization: data.new_memorization || '', revision: data.revision || '',
        notes: data.notes || '', created_at: today()
      };
      db.sessions.push(row); save(db); return row;
    },

    deleteSession: function (id) {
      var db = load(); db.sessions = db.sessions.filter(function (s) { return s.id !== id; }); save(db);
    },

    listAssignments: function (studentId) {
      var list = load().assignments.slice();
      if (studentId) list = list.filter(function (a) { return a.student_id === studentId; });
      return list.sort(function (a, b) { return (b.created_at || '').localeCompare(a.created_at || ''); });
    },

    createAssignment: function (data) {
      var db = load();
      var row = { id: uid(), student_id: data.student_id, title: data.title, details: data.details || '', due_date: data.due_date || '', status: 'open', created_at: today() };
      db.assignments.push(row); save(db); return row;
    },

    setAssignmentStatus: function (id, status) {
      var db = load();
      db.assignments = db.assignments.map(function (a) { return a.id === id ? Object.assign({}, a, { status: status }) : a; });
      save(db);
    }
  };
})();
