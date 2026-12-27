package com.example.polyclinic.service;

import com.example.polyclinic.security.JwtService;
import com.example.polyclinic.security.UserDirectory;
import com.example.polyclinic.security.UserPrincipal;
import java.io.IOException;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.web.socket.*;
import org.springframework.web.socket.config.annotation.*;
import org.springframework.web.socket.handler.TextWebSocketHandler;

@Configuration
@EnableWebSocket
public class LiveUpdates extends TextWebSocketHandler implements WebSocketConfigurer {
    private final JwtService jwt;
    private final UserDirectory users;
    private final JdbcTemplate jdbc;
    private final String[] origins;
    private final Set<Long> bells = ConcurrentHashMap.newKeySet();
    private final Map<WebSocketSession,Long> pending = new ConcurrentHashMap<>();
    private final Map<WebSocketSession,String> sessions = new ConcurrentHashMap<>();
    private final Set<Long> affected = new HashSet<>();
    private final java.util.concurrent.atomic.AtomicBoolean dirty = new java.util.concurrent.atomic.AtomicBoolean();

    public LiveUpdates(JwtService jwt, UserDirectory users, JdbcTemplate jdbc,
                       @Value("${app.cors.allowed-origins}") String origins) {
        this.jwt=jwt;
        this.users=users;
        this.jdbc=jdbc;
        this.origins=origins.split(",");
    }

    @Override public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(this,"/api/live").setAllowedOrigins(origins);
    }

    @Override public void afterConnectionEstablished(WebSocketSession session) {
        pending.put(session,System.currentTimeMillis()+10000);
    }

    private UserPrincipal authenticate(String token) {
        var parsed=jwt.parse(token);
        var user=users.load(parsed.userId());
        if (user==null || user.isBlocked() || user.isMustChangePassword()
                || user.getTokenVersion()!=parsed.tokenVersion()) throw new IllegalArgumentException();
        return user;
    }

    @Override protected void handleTextMessage(WebSocketSession session, TextMessage message) throws IOException {
        try {
            if (pending.remove(session)==null) throw new IllegalArgumentException();
            authenticate(message.getPayload());
            session.sendMessage(new TextMessage("ready"));
            sessions.put(session,message.getPayload());
        } catch (RuntimeException ex) {
            session.close(CloseStatus.POLICY_VIOLATION);
        }
    }

    @Override public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        pending.remove(session);
        sessions.remove(session);
    }

    private final java.util.concurrent.atomic.AtomicBoolean auditDirty = new java.util.concurrent.atomic.AtomicBoolean();

    public void auditChanged() {
        AfterCommit.run(() -> auditDirty.set(true));
    }

    public void notificationsChanged(Long userId) {
        AfterCommit.run(() -> bells.add(userId));
    }

    public void changed(String entity,Long id) {
        String sql=switch (entity) {
            case "appointments" -> "SELECT patient_user_id,doctor_user_id FROM clinic.appointment_details WHERE id=?";
            case "slot_holds" -> """
                    SELECT d.patient_user_id,d.doctor_user_id FROM clinic.appointment_details d
                    JOIN clinic.slot_holds h ON d.id=h.appointment_id WHERE h.id=?
                    """;
            case "waitlist_entries" -> "SELECT p.user_id FROM clinic.patients p JOIN clinic.waitlist_entries w ON w.patient_id=p.id WHERE w.id=?";
            case "care_actions" -> "SELECT p.user_id FROM clinic.patients p JOIN clinic.care_action_details c ON c.patient_id=p.id WHERE c.id=?";
            case "episodes" -> "SELECT p.user_id FROM clinic.patients p JOIN clinic.episodes e ON e.patient_id=p.id WHERE e.id=?";
            case "doctor_schedules", "daily_quotas", "patients", "users", "specialties" -> "";
            default -> null;
        };
        if (sql==null) return;
        Set<Long> targets=new HashSet<>();
        if (!sql.isEmpty()) jdbc.queryForList(sql,id).forEach(row -> row.values().forEach(v -> targets.add((Long)v)));
        AfterCommit.run(() -> {
            synchronized (affected) { affected.addAll(targets); }
            dirty.set(true);
        });
    }

    // Only invalidate views. The REST endpoints recheck access before returning data.
    @Scheduled(fixedDelay=500)
    public void dispatch() {
        pending.forEach((session,limit) -> {
            if (limit<System.currentTimeMillis()) close(session);
        });
        boolean audit = auditDirty.getAndSet(false);
        boolean clinical = dirty.getAndSet(false);
        Set<Long> notifications = new HashSet<>();
        for (Long user : bells) if (bells.remove(user)) notifications.add(user);
        if (!clinical && !audit && notifications.isEmpty()) return;
        Set<Long> targets;
        synchronized (affected) {
            targets = new HashSet<>(affected);
            affected.clear();
        }
        sessions.forEach((session,token) -> {
            try {
                var user=authenticate(token);
                if (!clinical) {
                    if (audit && user.isAdmin()) session.sendMessage(new TextMessage("audit"));
                    if (notifications.contains(user.getUserId())) session.sendMessage(new TextMessage("bell"));
                    return;
                }
                if (notifications.contains(user.getUserId())) targets.add(user.getUserId());
                String event=user.isAdmin() ? "analytics" :
                        (user.isRegistrar() || targets.contains(user.getUserId())) ? "refresh" : "slots";
                session.sendMessage(new TextMessage(event));
            } catch (Exception ex) { close(session); }
        });
    }

    private void close(WebSocketSession session) {
        sessions.remove(session);
        pending.remove(session);
        try { session.close(CloseStatus.POLICY_VIOLATION); } catch (IOException ignored) { }
    }
}
