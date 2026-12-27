# Поликлиника

Пациент записывается на приём, врач ведёт историю лечения, регистратура управляет записями, а администратор составляет расписание. Если время освобождается, система предлагает его первому подходящему пациенту из листа ожидания.

![Рабочий день врача с расписанием приёмов](docs/screenshots/doctor.png)

[Все скриншоты](docs/screenshots/README.md) | [Устройство системы](docs/architecture.md) | [Запуск и тесты](docs/setup.md)

## Быстрый запуск

В Linux или WSL с Docker Compose и OpenSSL выполните из корня проекта

```bash
bash scripts/start.sh
```

При первом запуске скрипт создаёт локальный `.env`. В новой базе для входа используется пароль из строки `DEMO_PASSWORD`.

| Кабинет | Учётная запись |
| --- | --- |
| [Пациент](http://localhost:18137/) | `patient1@example.com` |
| [Сотрудники](http://localhost:18137/staff/) | `doctor1`, `registrar`, `admin` |

**Стек** Java 17, Spring Boot, PostgreSQL 16, React 19, Vite и WebSocket.
