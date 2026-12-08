/* =====================================================================
   إعدادات المنصة — الملف الوحيد اللي بيتعدل بعد ما تعمل مشروع Supabase
   ---------------------------------------------------------------------
   1) سيب القيمتين فاضيتين وهتشتغل المنصة في "وضع التجربة" ببيانات وهمية
      على الجهاز نفسه (مفيدة للمعاينة والتصميم).
   2) لما تجيب القيمتين من Supabase، حطهما هنا وهتشتغل ببيانات حقيقية.
   ===================================================================== */
window.HALQAH_CONFIG = {
  // من صفحة Supabase: Settings → API → Project URL
  SUPABASE_URL: 'https://tvhubvobykdjicnfbpcf.supabase.co',

  // من نفس الصفحة: Project API keys → anon / public
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InR2aHVidm9ieWtkamljbmZicGNmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY3NDc0NDIsImV4cCI6MjExMjMyMzQ0Mn0.Pm7f9e9XJrINUlBz1Eh0MYD8CNR-hFJS9g9eWolPeKc',

  // بيانات ثابتة تظهر في الواجهة
  ACADEMY_NAME: 'أكاديمية حفظ الوحيين',
  HALQA_NAME: 'حلقة الشيخ بلال',
  SHEIKH_NAME: 'الشيخ/ بلال السيد'
};
