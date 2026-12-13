package edu.citu.peertrack.security;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserService;
import org.springframework.security.oauth2.client.userinfo.OAuth2UserService;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserRequest;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Profile("supabase")
public class RosterOidcUserService implements OAuth2UserService<OidcUserRequest, OidcUser> {
    private final JdbcTemplate jdbc;
    private final OidcUserService delegate = new OidcUserService();
    private final Set<String> allowedDomains;
    private final boolean requireVerifiedEmail;
    private final String bootstrapAdminEmail;

    public RosterOidcUserService(
            JdbcTemplate jdbc,
            @Value("${peertrack.auth.allowed-email-domains:}") String rawAllowedDomains,
            @Value("${peertrack.auth.require-email-verified:true}") boolean requireVerifiedEmail,
            @Value("${peertrack.bootstrap.admin-email:}") String bootstrapAdminEmail
    ) {
        this.jdbc = jdbc;
        this.allowedDomains = Arrays.stream(rawAllowedDomains.split(","))
                .map(String::trim)
                .map(value -> value.toLowerCase(Locale.ROOT))
                .filter(value -> !value.isBlank())
                .collect(Collectors.toUnmodifiableSet());
        if (allowedDomains.isEmpty()) {
            throw new IllegalStateException("Set the institution-approved PEERTRACK_ALLOWED_EMAIL_DOMAINS value.");
        }
        this.requireVerifiedEmail = requireVerifiedEmail;
        this.bootstrapAdminEmail = bootstrapAdminEmail == null
                ? "" : bootstrapAdminEmail.trim().toLowerCase(Locale.ROOT);
    }

    @Override
    @Transactional
    public OidcUser loadUser(OidcUserRequest userRequest) throws OAuth2AuthenticationException {
        OidcUser oidc = delegate.loadUser(userRequest);
        String rawEmail = oidc.getEmail();
        String subject = oidc.getSubject();
        String issuer = userRequest.getIdToken().getIssuer().toString();
        if (rawEmail == null || rawEmail.isBlank() || subject == null || subject.isBlank()) {
            throw denied("The identity provider did not return the required identity claims.");
        }

        String email = rawEmail.trim().toLowerCase(Locale.ROOT);
        boolean verified = Boolean.TRUE.equals(oidc.getClaimAsBoolean("email_verified"));
        if (requireVerifiedEmail && !verified) {
            throw denied("A verified institutional email is required.");
        }
        int at = email.lastIndexOf('@');
        if (at < 1 || !allowedDomains.contains(email.substring(at + 1))) {
            throw denied("Sign in with an approved institutional email account.");
        }

        List<StudentRow> roster = jdbc.query(
                "SELECT id, active FROM student WHERE lower(email) = ?",
                (rs, row) -> new StudentRow(rs.getObject("id", UUID.class), rs.getBoolean("active")),
                email
        );
        UUID studentId;
        if (roster.isEmpty() && !bootstrapAdminEmail.isBlank() && email.equals(bootstrapAdminEmail)) {
            studentId = UUID.randomUUID();
            Instant now = Instant.now();
            String displayName = oidc.getFullName();
            if (displayName == null || displayName.isBlank()) {
                displayName = email.substring(0, at);
            }
            jdbc.update(
                    "INSERT INTO student (id, email, display_name, student_number, active, created_at, updated_at) VALUES (?, ?, ?, NULL, true, ?, ?)",
                    studentId, email, displayName, Timestamp.from(now), Timestamp.from(now)
            );
            jdbc.update(
                    "INSERT INTO role_assignment (id, student_id, role, created_at) VALUES (?, ?, 'ADMIN', ?) ON CONFLICT (student_id, role) DO NOTHING",
                    UUID.randomUUID(), studentId, Timestamp.from(now)
            );
            jdbc.update(
                    "INSERT INTO audit_event (id, actor_student_id, action, subject_type, subject_id, reason, metadata, created_at) VALUES (?, ?, 'BOOTSTRAP_ADMIN_CREATED', 'STUDENT', ?, 'Configured bootstrap identity', 'bootstrap-admin', ?)",
                    UUID.randomUUID(), studentId, studentId, Timestamp.from(now)
            );
        } else {
            if (roster.isEmpty() || !roster.getFirst().active()) {
                throw denied("This account is not on the active PeerTrack roster.");
            }
            studentId = roster.getFirst().id();
        }

        List<IdentityRow> identities = jdbc.query(
                "SELECT student_id FROM external_identity WHERE issuer = ? AND subject = ?",
                (rs, row) -> new IdentityRow(rs.getObject("student_id", UUID.class)),
                issuer, subject
        );
        if (!identities.isEmpty() && !identities.getFirst().studentId().equals(studentId)) {
            throw denied("This external identity is already linked to a different roster record.");
        }

        List<IdentityRow> studentIdentities = jdbc.query(
                "SELECT student_id FROM external_identity WHERE student_id = ?",
                (rs, row) -> new IdentityRow(rs.getObject("student_id", UUID.class)),
                studentId
        );
        Instant now = Instant.now();
        if (identities.isEmpty() && studentIdentities.isEmpty()) {
            jdbc.update(
                    "INSERT INTO external_identity (id, student_id, issuer, subject, email_verified, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                    UUID.randomUUID(), studentId, issuer, subject, verified, Timestamp.from(now)
            );
        } else if (identities.isEmpty()) {
            throw denied("This roster account is already linked to an identity provider account.");
        } else {
            jdbc.update(
                    "UPDATE external_identity SET email_verified = ? WHERE issuer = ? AND subject = ?",
                    verified, issuer, subject
            );
        }

        if (!bootstrapAdminEmail.isBlank() && email.equals(bootstrapAdminEmail)) {
            jdbc.update(
                    "INSERT INTO role_assignment (id, student_id, role, created_at) VALUES (?, ?, 'ADMIN', ?) ON CONFLICT (student_id, role) DO NOTHING",
                    UUID.randomUUID(), studentId, Timestamp.from(now)
            );
        }

        List<String> roles = jdbc.queryForList(
                "SELECT role FROM role_assignment WHERE student_id = ? ORDER BY role",
                String.class,
                studentId
        );
        if (roles.isEmpty()) {
            throw denied("This account has no PeerTrack role.");
        }

        List<GrantedAuthority> authorities = new ArrayList<>();
        roles.forEach(role -> authorities.add(new SimpleGrantedAuthority("ROLE_" + role)));
        authorities.add(new SimpleGrantedAuthority("OIDC_USER"));
        if (oidc.getUserInfo() != null) {
            return new DefaultOidcUser(authorities, oidc.getIdToken(), oidc.getUserInfo(), "email");
        }
        if (oidc.getIdToken().getClaims().containsKey("email")) {
            return new DefaultOidcUser(authorities, oidc.getIdToken(), "email");
        }
        throw denied("The identity provider must return an email claim in the ID token or user-info response.");
    }

    private static OAuth2AuthenticationException denied(String description) {
        return new OAuth2AuthenticationException(new OAuth2Error("access_denied", description, null));
    }

    private record StudentRow(UUID id, boolean active) {}
    private record IdentityRow(UUID studentId) {}
}
