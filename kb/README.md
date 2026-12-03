# Корпоративная база знаний

Веб-приложение для корпоративной базы знаний, управления
документами, компетенциями, тестированием и видеоматериалами.

## Технологии

- Python 3.12, WSGI, Gunicorn
- PostgreSQL 16
- HTML, CSS, JavaScript
- Docker и Docker Compose
- Nginx для HTTPS

## Структура проекта

- `app/` — серверная логика
- `static/` — пользовательский интерфейс
- `sql/` — схема базы данных и SQL-скрипты
- `deploy/` — конфигурации и инструменты развёртывания
- `tests/` — автоматизированные тесты
- `compose.yaml` — Docker Compose
- `.env.example` — шаблон переменных окружения

## Быстрый старт

### 1. Получение исходников

```bash
git clone https://github.com/gRasseye3d/kb-kk.git
cd kb-kk/kb
```

### 2. Настройка окружения

```bash
cp .env.example .env
```

Измените `DB_PASSWORD` на собственный длинный случайный пароль.

Не публикуйте `.env`. При использовании текущего
`DATABASE_URL` пароль должен быть совместим с форматом URL.

### Необязательная генерация вопросов через LLM

В локальном `kb/.env` задаётся только origin в `KB_LLM_BASE_URL`, например
`https://llm.example.invalid` (пример не является работающим сервисом).
Не добавляйте `/questions/generate`: сервер дописывает этот путь автоматически.
Логин/пароль в URL, другие пути, query и fragment не поддерживаются.
Compose передаёт настройку только приложению; адрес не задаётся браузером.
Пустое значение по умолчанию отключает генерацию, остальные функции КК доступны.
Реальный адрес сервиса и секреты в Git не включаются.

### 3. TLS-сертификаты

Для HTTPS необходимы файлы:

- `tls/cert.pem`
- `tls/key.pem`

Они не входят в репозиторий.

Для локальной разработки можно создать самоподписанный сертификат:

```bash
mkdir -p tls

openssl req -x509 -newkey rsa:3072 -nodes \
  -keyout tls/key.pem \
  -out tls/cert.pem \
  -days 30 \
  -subj "/CN=localhost"

chmod 600 tls/key.pem
```

Самоподписанный сертификат предназначен только для
локальной разработки.

### 4. Запуск

```bash
docker compose up -d --build
```

На новой пустой базе PostgreSQL схема из
`sql/schema_production.sql` устанавливается автоматически.

**Важно:** автоматическая инициализация выполняется только
при первом создании пустого PostgreSQL volume.

SQL-файл не является механизмом миграции существующей базы.

### 5. Создание первого администратора

Скрипт `deploy/create_admin.py` позволяет интерактивно
создать администратора с собственными учётными данными.

Перед запуском необходимо убедиться, что роль `admin`
существует в таблице `roles`, а таблица `users` пуста.

Создание роли в новой пустой базе:

```bash
docker compose exec -T db \
  psql -U kb_prod -d kb_prod \
  -c "INSERT INTO roles(code,name)
      VALUES('admin','Администратор')
      ON CONFLICT(code) DO NOTHING"
```

Затем:

```bash
docker compose exec app \
  python -m deploy.create_admin
```

Пароль вводится интерактивно, без отображения в терминале.
Минимальная длина — 12 символов.

Не запускайте первоначальную настройку на существующей
production-базе.

### 6. Открытие приложения

При стандартных настройках `.env.example`:

https://localhost:8443

Браузер предупредит о самоподписанном сертификате.

По умолчанию HTTPS доступен только через `127.0.0.1`.

## Безопасность

- Настоящие пароли и токены не должны попадать в Git.
- TLS-ключи и пользовательские файлы не публикуются.
- В репозитории находится только структура PostgreSQL,
  без реальных пользовательских записей.
- Для публичного развёртывания необходим действительный
  TLS-сертификат и отдельная проверка безопасности.
- Не используйте демонстрационные скрипты на рабочей базе.

## Проверки

Проверка конфигурации:

```bash
docker compose config --quiet
```

Сборка приложения:

```bash
docker compose build app
```

## Дополнительная документация

Каталог `deploy/poc/` содержит исторические инструменты
локального демонстрационного стенда. Некоторые команды
используют прежнюю структуру проекта и требуют адаптации.

Для нового развёртывания используйте корневой `compose.yaml`.

Здесь «корневой» означает корень приложения **`kb/`**, не корень репозитория.
Подготовка этой ветки не запускает сборку, сервисы, миграции или LLM-запросы.
Происхождение принятого кода и отличия упаковки: [../RELEASE.md](../RELEASE.md).
# Integration runtime prerequisites

Application UID/GID is `10001:10001`. On an explicitly selected DEV storage only,
prepare video/PDF directories for that account (never run against DEMO):
`chown 10001:10001 /srv/kb/uploads/videos` and
`chmod 755 /srv/kb/uploads/videos`; apply the same ownership to the selected
PDF directory. HLS is a read-only app mount. FFmpeg/worker в стек не входят.
Fresh empty databases use the explicit `sql/fresh_install.json` dependency order,
without seeds; restored databases are verified, not automatically migrated.
No bootstrap, seed, migrations or LLM calls run at app startup. Generation stays
disabled when `KB_LLM_BASE_URL` is unset. Existing restored data must not be
rewritten by test fixtures or initialization.
