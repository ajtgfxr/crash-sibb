> **مهم — إصدار لعبة التفاحة والمحفظة الموحدة:** اتبع `D1_UPDATE_AR.md` للحصول على ترتيب migrations `0008`–`0011` والأوامر الصحيحة لهذا الإصدار. لا تخلط أوامر إصدار أقدم مع التحديث الجديد.

# أوامر قاعدة بيانات D1

نفّذ الأوامر من داخل مجلد `crash_web`. تحتاج Node.js 20 أو أحدث، وnpm، وحساب Cloudflare.

## إنشاء قاعدة D1 على Cloudflare

```bash
npm install
npx wrangler login
npm run cf:db:create
```

انسخ UUID الذي يعرضه أمر الإنشاء، وافتح `wrangler.jsonc`. استبدل قيمة `database_id` التجريبية بالـUUID الحقيقي. احتفظ باسم القاعدة `cr` أو حدّث أسماء الأوامر إذا غيّرته.

## إنشاء الجداول على قاعدة Cloudflare

بعد تحديث `database_id`، طبّق ملفات الترحيل على القاعدة البعيدة:

```bash
npm run cf:db:migrate:remote
```

أنشئ حساب المدير في قاعدة Cloudflare. أدخل اسم المدير وكلمة مروره في الطرفية؛ كلمة المرور لا تظهر أثناء الكتابة:

```bash
npm run cf:admin:remote
```

انشر التطبيق بعد نجاح الترحيل وإنشاء المدير:

```bash
npm run cf:deploy
```

## اختبار قاعدة محلية منفصلة

قاعدة Wrangler المحلية لا تغيّر قاعدة Cloudflare ولا تنسخ بياناتها:

```bash
npm run cf:db:migrate:local
npm run cf:admin:local
npm run cf:dev
```

افتح `http://localhost:8787` لاختبار اللعبة. بيانات قاعدة Wrangler المحلية تُحفظ داخل `.wrangler/state/`، وهذا المجلد مستبعد من ZIP.

## تشغيل أوامر Wrangler مباشرة

هذه هي الأوامر المكافئة عند الحاجة:

```bash
npx wrangler d1 create cr
npx wrangler d1 migrations apply cr --local
npx wrangler d1 migrations apply cr --remote
npx wrangler d1 execute cr --local --command "SELECT name FROM sqlite_master WHERE type='table';"
npx wrangler d1 execute cr --remote --command "SELECT name FROM sqlite_master WHERE type='table';"
```

طبّق migrations قبل إنشاء حساب المدير. حدّث `database_id` قبل أي أمر بعيد. لا تستخدم أوامر `--remote` إذا لم تكن قد تحققت من حساب Cloudflare ومعرّف القاعدة.

## ملف قاعدة البيانات

ملفات D1 موجودة داخل `migrations/` وتُطبّق بالترتيب. `0001` ينشئ الجداول والمشغلات الأساسية، و`0002` ترحيل تاريخي للبذرة، و`0003_treasury_profit_only.sql` يفعّل محاسبة الخزنة الحالية. الخزنة الابتدائية **تريليون CR**؛ مكافأة الحساب الجديد **5,000 CR** تُصدر خارج الخزنة. الرهان المفتوح يُحتجز كـEscrow، والخسارة تضيف كامل الرهان للخزنة، والفوز يخصم من الخزنة صافي ربح اللاعب فقط.

عند تحديث قاعدة قديمة، نفّذ `npm run cf:db:migrate:remote` قبل `npm run cf:deploy`؛ لا تعدّل أو تحذف ملفات migrations التي سبق تطبيقها. ملف `D1_SETUP_FROM_ZERO.sql` بديل لإنشاء قاعدة فارغة يدويًا فقط، وهو يحذف الجداول والبيانات الموجودة، لذلك لا تستخدمه على قاعدة حقيقية فيها حسابات. بيانات SQLite المحلية المستخدمة مع `npm start` لا تُنقل تلقائيًا إلى D1.
