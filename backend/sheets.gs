const PEERTRACK_RECORD_CACHE_ = {};

const PEERTRACK_SHEET_HEADERS_ = {
  "Students": [
    "NAME", "STUDENT ID", "COURSE", "SECTION", "TEAM CODE", "EMAIL",
    "PASSWORD HASH", "ACCOUNT STATUS", "ROLE", "EMAIL VERIFIED AT",
    "VERIFY TOKEN HASH", "VERIFY EXPIRES AT", "VERIFY SENT AT",
    "PASSWORD CHANGE REQUIRED", "TEMPORARY PIN EXPIRES AT",
    "CREATED AT", "UPDATED AT"
  ],
  "Faculty": ["FACULTYID", "FULLNAME", "PASSWORD", "ROLE"],
  "Groups": [
    "GROUP CODE", "SOFTWARE NAME", "DESCRIPTION", "STATUS", "SUBJECT"
  ],
  "Question Bank": [
    "QUESTION ID", "CATEGORY", "QUESTION TEXT", "TYPE", "POSITION", "ACTIVE"
  ],
  "Evaluation Cycles": [
    "CYCLE ID", "COURSE", "PERIOD", "STATUS", "OPEN AT", "CLOSES AT",
    "CREATED BY", "UPDATED BY", "CREATED AT", "UPDATED AT"
  ],
  "CycleQuestions": [
    "CYCLE ID", "CYCLE QUESTION ID", "QUESTION ID", "CATEGORY", "POSITION",
    "TYPE", "REQUIRED", "QUESTION TEXT SNAPSHOT", "MIGRATION STATUS"
  ],
  "Ratings": [
    "RATING ID", "CYCLE ID", "EVALUATOR ID", "TARGET ID", "QUESTION ID",
    "ANSWER", "EVALUATION ID", "CYCLE QUESTION ID", "UPDATED AT"
  ],
  "Results Summary": [
    "CYCLE ID", "STUDENT ID", "GROUP ID", "CATEGORY", "SELF RATING",
    "GROUP RATING AVG", "RATER COUNT", "CALCULATED AT"
  ],
  "Evaluations": [
    "EVALUATION ID", "CYCLE ID", "EVALUATOR ID", "TARGET ID", "STATUS",
    "FEEDBACK", "SUBMITTED AT", "CREATED AT", "UPDATED AT"
  ],
  "AuthSessions": [
    "SESSION ID", "STUDENT ID", "TOKEN HASH", "EXPIRES AT",
    "REVOKED AT", "CREATED AT"
  ]
};

const PEERTRACK_PRIVATE_HEADERS_ = [
  "PASSWORD", "PASSWORD HASH", "VERIFY TOKEN HASH", "TOKEN HASH"
];

const PEERTRACK_LEGACY_SHEET_NAMES_ = {
  "Question Bank": "QuestionBank",
  "Evaluation Cycles": "EvaluationCycles",
  "Results Summary": "ResultsSummary"
};

const PEERTRACK_REVIEW_STATUS_ = "LEGACY_REVIEW";
const PEERTRACK_ACTIVE_STATUS_ = "ACTIVE";

function getSpreadsheet_() {
  const spreadsheetId = PropertiesService
    .getScriptProperties()
    .getProperty("SPREADSHEET_ID");

  if (!spreadsheetId) {
    throw new Error("SPREADSHEET_ID is not configured in Script Properties.");
  }

  return SpreadsheetApp.openById(spreadsheetId);
}

function getSheet_(sheetName) {
  if (!Object.prototype.hasOwnProperty.call(PEERTRACK_SHEET_HEADERS_, sheetName)) {
    throw apiException_("SCHEMA", "Non-canonical sheet name is not allowed: " + sheetName);
  }
  const sheet = getSpreadsheet_().getSheetByName(sheetName);
  if (!sheet) {
    const legacyName = PEERTRACK_LEGACY_SHEET_NAMES_[sheetName];
    if (legacyName && getSpreadsheet_().getSheetByName(legacyName)) {
      throw apiException_(
        "SCHEMA",
        "Canonical sheet is missing: " + sheetName +
        ". Legacy sheet " + legacyName + " is preserved but is not used. Review and create the canonical tab manually."
      );
    }
    throw apiException_("SCHEMA", "Required canonical sheet is missing: " + sheetName);
  }
  return sheet;
}

/**
 * Adds only missing tabs and headers. Existing data, columns, and the legacy
 * PASSWORD column are left untouched.
 */
function setupPeerTrackSheets() {
  const spreadsheet = assertTestSpreadsheet_();
  const createdSheets = [];
  const addedHeaders = [];
  const preservedLegacySheets = [];
  const blockedSheets = [];

  Object.keys(PEERTRACK_SHEET_HEADERS_).forEach(function(sheetName) {
    let sheet = spreadsheet.getSheetByName(sheetName);
    const legacyName = PEERTRACK_LEGACY_SHEET_NAMES_[sheetName];
    if (legacyName && spreadsheet.getSheetByName(legacyName)) {
      preservedLegacySheets.push({ canonical: sheetName, legacy: legacyName });
      if (!sheet) {
        blockedSheets.push({
          sheet: sheetName,
          reason: "A legacy sheet exists; setup will not create a duplicate canonical tab automatically."
        });
        return;
      }
    }
    if (!sheet) {
      sheet = spreadsheet.insertSheet(sheetName);
      createdSheets.push(sheetName);
    }

    const lastColumn = sheet.getLastColumn();
    if (lastColumn === 0) {
      const headers = PEERTRACK_SHEET_HEADERS_[sheetName];
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      addedHeaders.push({ sheet: sheetName, headers: headers });
      return;
    }

    const currentHeaders = sheet.getRange(1, 1, 1, lastColumn).getValues()[0];
    const normalized = {};
    currentHeaders.forEach(function(header) {
      normalized[normalizeHeader_(header)] = true;
    });

    const missing = PEERTRACK_SHEET_HEADERS_[sheetName].filter(function(header) {
      return !normalized[normalizeHeader_(header)];
    });
    if (missing.length) {
      sheet.getRange(1, lastColumn + 1, 1, missing.length).setValues([missing]);
      addedHeaders.push({ sheet: sheetName, headers: missing });
    }
  });

  return {
    success: true,
    createdSheets: createdSheets,
    addedHeaders: addedHeaders,
    preservedLegacySheets: preservedLegacySheets,
    blockedSheets: blockedSheets
  };
}

function getPeerTrackSheetReport() {
  const spreadsheet = getSpreadsheet_();
  const report = { canonical: {}, preservedLegacySheets: [] };
  Object.keys(PEERTRACK_SHEET_HEADERS_).forEach(function(sheetName) {
    const sheet = spreadsheet.getSheetByName(sheetName);
    const legacyName = PEERTRACK_LEGACY_SHEET_NAMES_[sheetName];
    report.canonical[sheetName] = {
      exists: Boolean(sheet),
      missingHeaders: !sheet
        ? PEERTRACK_SHEET_HEADERS_[sheetName].slice()
        : sheet.getLastColumn() === 0
          ? PEERTRACK_SHEET_HEADERS_[sheetName].slice()
          : missingSheetHeaders_(sheetName, getHeaderMap_(sheet))
    };
    if (legacyName && spreadsheet.getSheetByName(legacyName)) {
      report.preservedLegacySheets.push({
        canonical: sheetName,
        legacy: legacyName,
        activeSource: sheet ? sheetName : null,
        note: "Legacy tab is preserved and is never read as the active source."
      });
    }
  });
  return report;
}

function missingSheetHeaders_(sheetName, headerMap) {
  return PEERTRACK_SHEET_HEADERS_[sheetName].filter(function(header) {
    return !headerMap[normalizeHeader_(header)];
  });
}

function normalizeHeader_(header) {
  return String(header == null ? "" : header)
    .trim()
    .toUpperCase()
    .replace(/[\s_-]+/g, " ");
}

function getHeaderMap_(sheet) {
  const lastColumn = sheet.getLastColumn();
  if (lastColumn === 0) {
    throw new Error("Sheet has no header row: " + sheet.getName());
  }

  const headers = sheet.getRange(1, 1, 1, lastColumn).getValues()[0];
  const map = {};
  headers.forEach(function(header, index) {
    const key = normalizeHeader_(header);
    if (!key) return;
    if (map[key] !== undefined) {
      throw new Error("Duplicate column header in " + sheet.getName() + ": " + header);
    }
    map[key] = index + 1;
  });
  return map;
}

function getRecords_(sheetName, includePrivate) {
  const cacheKey = sheetName + ":" + (includePrivate ? "private" : "public");
  if (PEERTRACK_RECORD_CACHE_[cacheKey]) {
    return PEERTRACK_RECORD_CACHE_[cacheKey].map(function(record) {
      return Object.assign({}, record);
    });
  }
  const sheet = getSheet_(sheetName);
  const lastRow = sheet.getLastRow();
  const headerMap = getHeaderMap_(sheet);
  validateSheetSchema_(sheetName, headerMap);
  if (lastRow < 2) {
    PEERTRACK_RECORD_CACHE_[cacheKey] = [];
    return [];
  }

  const values = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getValues();
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const records = values.map(function(row, rowIndex) {
    const record = { _rowNumber: rowIndex + 2 };
    headers.forEach(function(header, index) {
      const normalized = normalizeHeader_(header);
      if (!includePrivate && PEERTRACK_PRIVATE_HEADERS_.indexOf(normalized) !== -1) return;
      record[String(header)] = row[index];
    });
    record._headerMap = headerMap;
    return record;
  });
  PEERTRACK_RECORD_CACHE_[cacheKey] = records;
  return records.map(function(record) {
    return Object.assign({}, record);
  });
}

function getAllRecords_(sheetName) {
  return getRecords_(sheetName, false).map(function(record) {
    delete record._rowNumber;
    delete record._headerMap;
    return record;
  });
}

function validateSheetSchema_(sheetName, headerMap) {
  const expected = PEERTRACK_SHEET_HEADERS_[sheetName];
  if (!expected) {
    throw apiException_("SCHEMA", "No canonical schema is defined for sheet: " + sheetName);
  }
  const missing = missingSheetHeaders_(sheetName, headerMap);
  if (missing.length) {
    throw apiException_(
      "SCHEMA",
      "Sheet " + sheetName + " is missing required columns: " + missing.join(", ") +
      ". Run setupPeerTrackSheets() on the dedicated test spreadsheet, then review the migration report."
    );
  }
}

function assertTestSpreadsheet_() {
  const properties = PropertiesService.getScriptProperties();
  const spreadsheetId = properties.getProperty("SPREADSHEET_ID");
  if (properties.getProperty("APP_ENV") !== "test" ||
      !spreadsheetId ||
      properties.getProperty("TEST_SPREADSHEET_ID") !== spreadsheetId ||
      !properties.getProperty("PRODUCTION_SPREADSHEET_ID") ||
      properties.getProperty("PRODUCTION_SPREADSHEET_ID") === spreadsheetId ||
      properties.getProperty("DEV_TEST_CONFIRMATION") !==
        "I CONFIRM THIS IS A NON-PRODUCTION SPREADSHEET") {
    throw apiException_(
      "UNSAFE_ENVIRONMENT",
      "This operation is restricted to the explicitly confirmed dedicated test spreadsheet."
    );
  }
  if (properties.getProperty("AUTH_ENABLED") !== null) {
    throw apiException_(
      "UNSAFE_ENVIRONMENT",
      "Keep AUTH_ENABLED unset for editor-only database migration and tests."
    );
  }
  return getSpreadsheet_();
}

/**
 * Assigns IDs to legacy cycle-question rows without activating them, then repairs
 * only rating references that resolve to exactly one (cycle, question) snapshot.
 * Ambiguous or missing references remain untouched and are reported.
 */
function migrateCycleQuestionIds() {
  const spreadsheet = assertTestSpreadsheet_();
  const cycleQuestionsSheet = getSheet_("CycleQuestions");
  const ratingsSheet = getSheet_("Ratings");
  const cycleQuestions = getRecords_("CycleQuestions", true);
  const ratings = getRecords_("Ratings", true);
  const idOwners = {};
  const report = {
    spreadsheet: spreadsheet.getName(),
    generatedCycleQuestionIds: 0,
    repairedRatingReferences: 0,
    legacyRowsForReview: [],
    unresolvedRatingReferences: [],
    duplicateCycleQuestionIds: [],
    inconsistentRatingReferences: []
  };

  cycleQuestions.forEach(function(question) {
    const id = String(question["CYCLE QUESTION ID"] || "").trim();
    if (!id) return;
    if (!idOwners[id]) idOwners[id] = [];
    idOwners[id].push(question);
  });
  Object.keys(idOwners).forEach(function(id) {
    if (idOwners[id].length > 1) {
      report.duplicateCycleQuestionIds.push({
        cycleQuestionId: id,
        rows: idOwners[id].map(function(question) { return question._rowNumber; })
      });
    }
  });

  cycleQuestions.forEach(function(question) {
    let id = String(question["CYCLE QUESTION ID"] || "").trim();
    const updates = {};
    if (!id) {
      do {
        id = Utilities.getUuid();
      } while (idOwners[id]);
      updates["CYCLE QUESTION ID"] = id;
      question["CYCLE QUESTION ID"] = id;
      idOwners[id] = [question];
      report.generatedCycleQuestionIds += 1;
    }
    if (!String(question["MIGRATION STATUS"] || "").trim()) {
      updates["MIGRATION STATUS"] = PEERTRACK_REVIEW_STATUS_;
      question["MIGRATION STATUS"] = PEERTRACK_REVIEW_STATUS_;
    }
    if (Object.keys(updates).length) {
      updateRecord_("CycleQuestions", question._rowNumber, updates);
    }
    if (String(question["MIGRATION STATUS"]).toUpperCase() === PEERTRACK_REVIEW_STATUS_) {
      report.legacyRowsForReview.push(legacyQuestionReport_(question));
    }
  });

  ratings.forEach(function(rating) {
    const currentId = String(rating["CYCLE QUESTION ID"] || "").trim();
    if (currentId) {
      const ownerRows = idOwners[currentId] || [];
      const matchingOwners = ownerRows.filter(function(question) {
        return String(question["CYCLE ID"]) === String(rating["CYCLE ID"]) &&
          String(question["QUESTION ID"]) === String(rating["QUESTION ID"]);
      });
      if (ownerRows.length !== 1 || matchingOwners.length !== 1) {
        report.inconsistentRatingReferences.push({
          row: rating._rowNumber,
          cycleId: String(rating["CYCLE ID"] || ""),
          questionId: String(rating["QUESTION ID"] || ""),
          cycleQuestionId: currentId,
          reason: ownerRows.length > 1
            ? "CycleQuestion ID is duplicated."
            : "CycleQuestion ID does not match this rating's cycle and question."
        });
      }
      return;
    }

    const candidates = cycleQuestions.filter(function(question) {
      return String(question["CYCLE ID"]) === String(rating["CYCLE ID"]) &&
        String(question["QUESTION ID"]) === String(rating["QUESTION ID"]);
    });
    if (candidates.length === 1 &&
        String(candidates[0]["CYCLE QUESTION ID"] || "").trim() &&
        idOwners[String(candidates[0]["CYCLE QUESTION ID"])].length === 1) {
      const id = String(candidates[0]["CYCLE QUESTION ID"]);
      updateRecord_("Ratings", rating._rowNumber, { "CYCLE QUESTION ID": id });
      rating["CYCLE QUESTION ID"] = id;
      report.repairedRatingReferences += 1;
      return;
    }
    report.unresolvedRatingReferences.push({
      row: rating._rowNumber,
      cycleId: String(rating["CYCLE ID"] || ""),
      questionId: String(rating["QUESTION ID"] || ""),
      reason: candidates.length === 0
        ? "No CycleQuestions row matches this cycle and question."
        : "More than one CycleQuestions row matches this cycle and question."
    });
  });

  const duplicateIds = report.duplicateCycleQuestionIds.length;
  const unresolved = report.unresolvedRatingReferences.length +
    report.inconsistentRatingReferences.length;
  report.readyForNewEvaluations = duplicateIds === 0 && unresolved === 0;
  report.finalSchemaValid =
    Boolean(getHeaderMap_(cycleQuestionsSheet)[normalizeHeader_("CYCLE QUESTION ID")]) &&
    Boolean(getHeaderMap_(ratingsSheet)[normalizeHeader_("CYCLE QUESTION ID")]);
  return report;
}

function legacyQuestionReport_(question) {
  return {
    row: question._rowNumber,
    cycleId: String(question["CYCLE ID"] || ""),
    questionId: String(question["QUESTION ID"] || ""),
    category: String(question.CATEGORY || ""),
    reason: "Pre-migration snapshot retained for manual review; it is not active."
  };
}

function validateActiveCycleQuestions_(cycleId) {
  const questions = getAllRecords_("CycleQuestions").filter(function(question) {
    return String(question["CYCLE ID"]) === String(cycleId) &&
      String(question["MIGRATION STATUS"]).toUpperCase() === PEERTRACK_ACTIVE_STATUS_;
  });
  if (!questions.length) {
    throw apiException_(
      "CONFIGURATION",
      "No active question snapshots exist for evaluation cycle " + cycleId +
      ". Legacy snapshots are retained for review and are not active."
    );
  }
  const seen = {};
  questions.forEach(function(question) {
    const id = String(question["CYCLE QUESTION ID"] || "").trim();
    if (!id || seen[id]) {
      throw apiException_("CONFIGURATION", "The cycle has missing or duplicate CYCLE QUESTION ID values.");
    }
    seen[id] = true;
    const type = String(question.TYPE || "").trim().toUpperCase();
    const category = normalizeHeader_(question.CATEGORY).replace(/[\s_-]+/g, "");
    if (["RATING", "TEXT"].indexOf(type) === -1 ||
        !String(question["QUESTION ID"] || "").trim() ||
        !String(question["QUESTION TEXT SNAPSHOT"] || "").trim() ||
        (type === "RATING" && PEERTRACK_CATEGORIES_.indexOf(category) === -1) ||
        (type === "TEXT" && category !== "OVERALLFEEDBACK")) {
      throw apiException_(
        "CONFIGURATION",
        "An active cycle question has invalid type, category, question ID, or snapshot text."
      );
    }
  });
  return questions;
}

function findRecord_(sheetName, columnName, value, includePrivate) {
  const expected = String(value == null ? "" : value).trim().toLowerCase();
  const column = normalizeHeader_(columnName);
  return getRecords_(sheetName, includePrivate).find(function(record) {
    const key = Object.keys(record).find(function(name) {
      return normalizeHeader_(name) === column;
    });
    return key !== undefined &&
      String(record[key] == null ? "" : record[key]).trim().toLowerCase() === expected;
  }) || null;
}

function appendRecord_(sheetName, record) {
  return appendRecords_(sheetName, [record]);
}

function appendRecords_(sheetName, records) {
  if (!Array.isArray(records) || records.length === 0) return null;
  const sheet = getSheet_(sheetName);
  const lastColumn = sheet.getLastColumn();
  if (!lastColumn) throw new Error("Sheet has no header row: " + sheetName);
  validateSheetSchema_(sheetName, getHeaderMap_(sheet));

  const headers = sheet.getRange(1, 1, 1, lastColumn).getValues()[0];
  const rows = records.map(function(record) {
    const normalizedRecord = {};
    Object.keys(record).forEach(function(key) {
      normalizedRecord[normalizeHeader_(key)] = record[key];
    });
    return headers.map(function(header) {
      const key = normalizeHeader_(header);
      return Object.prototype.hasOwnProperty.call(normalizedRecord, key)
        ? normalizedRecord[key]
        : "";
    });
  });
  const firstRow = sheet.getLastRow() + 1;
  sheet.getRange(firstRow, 1, rows.length, lastColumn).setValues(rows);
  clearRecordCache_(sheetName);
  return firstRow;
}

function updateRecord_(sheetName, rowNumber, updates) {
  const sheet = getSheet_(sheetName);
  const headerMap = getHeaderMap_(sheet);
  validateSheetSchema_(sheetName, headerMap);
  const lastColumn = sheet.getLastColumn();
  const values = sheet.getRange(rowNumber, 1, 1, lastColumn).getValues()[0];
  Object.keys(updates).forEach(function(key) {
    const column = headerMap[normalizeHeader_(key)];
    if (!column) throw new Error("Unknown column for " + sheetName + ": " + key);
    values[column - 1] = updates[key];
  });
  sheet.getRange(rowNumber, 1, 1, lastColumn).setValues([values]);
  clearRecordCache_(sheetName);
}

function clearRecordCache_(sheetName) {
  delete PEERTRACK_RECORD_CACHE_[sheetName + ":public"];
  delete PEERTRACK_RECORD_CACHE_[sheetName + ":private"];
}

function testSpreadsheetConnection() {
  const spreadsheet = getSpreadsheet_();
  return {
    success: true,
    spreadsheet: spreadsheet.getName(),
    sheets: spreadsheet.getSheets().map(function(sheet) { return sheet.getName(); })
  };
}

function testGetStudents() {
  return getAllRecords_("Students");
}

