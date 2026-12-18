# تحديث Crash Sibb — لعبة التفاحة والمحافظ الافتراضية

هذه النسخة مخصصة للمحاكاة بأرصدة افتراضية فقط. لا توجد بوابة دفع أو إيداع أو سحب أموال حقيقية.
قيمة `real` داخل قاعدة البيانات اسم تقني قديم للوضع ذي المحفظة الافتراضية الموحدة؛ الواجهة تعرضه باسم **محاكاة موحدة**.

## قبل التنفيذ
1. افتح مجلد المشروع الذي يحتوي على `wrangler.jsonc`.
2. تأكد أن قاعدة D1 الحالية طبّقت migrations من `0001` إلى `0007`.
3. خذ نسخة احتياطية قبل أي تعديل:

```bash
npx wrangler d1 export cr --remote --output=backup-before-apple-and-wallet.sql
```

## التحديثات الجديدة بالترتيب

| الملف | الوظيفة |
|---|---|
| `0008_apple_of_fortune.sql` | إنشاء لعبة التفاحة، رصيد تدريب مستقل لها، وسجل الجولات |
| `0009_play_modes.sql` | حفظ وضع اللعب على الحساب وكل جولة، وفصل إحصائيات التدريب والمحاكاة الموحدة |
| `0010_unified_simulation_wallet.sql` | إنشاء محفظة افتراضية واحدة مشتركة بين اللعبتين وسجل عمليات غير قابل للتعديل أو الحذف |
| `0011_mode_aware_crash_accounting.sql` | توجيه خصم وإضافة رصيد الطيارة للمحفظة المختارة، مع حماية قواعد التسوية |

## تطبيق التحديث

```bash
npx wrangler d1 migrations apply cr --remote
```

للتجربة محليًا قبل النشر:

```bash
npx wrangler d1 migrations apply cr --local
npm run cf:dev
```

**لا تنفّذ ملفات SQL يدويًا ثم تشغّل migrations عليها مرة ثانية.** Wrangler يسجل الملفات التي طبّقها، لذلك استخدم مسار migrations المعتاد.

## التحقق بعد التطبيق

```bash
npx wrangler d1 execute cr --remote --command "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('apple_wallet','apple_games','real_wallet','real_ledger') ORDER BY name;"
npx wrangler d1 execute cr --remote --command "SELECT name FROM pragma_table_info('users') WHERE name='play_mode';"
npx wrangler d1 execute cr --remote --command "SELECT name FROM pragma_table_info('bets') WHERE name='mode';"
npx wrangler d1 execute cr --remote --command "SELECT name FROM pragma_table_info('apple_games') WHERE name='mode';"
```

المتوقع: أربعة جداول جديدة/مستخدمة (`apple_wallet`, `apple_games`, `real_wallet`, `real_ledger`) وثلاثة أعمدة وضع (`users.play_mode`, `bets.mode`, `apple_games.mode`).

## النشر

```bash
npm run cf:deploy
```

## قواعد الأرصدة

- **تجريبي الطيارة:** `users.credits_milli`.
- **تجريبي التفاحة:** `apple_wallet.balance_milli`، مستقل عن الطيارة.
- **المحاكاة الموحدة:** `real_wallet.balance_milli`، رصيد افتراضي واحد تستخدمه اللعبتان.
- لا توجد أي معاملة مالية حقيقية. شاشة المحفظة صفحة تجهيزية فقط.
- عائد المحاكاة الموحدة النظري في اللعبتين 70% (هامش نظري 30%). التدريب أكثر تساهلًا: التفاحة 82%، والطيارة تتضمن مكافأة تدريب على العوائد الناجحة. هذه قيم رياضية نظرية وليست ضمانًا لنتيجة جولة فردية.

## متابعة إحصائيات اللعبتين

من لوحة الأدمن ← إحصائيات الألعاب:
- اختَر الطيارة أو التفاحة أو الكل.
- اختَر التدريب أو المحاكاة الموحدة أو الكل.
- حدّد الفترة الزمنية.
- راجع عدد الجولات واللاعبين والرهانات والمدفوعات وصافي نتيجة المحاكاة.
- إحصائيات التفاحة تتضمن فصلًا حسب مستوى الصعوبة.

## استعلامات متابعة

```sql
-- الطيارة: إحصائيات حسب الوضع
SELECT mode, COUNT(*) AS rounds,
       SUM(stake_milli)/1000.0 AS staked,
       SUM(payout_milli)/1000.0 AS paid,
       SUM(stake_milli-payout_milli)/1000.0 AS platform_net
FROM bets
WHERE status IN ('CASHED_OUT','LOST')
GROUP BY mode;

-- التفاحة: إحصائيات حسب الوضع والصعوبة
SELECT mode, bombs, COUNT(*) AS games,
       SUM(stake_milli)/1000.0 AS staked,
       SUM(payout_milli)/1000.0 AS paid,
       SUM(stake_milli-payout_milli)/1000.0 AS platform_net
FROM apple_games
WHERE status IN ('CASHED','LOST')
GROUP BY mode,bombs
ORDER BY mode,bombs;

-- أرصدة المحاكاة الموحدة وسجلها
SELECT w.user_id, w.balance_milli/1000.0 AS balance,
       COALESCE(SUM(l.amount_milli),0)/1000.0 AS ledger_total,
       (w.balance_milli-COALESCE(SUM(l.amount_milli),0))/1000.0 AS difference
FROM real_wallet w
LEFT JOIN real_ledger l ON l.user_id=w.user_id
GROUP BY w.user_id;

-- عدد الألعاب النشطة التي يجب ألا يتجاوز عددها لعبة تفاحة واحدة لكل لاعب
SELECT user_id,COUNT(*) AS active_games
FROM apple_games WHERE status='ACTIVE'
GROUP BY user_id;
```

## تنبيه التوافق
هذه migrations تفترض أن قاعدة البيانات لديها بالفعل المخطط الأساسي `0001` إلى `0007` الخاص بهذه النسخة. إذا كانت قاعدة البيانات على إصدار أقدم أو تم تطبيق ملفات `0100` أو `0101` أو `0102` من حزمة Claude السابقة، **لا تطبق التحديث قبل مقارنة سجل migrations** لتجنب تكرار الأعمدة والجداول.
