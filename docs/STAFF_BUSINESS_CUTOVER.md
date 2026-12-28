# Staff business authority / безопасное переключение

Telegram — интерфейс: авторизованные запросы/подтверждения на сайте,
техническая сессия/черновик формы, доставка уже подготовленных сайтом
сообщений и вложений. Не вычисляет зарплаты, взыскания, рейтинги,
сроки повышения, покупки и напоминания.

## Правила и API

* /api/personnel/telegram/business/read: сервисный секрет + фактический
  Telegram ID, выбранный server_id, текущая подтверждённая привязка. Разделы:
  weekly_top, online_ranking, online_summary, promotion, purchase_quote,
  request_options, salary_tasks, discipline_tasks, attendance_issues,
  admin_summary. Браузер /business/history использует обычный вход и
  выбранный сервер, не сервисный секрет.
* Рейтинг: 8 включительных дней; округление вниз каждой дневной записи
  до минуты; минимум 1260 минут, активные должности до Админа. Если
  одинаковый ник руководитель на любом сервере, исключается везде;
  дубли по нику оставляют лучший сервер; сортировка онлайн ↓, ник, сервер.
  Из глобального TOP3: 0 участников — без призов; 1 — 3 место/100,
  2 — 2/150 и 3/100; >=3 — 1/200, 2/150, 3/100. Ранги не меняются при
  фильтрации прав. Понедельник 09:00 Berlin и позднее: сайт фиксирует первую
  успешную полную выборку за воскресенье. Просмотр иных дат — расчёт, не
  подтверждение выдачи. Нет игровых начислений или изменения прежних журналов.
* Зарплата за предыдущую Пн–Вс, 10 DC за полный суммарный час;
  понедельник с 09:00 Berlin, незавершённое начисление может повториться в
  течение недели. Старый ledger/cutoff и актуальная привязка обязательны.
  Изменённая сумма с причиной только после ручного подтверждения.
* Автоучёт использует прежний telegram_jobs.py: 3ч/день, лимиты 5/7/14/20/11
  (последний месячный), два одинаковых наблюдения недобора >=1ч,
  существующий иммунитет/проблема/позиция и 93-дневное окно. Бонус 5 дней
  по 5ч для Мл.Мод/Мод с перерывом, устник автоматически, выговор только
  после свежей проверки и ручного подтверждения. Прежние импортированные
  записи не пересчитываются. Период до смены должности — ручная проверка,
  закрытие не начисляет штрафы.
* /business/change (Telegram) и /business/manage (сайт): точный task_id,
  версия, salary_edit/approve, discipline_accept/decline, attendance_close;
  обычные права target-server, запрет самоуправления и изменения
  равного/старшего досье. Promotion_request — просроченный срок/отсутствие
  pending заявки, idempotency_key. Site purchase quote — exact Decimal,
  без округления; final domain mutation validates again. Helper cannot
  submit shop/check; Telegram shop/extra requests require all 7 answers +
  evidence and notes for issue. Site supplies instructions, limits/rewards.
* Site /business/tick: fair persistent cursor, max24 jobs/4 workers,
  нет фонового worker, lease и dedup по часу, существующий точный job ledger.
  External source sync остаётся /tick. Weekly reminders (Sun18/21; Mon<12),
  promotion/admin salary, discipline proposal, Monday crystal list идут через
  существующий durable recipient-scoped/quiet-hours outbox; pull повторно
  проверяет разрешения/статус. Backend не отправляет Telegram API сообщения.

## Порядок выпуска

1. Deploy site code and UI with STAFF_BUSINESS_AUTHORITY_ENABLED absent/false,
   STAFF_BUSINESS_BOOTSTRAP_ENABLED absent/false. Existing bot scheduler
   and APIs continue; preview ranking/online reads safe. Verify middleware.
2. Open ONLY STAFF_BUSINESS_BOOTSTRAP_ENABLED=true on site. Deploy new bot
   in migration/startup mode STAFF_BUSINESS_BOOTSTRAP=1 with existing runtime
   volume retained. No parallel legacy automation. Site imports encrypted
   accepted archive's historical notification dedup and batches from current
   old runtime: dedup keys, manual edited unpaid tasks, pending discipline
   proposals and attendance review intervals. Batch retries idempotent.
   Mismatching pending tasks conflict rather than silently paying/losing.
   Only explicit final=true sets durable business_bootstrap_done=1 and
   returns complete=true. Empty final still requires authorized transport.
3. Independently verify count-only bootstrap receipt and new bot readiness.
   Set site STAFF_BUSINESS_BOOTSTRAP_ENABLED=false, then enable
   STAFF_BUSINESS_AUTHORITY_ENABLED=true (same deployment allowed).
   Existing STAFF_TELEGRAM_AUTOMATION_ENABLED remains governing actual
   jobs, not newly enabled automatically. New authority tick requires complete
   bootstrap and closed bootstrap gate. Old /system/change and old
   salary/discipline job mutation intents are denied with authority on.
   Bot startup bootstrap flag off. Keep normal hourly wake.
4. Verify read-only /business/read weekly_top, account scope, site task list;
   observe scheduled tick and outbox metadata without sending test notices
   to real staff or modifying their balances. Actual hourly jobs are existing
   authorized automation, not verification mutations.
   Rollback first disable authority (old scheduler can resume only after
   checking completed site ledger), never replay a period. Keep archive/backup.

Railway variable changes may trigger redeploy; integrator verifies activation.
Do not apply unrelated staged configuration. No real data writes/deploy in tests.

## Остаточные интерфейсные функции

Bot retains formatting, keyboard navigation, draft/file collection, Telegram
attachment forwarding/retry, transport and delivery dedup; server validates
purchase/role/checklist and computes all amounts, eligibility, deadlines, ranking,
tasks, schedule and recipient intents. Previously generated game crystal logs
still manual records, never game transactions. Google login/nickname pending
owner review and one-time Telegram link remain existing authenticated workflow.
