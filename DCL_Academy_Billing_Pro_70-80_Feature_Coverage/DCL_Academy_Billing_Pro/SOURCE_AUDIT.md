# تدقيق المصادر ونطاق إعادة الاستخدام

تمت مراجعة البنية المنشورة للمستودعين:

1. `suleymansurucu/stripe-supabase-subscription-kit`
   - بنية React + Supabase Edge Functions + PostgreSQL RLS.
   - README يصف 14 وظيفة Edge Functions، checkout، الاشتراكات، التجارب، تغيير الخطة، الإيقاف، الإلغاء، الفواتير، تحديث وسيلة الدفع، customer portal وwebhooks.
   - الحزمة الحالية لا تنسخ ملفات TypeScript أو SQL أو JSX أو migrations من هذا المستودع. تمت إعادة كتابة التدفق بشكل مستقل وباستخدام نماذج بيانات خاصة بالأكاديمية.
   - لا يوجد ملف LICENSE في قائمة ملفات جذر المستودع التي فُحصت؛ لذلك لم يُعاد استخدام أي مقطع من مصدره البرمجي.

2. `kasimmj/iraq-pay`
   - README يعلن SDK موحداً لمزودي ZainCash وFIB وAsiaCell Cash وFastPay وQi Card وSwitch وNass Wallet، ويصف webhooks، refunds، splits، recurring، sandbox ولوحة تحكم.
   - شجرة ملفات الفرع `main` التي تمت مراجعتها تعرض README وdocs وpackage.json وLICENSE وملفات GitHub، ولا تعرض `src/` أو `dist/` أو ملفات تنفيذية للـ SDK، رغم أن package.json يشير إلى `dist/index.js`.
   - المستودع يذكر MIT؛ لم يُنسخ منه كود SDK لأن شيفرة SDK التنفيذية لم تكن موجودة في الشجرة المفحوصة. تمت إعادة بناء واجهة adapter مستقلة.

3. مشروع DCL
   - الفرع المفحوص: `lovable-sync-1793839517`.
   - توجد الأكاديمية عبر `src/lib/academy.ts` وصفحات `src/routes/academy.*`، والتسجيل الحالي يستخدم RPC `enroll_course`.
   - الحزمة تضيف جداول أسعار وفوترة منفصلة ولا تستبدل ملفات `src/lib/academy.ts` أو الصفحات الأصلية.

## الروابط الأصلية

- Stripe kit: https://github.com/suleymansurucu/stripe-supabase-subscription-kit
- Iraq-Pay: https://github.com/kasimmj/iraq-pay
- DCL branch: https://github.com/jhdgjdrjcdf-sketch/digital-civic-link/tree/lovable-sync-1793839517
- Qi Card API: https://developers-gate.qi.iq/docs/
- ZainCash API: https://docs.zaincash.iq/

هذه الحزمة ليست fork ولا mirror ولا إعادة نشر لأي من المشروعين. التشابه المطلوب هو في الوظائف المعمارية فقط.


## التحقق من وثائق المزودين

- Qi Card REST v2.0.4: تم التحقق من Create Payment وGet Payment Status وRefund Payment وRSA-SHA256 Webhook. إنشاء الدفع يعتمد hosted `formUrl`، ويجب عدم الوثوق بصفحة العودة من دون webhook أو استعلام حالة موثوق.
- ZainCash Gateway v2: تم التحقق من OAuth2 وtransaction init/inquiry/reverse وJWT-HS256؛ webhook body يحمل `webhook_token` ويدمج بيانات المعاملة تحت claims.data، ويستخدم `eventId` للتكرار. توضح الوثائق أن إعداد webhook يعمل في الإنتاج فقط ولا يعمل في UAT.

مراجع الوثائق المباشرة:
- Qi Create Payment: https://developers-gate.qi.iq/docs/api-endpoints/create-payment
- Qi Get Payment Status: https://developers-gate.qi.iq/docs/api-endpoints/get-payment-status
- Qi Refund Payment: https://developers-gate.qi.iq/docs/api-endpoints/refund-payment
- Qi Webhook Verification: https://developers-gate.qi.iq/docs/webhook-guide/message-verification
- ZainCash v2: https://docs.zaincash.iq/


## إضافات تدقيق الأمان قبل الحزمة النهائية

- تمت مراجعة ترحيل DCL `20261015090000_security_hardening.sql`: صلاحيات `INSERT/UPDATE` المباشرة على `course_enrollments` مسحوبة من دور authenticated؛ لذلك لا تستبدل الحزمة هذه الحماية.
- دالة فحص الاستحقاق الداخلية `academy_user_has_course_access` أصبحت متاحة لـ `service_role` فقط، ولا تكشف حالة وصول مستخدم آخر للمستخدمين العاديين.
- حالة الدفع من Qi Card تُراجع بعد تحقق RSA أيضاً عبر Get Payment Status، مع مقارنة amount وcurrency من رد المزود.
- رد المزود لا يُقبل عند غياب المبلغ أو العملة؛ لا يجري ملء القيم الناقصة من المبلغ المتوقع محلياً.
- السعر المعطل لا يتحول إلى دورة مجانية: لا يسمح التسجيل أو إنشاء طلب شراء إلى أن يعيد المدير تفعيل السعر.
