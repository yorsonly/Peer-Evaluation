package edu.citu.peertrack.security;

import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;

@Service
public class ActorService {
    private final JdbcTemplate jdbc;

    public ActorService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Actor requireActor(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated()
                || authentication.getName() == null
                || "anonymousUser".equals(authentication.getName())) {
            throw new AccessDeniedException("Authentication is required.");
        }
        String email = authentication.getName().trim().toLowerCase(Locale.ROOT);
        List<StudentRow> students = jdbc.query(
                "SELECT id, email, display_name FROM student WHERE lower(email) = ? AND active = true",
                (rs, row) -> new StudentRow(
                        rs.getObject("id", UUID.class),
                        rs.getString("email"),
                        rs.getString("display_name")
                ),
                email
        );
        if (students.isEmpty()) {
            throw new AccessDeniedException("This account is not on the active PeerTrack roster.");
        }
        StudentRow student = students.getFirst();
        List<String> roles = jdbc.queryForList(
                "SELECT role FROM role_assignment WHERE student_id = ? ORDER BY role",
                String.class,
                student.id()
        );
        if (roles.isEmpty()) {
            throw new AccessDeniedException("This account has no PeerTrack role.");
        }
        return new Actor(student.id(), student.email(), student.displayName(), Set.copyOf(roles));
    }

    public record Actor(UUID id, String email, String displayName, Set<String> roles) {}
    private record StudentRow(UUID id, String email, String displayName) {}
}
