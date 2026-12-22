const PEERTRACK_SUBJECTS_ = [
  "Capstone 1",
  "Capstone 2",
  "Software Engineering 1",
  "Software Engineering 2"
];
const PEERTRACK_CATEGORIES_ = [
  "REQUIREMENTSANDPLANNING",
  "DESIGNANDDEVELOPMENT",
  "FINALSOFTWAREPROJECTCOMPLETION",
  "RESEARCH"
];
const PEERTRACK_SUBJECT_CATEGORIES_ = {
  "Capstone 1": ["REQUIREMENTSANDPLANNING", "DESIGNANDDEVELOPMENT"],
  "Software Engineering 1": ["REQUIREMENTSANDPLANNING", "DESIGNANDDEVELOPMENT"],
  "Capstone 2": ["FINALSOFTWAREPROJECTCOMPLETION", "RESEARCH"],
  "Software Engineering 2": ["FINALSOFTWAREPROJECTCOMPLETION", "RESEARCH"]
};

function canonicalSubject_(value) {
  const subject = String(value || "").trim();
  if (PEERTRACK_SUBJECTS_.indexOf(subject) !== -1) return subject;
  const separator = subject.lastIndexOf("|");
  if (separator === -1) return subject;
  const label = subject.slice(separator + 1).trim();
  return PEERTRACK_SUBJECTS_.indexOf(label) !== -1 ? label : subject;
}

const PEERTRACK_CATEGORY_IDS_ = {
  REQUIREMENTSANDPLANNING: "requirements-and-planning",
  DESIGNANDDEVELOPMENT: "design-and-development",
  FINALSOFTWAREPROJECTCOMPLETION: "final-software-project-completion",
  RESEARCH: "research"
};
const PEERTRACK_FEEDBACK_CATEGORY_ = "OVERALLFEEDBACK";

function doGet(event) {
  const action = event && event.parameter ? event.parameter.action : "";
  if (action === "auth.verify") {
    try {
      return verificationResultPage_(verifyEmail_(event.parameter.token || ""));
    } catch (error) {
      return verificationResultPage_(apiError_(error));
    }
  }
  if (action === "health") {
    try {
      const spreadsheet = getSpreadsheet_();
      return jsonOutput_({
        success: true,
        message: "PeerTrack API is running.",
        database: spreadsheet.getName(),
        environment: PropertiesService.getScriptProperties().getProperty("APP_ENV") || "unset"
      });
    } catch (error) {
      return jsonOutput_(apiError_(error));
    }
  }
  return jsonOutput_({
    success: false,
    error: { code: "NOT_FOUND", message: "Unknown API action." }
  });
}

function doPost(event) {
  try {
    if (!event || !event.postData || !event.postData.contents) {
      throw apiException_("INVALID_REQUEST", "A JSON request body is required.");
    }
    const request = JSON.parse(event.postData.contents);
    if (!request || typeof request.action !== "string") {
      throw apiException_("INVALID_REQUEST", "An action is required.");
    }
    return jsonOutput_(dispatchApi_(request));
  } catch (error) {
    return jsonOutput_(apiError_(error));
  }
}

function dispatchApi_(request) {
  switch (request.action) {
    case "auth.register":
      return registerStudent_(request);
    case "auth.login":
      return loginStudent_(request);
    case "auth.facultyLogin":
      return loginFaculty_(request);
    case "auth.changePassword":
      return changeStudentPassword_(request);
    case "auth.logout":
      return logoutStudent_(request.accessToken);
    case "auth.me":
      return { success: true, data: getSessionStudent_(request.accessToken) };
    case "admin.cycles.list":
      requireAdmin_(request.accessToken);
      return { success: true, data: listCycles_() };
    case "admin.cycles.create":
      return createCycle_(request, requireAdmin_(request.accessToken));
    case "admin.cycles.setStatus":
      return setCycleStatus_(request, requireAdmin_(request.accessToken));
    case "student.groups.list":
      return { success: true, data: listStudentGroups_(requireStudentSession_(request.accessToken)) };
    case "student.profile":
      return { success: true, data: requireStudentSession_(request.accessToken) };
    case "questions.forCycle":
      return {
        success: true,
        data: listCycleQuestionsForStudent_(
          String(request.cycleId || "").trim(),
          requireStudentSession_(request.accessToken)
        )
      };
    case "evaluations.get":
      return {
        success: true,
        data: getEvaluationForStudent_(
          String(request.cycleId || "").trim(),
          String(request.targetId || "").trim(),
          requireStudentSession_(request.accessToken)
        )
      };
    case "evaluations.dashboard":
      return {
        success: true,
        data: getStudentEvaluationDashboard_(requireStudentSession_(request.accessToken))
      };
    case "evaluations.saveDraft":
      return saveEvaluationDraft_(request, requireStudentSession_(request.accessToken));
    case "evaluations.submit":
      return submitEvaluation_(request, requireStudentSession_(request.accessToken));
    case "admin.groups.list":
      requireAdmin_(request.accessToken);
      return { success: true, data: listGroups_() };
    case "admin.questions.list":
      requireAdmin_(request.accessToken);
      return {
        success: true,
        data: listActiveQuestionBank_(String(request.category || "").trim())
      };
    case "admin.results.cycle":
      requireAdmin_(request.accessToken);
      return { success: true, data: calculateCycleResults_(String(request.cycleId || "").trim()) };
    case "admin.results.all":
      requireAdmin_(request.accessToken);
      return {
        success: true,
        data: calculateCycleResultsForCycles_(request.cycleIds)
      };
    default:
      throw apiException_("NOT_FOUND", "Unknown API action.");
  }
}

function listCycles_() {
  return getAllRecords_("Evaluation Cycles").map(function(cycle) {
    return {
      id: String(cycle["CYCLE ID"]),
      subject: String(cycle.COURSE),
      name: String(cycle.PERIOD),
      status: cycleStatusLabel_(cycle.STATUS),
      categories: cycleCategories_(cycle["CYCLE ID"])
    };
  });
}

function cycleCategories_(cycleId) {
  const included = {};
  getAllRecords_("CycleQuestions").forEach(function(question) {
    if (String(question["CYCLE ID"]) === String(cycleId) &&
        String(question["MIGRATION STATUS"]).toUpperCase() === PEERTRACK_ACTIVE_STATUS_) {
      included[normalizeCategory_(question.CATEGORY)] = true;
    }
  });
  return PEERTRACK_CATEGORIES_.filter(function(category) {
    return included[category];
  }).map(function(category) {
    return PEERTRACK_CATEGORY_IDS_[category];
  });
}

function createCycle_(request, actor) {
  const subject = String(request.subject || "").trim();
  const name = String(request.name || "").trim();
  const categories = request.categories;
  if (PEERTRACK_SUBJECTS_.indexOf(subject) === -1) {
    throw apiException_("VALIDATION", "Select one of the supported subjects.");
  }
  if (!name || name.length > 80) {
    throw apiException_("VALIDATION", "Period name must be between 1 and 80 characters.");
  }
  if (!Array.isArray(categories) || categories.length === 0) {
    throw apiException_("VALIDATION", "Select at least one evaluation category.");
  }

  const selected = {};
  const allowedCategories = PEERTRACK_SUBJECT_CATEGORIES_[subject];
  categories.forEach(function(category) {
    const normalized = normalizeCategory_(category);
    if (allowedCategories.indexOf(normalized) === -1) {
      throw apiException_("VALIDATION", "A category does not belong to the selected subject.");
    }
    if (selected[normalized]) {
      throw apiException_("VALIDATION", "A category cannot be selected more than once.");
    }
    selected[normalized] = true;
  });

  return withScriptLock_(function() {
    const cycles = getAllRecords_("Evaluation Cycles");
    const duplicate = cycles.some(function(cycle) {
      return canonicalSubject_(cycle.COURSE).toLowerCase() === subject.toLowerCase() &&
        String(cycle.PERIOD).trim().toLowerCase() === name.toLowerCase();
    });
    if (duplicate) {
      throw apiException_("CONFLICT", "A period with this name already exists for the subject.");
    }

    const bank = getRecords_("Question Bank", false);
    validateQuestionBankRecords_(bank.filter(isActiveQuestion_));
    const cycleId = Utilities.getUuid();
    const now = new Date();
    const cycleQuestions = [];
    const questionIds = {};
    allowedCategories.forEach(function(category) {
      if (!selected[category]) return;
      const questions = bank.filter(function(question) {
        return isActiveQuestion_(question) &&
          normalizeCategory_(question.CATEGORY) === category &&
          String(question.TYPE || "").trim().toUpperCase() === "RATING";
      }).sort(function(left, right) {
        const leftPosition = Number(left.POSITION) || Number(left._effectivePosition) || left._rowNumber;
        const rightPosition = Number(right.POSITION) || Number(right._effectivePosition) || right._rowNumber;
        return leftPosition - rightPosition;
      });

      if (questions.length !== 10) {
        throw apiException_(
          "CONFIGURATION",
          "The question bank must have exactly 10 active rating questions in each selected category."
        );
      }
      questions.forEach(function(question, index) {
        const questionId = String(question["QUESTION ID"] || "").trim();
        const wording = String(question["QUESTION TEXT"] || "").trim();
        if (!questionId || !wording || questionIds[questionId]) {
          throw apiException_(
            "CONFIGURATION",
            "The active question bank contains a missing or duplicate question."
          );
        }
        questionIds[questionId] = true;
        cycleQuestions.push({
          "CYCLE ID": cycleId,
          "CYCLE QUESTION ID": Utilities.getUuid(),
          "QUESTION ID": questionId,
          CATEGORY: String(question.CATEGORY || "").trim(),
          POSITION: Number(question.POSITION) || Number(question._effectivePosition),
          TYPE: "RATING",
          REQUIRED: true,
          "QUESTION TEXT SNAPSHOT": wording,
          "MIGRATION STATUS": PEERTRACK_ACTIVE_STATUS_
        });
      });
    });

    const feedbackQuestions = bank.filter(function(question) {
      return isActiveQuestion_(question) &&
        normalizeCategory_(question.CATEGORY) === PEERTRACK_FEEDBACK_CATEGORY_ &&
        String(question.TYPE || "").trim().toUpperCase() === "TEXT";
    });
    if (feedbackQuestions.length !== 1) {
      throw apiException_(
        "CONFIGURATION",
        "The question bank must contain exactly one active Overall Feedback text question."
      );
    }
    const feedbackQuestion = feedbackQuestions[0];
    const feedbackId = String(feedbackQuestion["QUESTION ID"] || "").trim();
    const feedbackWording = String(feedbackQuestion["QUESTION TEXT"] || "").trim();
    if (!feedbackId || !feedbackWording || questionIds[feedbackId]) {
      throw apiException_(
        "CONFIGURATION",
        "The active Overall Feedback question is missing an ID or wording, or duplicates another question."
      );
    }
    cycleQuestions.push({
      "CYCLE ID": cycleId,
      "CYCLE QUESTION ID": Utilities.getUuid(),
      "QUESTION ID": feedbackId,
      CATEGORY: String(feedbackQuestion.CATEGORY || "").trim(),
      POSITION: Number(feedbackQuestion.POSITION) || 1,
      TYPE: "TEXT",
      REQUIRED: false,
      "QUESTION TEXT SNAPSHOT": feedbackWording,
      "MIGRATION STATUS": PEERTRACK_ACTIVE_STATUS_
    });

    const cycleRow = appendRecord_("Evaluation Cycles", {
      "CYCLE ID": cycleId,
      COURSE: subject,
      PERIOD: name,
      STATUS: "CLOSED",
      "CREATED BY": actor.studentId,
      "CREATED AT": now,
      "UPDATED AT": now
    });
    try {
      appendRecords_("CycleQuestions", cycleQuestions);
    } catch (error) {
      getSheet_("Evaluation Cycles").deleteRow(cycleRow);
      throw error;
    }
    return {
      success: true,
      data: {
        id: cycleId,
        subject: subject,
        name: name,
        status: "Closed",
        categories: Object.keys(selected).map(function(category) {
          return PEERTRACK_CATEGORY_IDS_[category];
        })
      }
    };
  });
}

function setCycleStatus_(request, actor) {
  const cycleId = String(request.cycleId || "").trim();
  const nextStatus = String(request.status || "").toUpperCase();
  if (!cycleId || ["OPEN", "CLOSED", "ARCHIVED"].indexOf(nextStatus) === -1) {
    throw apiException_("VALIDATION", "A cycle ID and valid status are required.");
  }

  return withScriptLock_(function() {
    const cycle = findRecord_("Evaluation Cycles", "CYCLE ID", cycleId, false);
    if (!cycle) throw apiException_("NOT_FOUND", "Evaluation period not found.");
    if (String(cycle.STATUS).toUpperCase() === "ARCHIVED") {
      throw apiException_("CONFLICT", "Archived evaluation periods cannot be changed.");
    }
    if (nextStatus === "ARCHIVED" && String(cycle.STATUS).toUpperCase() !== "CLOSED") {
      throw apiException_("CONFLICT", "Close an evaluation period before archiving it.");
    }
    if (nextStatus === "OPEN") {
      const otherOpen = getAllRecords_("Evaluation Cycles").some(function(candidate) {
        return String(candidate["CYCLE ID"]) !== cycleId &&
          canonicalSubject_(candidate.COURSE) === canonicalSubject_(cycle.COURSE) &&
          String(candidate.STATUS).toUpperCase() === "OPEN";
      });
      if (otherOpen) {
        throw apiException_(
          "CONFLICT",
          "Another " + cycle.COURSE + " evaluation period is already open."
        );
      }
    }
    updateRecord_("Evaluation Cycles", cycle._rowNumber, {
      STATUS: nextStatus,
      "UPDATED AT": new Date(),
      "UPDATED BY": actor.studentId
    });
    return {
      success: true,
      data: {
        id: cycleId,
          status: cycleStatusLabel_(nextStatus)
      }
    };
  });
}

function listStudentGroups_(student) {
  const studentRecord = findRecord_("Students", "STUDENT ID", student.studentId, false);
  if (!studentRecord) throw apiException_("NOT_FOUND", "Student profile not found.");
  const teamCode = String(studentRecord["TEAM CODE"] || "").trim();
  if (!teamCode) return [];

  const members = getAllRecords_("Students").filter(function(candidate) {
    return String(candidate["TEAM CODE"] || "").trim() === teamCode &&
      canonicalSubject_(candidate.COURSE) === canonicalSubject_(studentRecord.COURSE);
  }).map(publicRosterStudent_);
  const group = getAllRecords_("Groups").find(function(candidate) {
    return String(candidate["GROUP CODE"] || "").trim() === teamCode;
  });
  return [{
    id: teamCode,
    code: teamCode,
    name: String(group && group["SOFTWARE NAME"] || teamCode),
    description: String(group && group.DESCRIPTION || ""),
    subject: String(studentRecord.COURSE || ""),
    members: members
  }];
}

function listGroups_() {
  const students = getAllRecords_("Students");
  const groupRows = getAllRecords_("Groups");
  const groupCodes = {};
  groupRows.forEach(function(group) {
    const code = String(group["GROUP CODE"] || "").trim();
    if (code) groupCodes[code] = group;
  });
  students.forEach(function(student) {
    const code = String(student["TEAM CODE"] || "").trim();
    if (code && !groupCodes[code]) groupCodes[code] = null;
  });
  return Object.keys(groupCodes).map(function(code) {
    const group = groupCodes[code];
    const members = students.filter(function(student) {
      return String(student["TEAM CODE"] || "").trim() === code;
    });
    return {
      id: code,
      code: code,
      name: String(group && group["SOFTWARE NAME"] || code),
      description: String(group && group.DESCRIPTION || ""),
      status: String(group && group.STATUS || ""),
      subject: String(group && group.SUBJECT || members[0] && members[0].COURSE || ""),
      members: members.map(publicRosterStudent_)
    };
  });
}

function listActiveQuestionBank_(categoryFilter) {
  const normalizedFilter = categoryFilter ? normalizeCategory_(categoryFilter) : "";
  if (normalizedFilter && PEERTRACK_CATEGORIES_.indexOf(normalizedFilter) === -1 &&
      normalizedFilter !== PEERTRACK_FEEDBACK_CATEGORY_) {
    throw apiException_("VALIDATION", "The requested question category is invalid.");
  }
  const activeQuestions = getAllRecords_("Question Bank").filter(isActiveQuestion_);
  validateQuestionBankRecords_(activeQuestions);
  return activeQuestions.filter(function(question) {
    return isActiveQuestion_(question) &&
      (!normalizedFilter || normalizeCategory_(question.CATEGORY) === normalizedFilter);
  }).sort(function(left, right) {
    const categoryOrder = questionCategorySortOrder_(left.CATEGORY) -
      questionCategorySortOrder_(right.CATEGORY);
    const leftPosition = Number(left.POSITION) || Number(left._effectivePosition) || 0;
    const rightPosition = Number(right.POSITION) || Number(right._effectivePosition) || 0;
    return categoryOrder || leftPosition - rightPosition;
  }).map(function(question) {
    const category = normalizeCategory_(question.CATEGORY);
    return {
      id: String(question["QUESTION ID"] || ""),
      category: category === PEERTRACK_FEEDBACK_CATEGORY_
        ? "overall-feedback"
        : PEERTRACK_CATEGORY_IDS_[category] || category.toLowerCase(),
      text: String(question["QUESTION TEXT"] || ""),
      type: String(question.TYPE).toUpperCase(),
      position: Number(question.POSITION) || Number(question._effectivePosition) || 0
    };
  });
}

function questionCategorySortOrder_(category) {
  const normalized = normalizeCategory_(category);
  if (normalized === PEERTRACK_FEEDBACK_CATEGORY_) return PEERTRACK_CATEGORIES_.length;
  const index = PEERTRACK_CATEGORIES_.indexOf(normalized);
  return index < 0 ? PEERTRACK_CATEGORIES_.length + 1 : index;
}

function validateQuestionBankRecords_(records) {
  const ids = {};
  const counts = {};
  const positionsByCategory = {};
  let feedbackCount = 0;
  records.forEach(function(question) {
    const id = String(question["QUESTION ID"] || "").trim();
    const category = normalizeCategory_(question.CATEGORY);
    const type = String(question.TYPE || "").trim().toUpperCase();
    const wording = String(question["QUESTION TEXT"] || "").trim();
    const rawPosition = String(question.POSITION == null ? "" : question.POSITION).trim();
    const position = rawPosition
      ? Number(rawPosition)
      : (positionsByCategory[category] || 0) + 1;
    positionsByCategory[category] = Math.max(
      positionsByCategory[category] || 0,
      position
    );
    question._effectivePosition = position;
    if (!id || !wording || !isFinite(position) || position < 1 ||
        Math.floor(position) !== position) {
      throw apiException_(
        "CONFIGURATION",
        "Every active Question Bank row needs an ID, wording, and positive integer position."
      );
    }
    if (ids[id]) {
      throw apiException_("CONFIGURATION", "The active Question Bank contains duplicate question IDs.");
    }
    ids[id] = true;
    if (category === PEERTRACK_FEEDBACK_CATEGORY_ && type === "TEXT") {
      feedbackCount += 1;
      return;
    }
    if (PEERTRACK_CATEGORIES_.indexOf(category) === -1 || type !== "RATING") {
      throw apiException_(
        "CONFIGURATION",
        "Each active question must be one of the four rating categories or the Overall Feedback TEXT question."
      );
    }
    const categoryPositionKey = category + ":" + position;
    if (counts[categoryPositionKey]) {
      throw apiException_(
        "CONFIGURATION",
        "Question positions must be unique within each rating category."
      );
    }
    counts[categoryPositionKey] = true;
  });

  PEERTRACK_CATEGORIES_.forEach(function(category) {
    const count = records.filter(function(question) {
      return normalizeCategory_(question.CATEGORY) === category &&
        String(question.TYPE).toUpperCase() === "RATING";
    }).length;
    if (count !== 10) {
      throw apiException_(
        "CONFIGURATION",
        "The active Question Bank must contain exactly 10 RATING questions in " +
        categoryLabel_(category) + "."
      );
    }
  });
  if (feedbackCount !== 1) {
    throw apiException_(
      "CONFIGURATION",
      "The active Question Bank must contain exactly one Overall Feedback TEXT question."
    );
  }
}

function categoryLabel_(category) {
  const labels = {
    REQUIREMENTSANDPLANNING: "Requirements and Planning",
    DESIGNANDDEVELOPMENT: "Design and Development",
    FINALSOFTWAREPROJECTCOMPLETION: "Final Software Project Completion",
    RESEARCH: "Research"
  };
  return labels[category] || category;
}

function publicRosterStudent_(student) {
  return {
    studentId: String(student["STUDENT ID"] || ""),
    name: String(student.NAME || ""),
    email: String(student.EMAIL || ""),
    subject: String(student.COURSE || ""),
    section: String(student.SECTION || ""),
    teamCode: String(student["TEAM CODE"] || "")
  };
}

function listCycleQuestionsForStudent_(cycleId, student) {
  const cycle = getCycleForStudent_(cycleId, student);
  return validateActiveCycleQuestions_(cycleId).sort(function(left, right) {
    const leftCategory = normalizeCategory_(left.CATEGORY);
    const rightCategory = normalizeCategory_(right.CATEGORY);
    const leftOrder = leftCategory === PEERTRACK_FEEDBACK_CATEGORY_
      ? 99
      : PEERTRACK_CATEGORIES_.indexOf(leftCategory);
    const rightOrder = rightCategory === PEERTRACK_FEEDBACK_CATEGORY_
      ? 99
      : PEERTRACK_CATEGORIES_.indexOf(rightCategory);
    return leftOrder - rightOrder || Number(left.POSITION) - Number(right.POSITION);
  }).map(function(question) {
    const normalizedCategory = normalizeCategory_(question.CATEGORY);
    return {
      id: String(question["CYCLE QUESTION ID"] || ""),
      questionId: String(question["QUESTION ID"] || ""),
      category: normalizedCategory === PEERTRACK_FEEDBACK_CATEGORY_
        ? "overall-feedback"
        : PEERTRACK_CATEGORY_IDS_[normalizedCategory] || normalizedCategory.toLowerCase(),
      position: Number(question.POSITION) || 0,
      type: String(question.TYPE || "").toUpperCase(),
      required: String(question.REQUIRED).toLowerCase() === "true",
      text: String(question["QUESTION TEXT SNAPSHOT"] || ""),
      subject: String(cycle.COURSE || "")
    };
  });
}

function getStudentEvaluationDashboard_(student) {
  const groups = listStudentGroups_(student);
  const cycles = getAllRecords_("Evaluation Cycles").filter(function(cycle) {
    return canonicalSubject_(cycle.COURSE) === canonicalSubject_(student.subject) &&
      String(cycle.STATUS || "").toUpperCase() === "OPEN";
  });
  if (cycles.length > 1) {
    throw apiException_("CONFIGURATION", "Multiple evaluation periods are open for this subject.");
  }
  if (!cycles.length || !groups.length) {
    return { cycle: null, group: groups[0] || null, evaluations: [] };
  }

  const cycle = cycles[0];
  const members = groups[0].members.filter(function(member) {
    return member.studentId !== student.studentId;
  });
  const evaluations = getAllRecords_("Evaluations").filter(function(evaluation) {
    return String(evaluation["CYCLE ID"]) === String(cycle["CYCLE ID"]) &&
      String(evaluation["EVALUATOR ID"]) === String(student.studentId);
  });
  const statusByTarget = {};
  evaluations.forEach(function(evaluation) {
    const targetId = String(evaluation["TARGET ID"]);
    if (statusByTarget[targetId]) {
      throw apiException_("CONFLICT", "Duplicate evaluations exist for a target student.");
    }
    statusByTarget[targetId] = String(evaluation.STATUS || "DRAFT").toUpperCase();
  });
  const questions = listCycleQuestionsForStudent_(cycle["CYCLE ID"], student);
  const drafts = members.map(function(member) {
    return getEvaluationForStudent_(
      String(cycle["CYCLE ID"]),
      member.studentId,
      student
    );
  });
  return {
    cycle: {
      id: String(cycle["CYCLE ID"]),
      subject: String(cycle.COURSE),
      name: String(cycle.PERIOD),
      status: cycleStatusLabel_(cycle.STATUS),
      categories: cycleCategories_(cycle["CYCLE ID"])
    },
    group: groups[0],
    evaluations: members.map(function(member) {
      return {
        targetId: member.studentId,
        status: statusByTarget[member.studentId] || "NOT_STARTED"
      };
    }),
    questions: questions,
    drafts: drafts
  };
}

function getEvaluationForStudent_(cycleId, targetId, student) {
  validateEvaluationTarget_(cycleId, targetId, student, false);
  validateActiveCycleQuestions_(cycleId);
  const evaluation = findEvaluationRecord_(cycleId, student.studentId, targetId);
  if (!evaluation) {
    return { cycleId: cycleId, targetId: targetId, status: "NOT_STARTED", answers: [] };
  }
  const answers = getAllRecords_("Ratings").filter(function(rating) {
    return String(rating["EVALUATION ID"]) === String(evaluation["EVALUATION ID"]);
  });
  validateEvaluationRatingReferences_(evaluation, answers);
  return {
    id: String(evaluation["EVALUATION ID"]),
    cycleId: cycleId,
    evaluatorId: student.studentId,
    targetId: targetId,
    status: String(evaluation.STATUS || "DRAFT").toUpperCase(),
    answers: answers.map(function(rating) {
    return {
      cycleQuestionId: String(rating["CYCLE QUESTION ID"] || ""),
      answer: rating.ANSWER
    };
    }),
    submittedAt: dateToIso_(evaluation["SUBMITTED AT"])
  };
}

function validateEvaluationRatingReferences_(evaluation, ratings) {
  const questions = validateActiveCycleQuestions_(evaluation["CYCLE ID"]);
  const byId = {};
  questions.forEach(function(question) {
    byId[String(question["CYCLE QUESTION ID"])] = question;
  });
  const seen = {};
  ratings.forEach(function(rating) {
    const id = String(rating["CYCLE QUESTION ID"] || "");
    const question = byId[id];
    if (!question || seen[id] ||
        String(rating["CYCLE ID"]) !== String(evaluation["CYCLE ID"]) ||
        String(rating["EVALUATOR ID"]) !== String(evaluation["EVALUATOR ID"]) ||
        String(rating["TARGET ID"]) !== String(evaluation["TARGET ID"]) ||
        String(rating["QUESTION ID"]) !== String(question["QUESTION ID"])) {
      throw apiException_(
        "CONFIGURATION",
        "A saved rating has a missing, duplicate, or inconsistent CYCLE QUESTION ID reference."
      );
    }
    seen[id] = true;
  });
}

function saveEvaluationDraft_(request, student) {
  const cycleId = String(request.cycleId || "").trim();
  const targetId = String(request.targetId || "").trim();
  const answers = request.answers;
  if (!Array.isArray(answers)) {
    throw apiException_("VALIDATION", "Draft answers must be provided as an array.");
  }
  return withScriptLock_(function() {
    const evaluation = applyEvaluationDraft_(cycleId, targetId, answers, student);
    return { success: true, data: publicEvaluation_(evaluation, false) };
  });
}

function submitEvaluation_(request, student) {
  const cycleId = String(request.cycleId || "").trim();
  const targetId = String(request.targetId || "").trim();
  const answers = request.answers;
  if (answers !== undefined && !Array.isArray(answers)) {
    throw apiException_("VALIDATION", "Submission answers must be an array.");
  }
  return withScriptLock_(function() {
    const evaluation = applyEvaluationDraft_(cycleId, targetId, answers || [], student);
    const questions = validateActiveCycleQuestions_(cycleId);
    const ratings = getAllRecords_("Ratings").filter(function(rating) {
      return String(rating["EVALUATION ID"]) === String(evaluation["EVALUATION ID"]);
    });
    validateEvaluationRatingReferences_(evaluation, ratings);
    const answerByQuestion = {};
    ratings.forEach(function(rating) {
      answerByQuestion[String(rating["CYCLE QUESTION ID"])] = rating.ANSWER;
    });

    let ratingTotal = 0;
    let ratingCount = 0;
    let feedbackPresent = false;
    questions.forEach(function(question) {
      const questionId = String(question["CYCLE QUESTION ID"] || "");
      const answer = answerByQuestion[questionId];
      if (String(question.TYPE || "RATING").toUpperCase() === "RATING") {
        if (answer === "" || answer === undefined || answer === null) {
          if (String(question.REQUIRED).toLowerCase() === "true") {
            throw apiException_("VALIDATION", "Answer every required rating question before submitting.");
          }
          return;
        }
        ratingTotal += Number(answer);
        ratingCount += 1;
      } else if (String(question.TYPE).toUpperCase() === "TEXT") {
        feedbackPresent = String(answer || "").trim().length > 0;
        if (String(question.REQUIRED).toLowerCase() === "true" && !feedbackPresent) {
          throw apiException_("VALIDATION", "Overall feedback is required before submitting.");
        }
      } else {
        throw apiException_("CONFIGURATION", "A cycle question has an unsupported type.");
      }
    });
    if (!ratingCount) {
      throw apiException_("CONFIGURATION", "The evaluation cycle has no rating questions.");
    }
    if (ratingTotal / ratingCount < 7.5 && !feedbackPresent) {
      throw apiException_("VALIDATION", "Overall feedback is required when the average is below 7.5.");
    }
    validateGroupRatingDistribution_(evaluation, questions);

    const now = new Date();
    updateRecord_("Evaluations", evaluation._rowNumber, {
      STATUS: "SUBMITTED",
      "SUBMITTED AT": now,
      "UPDATED AT": now
    });
    evaluation.STATUS = "SUBMITTED";
    evaluation["SUBMITTED AT"] = now;
    return { success: true, data: publicEvaluation_(evaluation, true) };
  });
}

function validateGroupRatingDistribution_(evaluation, questions) {
  const evaluator = findRecord_("Students", "STUDENT ID", evaluation["EVALUATOR ID"], false);
  if (!evaluator) throw apiException_("NOT_FOUND", "Student record not found.");
  const teamCode = String(evaluator["TEAM CODE"] || "").trim();
  const peerIds = getAllRecords_("Students").filter(function(student) {
    return String(student["STUDENT ID"]) !== String(evaluation["EVALUATOR ID"]) &&
      String(student["TEAM CODE"] || "").trim() === teamCode &&
      canonicalSubject_(student.COURSE) === canonicalSubject_(evaluator.COURSE);
  }).map(function(student) {
    return String(student["STUDENT ID"]);
  });
  if (peerIds.length < 2) return;

  const ratingQuestions = questions.filter(function(question) {
    return String(question.TYPE || "RATING").toUpperCase() === "RATING";
  });
  const categories = [];
  ratingQuestions.forEach(function(question) {
    const category = normalizeCategory_(question.CATEGORY);
    if (categories.indexOf(category) === -1) categories.push(category);
  });

  const evaluationsByTarget = {};
  getAllRecords_("Evaluations").forEach(function(candidate) {
    if (String(candidate["CYCLE ID"]) !== String(evaluation["CYCLE ID"]) ||
        String(candidate["EVALUATOR ID"]) !== String(evaluation["EVALUATOR ID"])) return;
    const targetId = String(candidate["TARGET ID"]);
    if (evaluationsByTarget[targetId]) {
      throw apiException_("CONFLICT", "Duplicate evaluations exist for a target student.");
    }
    evaluationsByTarget[targetId] = candidate;
  });

  const evaluationIdsByTarget = {};
  peerIds.forEach(function(targetId) {
    const candidate = evaluationsByTarget[targetId];
    if (candidate) evaluationIdsByTarget[targetId] = String(candidate["EVALUATION ID"]);
  });
  const evaluationIds = {};
  Object.keys(evaluationIdsByTarget).forEach(function(targetId) {
    evaluationIds[evaluationIdsByTarget[targetId]] = targetId;
  });
  const answersByTargetAndQuestion = {};
  getAllRecords_("Ratings").forEach(function(rating) {
    const evaluationId = String(rating["EVALUATION ID"]);
    const targetId = evaluationIds[evaluationId];
    if (!targetId ||
        String(rating["CYCLE ID"]) !== String(evaluation["CYCLE ID"]) ||
        String(rating["EVALUATOR ID"]) !== String(evaluation["EVALUATOR ID"]) ||
        String(rating["TARGET ID"]) !== targetId) return;
    answersByTargetAndQuestion[targetId] =
      answersByTargetAndQuestion[targetId] || {};
    answersByTargetAndQuestion[targetId][String(rating["CYCLE QUESTION ID"])] =
      rating.ANSWER;
  });

  categories.forEach(function(category) {
    const categoryQuestions = ratingQuestions.filter(function(question) {
      return normalizeCategory_(question.CATEGORY) === category;
    });
    const averages = [];
    for (let peerIndex = 0; peerIndex < peerIds.length; peerIndex += 1) {
      const targetId = peerIds[peerIndex];
      if (!evaluationsByTarget[targetId]) return;
      const answers = answersByTargetAndQuestion[targetId] || {};
      let totalTenths = 0;
      let count = 0;
      for (let questionIndex = 0; questionIndex < categoryQuestions.length; questionIndex += 1) {
        const question = categoryQuestions[questionIndex];
        const answer = answers[String(question["CYCLE QUESTION ID"])];
        if (answer === "" || answer === undefined || answer === null) {
          if (String(question.REQUIRED).toLowerCase() === "true") return;
          continue;
        }
        totalTenths += ratingTenths_(Number(answer));
        count += 1;
      }
      if (!count) return;
      averages.push({ totalTenths: totalTenths, count: count });
    }

    const first = averages[0];
    const allIdentical = averages.every(function(average) {
      return average.totalTenths * first.count === first.totalTenths * average.count;
    });
    if (allIdentical) {
      throw apiException_(
        "VALIDATION",
        categoryLabel_(category) +
          ": Please distribute your ratings within each evaluation category. " +
          "You cannot assign the exact same rating to all group members."
      );
    }
  });
}

function ratingTenths_(value) {
  // Ratings are validated in 0.1 steps, so integer tenths avoid rounding averages.
  return Math.round(value * 10);
}

function applyEvaluationDraft_(cycleId, targetId, answers, student) {
  validateEvaluationTarget_(cycleId, targetId, student, true);
  const questions = getAllRecords_("CycleQuestions").filter(function(question) {
    return String(question["CYCLE ID"]) === cycleId;
  });
  const questionById = {};
  questions.forEach(function(question) {
    const questionId = String(question["CYCLE QUESTION ID"] || "");
    if (!questionId || questionById[questionId]) {
      throw apiException_(
        "CONFIGURATION",
        "This cycle has missing or duplicate snapshot IDs and must be fixed before use."
      );
    }
    questionById[questionId] = question;
  });

  const answerIds = {};
  const validatedAnswers = answers.map(function(item) {
    if (!item || typeof item.cycleQuestionId !== "string" ||
        !Object.prototype.hasOwnProperty.call(item, "answer")) {
      throw apiException_("VALIDATION", "Each answer needs a cycle question ID and answer.");
    }
    const questionId = item.cycleQuestionId.trim();
    const question = questionById[questionId];
    if (!question) {
      throw apiException_("VALIDATION", "An answer references a question outside this cycle.");
    }
    if (answerIds[questionId]) {
      throw apiException_("VALIDATION", "An answer was supplied more than once.");
    }
    answerIds[questionId] = true;

    let answer = item.answer;
    if (answer === null || answer === "") {
      answer = "";
    } else if (String(question.TYPE || "RATING").toUpperCase() === "RATING") {
      answer = validateRating_(answer);
    } else if (String(question.TYPE).toUpperCase() === "TEXT") {
      if (typeof answer !== "string" || answer.length > 4000) {
        throw apiException_("VALIDATION", "Text answers must be at most 4000 characters.");
      }
    } else {
      throw apiException_("CONFIGURATION", "A cycle question has an unsupported type.");
    }
    return { questionId: questionId, question: question, answer: answer };
  });

  let evaluation = findEvaluationRecord_(cycleId, student.studentId, targetId);
  if (evaluation && String(evaluation.STATUS).toUpperCase() === "SUBMITTED") {
    throw apiException_("CONFLICT", "Submitted evaluations cannot be edited.");
  }
  const now = new Date();
  if (!evaluation) {
    const evaluationId = Utilities.getUuid();
    const rowNumber = appendRecord_("Evaluations", {
      "EVALUATION ID": evaluationId,
      "CYCLE ID": cycleId,
      "EVALUATOR ID": student.studentId,
      "TARGET ID": targetId,
      STATUS: "DRAFT",
      "CREATED AT": now,
      "UPDATED AT": now
    });
    evaluation = findRecord_("Evaluations", "EVALUATION ID", evaluationId, false);
    if (!evaluation) throw new Error("Could not retrieve the newly created evaluation.");
    evaluation._rowNumber = rowNumber;
  }

  const ratingRecords = getRecords_("Ratings", false);
  validatedAnswers.forEach(function(validated) {
    const questionId = validated.questionId;
    const question = validated.question;
    const matchingRatings = ratingRecords.filter(function(rating) {
      return String(rating["EVALUATION ID"]) === String(evaluation["EVALUATION ID"]) &&
        String(rating["CYCLE QUESTION ID"]) === questionId;
    });
    if (matchingRatings.length > 1) {
      throw apiException_("CONFLICT", "Duplicate answers exist for a cycle question.");
    }
    const existing = matchingRatings[0] || null;
    const ratingRecord = {
      ANSWER: validated.answer,
      "UPDATED AT": now
    };
    if (existing) {
      updateRecord_("Ratings", existing._rowNumber, ratingRecord);
      existing.ANSWER = validated.answer;
    } else {
      const rowNumber = appendRecord_("Ratings", {
        "RATING ID": Utilities.getUuid(),
        "CYCLE ID": cycleId,
        "EVALUATOR ID": student.studentId,
        "TARGET ID": targetId,
        "QUESTION ID": String(question["QUESTION ID"] || ""),
        "CYCLE QUESTION ID": questionId,
        "EVALUATION ID": evaluation["EVALUATION ID"],
        ANSWER: validated.answer,
        "UPDATED AT": now
      });
      ratingRecords.push({
        _rowNumber: rowNumber,
        "EVALUATION ID": evaluation["EVALUATION ID"],
        "CYCLE QUESTION ID": questionId,
        ANSWER: validated.answer
      });
    }
  });

  updateRecord_("Evaluations", evaluation._rowNumber, {
    STATUS: "DRAFT",
    "UPDATED AT": now
  });
  evaluation.STATUS = "DRAFT";
  evaluation["UPDATED AT"] = now;
  return evaluation;
}

function validateEvaluationTarget_(cycleId, targetId, student, requireOpen) {
  if (!cycleId || !targetId) {
    throw apiException_("VALIDATION", "A cycle and target student are required.");
  }
  const cycle = getCycleForStudent_(cycleId, student);
  if (requireOpen && String(cycle.STATUS).toUpperCase() !== "OPEN") {
    throw apiException_("CONFLICT", "This evaluation period is not open.");
  }
  const evaluator = findRecord_("Students", "STUDENT ID", student.studentId, false);
  const target = findRecord_("Students", "STUDENT ID", targetId, false);
  if (!evaluator || !target) throw apiException_("NOT_FOUND", "Student record not found.");
  if (targetId === student.studentId) {
    throw apiException_("VALIDATION", "Students cannot rate themselves in peer evaluations.");
  }
  if (!String(evaluator["TEAM CODE"] || "").trim() ||
      String(evaluator["TEAM CODE"] || "").trim() !== String(target["TEAM CODE"] || "").trim() ||
      canonicalSubject_(evaluator.COURSE) !== canonicalSubject_(target.COURSE) ||
      canonicalSubject_(target.COURSE) !== canonicalSubject_(cycle.COURSE)) {
    throw apiException_("FORBIDDEN", "Evaluations are limited to students in the same project group.");
  }
  return { cycle: cycle, target: target };
}

function getCycleForStudent_(cycleId, student) {
  if (!cycleId) throw apiException_("VALIDATION", "A cycle ID is required.");
  const cycle = findRecord_("Evaluation Cycles", "CYCLE ID", cycleId, false);
  if (!cycle) throw apiException_("NOT_FOUND", "Evaluation period not found.");
  if (canonicalSubject_(cycle.COURSE) !== canonicalSubject_(student.subject)) {
    throw apiException_("FORBIDDEN", "This evaluation period is not for your subject.");
  }
  return cycle;
}

function findEvaluationRecord_(cycleId, evaluatorId, targetId) {
  const matches = getRecords_("Evaluations", false).filter(function(evaluation) {
    return String(evaluation["CYCLE ID"]) === cycleId &&
      String(evaluation["EVALUATOR ID"]) === String(evaluatorId) &&
      String(evaluation["TARGET ID"]) === String(targetId);
  });
  if (matches.length > 1) {
    throw apiException_("CONFLICT", "Duplicate evaluations exist for this cycle and student pair.");
  }
  return matches[0] || null;
}

function validateRating_(value) {
  const rating = value;
  if (typeof rating !== "number" || !isFinite(rating) || rating < 1 || rating > 10 ||
      Math.abs(rating * 10 - Math.round(rating * 10)) > 1e-8) {
    throw apiException_("VALIDATION", "Ratings must be from 1.0 to 10.0 in 0.1 increments.");
  }
  return Math.round(rating * 10) / 10;
}

function publicEvaluation_(evaluation, submitted) {
  return {
    id: String(evaluation["EVALUATION ID"]),
    cycleId: String(evaluation["CYCLE ID"]),
    targetId: String(evaluation["TARGET ID"]),
    status: submitted ? "SUBMITTED" : "DRAFT",
    submittedAt: dateToIso_(evaluation["SUBMITTED AT"])
  };
}

function dateToIso_(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return isNaN(date.getTime()) ? null : date.toISOString();
}

function calculateCycleResults_(cycleId) {
  if (!cycleId) throw apiException_("VALIDATION", "A cycle ID is required.");
  const cycle = findRecord_("Evaluation Cycles", "CYCLE ID", cycleId, false);
  if (!cycle) throw apiException_("NOT_FOUND", "Evaluation period not found.");
  validateActiveCycleQuestions_(cycleId);
  const cycleQuestions = getAllRecords_("CycleQuestions").filter(function(question) {
    return String(question["CYCLE ID"]) === cycleId &&
      String(question["MIGRATION STATUS"]).toUpperCase() === PEERTRACK_ACTIVE_STATUS_ &&
      String(question.TYPE || "RATING").toUpperCase() === "RATING";
  });
  const ratingCategoryById = {};
  cycleQuestions.forEach(function(question) {
    const key = String(question["CYCLE QUESTION ID"] || "");
    if (key) ratingCategoryById[key] = String(question.CATEGORY || "");
  });
  const submitted = getAllRecords_("Evaluations").filter(function(evaluation) {
    return String(evaluation["CYCLE ID"]) === cycleId &&
      String(evaluation.STATUS).toUpperCase() === "SUBMITTED";
  });
  const submittedIds = {};
  const submittedById = {};
  submitted.forEach(function(evaluation) {
    const evaluationId = String(evaluation["EVALUATION ID"]);
    submittedIds[evaluationId] = true;
    submittedById[evaluationId] = evaluation;
  });
  const ratings = getAllRecords_("Ratings").filter(function(rating) {
    return Boolean(ratingCategoryById[String(rating["CYCLE QUESTION ID"] || "")]) &&
      submittedIds[String(rating["EVALUATION ID"])] &&
      String(rating["CYCLE ID"]) === cycleId;
  });
  const peerRatingsByTarget = {};
  const peerRatingsByTargetCategory = {};
  ratings.forEach(function(rating) {
    const evaluation = submittedById[String(rating["EVALUATION ID"])];
    const cycleQuestionId = String(rating["CYCLE QUESTION ID"] || "");
    if (String(evaluation["CYCLE ID"]) !== cycleId ||
        String(evaluation["EVALUATOR ID"]) !== String(rating["EVALUATOR ID"]) ||
        String(evaluation["TARGET ID"]) !== String(rating["TARGET ID"]) ||
        !ratingCategoryById[cycleQuestionId]) {
      throw apiException_(
        "CONFIGURATION",
        "A submitted rating has a missing or inconsistent cycle-question reference."
      );
    }
    const targetId = String(evaluation["TARGET ID"]);
    const evaluatorId = String(evaluation["EVALUATOR ID"]);
    if (evaluatorId === targetId) return;
    peerRatingsByTarget[targetId] = peerRatingsByTarget[targetId] || [];
    peerRatingsByTarget[targetId].push(rating);
    const category = String(ratingCategoryById[cycleQuestionId] || "");
    peerRatingsByTargetCategory[targetId] =
      peerRatingsByTargetCategory[targetId] || {};
    peerRatingsByTargetCategory[targetId][category] =
      peerRatingsByTargetCategory[targetId][category] || [];
    peerRatingsByTargetCategory[targetId][category].push(rating);
  });
  const students = getAllRecords_("Students").filter(function(student) {
    return canonicalSubject_(student.COURSE) === canonicalSubject_(cycle.COURSE);
  });
  const categories = [];
  cycleQuestions.forEach(function(question) {
    if (categories.indexOf(String(question.CATEGORY)) === -1) categories.push(String(question.CATEGORY));
  });
  const studentResults = students.map(function(student) {
    const studentId = String(student["STUDENT ID"] || "");
    const targetRatings = peerRatingsByTarget[studentId] || [];
    const targetRatingsByCategory =
      peerRatingsByTargetCategory[studentId] || {};
    const categoryResults = categories.map(function(category) {
      const studentRatings = targetRatingsByCategory[category] || [];
      const values = studentRatings.map(function(rating) { return Number(rating.ANSWER); })
        .filter(function(value) { return isFinite(value); });
      const raters = {};
      studentRatings.forEach(function(rating) {
        raters[String(rating["EVALUATOR ID"])] = true;
      });
      return {
        category: PEERTRACK_CATEGORY_IDS_[normalizeCategory_(category)] ||
          normalizeCategory_(category).toLowerCase(),
        categoryAverage: values.length
          ? roundResult_(values.reduce(function(sum, value) { return sum + value; }, 0) / values.length)
          : null,
        selfRating: null,
        raterCount: Object.keys(raters).length
      };
    });
    const allPeerValues = targetRatings.map(function(rating) {
      return Number(rating.ANSWER);
    })
      .filter(function(value) { return isFinite(value); });
    const allRaters = {};
    targetRatings.forEach(function(rating) {
      allRaters[String(rating["EVALUATOR ID"])] = true;
    });
    return {
      studentId: String(student["STUDENT ID"] || ""),
      name: String(student.NAME || ""),
      groupCode: String(student["TEAM CODE"] || ""),
      peerAverage: allPeerValues.length
        ? roundResult_(allPeerValues.reduce(function(sum, value) { return sum + value; }, 0) /
          allPeerValues.length)
        : null,
      selfRating: null,
      raterCount: Object.keys(allRaters).length,
      categories: categoryResults
    };
  });
  return {
    cycleId: cycleId,
    subject: String(cycle.COURSE || ""),
    period: String(cycle.PERIOD || ""),
    submittedEvaluationCount: submitted.length,
    students: studentResults
  };
}

function calculateCycleResultsForCycles_(cycleIds) {
  if (!Array.isArray(cycleIds) || cycleIds.length === 0) {
    throw apiException_("VALIDATION", "At least one cycle ID is required.");
  }
  return cycleIds.map(function(cycleId) {
    return calculateCycleResults_(String(cycleId || "").trim());
  });
}

function roundResult_(value) {
  return Math.round((value + 1e-8) * 100) / 100;
}

function testEditorEvaluationRoundTrip() {
  assertTestSpreadsheet_();
  getRecords_("Question Bank", false);
  getRecords_("Evaluation Cycles", false);
  getRecords_("CycleQuestions", false);
  getRecords_("Ratings", false);

  const suffix = Utilities.getUuid();
  const groupCode = "PT-TEST-" + suffix;
  const evaluatorId = "PT-TEST-E-" + suffix;
  const targetId = "PT-TEST-T-" + suffix;
  let cycleId = "";
  let evaluationId = "";
  let failure = null;
  try {
    appendRecord_("Groups", {
      "GROUP CODE": groupCode,
      "SOFTWARE NAME": "PeerTrack temporary integration test",
      STATUS: "TEST",
      SUBJECT: "Capstone 1"
    });
    appendRecords_("Students", [
      {
        "STUDENT ID": evaluatorId,
        NAME: "PeerTrack temporary evaluator",
        COURSE: "Capstone 1",
        "TEAM CODE": groupCode,
        EMAIL: evaluatorId.toLowerCase() + "@example.test",
        ROLE: "STUDENT",
        "ACCOUNT STATUS": "TEST"
      },
      {
        "STUDENT ID": targetId,
        NAME: "PeerTrack temporary target",
        COURSE: "Capstone 1",
        "TEAM CODE": groupCode,
        EMAIL: targetId.toLowerCase() + "@example.test",
        ROLE: "STUDENT",
        "ACCOUNT STATUS": "TEST"
      }
    ]);

    const cycle = createCycle_({
      subject: "Capstone 1",
      name: "Temporary integration test " + suffix,
      categories: ["requirements-and-planning", "design-and-development"]
    }, { studentId: "EDITOR_TEST" });
    cycleId = cycle.data.id;
    setCycleStatus_({ cycleId: cycleId, status: "OPEN" }, { studentId: "EDITOR_TEST" });

    const student = { studentId: evaluatorId, subject: "Capstone 1" };
    const cycleQuestions = getAllRecords_("CycleQuestions").filter(function(question) {
      return String(question["CYCLE ID"]) === cycleId &&
        String(question["MIGRATION STATUS"]).toUpperCase() === PEERTRACK_ACTIVE_STATUS_;
    });
    const firstRating = cycleQuestions.find(function(question) {
      return String(question.TYPE).toUpperCase() === "RATING";
    });
    if (!firstRating) {
      throw apiException_(
        "CONFIGURATION",
        "No rating snapshot was created. Verify the canonical Question Bank contains 10 active RATING rows for each selected category."
      );
    }
    saveEvaluationDraft_({
      cycleId: cycleId,
      targetId: targetId,
      answers: [{ cycleQuestionId: firstRating["CYCLE QUESTION ID"], answer: 8.5 }]
    }, student);
    saveEvaluationDraft_({
      cycleId: cycleId,
      targetId: targetId,
      answers: [{ cycleQuestionId: firstRating["CYCLE QUESTION ID"], answer: 8.7 }]
    }, student);
    if (getAllRecords_("Ratings").filter(function(rating) {
      return String(rating["CYCLE ID"]) === cycleId;
    }).length !== 1) {
      throw new Error("Draft update duplicated a rating row.");
    }

    const answers = cycleQuestions.map(function(question) {
      return {
        cycleQuestionId: String(question["CYCLE QUESTION ID"]),
        answer: String(question.TYPE).toUpperCase() === "TEXT"
          ? "Temporary integration-test feedback."
          : question["CYCLE QUESTION ID"] === firstRating["CYCLE QUESTION ID"] ? 8.7 : 8.0
      };
    });
    saveEvaluationDraft_({
      cycleId: cycleId,
      targetId: targetId,
      answers: answers
    }, student);
    const saved = getEvaluationForStudent_(cycleId, targetId, student);
    if (saved.status !== "DRAFT" || saved.answers.length !== cycleQuestions.length) {
      throw new Error("The saved draft did not round-trip from the spreadsheet.");
    }

    const submission = submitEvaluation_({
      cycleId: cycleId,
      targetId: targetId
    }, student);
    if (submission.data.status !== "SUBMITTED") {
      throw new Error("Evaluation submission did not return SUBMITTED.");
    }
    const evaluation = findEvaluationRecord_(cycleId, evaluatorId, targetId);
    evaluationId = String(evaluation["EVALUATION ID"]);
    const results = calculateCycleResults_(cycleId);
    if (results.submittedEvaluationCount !== 1 ||
        !results.students.some(function(result) {
          return result.studentId === targetId && result.raterCount === 1;
        })) {
      throw new Error("Submitted-only results were not calculated from the test evaluation.");
    }
    return {
      success: true,
      message: "Editor-only evaluation round trip passed; temporary test rows were removed.",
      spreadsheet: getSpreadsheet_().getName()
    };
  } catch (error) {
    failure = error;
  } finally {
    try {
      deleteRowsWhere_("Ratings", function(record) {
        return (cycleId && String(record["CYCLE ID"]) === cycleId) ||
          String(record["EVALUATOR ID"]) === evaluatorId ||
          String(record["TARGET ID"]) === targetId ||
          String(record["EVALUATION ID"]) === evaluationId;
      });
      deleteRowsWhere_("Evaluations", function(record) {
        return (cycleId && String(record["CYCLE ID"]) === cycleId) ||
          String(record["EVALUATOR ID"]) === evaluatorId ||
          String(record["TARGET ID"]) === targetId ||
          String(record["EVALUATION ID"]) === evaluationId;
      });
      deleteRowsWhere_("CycleQuestions", function(record) {
        return cycleId && String(record["CYCLE ID"]) === cycleId;
      });
      deleteRowsWhere_("Evaluation Cycles", function(record) {
        return cycleId && String(record["CYCLE ID"]) === cycleId;
      });
      deleteRowsWhere_("Students", function(record) {
        return String(record["STUDENT ID"]) === evaluatorId ||
          String(record["STUDENT ID"]) === targetId;
      });
      deleteRowsWhere_("Groups", function(record) {
        return String(record["GROUP CODE"]) === groupCode;
      });
    } catch (cleanupError) {
      throw new Error(
        "Editor test cleanup failed; inspect only records with test IDs " +
        suffix + ". Cleanup error: " + cleanupError.message
      );
    }
  }
  if (failure) throw failure;
}

function deleteRowsWhere_(sheetName, predicate) {
  const sheet = getSheet_(sheetName);
  const rows = getRecords_(sheetName, true).filter(predicate).map(function(record) {
    return record._rowNumber;
  }).sort(function(left, right) {
    return right - left;
  });
  rows.forEach(function(rowNumber) {
    sheet.deleteRow(rowNumber);
  });
  clearRecordCache_(sheetName);
}

function requireAdmin_(accessToken) {
  const student = getSessionStudent_(accessToken);
  if (String(student.role).toUpperCase() !== "ADMIN") {
    throw apiException_("FORBIDDEN", "Administrator access is required.");
  }
  return student;
}

function normalizeCategory_(value) {
  return String(value || "").trim().toUpperCase().replace(/[\s_-]+/g, "");
}

function isActiveQuestion_(question) {
  const active = question.ACTIVE;
  return active === "" || active === true || String(active).toLowerCase() === "true";
}

function cycleStatusLabel_(status) {
  const normalized = String(status || "").trim().toUpperCase();
  if (normalized === "OPEN") return "Open";
  if (normalized === "ARCHIVED") return "Archived";
  return "Closed";
}

function withScriptLock_(callback) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    return callback();
  } finally {
    lock.releaseLock();
  }
}

function apiException_(code, message) {
  const error = new Error(message);
  error.apiCode = code;
  return error;
}

function apiError_(error) {
  const code = error && error.apiCode ? error.apiCode : "INTERNAL";
  const message = error && error.apiCode
    ? error.message
    : "The request could not be completed.";
  if (code === "INTERNAL") Logger.log("PeerTrack API failure.");
  return { success: false, error: { code: code, message: message } };
}

function jsonOutput_(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function verificationResultPage_(result) {
  const success = Boolean(result && result.success);
  const title = success ? "Email verified" : "Verification link unavailable";
  const message = success
    ? result.data.message
    : result && result.error && result.error.message
      ? result.error.message
      : "The verification link could not be validated.";
  const color = success ? "#247a4a" : "#a34235";
  const html = '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + escapeHtml_(title) + ' | Peer Evaluation</title>' +
    '<style> *{box-sizing:border-box} body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#f4f3ef;color:#20242a;font-family:Arial,sans-serif}.card{width:min(100%,520px);overflow:hidden;background:#fff;border:1px solid #e5e2d9;box-shadow:0 18px 50px #20242a14}.brand{padding:24px 30px;background:#f4cf4b}.brand strong{display:block;font-size:18px;letter-spacing:.04em}.brand span{display:block;margin-top:6px;font-size:11px;font-weight:700;letter-spacing:.08em}.content{padding:36px 30px}.mark{width:42px;height:42px;display:grid;place-items:center;border-radius:50%;background:' + color + '18;color:' + color + ';font-size:22px;font-weight:700}.content h1{margin:20px 0 10px;font-size:25px}.content p{margin:0;color:#62666b;font-size:15px;line-height:1.7}.footer{padding:16px 30px;border-top:1px solid #e5e2d9;color:#777;font-size:12px}</style>' +
    '</head><body><main class="card"><header class="brand"><strong>Peer Evaluation</strong><span>WILDCAT INNOVATION LABS</span></header>' +
    '<section class="content"><div class="mark" aria-hidden="true">' + (success ? "&#10003;" : "!") + '</div>' +
    '<h1>' + escapeHtml_(title) + '</h1><p>' + escapeHtml_(message) + '</p></section>' +
    '<footer class="footer">Peer Evaluation · CIT-U</footer></main></body></html>';
  return HtmlService.createHtmlOutput(html)
    .setTitle(title)
    .addMetaTag("viewport", "width=device-width, initial-scale=1");
}
