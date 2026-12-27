package com.example.polyclinic.service;

import com.example.polyclinic.dto.Requests;
import com.example.polyclinic.exception.ApiException;
import com.example.polyclinic.security.JwtService;
import com.example.polyclinic.security.LoginRateLimiter;
import com.example.polyclinic.security.UserDirectory;
import com.example.polyclinic.security.UserPrincipal;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class AuthService {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final char[] TEMPORARY_PASSWORD_ALPHABET =
            "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789".toCharArray();

    private static final String PENDING = """
            u.role = 'patient' AND NOT u.is_blocked
            AND NOT EXISTS (SELECT FROM clinic.patients WHERE user_id = u.id)
            """;
    private static final String EXPIRED = "u.created_at <= now() - interval '24 hours'";
    private static final String DELETE_EXPIRED = "DELETE FROM clinic.users u WHERE " + PENDING + " AND " + EXPIRED;

    private final JdbcTemplate jdbc;
    private final UserDirectory users;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final DbRoutines routines;
    private final AuditService audit;
    private final LoginRateLimiter rateLimiter;

    public AuthService(JdbcTemplate jdbc, UserDirectory users, PasswordEncoder passwordEncoder,
                       JwtService jwtService, DbRoutines routines, AuditService audit,
                       LoginRateLimiter rateLimiter) {
        this.jdbc = jdbc;
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.routines = routines;
        this.audit = audit;
        this.rateLimiter = rateLimiter;
    }

    public Map<String, Object> login(Requests.Login request, String clientAddress) {
        return authenticate(request.login().trim(), request.password(), clientAddress, false);
    }

    public Map<String, Object> loginPatient(Requests.PatientLogin request, String clientAddress) {
        return authenticate(normalizeEmail(request.email()), request.password(), clientAddress, true);
    }

    static String normalizeEmail(String email) {
        return email.trim().toLowerCase(java.util.Locale.ROOT);
    }

    private Map<String, Object> authenticate(String identifier, String password, String clientAddress, boolean patient) {
        String rateKey = clientAddress + (patient ? "|patient|" : "|staff|") + identifier.toLowerCase(java.util.Locale.ROOT);
        rateLimiter.check(rateKey);
        String invalid = patient ? "Неверная почта или пароль" : "Неверный логин или пароль";
        String lookup = patient ? "email = ? AND role = 'patient'" : "login = ? AND role <> 'patient'";
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT id, password_hash, is_blocked FROM clinic.users WHERE " + lookup, identifier);
        if (rows.isEmpty()) {
            rateLimiter.failure(rateKey);
            throw ApiException.unauthorized(invalid);
        }
        Map<String, Object> row = rows.get(0);
        boolean blocked = Boolean.TRUE.equals(row.get("is_blocked"));
        if (blocked) {
            rateLimiter.failure(rateKey);
            throw ApiException.forbidden("Учётная запись заблокирована");
        }
        String hash = String.valueOf(row.get("password_hash"));
        if (!passwordEncoder.matches(password, hash)) {
            rateLimiter.failure(rateKey);
            throw ApiException.unauthorized(invalid);
        }
        Long userId = ((Number) row.get("id")).longValue();
        UserPrincipal principal = users.load(userId);
        if (principal == null) {
            rateLimiter.failure(rateKey);
            throw ApiException.unauthorized("Пользователь не найден");
        }
        rateLimiter.success(rateKey);
        if (patient && principal.getPatientId() == null) {
            if (jdbc.update(DELETE_EXPIRED + " AND u.id = ?", userId) > 0) {
                throw ApiException.unauthorized("Срок регистрации истёк. Зарегистрируйтесь заново.");
            }
            return pending(userId, principal.getTokenVersion());
        }
        audit.logAs(principal.getUserId(), principal.getLogin(), "LOGIN", "users", principal.getUserId(), null);
        return session(principal);
    }

    @Transactional
    public Map<String, Object> logout(UserPrincipal principal) {
        if (principal == null) throw ApiException.unauthorized("Требуется авторизация");
        jdbc.update("UPDATE clinic.users SET token_version = token_version + 1 WHERE id = ?",
                principal.getUserId());
        audit.logAs(principal.getUserId(), principal.getLogin(), "LOGOUT", "users",
                principal.getUserId(), "Сессия завершена, токен отозван");
        return Map.of("message", "Вы вышли из системы");
    }

    public Map<String, Object> me(UserPrincipal principal) {
        UserPrincipal fresh = users.load(principal.getUserId());
        if (fresh == null) throw ApiException.unauthorized("Пользователь не найден");
        return profile(fresh);
    }

    private Map<String, Object> pending(long id, int version) {
        return Map.of("registrationToken", jwtService.registrationToken(id, version));
    }

    @Scheduled(fixedDelay = 60000)
    public void expireRegistrations() {
        jdbc.update(DELETE_EXPIRED);
    }

    @Transactional
    public Map<String, Object> startRegistration(Requests.StartRegistration request) {
        String email = normalizeEmail(request.email());
        if (request.password().getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72) {
            throw ApiException.badRequest("Пароль слишком длинный. Используйте до 72 байт");
        }
        jdbc.update(DELETE_EXPIRED + " AND u.email = ?", email);
        try {
            Long id = jdbc.queryForObject("""
                    INSERT INTO clinic.users(email, password_hash, role, password_changed_at)
                    VALUES (?, ?, 'patient', now()) RETURNING id
                    """, Long.class, email, passwordEncoder.encode(request.password()));
            return pending(id, 0);
        } catch (DuplicateKeyException ex) {
            throw ApiException.conflict("Эта почта уже зарегистрирована. Войдите с паролем, чтобы продолжить.");
        }
    }

    private JwtService.ParsedToken registrationTicket(String token) {
        try {
            return jwtService.parseRegistration(token);
        } catch (io.jsonwebtoken.JwtException | IllegalArgumentException ex) {
            throw ApiException.unauthorized("Войдите снова, чтобы продолжить регистрацию");
        }
    }

    @Transactional
    public Map<String, Object> cancelRegistration(Requests.CancelRegistration request) {
        var ticket = registrationTicket(request.registrationToken());
        int deleted = jdbc.update("DELETE FROM clinic.users u WHERE u.id = ? AND u.token_version = ? AND "
                + PENDING, ticket.userId(), ticket.tokenVersion());
        if (deleted != 1) throw ApiException.unauthorized("Регистрация уже закрыта. Войдите снова.");
        return Map.of("message", "Регистрация отменена");
    }

    @Transactional
    public Map<String, Object> completeRegistration(Requests.CompleteRegistration request) {
        var ticket = registrationTicket(request.registrationToken());
        Long id = ticket.userId();
        int updated = jdbc.update("""
                UPDATE clinic.users u SET token_version = token_version + 1
                WHERE u.id = ? AND u.token_version = ? AND
                """ + PENDING + " AND NOT (" + EXPIRED + ")", id, ticket.tokenVersion());
        if (updated != 1) throw ApiException.unauthorized("Войдите снова, чтобы продолжить");
        String name = request.fullName().trim();
        String warning = checkProfile(name, request.birthDate(), request.omsNumber());
        Long patientId;
        try {
            patientId = jdbc.queryForObject("""
                    INSERT INTO clinic.patients(user_id, full_name, birth_date, oms_number)
                    VALUES (?, ?, ?, ?) RETURNING id
                    """, Long.class, id, name, request.birthDate(), request.omsNumber());
        } catch (DuplicateKeyException ex) {
            throw policyConflict();
        }
        UserPrincipal principal = users.load(id);
        audit.logAs(id, principal.getLogin(), "REGISTER", "patients", patientId, null);
        Map<String, Object> result = session(principal);
        if (warning != null) result.put("warning", warning);
        return result;
    }

    private ApiException policyConflict() {
        return new ApiException(HttpStatus.CONFLICT, "Полис ОМС уже зарегистрирован", "OMS_REGISTERED");
    }

    private String checkProfile(String fullName, LocalDate birthDate, String omsNumber) {
        if (jdbc.queryForObject("SELECT count(*) FROM clinic.patients WHERE oms_number = ?", Long.class,
                omsNumber) > 0) {
            throw policyConflict();
        }
        Long duplicates = jdbc.queryForObject("""
                SELECT count(*) FROM clinic.patients
                WHERE regexp_replace(lower(replace(trim(full_name), 'ё', 'е')), '\\s+', ' ', 'g') = ?
                  AND birth_date = ?
                """, Long.class, normalizeName(fullName), birthDate);
        return duplicates != null && duplicates > 0
                ? "В системе уже есть пациент с таким ФИО и датой рождения. Проверьте, не дубликат ли это."
                : null;
    }

    @Transactional
    public Map<String, Object> register(Requests.RegisterPatient request) {
        Registration registration = registerInternal(normalizeEmail(request.email()), request.password(),
                request.fullName().trim(), request.birthDate(), request.omsNumber(),
                false, null);
        Map<String, Object> result = new LinkedHashMap<>(session(registration.principal()));
        if (registration.warning() != null) result.put("warning", registration.warning());
        return result;
    }

    @Transactional
    public Map<String, Object> registerByStaff(Requests.CreatePatient request, UserPrincipal actor) {
        if (actor == null || !actor.isStaff()) {
            throw ApiException.forbidden("Создавать пациентов может сотрудник регистратуры");
        }
        String temporaryPassword = generateTemporaryPassword();
        Registration registration = registerInternal(normalizeEmail(request.email()), temporaryPassword,
                request.fullName().trim(), request.birthDate(), request.omsNumber(),
                true, actor);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("user", profile(registration.principal()));
        result.put("temporaryPassword", temporaryPassword);
        if (registration.warning() != null) result.put("warning", registration.warning());
        return result;
    }

    private Registration registerInternal(String email, String rawPassword, String fullName,
                                          LocalDate birthDate, String omsNumber,
                                          boolean mustChangePassword, UserPrincipal actor) {
        jdbc.update(DELETE_EXPIRED + " AND u.email = ?", email);
        if (jdbc.queryForObject("SELECT count(*) FROM clinic.users WHERE email = ?", Long.class, email) > 0) {
            throw ApiException.conflict("Эта почта уже зарегистрирована");
        }
        String warning = checkProfile(fullName, birthDate, omsNumber);
        Long patientId;
        try {
            patientId = routines.registerPatient(email, passwordEncoder.encode(rawPassword),
                    fullName, birthDate, omsNumber);
        } catch (DuplicateKeyException ex) {
            throw ApiException.conflict("Почта или полис ОМС уже зарегистрированы");
        }
        Long userId = jdbc.queryForObject("SELECT user_id FROM clinic.patients WHERE id = ?", Long.class, patientId);
        jdbc.update("""
                UPDATE clinic.users
                   SET must_change_password = ?,
                       password_changed_at = CASE WHEN ? THEN NULL ELSE now() END
                 WHERE id = ?
                """, mustChangePassword, mustChangePassword, userId);
        UserPrincipal principal = users.load(userId);
        if (actor == null) {
            audit.logAs(principal.getUserId(), principal.getLogin(), "REGISTER", "patients", patientId, null);
        } else {
            audit.logAs(actor.getUserId(), actor.getLogin(), "CREATE", "patients", patientId,
                    "Создан пациент " + fullName);
        }
        return new Registration(patientId, userId, principal, warning);
    }

    @Transactional
    public Map<String, Object> changePassword(Requests.ChangePassword request, UserPrincipal principal) {
        if (principal == null) throw ApiException.unauthorized("Требуется авторизация");
        String currentHash = jdbc.queryForObject(
                "SELECT password_hash FROM clinic.users WHERE id = ?", String.class, principal.getUserId());
        if (!passwordEncoder.matches(request.currentPassword(), currentHash)) {
            throw ApiException.badRequest("Текущий пароль указан неверно");
        }
        if (passwordEncoder.matches(request.newPassword(), currentHash)) {
            throw ApiException.badRequest("Новый пароль должен отличаться от текущего");
        }
        jdbc.update("""
                UPDATE clinic.users
                   SET password_hash = ?, must_change_password = false,
                       password_changed_at = now(), token_version = token_version + 1
                 WHERE id = ?
                """, passwordEncoder.encode(request.newPassword()), principal.getUserId());
        audit.logAs(principal.getUserId(), principal.getLogin(), "PASSWORD_CHANGE", "users",
                principal.getUserId(), "Пароль изменён владельцем учётной записи");
        UserPrincipal fresh = users.load(principal.getUserId());
        if (fresh == null) throw ApiException.unauthorized("Пользователь не найден");
        return session(fresh);
    }

    public Map<String, Object> session(UserPrincipal principal) {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("token", jwtService.create(principal));
        result.put("user", profile(principal));
        return result;
    }

    public Map<String, Object> profile(UserPrincipal principal) {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("userId", principal.getUserId());
        result.put(principal.isPatient() ? "email" : "login", principal.getLogin());
        result.put("role", principal.getRole());
        result.put("fullName", principal.getFullName());
        result.put("patientId", principal.getPatientId());
        result.put("doctorId", principal.getDoctorId());
        result.put("mustChangePassword", principal.isMustChangePassword());
        if (principal.isDoctor()) {
            result.put("specialties", jdbc.queryForList("""
                    SELECT s.id, s.name
                    FROM clinic.doctor_specialties ds
                    JOIN clinic.specialties s ON s.id = ds.specialty_id
                    WHERE ds.doctor_id = ?
                    ORDER BY s.name
                    """, principal.getDoctorId()));
        }
        return result;
    }

    private String normalizeName(String value) {
        if (value == null) return "";
        return value.trim().toLowerCase().replace('ё', 'е').replaceAll("\\s+", " ");
    }

    private String generateTemporaryPassword() {
        StringBuilder value = new StringBuilder(16);
        for (int i = 0; i < 16; i++) {
            value.append(TEMPORARY_PASSWORD_ALPHABET[RANDOM.nextInt(TEMPORARY_PASSWORD_ALPHABET.length)]);
        }
        return value.toString();
    }

    private record Registration(Long patientId, Long userId, UserPrincipal principal, String warning) {
    }
}
