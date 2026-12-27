<h1 align="center"><img src="frontend/public/favicon.svg" width="56" alt=""><br>Поликлиника</h1>

<p align="center">Медицинская информационная система для амбулаторного приёма пациентов</p>

<p align="center">
  <img src="docs/badges/java.svg" alt="Java 17">
  <img src="docs/badges/spring-boot.svg" alt="Spring Boot 3.2.5">
  <img src="docs/badges/react.svg" alt="React 19">
  <img src="docs/badges/postgresql.svg" alt="PostgreSQL 16">
  <img src="docs/badges/docker.svg" alt="Docker Compose">
</p>

<p align="center">
  <a href="#возможности">Возможности</a> &nbsp; | &nbsp;
  <a href="#скриншоты">Скриншоты</a> &nbsp; | &nbsp;
  <a href="#архитектура">Архитектура</a> &nbsp; | &nbsp;
  <a href="#установка">Установка</a> &nbsp; | &nbsp;
  <a href="#документация">Документация</a>
</p>

![Вход в кабинет пациента по электронной почте и паролю](docs/screenshots/login.png)

## Возможности

<details><summary><strong>Кабинет пациента</strong></summary>

- Запись к врачу самостоятельно, по направлению или на повторный приём.
- Перенос и отмена записи.
- Лист ожидания и подтверждение предложенного времени.
- Заполнение опросника перед визитом.
- Просмотр заключений, назначений и результатов исследований в медицинской карте.
</details>

<details><summary><strong>Рабочее место врача</strong></summary>

- Расписание на день и история приёмов.
- Медицинская карта с выделенным эпизодом заболевания.
- Черновик заключения с возможностью продолжить приём после выхода.
- Направления на консультации, исследования и повторные приёмы.
- Конструктор опросников с историей версий и ответами пациентов.
</details>

<details><summary><strong>Регистратура</strong></summary>

- Поиск пациентов и оформление новых карт.
- Подбор свободного времени у врача.
- Запись, перенос и отмена приёмов.
- Добавление пациентов в лист ожидания и подбор времени по заявке.
</details>

<details><summary><strong>Администрирование</strong></summary>

- Управление учётными записями, ролями и специальностями врачей.
- Создание расписания на период с выбором дней недели и перерывов.
- Настройка квот для разных видов записи.
- Отчёты о загрузке врачей, длительности приёмов и листе ожидания.
- Журнал действий пользователей.
</details>

## Скриншоты

| Кабинет пациента | Регистратура |
| :---: | :---: |
| [![Ближайший приём и история лечения](docs/screenshots/patient.png)](docs/screenshots/patient.png) | [![Журнал записей пациентов](docs/screenshots/registrar.png)](docs/screenshots/registrar.png) |
| **Рабочий день врача** | **Опросники врача** |
| [![Расписание приёмов](docs/screenshots/doctor.png)](docs/screenshots/doctor.png) | [![Конструктор опросников](docs/screenshots/questionnaire.png)](docs/screenshots/questionnaire.png) |

<p align="center"><strong>Аналитика администратора</strong></p>

[![Отчёты о приёмах и загрузке врачей](docs/screenshots/analytics.png)](docs/screenshots/analytics.png)

## Архитектура

Кабинет пациента и портал сотрудников используют общий REST API. Spring Boot проверяет права доступа и обращается к PostgreSQL через Spring JDBC.

**Как проходит запись на приём**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/architecture-dark.svg">
  <img src="docs/architecture-light.svg" width="100%" alt="React отправляет POST /api/appointments. Spring Boot вызывает book_appointment в PostgreSQL, получает идентификатор записи и возвращает подтверждение пациенту.">
</picture>

Если два пациента одновременно выбирают одно время, PostgreSQL сохраняет только одну запись. Проверка квоты и бронирование проходят в одной транзакции.

Если запись отменяют, сервер резервирует время для первого подходящего пациента из листа ожидания. Если пациент отказывается или не успевает подтвердить запись, сервер предлагает время следующему в очереди.

Когда расписание меняется, сервер отправляет событие по WebSocket. Открытые кабинеты запрашивают свежие данные через API.

## Установка

Для запуска в Linux или WSL понадобятся Git, Docker Compose и OpenSSL.

```bash
git clone https://github.com/Tim4ik77/clinic.git
cd clinic
bash scripts/start.sh
```

| Интерфейс | Локальный адрес |
| --- | --- |
| Кабинет пациента | [localhost:18137](http://localhost:18137/) |
| Портал сотрудников | [localhost:18137/staff](http://localhost:18137/staff/) |

## Документация

- [Архитектура приложения](docs/architecture.md)
- [Развёртывание и конфигурация](docs/setup.md)
- [Структура базы данных](docs/architecture.md#база-данных)
- [Swagger UI](http://localhost:18137/swagger-ui.html) и [OpenAPI](http://localhost:18137/v3/api-docs) после запуска
- [Тестирование](docs/setup.md#проверки)
