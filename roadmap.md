# Dafter — Phase 04: Agent page as operations hub

## COMPLETED / CLOSED (do not modify without a new explicit request)
- [x] Orders table: order ID, products, shipping, paid, remaining, returned, last movement (values read from agent ledger, receipt orders, returns).
- [x] Receipts: each receipt with its orders, pieces, value, shipping and items.
- [x] Deliveries: real delivery records (order_deliveries + items), not a status filter.
- [x] Basic data tab: all stored agent fields + zones and shipping rates (active/expired).
- [x] /returns and /closings restored as working pages (pick agent → same components and RPCs as agent page).

- [x] Overview tab: order counts per status, custody pieces/value, receipts/deliveries/returns/closings counts, last closing, last ledger movement. (default tab)
- [x] Settlements tab: breakdown of every recorded closing (values, shipping, returns, payments, adjustments, carried, due, settled, remaining).
- [x] History tab: order_status_history for this agent's orders (status, settlement, return state, source, reason).

# Dafter — Phase 05: Returns system

## COMPLETED / CLOSED (do not modify without a new explicit request)
- [x] Return pop-up window: after choosing beneficiary + order, return entry opens in a dialog showing product, price, original, delivered, returned before (custody / after delivery separately), available, received now; manual value for partial; same dafter_create_return RPC.
- [x] Reports/stats/dashboard: verified — return value from agent_ledger, order statuses, custody & stock from inventory_effects, sales return in dashboard via operations; added counts of custody vs after-delivery returns to delivery stats.

## Open
- [x] AI chat access: chat snapshot now includes agents + balances, last 200 orders, last 200 returns, current agent custody (read-only). COMPLETED / CLOSED.

## Phase 06 — التقفيل والتسويات
- [x] حفظ تفاصيل التقفيل (مرتجع كلي/جزئي، خصومات، غرامات، تسويات، تحصيلات، مدفوعات) — COMPLETED / CLOSED
- [x] عكس آخر تقفيل + عكس قيد واحد خاطئ بقيد معاكس موثق — COMPLETED / CLOSED
- [x] شحن على الراسل (تعويض كامل/نص/حسب الاتفاق في نافذة المرتجع) — COMPLETED / CLOSED
- [x] تسويات أخرى كنوع مستقل (تزيد/تقلل، قابلة للعكس، سطر مستقل في التقفيل) — COMPLETED / CLOSED
- [x] فصل "شحن على الراسل" عن "حصة المندوب من شحن المرتجع" في معاينة التقفيل وتفاصيله — COMPLETED / CLOSED
- [x] سجل التقفيلات في تبويب التقفيل: المرحّل، الحالة (معتمد/معكوس + السبب)، تفاصيل كل قيد من قاعدة البيانات — COMPLETED / CLOSED
- [x] رسائل الأخطاء: إزالة فحوص الواجهة المكررة وإظهار رسالة قاعدة البيانات كاملة؛ منع عكس حركة داخلة في تقفيل معتمد برسالة واضحة — COMPLETED / CLOSED

## Phase 07 — حالات الطلب وسجل التاريخ (Open — awaiting user choice of start)
- [x] (COMPLETED) فصل واضح لحالات الواجهة (تسليم / مؤجل / مرتجع لم يُستلم / تم استلام المرتجع / جزئي لم يُستلم / تم استلام الجزئي) عبر حالة تشغيل + حالة مرتجع + حالة استلام المرتجع + حالة التسوية
- [x] سجل الحالة: اسم المستخدم + تسميات عربية + الوقت (صفحة الطلب وتبويب سجل المندوب) — COMPLETED
- [x] (COMPLETED) واجهة موحدة لتعديل الحالة في /orders
- [x] (COMPLETED) المرتجع الجزئي: إدخال يدوي لعدد القطع المرتجعة + المبلغ الذي حصّله المندوب، مع أثر على المخزن والمال

## Phase 08 — العمليات والمخزون والبيانات التاريخية (Open — audit done, awaiting user choice of start)
- [x] /operations: البيع ومرتجع البيع والتحصيل مخفية من قائمة الأنواع (سطر 843) — لكن بقايا منطقها ما زالت في الصفحة
- [ ] تنظيف /operations من منطق البيع/مرتجع البيع/التحصيل (بدون لمس الجداول أو create_operation)
- [ ] قرار البيانات التاريخية: goods_transactions (5 سجلات قديمة) تُجمع مع inventory_effects في المنتجات والرئيسية — خطر تكرار
- [ ] View/RPC في القاعدة للمخزون: مخزن / عهدة لكل مندوب / إجمالي / داخل / خارج / مرتجع / تالف / تسويات
- [ ] نقل حسابات المخزون من الواجهة (المنتجات، الرئيسية) إلى القاعدة

## Phase 08 — العمليات والمخزون والبيانات التاريخية
- [x] /operations: إخفاء البيع ومرتجع البيع والتحصيل من عميل من الإنشاء والفلتر والقائمة (بدون حذف أي بيانات أو تعديل create_operation) — COMPLETED / CLOSED
- [x] فحص التاريخ: goods_transactions جدول قديم منفصل غير مرتبط بـ inventory_effects؛ كمياته (9 و160) تطابق رصيد أول المدة فكانت تتكرر — تُعرض الآن منفصلة كـ"حركة قديمة" ولا تُضاف للرصيد. لم يُحذف أو يُنقل شيء — COMPLETED / CLOSED
- [x] Views في قاعدة البيانات: inventory_product_summary (مخزن/عهدة/إجمالي/داخل/خارج/مرتجع/تالف/تسويات) و inventory_agent_custody (عهدة كل مندوب)؛ صفحة المنتجات والرئيسية وصفحة المندوب تقرأ منها — COMPLETED / CLOSED

## Phase 09 — Import Pipeline
- [x] نص حر (واتساب): كل طلب كتلة بسطر فارغ؛ استخراج الاسم/الهاتف/المنطقة/المنتج/الكمية/السعر/العنوان تلقائيًا ثم المطابقة والتصحيح — COMPLETED / CLOSED
- [x] PDF: تجميع الأسطر بتسامح رأسي وفصل الأعمدة بالفراغات، ثم تحليل جدولي أو نص حر — COMPLETED / CLOSED
- [x] اختلاف الكتابة: مطابقة تقريبية (توحيد الهمزات/التاء/ال التعريف + تقريب حرفي) للمنتج والمنطقة، اقتراح فقط وعند تطابق وحيد — COMPLETED / CLOSED
- [x] سجل الاستيراد: آخر 20 دفعة داخل نافذة الاستيراد (الملف، التاريخ، الإجمالي/الناجح/الفاشل، أسباب الفشل) — COMPLETED / CLOSED
- [x] الاختبار: التحليل والمطابقة مختبرة بنص حقيقي؛ الإنشاء يستخدم dafter_create_order و dafter_register_import_batch بدون تغيير — COMPLETED / CLOSED (اختبار الاعتماد من المتصفح غير متاح بسبب عدم إمكانية الدخول الآلي)
