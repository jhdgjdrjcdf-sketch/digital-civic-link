# Universal Virtual Academy — إضافة دمج لـ Digital Civic Link

هذه الحزمة هي **طبقة دمج معزولة** مبنية على أرشيف UMES VR Classroom المرفق، وليست نسخة كاملة من مستودع Digital Civic Link. أضيفت الملفات الجديدة تحت `services/virtual-academy` و`src/routes` و`supabase/migrations` حتى يمكن نقلها انتقائياً إلى فرع المنصة.

## ما تم إنجازه في هذه الحزمة

- مشهد Three.js عادي يعمل دون WebXR، مع تحميل `FullClassRoom.glb` الأصلي عند توفره، ومشهد دائري احتياطي مُنشأ هندسياً عند تعذر تحميل النموذج.
- عصا لمس افتراضية، زر جري، سحب لتدوير النظر، Pinch Zoom، تحكم لوحة مفاتيح وماوس، وعناصر XR Thumbstick ضمن محرك حركة واحد.
- كاميرا الشخص الثالث افتراضياً مع تبديل للشخص الأول، وكاميرا عادية تُنشأ دائماً؛ زر VR لا يظهر إلا بعد نجاح `navigator.xr.isSessionSupported('immersive-vr')` وبعد تهيئة المشهد.
- جودة رسوم تكيفية مع مستويات Low / Medium / High وتغيير يدوي.
- عناصر واجهة HTML متجاوبة للميكروفون والصوت والمحادثة والمشاركين ورفع اليد وإدارة الجلسة، مع مراعاة Safe Areas.
- تجديد Supabase Access Token عند إعادة اتصال Socket.IO عبر Auth callback قبل إعادة تنفيذ Middleware المصادقة.
- خدمة Socket.IO مستقلة ومصممة لتعمل على Node.js مستمر، تتحقق من Supabase Auth على الخادم، وتربط كل اتصال بجلسة مصرح بها.
- إصدار LiveKit token لمدة 10 دقائق بهوية Supabase الداخلية، وصلاحية نشر صوت محدودة للمدرس أو للطالب الذي منحه المدرس الإذن.
- Migration جديدة تضيف `virtual_class_sessions` و`virtual_class_participants` فقط؛ وتعيد استخدام `courses` و`course_enrollments` و`profiles` و`user_roles` ودوال الصلاحيات الموجودة.
- اختبارات وحدات للتحقق من الحركة والرسائل والحدود ومحدد المعدل.

## ما لم يكتمل بعد

هذه الحزمة ليست تسليماً نهائياً يحقق جميع شروط القبول الـ21 بعد. راجع `REPORT_AR.md` قبل الدمج. أهم النواقص: لا توجد نماذج شخصيات GLB نهائية أو نظام Animation متكامل؛ عرض PDF والشرائح ومزامنة صفحة العرض غير مطبق؛ مناطق المكتبة والردهة والاختبارات والإدارة لم تُبنَ؛ كما لم تتوفر أجهزة فعلية أو مشروع Digital Civic Link كاملاً لإجراء Build أو اختبار E2E. لا تستخدم وصف «جاهز للإنتاج» قبل إغلاق هذه البنود. كما أن مستودع UMES الأصلي لا يتضمن ملف ترخيص ظاهراً في شجرته العامة؛ اطلب موافقة/ترخيص إعادة التوزيع قبل نشر الكود أو الأصول للجمهور.

## هيكل الحزمة

```text
src/routes/
  academy.virtual.$sessionId.tsx
  academy.virtual.new.$courseId.tsx

services/virtual-academy/
  classroom/src/
    AdaptiveQuality.js
    InputManager.js
    MobileInput.js
    Player.js
    SceneManager.js
    engine.js
    classroom.css
  classroom/upstream-reference/
    XRInput.js
    UI.js
    Network.js
    player.js
    main.js
  server/
    package.json
    .env.example
    src/auth.js
    src/server.js
    src/validation.js
    test/validation.test.js

public/academy-assets/
  auditorium/FullClassRoom.glb
  draco/
  fonts/
  textures/

supabase/migrations/
  20261224051500_virtual_academy_sessions.sql

patches/academy-course-virtual-link.patch
```

## دمج الملفات داخل الفرع المستهدف

الفرع الأساسي المطلوب هو:

```text
lovable-sync-1793839517
```

اسم فرع التطوير المطلوب:

```text
feature/universal-virtual-academy-mobile
```

1. أنشئ الفرع يدوياً من `lovable-sync-1793839517` في GitHub؛ محاولة إنشائه عبر اتصال GitHub المتاح رُفضت بصلاحية API مقدارها 403، لذلك لم أزعم أنه أُنشئ.
2. انسخ مجلدات `src/routes` و`services/virtual-academy` و`public/academy-assets` و`supabase/migrations` إلى جذر مستودع Digital Civic Link، دون استبدال أي ملف موجود.
3. أضف اعتماد Socket.IO للمتصفح من جذر المشروع:

   ```bash
   bun add socket.io-client@^4.8.3
   ```

   لا تستبدل `package.json` أو `bun.lock` بملفات UMES. Three.js وLiveKit Client وSupabase وReact موجودة بالفعل في المنصة، لذا لا تضف نسخاً ثانية منها.
4. طبّق `patches/academy-course-virtual-link.patch` لإظهار رابط إنشاء قاعة من صفحة تفاصيل الدورة. أو أضف الرابط إلى الموضع المكافئ يدوياً إذا تغيّر سياق الملف.
5. اترك TanStack Router يولد `src/routeTree.gen.ts` أثناء تشغيل أداة التطوير/البناء؛ لا تستبدل Route Tree يدوياً.
6. راجع Migration ثم طبّقها على مشروع Supabase المقصود.

## البيئة

### Frontend — في جذر Digital Civic Link

أضف إلى `.env.local` أو إعدادات نشر Frontend:

```dotenv
VITE_VIRTUAL_ACADEMY_API_URL=https://realtime.example.com
```

استخدم `VITE_SUPABASE_URL` و`VITE_SUPABASE_PUBLISHABLE_KEY` الموجودين أصلاً في المشروع؛ لا تنشئ قيماً موازية ولا تضع مفاتيح سرية تحت بادئة `VITE_`.

### Realtime Server — داخل الخدمة فقط

انسخ `services/virtual-academy/server/.env.example` إلى `.env` داخل مجلد الخدمة واملأ القيم من إعداداتك:

```dotenv
SUPABASE_URL=
SUPABASE_PUBLISHABLE_KEY=
LIVEKIT_API_KEY=
LIVEKIT_API_SECRET=
LIVEKIT_URL=wss://your-livekit-host
ALLOWED_ORIGINS=https://your-dcl-domain.example
PORT=8787
NODE_ENV=production
```

لا تستخدم `SUPABASE_SERVICE_ROLE_KEY` هنا؛ الخدمة تستخدم Publishable Key مع Access Token للمستخدم حتى تبقى استعلامات قاعدة البيانات خاضعة لـRLS. `LIVEKIT_API_SECRET` يبقى على الخادم فقط.

## التشغيل المحلي

من جذر المنصة:

```bash
bun install
bun add socket.io-client@^4.8.3
bun run dev
```

ومن نافذة منفصلة:

```bash
cd services/virtual-academy/server
npm install
cp .env.example .env
npm test
npm start
```

يجب أن يكون عنوان API في Frontend موجهاً إلى خدمة Node.js. لا تشغّل Socket.IO على وظيفة Serverless عادية؛ استخدم خدمة Node طويلة التشغيل (مثل VM أو حاوية أو منصة تدعم WebSocket مستمراً).

## النشر

- Frontend: نفس نشر Digital Civic Link الحالي (Vercel أو المستضيف المستخدم حالياً).
- Realtime Server: خدمة Node.js منفصلة تدعم WebSocket وSocket.IO، مع HTTPS/WSS وCORS بنطاقات دقيقة.
- LiveKit: LiveKit Cloud أو LiveKit Server متاح من الخدمة والمتصفح عبر WSS.
- Supabase: نفس مشروع Digital Civic Link؛ طبّق Migration بعد مراجعتها.
- أضف `VITE_VIRTUAL_ACADEMY_API_URL` إلى بيئة Frontend، وبقية مفاتيح الخدمة إلى البيئة السرية للخادم.

## الاختبارات

```bash
cd services/virtual-academy/server
npm test
```

لاختبار بناء المنصة بعد نسخ الملفات إليها:

```bash
bun run build
```

لا تتضمن الحزمة نتائج Build للمنصة الكاملة لأن ملفات المستودع لم تكن متاحة محلياً وقت التنفيذ، كما أن اتصال GitHub لم يسمح بإنشاء الفرع. نتائج الاختبارات الفعلية والقيود موضحة في `REPORT_AR.md`.
