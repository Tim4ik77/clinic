# Запуск и обслуживание

Все команды выполняются из корня проекта в Bash. Для первого запуска следуйте [инструкции в README](../README.md#установка).

PostgreSQL выполняет `db/install.sql` только при создании пустого тома `clinic-data`. Для остановки используйте `docker compose stop`, для повторного запуска `docker compose start`. Журнал приложения открывается командой `docker compose logs -f app`.

## Первый вход

Пациент может зарегистрироваться на [главной странице](http://localhost:18137/). Для проверки готовых профилей используйте почту `patient1@example.com` или войдите на [странице сотрудников](http://localhost:18137/staff/) под логином `doctor1`, `registrar` или `admin`. Пароль для первого входа указан в локальном файле `.env` в строке `DEMO_PASSWORD`.

При первом запуске система создаёт две смены на дату через неделю после установки. Если смены уже прошли, войдите как администратор и создайте смены в разделе «Расписания».

При первом запуске скрипт сохраняет пароль PostgreSQL, ключ JWT и пароль готовых профилей в локальном файле `.env`. Повторный запуск оставляет этот файл без изменений.

Система применяет `DEMO_PASSWORD` только при создании учётных записей. Изменение этой переменной не меняет пароли существующих пользователей.

## Проверки

Запустите приложение, затем выполните команду в Linux или WSL с Python 3 и curl.

```bash
bash scripts/acceptance.sh
```

Скрипт создаёт временную базу и контейнер, проверяет миграции, регистрацию, разграничение доступа, версии опросников и одновременную запись 200 пациентов на одно время. По завершении он удаляет тестовое окружение.

Отдельно можно выполнить [проверки API](../scripts/smoke.py) и [проверки доступа](../scripts/security_checks.py) на базе с исходным набором данных.

```bash
export DEMO_PASSWORD="$(sed -n 's/^DEMO_PASSWORD=//p' .env)"
BASE_URL=http://localhost:18137 python3 scripts/smoke.py
BASE_URL=http://localhost:18137 python3 scripts/security_checks.py
```

## HTTPS и резервные копии

Чтобы включить Caddy и автоматические резервные копии, запустите `docker compose up -d https backup`.

Интерфейс с TLS доступен [на порту 18447](https://localhost:18447/). Caddy создаёт локальный
центр сертификации в томе `clinic-tls`. Браузер может предупредить о недоверенном
сертификате. Системное хранилище доверенных сертификатов не изменяется.
Проверить HTTPS из Ubuntu с указанием конкретного сертификата можно так.

```bash
docker compose cp https:/data/caddy/pki/authorities/local/root.crt /tmp/clinic-root.crt
curl --cacert /tmp/clinic-root.crt https://localhost:18447/
```

Контейнер `backup` создаёт архив PostgreSQL при старте и каждые 23 часа
работы. Архивы хранятся в `backups/`, автоматически не удаляются. Для
восстановления укажите путь к архиву. Скрипт создаёт отдельную базу и
выводит её имя. Исходная база сохраняется.

```bash
docker compose exec -T backup sh /backup.sh once
bash scripts/restore.sh "$(ls -t backups/*.dump | head -1)"
```

## Обновление существующей базы

В новой базе все изменения включены в `db/install.sql`. Для уже существующей
базы предыдущей версии сначала сохраните резервную копию. Затем выполните
миграции и пересоберите сервисы. Вторая миграция сохраняет профили и медицинские данные.
Для профилей пациентов из начального набора данных миграция использует адреса в домене `example.com`.
Если в старой базе есть другие пациенты с логинами, не похожими на почтовые адреса,
сначала уточните их почту и замените старые логины на реальные адреса. При неподходящих
или повторяющихся адресах миграция отменяется.

```bash
docker compose exec -T db psql -U clinic -d clinic -f /docker-entrypoint-initdb.d/upgrades/01_clinic.sql
docker compose exec -T db psql -U clinic -d clinic -f /docker-entrypoint-initdb.d/upgrades/02_patient_email.sql
docker compose exec -T db psql -X -U clinic -d clinic -f /docker-entrypoint-initdb.d/upgrades/03_visits.sql
docker compose exec -T db psql -X -U clinic -d clinic -v ON_ERROR_STOP=1 -f /docker-entrypoint-initdb.d/upgrades/04_episode_appointments.sql
docker compose exec -T db psql -X -U clinic -d clinic -f /docker-entrypoint-initdb.d/upgrades/05_important_notifications.sql
docker compose up -d --build
bash scripts/acceptance.sh
```

## Запуск без Docker

Понадобятся PostgreSQL 16, Java 17, Maven, Node.js 22.12 или новее и npm. Для установки схемы нужны права на создание расширения `btree_gist`. В примере локальный сервер PostgreSQL слушает порт 55432.

```bash
export POSTGRES_URL='jdbc:postgresql://localhost:55432/clinic'
export POSTGRES_USERNAME='postgres'
read -rs -p 'Пароль PostgreSQL ' POSTGRES_PASSWORD
export POSTGRES_PASSWORD
export DEMO_PASSWORD="$(openssl rand -hex 12)"
export JWT_SECRET="$(openssl rand -hex 48)"
export SERVER_PORT=18137
createdb -h localhost -p 55432 -U postgres clinic
psql -h localhost -p 55432 -U postgres -d clinic -v ON_ERROR_STOP=1 -f db/install.sql
bash scripts/build.sh
java -jar backend/target/polyclinic-backend-0.0.1-SNAPSHOT.jar
```

Для отдельного запуска интерфейса см. [frontend/README.md](../frontend/README.md). Параметры Spring перечислены в [application.yml](../backend/src/main/resources/application.yml).

## Заполнение пустой базы вымышленными данными

Для новой базы без тестовых аккаунтов примените по порядку `db/stage2/sql/install.sql` и `db/stage3/install.sql`, пропустив `05_seed.sql`. Установите Python-пакет `bcrypt` и выполните из корня проекта в Bash

```bash
mkdir -p backups
umask 077
python3 scripts/populate_clinic.py backups/accounts.csv > backups/people.sql &&
psql "${POSTGRES_URL#jdbc:}" -U "$POSTGRES_USERNAME" -X -v ON_ERROR_STOP=1 -f backups/people.sql
```

Скрипт создаёт 200 пациентов, 24 врача по 12 специальностям, администратора, регистратора и смены на ближайшие две недели. Адреса example.com вымышлены. Файл `backups/accounts.csv` содержит индивидуальные пароли в открытом виде. Храните его локально. Скрипт отказывается перезаписывать CSV или добавлять данные в непустую таблицу пользователей.
