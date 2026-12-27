package com.example.polyclinic.service;

import com.example.polyclinic.security.AccessService;
import com.example.polyclinic.security.UserPrincipal;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class AnalyticsService {
    private static final ZoneId CLINIC_ZONE = ZoneId.of("Europe/Moscow");
    private final JdbcTemplate jdbc;
    private final AccessService access;

    public AnalyticsService(JdbcTemplate jdbc, AccessService access) {
        this.jdbc = jdbc;
        this.access = access;
    }

    public Map<String, Object> overview(LocalDate from, LocalDate to, Long doctorId, Long specialtyId,
                                        UserPrincipal user, String block) {
        access.requireAdmin(user);
        LocalDate startDate = from == null ? LocalDate.now().minusDays(30) : from;
        LocalDate endDate = to == null ? LocalDate.now().plusDays(30) : to;
        if (endDate.isBefore(startDate)) {
            throw new com.example.polyclinic.exception.ApiException(
                    org.springframework.http.HttpStatus.BAD_REQUEST, "Дата начала больше даты окончания");
        }
        OffsetDateTime start = startDate.atStartOfDay(CLINIC_ZONE).toOffsetDateTime();
        OffsetDateTime end = endDate.plusDays(1).atStartOfDay(CLINIC_ZONE).toOffsetDateTime();

        StringBuilder filter = new StringBuilder("""
                 WHERE starts_at >= ? AND starts_at < ? AND status <> 'held'
                 AND NOT EXISTS (SELECT FROM clinic.slot_holds h WHERE h.appointment_id=appointment_details.id
                                 AND h.status IN ('declined','expired'))
                """);
        List<Object> args = new ArrayList<>(List.of(start, end));
        if (doctorId != null) {
            filter.append(" AND doctor_id = ?");
            args.add(doctorId);
        }
        if (specialtyId != null) {
            filter.append(" AND specialty_id = ?");
            args.add(specialtyId);
        }

        if (!List.of("all","totals","duration","specialties","doctors","waitlist","quotas").contains(block))
            throw com.example.polyclinic.exception.ApiException.badRequest("Неизвестный отчёт");
        boolean all = block.equals("all");
        Map<String,Object> result = new LinkedHashMap<>();
        result.put("period", Map.of("from", startDate, "to", endDate));
        if (all || block.equals("totals")) {
            Map<String, Object> totals = jdbc.queryForMap("""
                    SELECT count(*) AS total,
                           count(*) FILTER (WHERE status = 'planned') AS planned,
                           count(*) FILTER (WHERE status = 'completed') AS completed,
                           count(*) FILTER (WHERE status = 'cancelled') AS cancelled,
                           count(*) FILTER (WHERE status = 'no_show') AS no_show,
                           count(DISTINCT patient_id) AS patients,
                           round(100.0 * count(*) FILTER (WHERE status = 'no_show') / nullif(count(*), 0), 2) AS no_show_rate,
                           round(100.0 * count(*) FILTER (WHERE status = 'cancelled') / nullif(count(*), 0), 2) AS cancel_rate,
                           round(avg(EXTRACT(EPOCH FROM (starts_at - created_at)) / 60.0)
                                 FILTER (WHERE status IN ('planned', 'completed')), 1) AS mean_wait_minutes
                    FROM clinic.appointment_details
                    """ + filter, args.toArray());

            Long activeHolds = jdbc.queryForObject("""
                    SELECT count(*) FROM clinic.hold_details
                    WHERE hold_status = 'active' AND expires_at > clock_timestamp()
                      AND starts_at >= ? AND starts_at < ?
                      AND (?::bigint IS NULL OR doctor_id=?)
                      AND (?::bigint IS NULL OR specialty_id=?)
                    """, Long.class, start, end, doctorId, doctorId, specialtyId, specialtyId);
            Long unfinished = jdbc.queryForObject("""
                    SELECT count(*) FROM clinic.care_actions WHERE status IN ('assigned', 'booked')
                      AND (?::bigint IS NULL OR created_by_doctor_id=?)
                      AND (?::bigint IS NULL OR target_specialty_id=?)
                    """, Long.class, doctorId, doctorId, specialtyId, specialtyId);

            result.put("totals", camelize(totals));
            result.put("activeHolds", activeHolds);
            result.put("unfinishedActions", unfinished);
        }
        if (all || block.equals("specialties")) {
            List<Map<String, Object>> bySpecialty = jdbc.queryForList("""
                    SELECT specialty_id AS "specialtyId", specialty_name AS "specialtyName",
                           count(*) AS total,
                           count(*) FILTER (WHERE status = 'completed') AS completed,
                           count(*) FILTER (WHERE status = 'no_show') AS "noShow",
                           count(*) FILTER (WHERE status = 'cancelled') AS cancelled
                    FROM clinic.appointment_details
                    """ + filter + """
                     GROUP BY specialty_id, specialty_name
                     ORDER BY total DESC
                    """, args.toArray());

            result.put("bySpecialty", bySpecialty);
        }
        if (all || block.equals("doctors")) {
            List<Map<String, Object>> doctorStats = jdbc.queryForList("""
                    SELECT d.id AS "doctorId", d.full_name AS "doctorName", count(DISTINCT t.id) AS slots,
                           count(*) FILTER(WHERE a.status IN ('planned','completed')) AS occupied,
                           count(*) FILTER(WHERE a.status='no_show') AS "noShow",
                           count(*) FILTER(WHERE a.status='cancelled') AS cancelled,
                           round(100.0*count(*) FILTER(WHERE a.status IN ('planned','completed')) /
                                 count(DISTINCT t.id),2) AS "loadPercent"
                    FROM clinic.doctor_schedules ds JOIN clinic.doctors d ON d.id=ds.doctor_id
                    JOIN clinic.time_slots t ON t.schedule_id=ds.id AND NOT t.archived
                    LEFT JOIN clinic.appointments a ON a.slot_id=t.id
                      AND NOT EXISTS (SELECT FROM clinic.slot_holds h WHERE h.appointment_id=a.id AND h.status IN ('expired','declined'))
                    WHERE (?::bigint IS NULL OR ds.specialty_id=?) AND ds.work_date BETWEEN ? AND ? AND (?::bigint IS NULL OR d.id=?)
                    GROUP BY d.id ORDER BY "loadPercent" DESC,d.id
                    """, specialtyId, specialtyId, startDate, endDate, doctorId, doctorId);
            result.put("doctors",doctorStats);
        }
        if (all || block.equals("quotas")) result.put("quotas",quotas(startDate,endDate,doctorId,specialtyId));
        if (all || block.equals("duration")) {
            result.put("duration",jdbc.queryForList("""
                    SELECT d.full_name AS "doctorName", v.doctor_id AS "doctorId",count(*) AS visits,
                           sum(extract(epoch FROM v.finished_at-v.started_at)) AS seconds,
                           avg(extract(epoch FROM v.finished_at-v.started_at)) AS "meanSeconds"
                    FROM clinic.visit_sessions v JOIN clinic.doctors d ON v.doctor_id=d.id
                    JOIN clinic.appointment_details a ON a.id=v.appointment_id
                    WHERE a.status='completed' AND v.finished_at IS NOT NULL AND v.started_at>=? AND v.started_at<?
                      AND (?::bigint IS NULL OR v.doctor_id=?) AND (?::bigint IS NULL OR a.specialty_id=?)
                    GROUP BY v.doctor_id,d.full_name ORDER BY visits DESC,d.full_name
                    """,start,end,doctorId,doctorId,specialtyId,specialtyId));
        }
        if (all || block.equals("waitlist")) {
            var rows=jdbc.queryForList("""
                    WITH offers AS (
                      SELECT h.waitlist_entry_id AS entry_id, h.status AS response,
                             a.created_at AS sent, d.doctor_id AS doc
                      FROM clinic.slot_holds h JOIN clinic.appointments a ON a.id=h.appointment_id
                      JOIN clinic.time_slots t ON t.id=a.slot_id JOIN clinic.doctor_schedules d ON d.id=t.schedule_id
                      WHERE (?::bigint IS NULL OR d.doctor_id=?)
                    ), entries AS (
                      SELECT w.id,w.status,w.created_at,w.specialty_id,s.name,
                             min(o.sent) AS first_sent,count(o.sent) AS attempts,
                             count(*) FILTER(WHERE o.response='confirmed') AS confirmed
                      FROM clinic.waitlist_entries w JOIN clinic.specialties s ON s.id=w.specialty_id
                      LEFT JOIN offers o ON o.entry_id=w.id
                      WHERE w.created_at>=? AND w.created_at<? AND (?::bigint IS NULL OR w.specialty_id=?)
                        AND (?::bigint IS NULL OR o.doc IS NOT NULL)
                      GROUP BY w.id,s.name
                    )
                    SELECT specialty_id AS "specialtyId",name,count(*) AS total,
                           count(*) FILTER(WHERE status='waiting') AS waiting,
                           count(*) FILTER(WHERE status='offered') AS offered,
                           count(*) FILTER(WHERE status='accepted') AS accepted,
                           count(*) FILTER(WHERE status='expired') AS expired,
                           count(*) FILTER(WHERE status='cancelled') AS cancelled,
                           round(avg(extract(epoch FROM first_sent-created_at)/60),1) AS "firstOfferMinutes",
                           coalesce(sum(attempts),0) AS attempts,coalesce(sum(confirmed),0) AS confirmed
                    FROM entries GROUP BY GROUPING SETS ((specialty_id,name),()) ORDER BY name NULLS LAST
                    """,doctorId,doctorId,start,end,specialtyId,specialtyId,doctorId);
            result.put("waitlist",rows.get(rows.size()-1));
            result.put("queues",rows.subList(0,rows.size()-1));
            result.put("offers",jdbc.queryForList("""
                    SELECT w.specialty_id AS "specialtyId",d.id AS "doctorId",d.full_name AS "doctorName",
                      count(*) AS attempts,count(DISTINCT w.id) AS requests,
                      count(*) FILTER(WHERE h.status='confirmed') AS confirmed,
                      count(*) FILTER(WHERE h.status='declined') AS declined,
                      count(*) FILTER(WHERE h.status='expired') AS expired,
                      count(*) FILTER(WHERE h.status='active') AS active
                    FROM clinic.waitlist_entries w JOIN clinic.slot_holds h ON h.waitlist_entry_id=w.id
                    JOIN clinic.appointment_details a ON a.id=h.appointment_id JOIN clinic.doctors d ON d.id=a.doctor_id
                    WHERE w.created_at>=? AND w.created_at<? AND (?::bigint IS NULL OR w.specialty_id=?)
                      AND (?::bigint IS NULL OR d.id=?)
                    GROUP BY w.specialty_id,d.id ORDER BY d.full_name
                    """,start,end,specialtyId,specialtyId,doctorId,doctorId));
        }
        return result;
    }

    public List<Map<String, Object>> doctorStatistics(LocalDate from, LocalDate to) {
        if (from == null) from = LocalDate.now().minusDays(30);
        if (to == null) to = LocalDate.now().plusDays(30);
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT st.doctor_id AS "doctorId", d.full_name AS "doctorName",
                       st.slots, st.occupied, st.cancelled, st.no_show AS "noShow",
                       st.load_percent AS "loadPercent", st.mean_wait::text AS "meanWait"
                FROM clinic.doctor_statistics(?, ?) st
                JOIN clinic.doctors d ON d.id = st.doctor_id
                ORDER BY st.load_percent DESC NULLS LAST
                """, from, to);
        return rows;
    }

    public List<Map<String, Object>> quotas(LocalDate from, LocalDate to, Long doctorId) {
        return quotas(from,to,doctorId,null);
    }

    private List<Map<String,Object>> quotas(LocalDate from, LocalDate to, Long doctorId, Long specialtyId) {
        if (from == null) from = LocalDate.now().minusDays(30);
        if (to == null) to = LocalDate.now().plusDays(30);
        StringBuilder sql = new StringBuilder("""
                SELECT q.schedule_id AS "scheduleId", q.doctor_id AS "doctorId", d.full_name AS "doctorName",
                       q.work_date AS "workDate", q.booking_type AS "bookingType", q.slot_limit AS "slotLimit",
                       q.released, q.occupied, q.held
                FROM clinic.quota_statistics q
                JOIN clinic.doctors d ON d.id = q.doctor_id
                WHERE q.work_date BETWEEN ? AND ?
                """);
        List<Object> args = new ArrayList<>(List.of(from, to));
        if (doctorId != null) {
            sql.append(" AND q.doctor_id = ?");
            args.add(doctorId);
        }
        if (specialtyId != null) {
            sql.append(" AND EXISTS (SELECT FROM clinic.doctor_schedules ds WHERE ds.id=q.schedule_id AND ds.specialty_id=?)");
            args.add(specialtyId);
        }
        sql.append(" ORDER BY q.work_date, d.full_name");
        return jdbc.queryForList(sql.toString(), args.toArray());
    }

    private Map<String, Object> camelize(Map<String, Object> source) {
        Map<String, Object> result = new LinkedHashMap<>();
        source.forEach((key, value) -> result.put(toCamel(key), value));
        return result;
    }

    private String toCamel(String key) {
        StringBuilder out = new StringBuilder();
        boolean upper = false;
        for (char c : key.toCharArray()) {
            if (c == '_') {
                upper = true;
            } else if (upper) {
                out.append(Character.toUpperCase(c));
                upper = false;
            } else {
                out.append(c);
            }
        }
        return out.toString();
    }
}
