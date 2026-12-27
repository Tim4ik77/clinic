package com.example.polyclinic.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
public class DemoDataInitializer implements SmartInitializingSingleton {
    private static final String PLACEHOLDER = "DEMO_ONLY_NOT_A_VALID_PASSWORD_HASH";

    private final JdbcTemplate jdbc;
    private final PasswordEncoder passwordEncoder;
    private final String demoPassword;

    public DemoDataInitializer(JdbcTemplate jdbc, PasswordEncoder passwordEncoder,
                               @Value("${app.demo.password:}") String demoPassword) {
        this.jdbc = jdbc;
        this.passwordEncoder = passwordEncoder;
        this.demoPassword = demoPassword;
    }

    @Override
    @Transactional
    public void afterSingletonsInstantiated() {
        String usersTable = jdbc.queryForObject("SELECT to_regclass('clinic.users')::text", String.class);
        if (usersTable == null) {
            throw new IllegalStateException("""
                    Схема clinic не найдена. Установите базу:
                    psql "$POSTGRES_URL" -f db/install.sql
                    """);
        }
        var extensionColumn = jdbc.queryForList("""
                SELECT column_name FROM information_schema.columns
                WHERE table_schema = 'clinic' AND table_name = 'questions' AND column_name = 'question_type'
                """, String.class);
        if (extensionColumn.isEmpty()) {
            throw new IllegalStateException("Не применена миграция db/stage3/10_extensions.sql");
        }

        jdbc.update("""
                UPDATE clinic.users SET display_name = 'Администратор'
                WHERE login = 'admin' AND (display_name IS NULL OR display_name = '')
                """);
        jdbc.update("""
                UPDATE clinic.users SET display_name = 'Сотрудник регистратуры'
                WHERE login = 'registrar' AND (display_name IS NULL OR display_name = '')
                """);

        Boolean pending = jdbc.queryForObject(
                "SELECT EXISTS(SELECT FROM clinic.users WHERE password_hash = ?)", Boolean.class, PLACEHOLDER);
        if (!Boolean.TRUE.equals(pending)) return;
        if (demoPassword.isBlank()) {
            throw new IllegalStateException("Для создания учётных записей задайте DEMO_PASSWORD");
        }
        jdbc.update("UPDATE clinic.users SET password_hash = ? WHERE password_hash = ?",
                passwordEncoder.encode(demoPassword), PLACEHOLDER);
    }
}
