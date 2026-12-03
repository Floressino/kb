# New KB + КК: review gate

Base: `f87bd2268fa26e90324aaf2e59773bbfe01b24eb`.
The accepted dirty KK code is ported only into isolated KK modules and shared
integration hooks. PDF sanitization/editor/rendering and video/HLS remain owned
by the new KB. `router.unique_object` and strict JSON serialization are required
by the existing question-import validation contract.

Fresh empty databases use `sql/fresh_install.json`, with no seeds:
base → sessions → testing → review → rate limits → video → video limit →
PDF (`09`) → question imports (`10`) → article competency (`11`).
`schema_production.sql` is generated from that exact seedless order on DEV.
Never glob migrations, run this sequence on a restored DB, or execute bootstrap
helpers at app startup. The restored DEMO schema already has these additions;
runtime upgrade is a verified **NO-OP**, not historical migration reapplication.

## Existing DEV service update required after independent review

Keep the existing DB container, old `kb_prod`, existing TLS certificates, LAN
address/port, cookie name, and original uploads for rollback.
Use the separately restored new database and isolated uploads directory.
The candidate app needs PDF/video writable mounts for UID 10001 and HLS read-only.
Existing TLS service needs the candidate nginx config and **PDF read-only mount**,
alongside the selected video/HLS mounts. The nginx diff is only the new protected
PDF internal alias. Mount changes require recreation of the same TLS service;
do not create another stack/port or touch the DB service.

Run `nginx -t` against the staged config before the agreed TLS update.
Leave `KB_LLM_BASE_URL` explicitly empty on DEV; retain its old effective value
only in the private rollback backup. Do not use a fake upstream for app smoke.
No app/TLS switch is authorized by this document.

## Smoke/data discipline

GET is not assumed read-only. Inspect the handler and its dependencies before
calling an authenticated path on acceptance data. New tests, POST flows, expired
assignment/attempt checks and uploads run only on guarded `kb_it_*` scratch DBs,
not on the DEMO-derived acceptance DB. Preserve copied sessions, historical
revisions, attempts, snapshots, role assignments and NULL deadlines unchanged.
Compare all 60 acceptance table counts/fingerprints before and after any smoke.
SQL suites additionally require a per-run 48-hex `KB_IT_DATABASE_TOKEN` matching
the selected database comment `kb_kk_disposable_test:<token>`, and reject the
explicit live/acceptance DB names. Provision this marker only on a new scratch
database; do not label a live database as disposable. Concurrency suites also
require `KB_IT_CONCURRENCY=1`. Tokens/DSNs belong in private operator env files,
never in source, image layers or command output.
