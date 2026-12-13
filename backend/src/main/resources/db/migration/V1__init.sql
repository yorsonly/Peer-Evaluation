CREATE TABLE student (
    id uuid PRIMARY KEY,
    email varchar(320) NOT NULL,
    display_name varchar(200) NOT NULL,
    student_number varchar(64),
    active boolean NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT uq_student_email UNIQUE (email),
    CONSTRAINT uq_student_number UNIQUE (student_number)
);

CREATE TABLE external_identity (
    id uuid PRIMARY KEY,
    student_id uuid NOT NULL,
    issuer varchar(500) NOT NULL,
    subject varchar(255) NOT NULL,
    email_verified boolean NOT NULL,
    created_at timestamptz NOT NULL,
    CONSTRAINT uq_external_identity_student UNIQUE (student_id),
    CONSTRAINT uq_external_identity_issuer_subject UNIQUE (issuer, subject),
    CONSTRAINT fk_external_identity_student FOREIGN KEY (student_id) REFERENCES student (id)
);

CREATE TABLE role_assignment (
    id uuid PRIMARY KEY,
    student_id uuid NOT NULL,
    role varchar(32) NOT NULL,
    created_at timestamptz NOT NULL,
    CONSTRAINT uq_role_assignment UNIQUE (student_id, role),
    CONSTRAINT ck_role_assignment_role CHECK (role IN ('STUDENT', 'INSTRUCTOR', 'ADMIN')),
    CONSTRAINT fk_role_assignment_student FOREIGN KEY (student_id) REFERENCES student (id)
);

CREATE INDEX ix_role_assignment_student ON role_assignment (student_id);

CREATE TABLE class_offering (
    id uuid PRIMARY KEY,
    code varchar(40) NOT NULL,
    title varchar(200) NOT NULL,
    term_label varchar(80) NOT NULL,
    active boolean NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT uq_class_offering_code UNIQUE (code)
);

CREATE TABLE class_instructor (
    id uuid PRIMARY KEY,
    class_offering_id uuid NOT NULL,
    student_id uuid NOT NULL,
    created_at timestamptz NOT NULL,
    CONSTRAINT uq_class_instructor UNIQUE (class_offering_id, student_id),
    CONSTRAINT fk_class_instructor_class FOREIGN KEY (class_offering_id) REFERENCES class_offering (id),
    CONSTRAINT fk_class_instructor_student FOREIGN KEY (student_id) REFERENCES student (id)
);

CREATE TABLE team (
    id uuid PRIMARY KEY,
    class_offering_id uuid NOT NULL,
    name varchar(120) NOT NULL,
    active boolean NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT uq_team_class_name UNIQUE (class_offering_id, name),
    CONSTRAINT fk_team_class FOREIGN KEY (class_offering_id) REFERENCES class_offering (id)
);

CREATE INDEX ix_team_class ON team (class_offering_id, active);

CREATE TABLE team_membership (
    id uuid PRIMARY KEY,
    team_id uuid NOT NULL,
    class_offering_id uuid NOT NULL,
    student_id uuid NOT NULL,
    active boolean NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT uq_team_membership UNIQUE (team_id, student_id),
    CONSTRAINT fk_team_membership_team FOREIGN KEY (team_id) REFERENCES team (id),
    CONSTRAINT fk_team_membership_class FOREIGN KEY (class_offering_id) REFERENCES class_offering (id),
    CONSTRAINT fk_team_membership_student FOREIGN KEY (student_id) REFERENCES student (id)
);

CREATE UNIQUE INDEX uq_team_membership_active_class
    ON team_membership (student_id, class_offering_id)
    WHERE active = true;

CREATE INDEX ix_team_membership_team_active ON team_membership (team_id, active);
CREATE INDEX ix_team_membership_student_active ON team_membership (student_id, active);

CREATE TABLE evaluation_cycle (
    id uuid PRIMARY KEY,
    class_offering_id uuid NOT NULL,
    name varchar(200) NOT NULL,
    status varchar(32) NOT NULL,
    opens_at timestamptz,
    closes_at timestamptz,
    scale_min integer NOT NULL,
    scale_max integer NOT NULL,
    justification_threshold numeric(4, 2) NOT NULL,
    self_evaluation_allowed boolean NOT NULL,
    perfect_score_limit_enabled boolean NOT NULL,
    minimum_aggregate_raters integer NOT NULL,
    version bigint NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT uq_cycle_class_name UNIQUE (class_offering_id, name),
    CONSTRAINT ck_cycle_status CHECK (status IN ('DRAFT', 'PUBLISHED', 'OPEN', 'CLOSED', 'ARCHIVED')),
    CONSTRAINT ck_cycle_scale CHECK (scale_min >= 1 AND scale_max <= 20 AND scale_min < scale_max),
    CONSTRAINT ck_cycle_threshold CHECK (justification_threshold > scale_min AND justification_threshold <= scale_max),
    CONSTRAINT ck_cycle_min_raters CHECK (minimum_aggregate_raters >= 1 AND minimum_aggregate_raters <= 50),
    CONSTRAINT ck_cycle_perfect_off CHECK (perfect_score_limit_enabled = false),
    CONSTRAINT fk_cycle_class FOREIGN KEY (class_offering_id) REFERENCES class_offering (id)
);

CREATE INDEX ix_cycle_class_status ON evaluation_cycle (class_offering_id, status);

CREATE TABLE assessment_question (
    id uuid PRIMARY KEY,
    cycle_id uuid NOT NULL,
    category varchar(32) NOT NULL,
    position integer NOT NULL,
    wording varchar(2000) NOT NULL,
    placeholder boolean NOT NULL,
    approval_status varchar(32) NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT uq_assessment_question_position UNIQUE (cycle_id, category, position),
    CONSTRAINT ck_assessment_category CHECK (category IN ('DOCUMENTATION', 'SOFTWARE', 'RESEARCH')),
    CONSTRAINT ck_assessment_position CHECK (position BETWEEN 1 AND 10),
    CONSTRAINT ck_assessment_approval CHECK (approval_status IN ('DRAFT', 'APPROVED')),
    CONSTRAINT ck_assessment_placeholder_not_approved CHECK (NOT (placeholder = true AND approval_status = 'APPROVED')),
    CONSTRAINT fk_assessment_question_cycle FOREIGN KEY (cycle_id) REFERENCES evaluation_cycle (id)
);

CREATE INDEX ix_assessment_question_cycle_category ON assessment_question (cycle_id, category, position);

CREATE TABLE cycle_question (
    id uuid PRIMARY KEY,
    cycle_id uuid NOT NULL,
    category varchar(32) NOT NULL,
    position integer NOT NULL,
    wording varchar(2000) NOT NULL,
    source_question_id uuid,
    created_at timestamptz NOT NULL,
    CONSTRAINT uq_cycle_question_position UNIQUE (cycle_id, category, position),
    CONSTRAINT ck_cycle_question_category CHECK (category IN ('DOCUMENTATION', 'SOFTWARE', 'RESEARCH')),
    CONSTRAINT ck_cycle_question_position CHECK (position BETWEEN 1 AND 10),
    CONSTRAINT ck_cycle_question_wording CHECK (length(btrim(wording)) > 0),
    CONSTRAINT fk_cycle_question_cycle FOREIGN KEY (cycle_id) REFERENCES evaluation_cycle (id),
    CONSTRAINT fk_cycle_question_source FOREIGN KEY (source_question_id) REFERENCES assessment_question (id)
);

CREATE INDEX ix_cycle_question_order ON cycle_question (cycle_id, category, position);

CREATE TABLE peer_evaluation (
    id uuid PRIMARY KEY,
    cycle_id uuid NOT NULL,
    evaluator_id uuid NOT NULL,
    target_id uuid NOT NULL,
    status varchar(32) NOT NULL,
    submitted_at timestamptz,
    version bigint NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT uq_peer_evaluation UNIQUE (cycle_id, evaluator_id, target_id),
    CONSTRAINT ck_peer_evaluation_status CHECK (status IN ('DRAFT', 'SUBMITTED')),
    CONSTRAINT ck_peer_evaluation_submitted CHECK (
        (status = 'DRAFT' AND submitted_at IS NULL) OR (status = 'SUBMITTED' AND submitted_at IS NOT NULL)
    ),
    CONSTRAINT fk_peer_evaluation_cycle FOREIGN KEY (cycle_id) REFERENCES evaluation_cycle (id),
    CONSTRAINT fk_peer_evaluation_evaluator FOREIGN KEY (evaluator_id) REFERENCES student (id),
    CONSTRAINT fk_peer_evaluation_target FOREIGN KEY (target_id) REFERENCES student (id)
);

CREATE INDEX ix_peer_evaluation_evaluator ON peer_evaluation (cycle_id, evaluator_id, status);
CREATE INDEX ix_peer_evaluation_target ON peer_evaluation (cycle_id, target_id, status);
CREATE INDEX ix_peer_evaluation_submitted ON peer_evaluation (status, submitted_at);

CREATE TABLE criterion_response (
    id uuid PRIMARY KEY,
    evaluation_id uuid NOT NULL,
    cycle_question_id uuid NOT NULL,
    rating integer NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT uq_criterion_response UNIQUE (evaluation_id, cycle_question_id),
    CONSTRAINT ck_criterion_rating CHECK (rating BETWEEN 1 AND 20),
    CONSTRAINT fk_criterion_response_evaluation FOREIGN KEY (evaluation_id) REFERENCES peer_evaluation (id),
    CONSTRAINT fk_criterion_response_question FOREIGN KEY (cycle_question_id) REFERENCES cycle_question (id)
);

CREATE INDEX ix_criterion_response_evaluation ON criterion_response (evaluation_id);

CREATE TABLE evaluation_justification (
    id uuid PRIMARY KEY,
    evaluation_id uuid NOT NULL,
    explanation varchar(4000) NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT uq_evaluation_justification UNIQUE (evaluation_id),
    CONSTRAINT ck_justification_text CHECK (length(btrim(explanation)) > 0),
    CONSTRAINT fk_justification_evaluation FOREIGN KEY (evaluation_id) REFERENCES peer_evaluation (id)
);

CREATE TABLE audit_event (
    id uuid PRIMARY KEY,
    actor_student_id uuid,
    action varchar(80) NOT NULL,
    subject_type varchar(80) NOT NULL,
    subject_id uuid,
    correlation_id varchar(64),
    reason varchar(500),
    metadata varchar(2000),
    created_at timestamptz NOT NULL,
    CONSTRAINT fk_audit_actor FOREIGN KEY (actor_student_id) REFERENCES student (id)
);

CREATE INDEX ix_audit_created ON audit_event (created_at DESC);
CREATE INDEX ix_audit_subject ON audit_event (subject_type, subject_id);
CREATE INDEX ix_audit_action ON audit_event (action, created_at DESC);
