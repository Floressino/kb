# kb-kk — база знаний и компетенции

Текущая интеграция новой БЗ (PDF-редактор, видео/HLS) и принятого модуля КК:
компетенции, тестирование, импорт/проверка вопросов и генерация через LLM.
Это не заявление о реализации всех пунктов ТЗ.

## Структура и точка входа

- **`kb/` — приложение**: `app/`, `static/`, `sql/`, `tests/`, `deploy/`.
- **`kb/compose.yaml`** — текущая конфигурация; команды выполняются из `kb/`.
- `kb/.env.example` — публичный шаблон. Настоящие `.env`, TLS, uploads и данные
  PostgreSQL не входят в репозиторий. Корневой `.env.example` — исторический.
- `docs/` сохранён из истории репозитория; ТЗ не является отчётом о готовности.

[Инструкция приложения](kb/README.md) · [Принятый код и упаковка](RELEASE.md) ·
[Происхождение](PROVENANCE.md) · [Ручная публикация владельцем](PUBLICATION.md).
Исторический `VERIFICATION.md` не описывает проверки этой ветки.
Исторический PoC `local.sh` не является текущим способом установки.

## Проверки без БД, сервисов и LLM

```sh
cd kb
node --experimental-vm-modules --test tests/frontend.test.mjs tests/import.frontend.test.mjs tests/editor.test.mjs tests/moderation.frontend.test.mjs
env -u DATABASE_URL PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests -p test_release_packaging.py -v
```

Установка/изменение БД и запуск сервисов требуют отдельного согласованного шага
на DEV. PostgreSQL/browser/PDF runtime-проверки при упаковке не выполняются.
Лицензия не добавлена: происхождение не означает разрешения на любое использование.
