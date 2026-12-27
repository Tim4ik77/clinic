package com.example.polyclinic.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.List;

@Component
public class MaintenanceScheduler {
    private static final Logger log = LoggerFactory.getLogger(MaintenanceScheduler.class);

    private final JdbcTemplate jdbc;
    private final DbRoutines routines;
    private final WaitlistService waitlist;
    private final String systemActorLogin;
    private final LiveUpdates live;

    public MaintenanceScheduler(JdbcTemplate jdbc, DbRoutines routines, WaitlistService waitlist, LiveUpdates live,
                                @Value("${app.system-actor-login:admin}") String systemActorLogin) {
        this.jdbc = jdbc;
        this.live = live;
        this.routines = routines;
        this.waitlist = waitlist;
        this.systemActorLogin = systemActorLogin;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void initialRun() {
        expireAndOffer();
    }

    @Scheduled(fixedDelayString = "${app.scheduler.holds-delay-ms:30000}", initialDelay = 30000)
    public void expireAndOffer() {
        Long actorId = systemActorId();
        if (actorId == null) {
            return;
        }
        try {
            var expired = jdbc.queryForList("""
                    SELECT a.slot_id,h.id
                    FROM clinic.slot_holds h
                    JOIN clinic.appointments a ON a.id = h.appointment_id
                    WHERE h.status = 'active' AND h.expires_at <= clock_timestamp()
                    """);
            var overdue = jdbc.queryForList("""
                    SELECT id FROM clinic.waitlist_entries
                    WHERE status='waiting' AND preferred_until<=clock_timestamp()
                    """,Long.class);
            routines.expireHolds();
            overdue.forEach(id -> live.changed("waitlist_entries",id));
            for (var hold : expired) {
                live.changed("slot_holds",(Long)hold.get("id"));
                waitlist.offerFreedSlot((Long)hold.get("slot_id"), actorId);
            }

            List<Long> freeSlots = jdbc.queryForList("""
                    SELECT t.id
                    FROM clinic.time_slots t
                    JOIN clinic.doctor_schedules ds ON ds.id = t.schedule_id
                    WHERE NOT t.archived AND t.starts_at > clock_timestamp()
                      AND NOT EXISTS (
                          SELECT 1 FROM clinic.appointments a
                          WHERE a.slot_id = t.id AND a.status <> 'cancelled'
                      )
                      AND EXISTS (
                          SELECT 1 FROM clinic.waitlist_entries w
                          WHERE w.status = 'waiting'
                            AND w.specialty_id = ds.specialty_id
                            AND w.preferred_from <= t.starts_at
                            AND w.preferred_until >= t.ends_at
                            AND NOT EXISTS (SELECT FROM clinic.slot_holds h
                                JOIN clinic.appointments prev ON prev.id=h.appointment_id
                                WHERE h.waitlist_entry_id=w.id AND prev.slot_id=t.id)
                      )
                    ORDER BY t.starts_at
                    LIMIT 100
                    """, Long.class);
            for (Long slotId : freeSlots) {
                waitlist.offerFreedSlot(slotId, actorId);
            }
            if (!expired.isEmpty() || !freeSlots.isEmpty()) {
                log.info("Waitlist scheduler: expired slots={}, free slots checked={}",
                        expired.size(), freeSlots.size());
            }
        } catch (Exception ex) {
            log.warn("Waitlist scheduler failed: {}", ex.getMessage());
        }
    }

    @Scheduled(cron = "${app.scheduler.close-episodes-cron:0 0 3 * * *}")
    public void closeInactiveEpisodes() {
        try {
            routines.closeInactiveEpisodes();
            log.info("Inactive episodes closed");
        } catch (Exception ex) {
            log.warn("Episode closure failed: {}", ex.getMessage());
        }
    }

    private Long systemActorId() {
        List<Long> ids = jdbc.queryForList("""
                SELECT id FROM clinic.users
                WHERE login = ? AND NOT is_blocked
                """, Long.class, systemActorLogin);
        if (!ids.isEmpty()) return ids.get(0);
        List<Long> admins = jdbc.queryForList("""
                SELECT id FROM clinic.users
                WHERE role = 'admin' AND NOT is_blocked
                ORDER BY id LIMIT 1
                """, Long.class);
        return admins.isEmpty() ? null : admins.get(0);
    }
}
