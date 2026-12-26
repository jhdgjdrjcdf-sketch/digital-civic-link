# تثبيت Civic Notification Center داخل Digital Civic Link

## قبل الدمج

هذه الحزمة مهيأة للفرع `lovable-sync-1793839517` وبنية React + TypeScript + TanStack Router + Supabase. ابدأ بإنشاء commit أو فرع احتياطي. فك محتويات ZIP في جذر المستودع حتى تندمج مجلدات `src` و`supabase` و`services` و`docs` مع المجلدات الحالية. لا تستبدل ملفات التطبيق الأصلية لمجرد أن لها أسماء مشابهة.

## 1. ترتيب مهاجرات قاعدة البيانات

طبّق المهاجرتين بالترتيب:

1. `supabase/migrations/20261226010000_civic_notification_center.sql`
2. `supabase/migrations/20261226020000_cnc_hardening.sql`

من جذر المستودع:

```bash
supabase db push
```

أو نفّذ محتوى كل ملف بالترتيب عبر Supabase Dashboard → SQL Editor على قاعدة staging أولاً. مهاجرة التقوية إضافية؛ لا تحذف مهاجرة الأساس ولا تعِد ترتيب ملفات migrations.

التركيب الجغرافي يبقى كما هو: `membership_cards.membership_request_id` يربط `membership_requests.id`، والمحافظة تقرأ من `membership_requests.governorate`. لا تضف عمود محافظة مكرراً.

## 2. تشغيل التطبيق وتوليد المسارات

```bash
bun install
bun run dev
```

دع TanStack Router يكتشف `src/routes/admin_.notifications.tsx` ويحدّث `src/routeTree.gen.ts` وفق نظام المشروع. بعد ذلك أوقف خادم التطوير وشغّل:

```bash
bun run build
```

افتح المسار `/admin/notifications`. إذا لم يظهر رابط مركز الإشعارات في قائمة الإدارة، اتبع الإضافة المحدودة في `docs/ADMIN_NAVIGATION_PATCH.md`. لا تستبدل `AdminNavigation.tsx` بالكامل.

## 3. أنواع Supabase

يستخدم `src/lib/notification-center/client.ts` نوعاً محلياً محدوداً لجداول CNC ودوال RPC، بدلاً من `SupabaseClient<any>`. بعد تطبيق المهاجرتين على staging، أعد توليد أنواع المستودع الكاملة وفق الإجراء المعتاد، وراجع الفروقات قبل الدمج:

```bash
supabase gen types typescript --remote="$PROJECT_REF" --schema public \
  > src/integrations/supabase/types.ts
```

يمكن لاحقاً توحيد `CncDatabase` مع النوع المولد عند التأكد من أن الجداول والدوال تظهر فيه.

## 4. الصلاحيات والاستهداف

- `super_admin` و`content_admin`: جميع الفئات وأنواع الجمهور المدعومة.
- `news_editor`: فئة الأخبار فقط، مع جمهور عام/أعضاء/أعضاء جدد/محافظة.
- `event_manager`: فئة الفعاليات فقط مع الجمهور العام/الأعضاء/الأعضاء الجدد/المحافظة.
- `academy_manager`: الأكاديمية فقط، والطلاب أو المدربون. يمنع الخادم استهداف `specific_users` لهذا الدور حتى لو تم تجاوز الواجهة.
- رؤية الحملات وإلغاؤها محكومة بنفس نطاق الفئة والجمهور، ولا يستطيع مدير الأكاديمية مثلاً إدارة حملات الأخبار أو الفعاليات.
- قائمة UUIDs المباشرة متاحة للمسؤول الأعلى ومسؤول المحتوى فقط وبحد أقصى 1000 UUID.
- حد الجمهور الأولي هو 10,000 للأدوار التخصصية و50,000 للمسؤول الأعلى/مسؤول المحتوى، ويُحسب على الجمهور الأساسي بما فيه من أوقفوا الفئة حتى لا يتجاوز حجم العمل الحد. هذه حواجز تشغيلية أولية؛ اختبرها على حجم بيانات staging قبل تغييرها.

«الأعضاء الجدد» تعني بطاقات العضوية النشطة التي صدرَت خلال المدة المحددة (`membership_cards.issued_at`)، لا تاريخ تقديم الطلب. «الطلاب» تعني حالات التسجيل `enrolled` و`in_progress` و`completed`.

التنبيه الأمني الإلزامي متاح للمسؤول الأعلى ومسؤول المحتوى ضمن فئة `security` فقط. يتجاوز تفضيل المستخدم للفئة؛ أما الرسائل الأمنية الاختيارية فتظل خاضعة للتفضيلات.

## 5. تشغيل عامل الجدولة

الحملات الفورية تبدأ بدفعة أولى تصل إلى 250 مستخدماً. يعالج كل استدعاء RPC حتى 20 دفعة حملات (حتى 5,000 معرف مستلم عند امتلاء الدفعات). إذا بقيت الحملة بحالة `sending`، يحتاج العامل إلى إكمال الدفعات التالية. الحملات المجدولة تحتاج العامل أيضاً. اختر **عاملاً واحداً فقط**:

### Python

```bash
cd services/notification-python
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\\Scripts\\activate
pip install -r requirements.txt
export SUPABASE_URL="https://YOUR_PROJECT.supabase.co"
export SUPABASE_SERVICE_ROLE_KEY="YOUR_SERVER_ONLY_SERVICE_ROLE_KEY"
export CNC_ENABLE_SCHEDULER=true
uvicorn main:app --host 127.0.0.1 --port 8091 --workers 1
```

العامل يوفّر `/health/live` لفحص حياة العملية و`/health/ready` لفحص اتصال Supabase عبر RPC قراءة فقط. لا تشغّل أكثر من عملية Uvicorn واحدة إذا كان الجدول مفعلاً ضمن التطبيق.

### Rust

```bash
cd services/notification-rust
export SUPABASE_URL="https://YOUR_PROJECT.supabase.co"
export SUPABASE_SERVICE_ROLE_KEY="YOUR_SERVER_ONLY_SERVICE_ROLE_KEY"
cargo run --release
```

مفتاح `service_role` سري للخادم فقط. لا تضعه في `VITE_` أو في ملفات الواجهة أو Git.

## 6. صندوق الإشعارات وتفضيلاتها

يمكن إدراج `NotificationInbox` في صفحة الحساب أو منطقة المستخدم:

```tsx
import { NotificationInbox } from "@/components/admin/notifications/NotificationInbox";

<NotificationInbox />
```

ويمكن إدراج التفضيلات:

```tsx
import { NotificationPreferences } from "@/components/admin/notifications/NotificationPreferences";

<NotificationPreferences />
```

صندوق المستخدم يعرض أحدث 30 إشعاراً، لكن عداد غير المقروء يحسب جميع الإشعارات غير المؤرشفة.

## 7. الاختبارات قبل الإطلاق

من مجلد عامل Python:

```bash
python -m unittest discover -s tests -v
```

ومن جذر الحزمة:

```bash
python scripts/validate_package.py
python -m py_compile services/notification-python/main.py
python -m unittest discover -s scripts -p "test_*.py" -v
```

ثم في المستودع الكامل:

```bash
bun run build
```

يلزم أيضاً اختبار المهاجرتين وRLS وRPC مع أدوار اختبار على قاعدة staging. لم يتم تطبيق المهاجرات على قاعدة المشروع الفعلية ضمن هذه الحزمة.

## حدود الإصدار

القناة النشطة هي إشعارات داخل التطبيق فقط. Web Push وFCM والأتمتة والقوالب القابلة للتحرير والموافقة الثنائية والجدولة المتكررة غير منفذة. قيمة `delivered` تعني إنشاء صف الإشعار في قاعدة البيانات، ولا تثبت وصول إشعار Push إلى جهاز.
