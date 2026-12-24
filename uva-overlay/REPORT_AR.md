# تقرير هندسي — Universal Virtual Academy

**التاريخ:** 24 ديسمبر 2026
**النطاق:** فحص أرشيف UMES المرفق، فحص بنية Digital Civic Link عبر GitHub، إنشاء Overlay معزول، واختبارات محلية للمنطق المستقل.

## 1. Architecture Report

```mermaid
flowchart TD
  A[Digital Civic Link React 19 / TanStack Start] --> B[Existing Supabase Auth Session]
  B --> C[Virtual Classroom Route]
  C --> D[Three.js Scene + Unified Input]
  C --> E[Socket.IO Client]
  C --> F[LiveKit Client]
  E --> G[Persistent Node / Express / Socket.IO]
  F --> H[LiveKit Room]
  G --> I[Supabase Auth getUser]
  G --> J[Supabase RLS + Course Enrollment]
  G --> K[LiveKit Token / Room Service]
  J --> L[(courses + course_enrollments + user_roles)]
  J --> M[(virtual_class_sessions + participants)]
```

- React route يستعمل `useSession` ونفس Supabase client الحالي.
- خدمة Node منفصلة تتحقق من `supabase.auth.getUser(accessToken)` قبل REST وSocket.IO؛ لا تقبل هوية يرسلها العميل.
- اسم الغرفة الفعلي يُقرأ من سجل الجلسة في قاعدة البيانات، وليس من قيمة يحددها المتصفح.
- كل جلسة لها Socket.IO room مستقلة، وتُفحص الحركة قبل بثها.
- LiveKit يصدر JWT قصير الأجل، مع `canPublish` للمدرس أو للمشارك الذي مُنح السماح.
- WebXR ميزة اختيارية بعد تشغيل المشهد العادي؛ الكاميرا وWebGL لا ينتظران دعم XR.

## 2. Modified Files

لم أتمكن من تعديل مستودع GitHub مباشرة بسبب رفض إنشاء الفرع عبر واجهة GitHub المتاحة (HTTP 403)، لذلك لا توجد تغييرات منشورة على GitHub. الحزمة تضم ملفات جديدة فقط، ولا تحذف أو تستبدل أي ملف من المنصة. ملف الدمج الانتقائي المقترح:

- `patches/academy-course-virtual-link.patch` يضيف رابطاً إلى صفحة تفاصيل الدورة.
- لا يُستبدل `package.json` أو `bun.lock` الخاص بالمنصة؛ أضيف اعتماد العميل بأمر Bun.

## 3. New Files

- واجهتا TanStack: `src/routes/academy.virtual.$sessionId.tsx` و`src/routes/academy.virtual.new.$courseId.tsx`.
- محرك 3D موحد: `engine.js`, `SceneManager.js`, `InputManager.js`, `MobileInput.js`, `Player.js`, `AdaptiveQuality.js`, `classroom.css`.
- خدمة API/Socket.IO: `server/src/server.js`, `auth.js`, `validation.js`.
- اختبارات: `server/test/validation.test.js`.
- Migration جديدة، ملفات `.env.example`، أدلة عربية، ونسخة الأرشيف الأصلي.
- ملفات `XRInput.js` و`UI.js` و`Network.js` و`player.js` و`main.js` الأصلية محفوظة في `upstream-reference` ولا تُشغّل تلقائياً؛ ملف ZIP الأصلي محفوظ كما رفعه المستخدم.

## 4. Database Changes

فحص شجرة الفرع الأساسي كشف وجود `courses` و`course_enrollments` و`profiles` و`user_roles`، ولم يظهر `virtual_class_sessions` أو `virtual_class_participants` في ملفات الشجرة أو نتائج البحث النصي. جدول `meetings` الموجود عام ولا يحمل `course_id`، لذلك أضيفت جداول جلسات افتراضية مربوطة بالدورة بدلاً من تكرار جداول التسجيل أو الحسابات.

Migration:

`supabase/migrations/20261224051500_virtual_academy_sessions.sql`

الجداول الجديدة:
- `virtual_class_sessions`: الدورة، العنوان، الحالة، المدرس، اسم غرفة LiveKit المولّد على الخادم، التوقيت.
- `virtual_class_participants`: الحضور، الدور، رفع اليد، وحالة السماح بالميكروفون.

الحماية:
- RLS على الجدولين.
- الطالب يرى الجلسة فقط إذا كانت الدورة منشورة وكان لديه Enrollment بحالة `enrolled` أو `in_progress` أو `completed`.
- المدرس/مدير الأكاديمية/مدير المنصة يُتحقق منهم عبر دوال المشروع الحالية، مع السماح لمضيف الجلسة بإدارتها.
- تغيير صلاحية الميكروفون يتم عبر RPC يتحقق من صلاحية المدرس، ولا يستطيع الطالب منح نفسه صلاحية النشر من خلال Insert/Update مباشر.
- دوال join/leave/raise-hand/mic permission بصلاحيات `SECURITY DEFINER` و`search_path` محدد، مع سحب التنفيذ من `public` و`anon` ومنحه للمستخدم المصادق فقط.

ينبغي مراجعة Migration على نسخة Staging قبل تطبيقها في الإنتاج، وإعادة توليد أنواع Supabase بعد نجاحها.

## 5. Dependencies

الموجودة بالفعل في `package.json` الأساسي الذي فُحص:
- React `^19.2.0`
- Three.js `^0.187.0`
- `@react-three/fiber` `^9.8.2`
- `@react-three/drei` `^10.7.9`
- `@supabase/supabase-js` `^2.116.0`
- `livekit-client` `^2.22.3`
- `livekit-server-sdk` `^2.19.1`
- TanStack Router `1.170.41` وTanStack Start `1.168.60`

إضافة Frontend واحدة مطلوبة: `socket.io-client@^4.8.3`، وتُضاف إلى `package.json` و`bun.lock` باستخدام `bun add socket.io-client@^4.8.3` من جذر المشروع. لم أعدل ملف القفل الأصلي لأن نسخة المستودع الكاملة لم تكن موجودة محلياً. حزمة الخدمة منفصلة وتحتوي على Express 4 وSocket.IO 4.8.3 وLiveKit Server SDK وSupabase JS وCORS وdotenv. لا تضف Three.js أو React أو LiveKit Client مرة أخرى إلى جذر المشروع.

## 6. Environment Configuration

- Frontend: `VITE_VIRTUAL_ACADEMY_API_URL` فقط كإعداد خاص بعنوان API.
- الخادم: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `LIVEKIT_URL`, `ALLOWED_ORIGINS`, `PORT`, `NODE_ENV`.
- لا توجد أسرار فعلية في ملفات المثال.
- لا تستخدم Service Role Key ولا أي Secret في Frontend.
- عند الإنتاج تُرفض Origins غير HTTPS ويُشترط WSS لعنوان LiveKit.

## 7. Deployment Guide

1. نشر Frontend بالمنصة الحالية.
2. تشغيل خدمة Realtime كخدمة Node دائمة وليست Serverless Function عادية.
3. ضبط CORS على عنوان Frontend الدقيق.
4. ضبط خدمة LiveKit وعنوان WSS ومفتاحي API على خادم Realtime.
5. إعداد `VITE_VIRTUAL_ACADEMY_API_URL` في بيئة Frontend.
6. تطبيق Migration على Supabase بعد مراجعتها.
7. التحقق من `/healthz` ثم تسجيل الدخول بحساب مُسجل في دورة منشورة.

## 8. Testing Report

الاختبارات المرفقة تغطي:
- رفض NaN وInfinity والإحداثيات خارج حدود القاعة.
- رفض حالة حركة غير مدعومة والسرعة المفرطة.
- قبول إحداثيات محددة وصحيحة.
- رفض الرسالة الفارغة أو الأطول من 500 حرف وقص المسافات.
- فرض Rate Limit.

نتائج التنفيذ الفعلية في بيئة العمل الحالية:
- `node --test`: **5 اختبارات ناجحة، 0 فاشلة**.
- `node --check`: نجح على ملفات JavaScript الخاصة بالخدمة ومحرك القاعة وملفات UMES المرجعية المحفوظة.
- TypeScript `transpileModule`: تم تحليل ملفي Route الجديدين بصيغة TSX بنجاح. هذا فحص Syntax وليس Type Check كاملاً.

**ما لم يتم اختباره:** `bun run build` أو `tsc --noEmit` للمنصة الكاملة، مهاجرات Supabase على قاعدة بيانات فعلية، LiveKit Cloud، تعدد مستخدمين من أجهزة حقيقية، Android Chrome، iPhone Safari، Safari/Firefox/Edge Desktop، أو نظارة VR فعلية. لا أذكر نجاحاً لهذه الاختبارات.

## 9. Known Limitations

1. لم يُنشأ فرع GitHub `feature/universal-virtual-academy-mobile`: استدعاء إنشاء الفرع رُفض بـ403، ولا أملك تغييرات منشورة على الريبو.
2. لم أستطع استنساخ مستودع Digital Civic Link كاملاً إلى الحاوية بسبب فشل اتصال DNS إلى GitHub؛ فحصت بيانات الفرع وشجرته وقرأت الملفات الأساسية ذات الصلة فقط.
3. هذه ZIP هي Overlay دمج وليست مستودع المنصة الكامل أو مشروعاً نهائياً مدمجاً/مبنياً.
4. نموذج الطالب الحالي كبسولة/كرة مع اسم، مع وظيفة مساعدة لتحميل GLB غير موصولة بعد إلى نظام Avatar. لا توجد حركات مشي/جلوس/تحية نهائية.
5. دعم XR يشمل دخول VR عند توفره، thumbsticks، وRaycast select مبدئياً؛ لم يتم اختبار وحدات تحكم فعلية ولا تُعاد كل واجهة UMES القديمة حرفياً.
6. عرض PDF/الشرائح ومزامنة العرض، أدوات الامتحان داخل العالم، وإدارة محتوى المحاضرة غير مطبقة.
7. لم تُنفذ مناطق منفصلة للمكتبة والردهة والإدارة والامتحانات؛ الموجود هو القاعة الرئيسية ومشهد احتياطي لها.
8. لا يوجد مخطط تصميم صورة مرجعية مرفق في هذه الرسالة، لذلك أعيد استخدام نموذج `FullClassRoom.glb` المقدم، ولا أدعي مطابقته لصورة غير متاحة.
9. فحص ملفات UMES لم يجد ملف LICENSE/COPYING/NOTICE في الشجرة العامة. لا يمكن افتراض ترخيص يسمح بإعادة توزيع الكود أو الأصل ثلاثي الأبعاد تجارياً. يجب الحصول على إذن/ترخيص واضح من صاحب المشروع قبل النشر العام.
10. عدد المضلعات/مثلثات GLB المقدّر من accessor هو نحو 25,774 مثلثاً، وملف القاعة حوالي 624 KB؛ لم يجر قياس FPS فعلي.
11. لم يُجر فحص أمني شامل أو اختبار اختراق؛ طبّقت ضوابط أساسية في الملفات المضافة فقط.

## 10. Integration Instructions

1. إنشاء فرع يدوي من `lovable-sync-1793839517` باسم `feature/universal-virtual-academy-mobile`.
2. نقل المجلدات الجديدة كما وردت في `README_AR.md`.
3. تنفيذ `bun add socket.io-client@^4.8.3`.
4. تطبيق patch رابط إنشاء القاعة.
5. ضبط متغيرات البيئة ومراجعة Migration وتطبيقها.
6. تثبيت وتشغيل Realtime Server.
7. استخدام رابط «Create virtual classroom» من صفحة تفاصيل دورة منشورة؛ يتحقق الخادم من صلاحية المحاضر قبل إنشاء الجلسة.
8. فتح الصفحة `/academy/virtual/{sessionId}` بحساب مسجل في الدورة.
9. اختبار Build والصفحات والهاتف ثم إجراء اختبارات أجهزة فعلية قبل الإعلان عن اكتمال المتطلبات.
