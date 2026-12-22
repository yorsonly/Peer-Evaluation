const PEERTRACK_PASSWORD_ITERATIONS_ = 600000;
const PEERTRACK_SESSION_HOURS_ = 8;
const PEERTRACK_TEMPORARY_PIN_MINUTES_ = 30;
const PEERTRACK_FRONTEND_URL_ = "https://peerevaluation-two.vercel.app/";
const PEERTRACK_SHA256_INITIAL_ = [
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
];
const PEERTRACK_SHA256_CONSTANTS_ = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5,
  0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc,
  0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
  0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3,
  0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5,
  0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
];

function registerStudent_(request) {
  requireAuthenticationEnabled_();
  const email = normalizeEmail_(request.email);
  const studentId = String(request.studentId || "").trim();
  const domain = String(
    PropertiesService.getScriptProperties().getProperty("CITU_EMAIL_DOMAIN") || ""
  ).trim().toLowerCase();

  if (!domain) {
    throw apiException_("CONFIGURATION", "CITU_EMAIL_DOMAIN is not configured.");
  }
  if (!email || !email.endsWith("@" + domain)) {
    throw apiException_("VALIDATION", "Use your official CIT-U email address.");
  }
  if (!studentId) {
    throw apiException_("VALIDATION", "Your Student ID is required.");
  }

  const cache = CacheService.getScriptCache();
  const registrationKey = "register:" + digestToken_(studentId.toUpperCase());
  const registrationAttempts = Number(cache.get(registrationKey) || 0);
  if (registrationAttempts >= 4) {
    throw apiException_("RATE_LIMITED", "Too many registration attempts. Try again later.");
  }
  cache.put(registrationKey, String(registrationAttempts + 1), 3600);

  const rosterStudent = findRecord_("Students", "STUDENT ID", studentId, true);
  if (!rosterStudent) {
    throw apiException_(
      "STUDENT_NOT_FOUND",
      "Account doesn't exist. If eligible, please contact the WIL NAS."
    );
  }
  const previousVerification = asDate_(rosterStudent["VERIFY SENT AT"]);
  if (previousVerification && Date.now() - previousVerification.getTime() < 60000) {
    throw apiException_("RATE_LIMITED", "Wait before requesting another PIN.");
  }

  const pin = randomPin_();
  const passwordHash = hashPassword_(pin);
  const registration = withScriptLock_(function() {
    const student = findRecord_("Students", "STUDENT ID", studentId, true);
    if (!student) {
      throw apiException_(
        "STUDENT_NOT_FOUND",
        "Account doesn't exist. If eligible, please contact the WIL NAS."
      );
    }
    const status = String(student["ACCOUNT STATUS"] || "").toUpperCase();
    const passwordChangeRequired =
      student["PASSWORD CHANGE REQUIRED"] === true ||
      String(student["PASSWORD CHANGE REQUIRED"]).toLowerCase() === "true";
    if (status === "ACTIVE" && student["PASSWORD HASH"] && !passwordChangeRequired) {
      throw apiException_(
        "ALREADY_REGISTERED",
        "This account already exists. Sign in or contact the WIL NAS to update your email."
      );
    }
    const emailOwner = findRecord_("Students", "EMAIL", email, true);
    if (emailOwner &&
        String(emailOwner["STUDENT ID"]).trim().toLowerCase() !== studentId.toLowerCase()) {
      throw apiException_(
        "EMAIL_IN_USE",
        "This email address is already associated with another student."
      );
    }
    const lastSent = asDate_(student["VERIFY SENT AT"]);
    if (lastSent && Date.now() - lastSent.getTime() < 60000) {
      throw apiException_("RATE_LIMITED", "Wait before requesting another PIN.");
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + PEERTRACK_TEMPORARY_PIN_MINUTES_ * 60000);
    updateRecord_("Students", student._rowNumber, {
      EMAIL: email,
      "PASSWORD HASH": passwordHash,
      "ACCOUNT STATUS": "ACTIVE",
      ROLE: student.ROLE || "STUDENT",
      "EMAIL VERIFIED AT": student["EMAIL VERIFIED AT"] || now,
      "PASSWORD CHANGE REQUIRED": true,
      "TEMPORARY PIN EXPIRES AT": expiresAt,
      "VERIFY TOKEN HASH": "",
      "VERIFY EXPIRES AT": "",
      "VERIFY SENT AT": now,
      "CREATED AT": student["CREATED AT"] || now,
      "UPDATED AT": now
    });

    return { email: email, name: String(student.NAME || ""), pin: pin };
  });
  sendTemporaryPinEmail_(registration.email, registration.name, registration.pin);
  return {
    success: true,
    data: { message: "Check your CIT-U email for your Peer Evaluation PIN." }
  };
}

function sendTemporaryPinEmail_(recipient, studentName, pin) {
  const nameParts = String(studentName || "").trim().split(/\s+/).filter(Boolean);
  const firstName = nameParts.shift() || "Student";
  const lastName = nameParts.join(" ");
  const greetingName = [firstName, lastName].filter(Boolean).join(" ");
  const escapedName = escapeHtml_(greetingName);
  const escapedPin = escapeHtml_(pin);
  const frontendUrl = escapeHtml_(
    PropertiesService.getScriptProperties().getProperty("PEERTRACK_FRONTEND_URL") ||
    PEERTRACK_FRONTEND_URL_
  );
  const wilLogoBase64 = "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";
  const wilLogoBlob = Utilities.newBlob(
    Utilities.base64Decode(wilLogoBase64),
    "image/png",
    "WILLogo.png"
  );
  const plainText = [
    "Peer Evaluation",
    "WILDCAT INNOVATION LABS",
    "",
    "Hello " + greetingName + ",",
    "",
    "Thank you for registering for Peer Evaluation! Your account has been created successfully.",
    "",
    "To get started, use the PIN provided below to access your account. For your security, please change your password once you have logged in.",
    "",
    "Your PIN: " + pin,
    "This temporary PIN expires in 30 minutes.",
    "",
    "Sign in with your PIN: " + frontendUrl,
    "",
    "This is an automated security email. If you did not register for a Peer Evaluation account, please ignore this email.",
    "",
    "© 2027 Peer Evaluation CIT-U. All Rights Reserved."
  ].join("\n");
  const htmlBody = '<div style="margin:0;padding:32px 12px;background:#f4f3ef;font-family:Arial,sans-serif;color:#20242a;">' +
    '<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e5e2d9;">' +
    '<tr><td style="padding:28px 32px 22px;background:#f4cf4b;">' +
    '<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;"><tr>' +
    '<td style="vertical-align:middle;"><div style="font-size:12px;font-weight:700;letter-spacing:2px;">Peer Evaluation</div>' +
    '<div style="margin-top:8px;font-size:13px;font-weight:600;">WILDCAT INNOVATION LABS</div></td>' +
    '<td style="width:72px;vertical-align:middle;text-align:right;">' +
    '<img src="cid:WILLogo" width="72" height="72" alt="WILDCAT INNOVATION LABS" ' +
    'style="display:block;width:72px;height:72px;border:0;margin-left:auto;"></td>' +
    '</tr></table>' +
    '</td></tr><tr><td style="padding:32px;">' +
    '<h1 style="margin:0 0 20px;font-size:22px;line-height:1.35;">Hello ' + escapedName + ',</h1>' +
    '<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Thank you for registering for Peer Evaluation! Your account has been created successfully.</p>' +
    '<p style="margin:0 0 22px;font-size:15px;line-height:1.6;">To get started, use the PIN below to access your account. For your security, please change your password once you have logged in.</p>' +
    '<div style="padding:18px 20px;background:#faf8f0;border-left:4px solid #f4cf4b;">' +
    '<div style="font-size:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#555;">Your PIN</div>' +
    '<div style="margin-top:8px;font-family:monospace;font-size:30px;font-weight:700;letter-spacing:6px;color:#20242a;">' + escapedPin + '</div>' +
    '<div style="margin-top:10px;font-size:12px;color:#666;">This temporary PIN expires in 30 minutes.</div>' +
    '<div style="margin-top:18px;"><a href="' + frontendUrl + '" target="_blank" ' +
    'style="display:inline-block;padding:12px 18px;background:#f4cf4b;border:1px solid #d8b62f;' +
    'color:#20242a;font-size:13px;font-weight:700;text-decoration:none;">Sign in with your PIN</a></div>' +
    '</div><p style="margin:24px 0 0;font-size:13px;line-height:1.6;color:#555;">This is an automated security email. If you did not register for a Peer Evaluation account, please ignore this email.</p>' +
    '</td></tr><tr><td style="padding:18px 32px;border-top:1px solid #e5e2d9;font-size:11px;line-height:1.5;color:#777;">© 2027 Peer Evaluation CIT-U. All Rights Reserved.</td></tr>' +
    '</table></div>';
  const maskedRecipient = maskEmailAddress_(recipient);
  Logger.log(JSON.stringify({
    event: "temporary_pin_email_submission_started",
    service: "MailApp",
    recipient: maskedRecipient
  }));
  try {
    MailApp.sendEmail({
      to: recipient,
      subject: "Your Peer Evaluation account PIN",
      body: plainText,
      htmlBody: htmlBody,
      inlineImages: { WILLogo: wilLogoBlob }
    });
  } catch (error) {
    Logger.log(JSON.stringify({
      event: "temporary_pin_email_submission_failed",
      service: "MailApp",
      recipient: maskedRecipient,
      error: safeEmailServiceError_(error)
    }));
    throw apiException_(
      "EMAIL_SEND_FAILED",
      "Your account setup could not submit the PIN email. Wait one minute and request another PIN."
    );
  }
  Logger.log(JSON.stringify({
    event: "temporary_pin_email_submission_accepted",
    service: "MailApp",
    recipient: maskedRecipient,
    deliveryConfirmed: false
  }));
}

function randomPin_() {
  let digits = "";
  while (digits.length < 8) {
    digits += Utilities.getUuid().replace(/\D/g, "");
  }
  return digits.slice(0, 8);
}

function testPeerTrackEmailService() {
  const properties = PropertiesService.getScriptProperties();
  const testSpreadsheetId = properties.getProperty("TEST_SPREADSHEET_ID");
  const spreadsheetId = properties.getProperty("SPREADSHEET_ID");
  const productionSpreadsheetId = properties.getProperty("PRODUCTION_SPREADSHEET_ID");
  if (properties.getProperty("APP_ENV") !== "test" ||
      !testSpreadsheetId ||
      spreadsheetId !== testSpreadsheetId ||
      !productionSpreadsheetId ||
      productionSpreadsheetId === testSpreadsheetId ||
      properties.getProperty("DEV_TEST_CONFIRMATION") !==
        "I CONFIRM THIS IS A NON-PRODUCTION SPREADSHEET") {
    throw apiException_(
      "UNSAFE_ENVIRONMENT",
      "Email diagnostics are restricted to the explicitly confirmed test project."
    );
  }

  const recipient = String(
    properties.getProperty("EMAIL_DIAGNOSTIC_RECIPIENT") || ""
  ).trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(recipient)) {
    throw apiException_(
      "CONFIGURATION",
      "Set EMAIL_DIAGNOSTIC_RECIPIENT to the designated test inbox."
    );
  }

  const startedAt = Date.now();
  let result;
  try {
    MailApp.sendEmail({
      to: recipient,
      subject: "[PeerTrack TEST] Email service diagnostic",
      body: "This single diagnostic message tests Apps Script MailApp submission for the PeerTrack test project. It contains no verification link."
    });
    result = {
      success: true,
      acceptedByMailApp: true,
      recipient: maskEmailAddress_(recipient),
      elapsedMilliseconds: Date.now() - startedAt,
      error: null
    };
  } catch (error) {
    result = {
      success: false,
      acceptedByMailApp: false,
      recipient: maskEmailAddress_(recipient),
      elapsedMilliseconds: Date.now() - startedAt,
      error: safeEmailServiceError_(error)
    };
  }
  Logger.log("PeerTrack email diagnostic: " + JSON.stringify(result));
  return result;
}

function maskEmailAddress_(email) {
  const parts = String(email).split("@");
  if (parts.length !== 2) return "[invalid email]";
  return parts[0].charAt(0) + "***@" + parts[1];
}

function safeEmailServiceError_(error) {
  const name = error && error.name ? String(error.name) : "Error";
  const message = String(error && error.message ? error.message : error || "Unknown error")
    .replace(/https?:\/\/[^\s"'<>]+/gi, "[URL REDACTED]")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[EMAIL REDACTED]")
    .replace(/\b(password|token)\b(\s*[:=]\s*)[^\s,;]+/gi, "$1$2[REDACTED]")
    .slice(0, 500);
  return name + ": " + message;
}

function verifyEmail_(token) {
  requireAuthenticationEnabled_();
  if (!token || typeof token !== "string") {
    throw apiException_("VALIDATION", "A verification token is required.");
  }
  return withScriptLock_(function() {
    const student = findRecord_(
      "Students",
      "VERIFY TOKEN HASH",
      digestToken_(token),
      true
    );
    if (!student || String(student["ACCOUNT STATUS"]).toUpperCase() !== "PENDING") {
      throw apiException_("INVALID_TOKEN", "The verification link is invalid or expired.");
    }
    const expiresAt = asDate_(student["VERIFY EXPIRES AT"]);
    if (!expiresAt || expiresAt.getTime() <= Date.now()) {
      throw apiException_("INVALID_TOKEN", "The verification link is invalid or expired.");
    }
    const now = new Date();
    updateRecord_("Students", student._rowNumber, {
      "ACCOUNT STATUS": "ACTIVE",
      "EMAIL VERIFIED AT": now,
      "VERIFY TOKEN HASH": "",
      "VERIFY EXPIRES AT": "",
      "UPDATED AT": now
    });
    return {
      success: true,
      data: { message: "Email verified. You can now sign in." }
    };
  });
}

function loginFaculty_(request) {
  requireAuthenticationEnabled_();
  const facultyId = String(request.facultyId || "").trim();
  const password = String(request.password || "");
  const attemptKey = "faculty-login:" + digestToken_(facultyId.toUpperCase());
  const cache = CacheService.getScriptCache();
  const attempts = Number(cache.get(attemptKey) || 0);
  if (attempts >= 8) {
    throw apiException_("RATE_LIMITED", "Too many sign-in attempts. Try again later.");
  }

  const faculty = facultyId
    ? findRecord_("Faculty", "FACULTYID", facultyId, true)
    : null;
  const role = String(faculty ? recordValue_(faculty, "ROLE") : "").trim().toUpperCase();
  const storedPassword = faculty ? recordValue_(faculty, "PASSWORD") : "";
  const valid = faculty &&
    role === "ADMIN" &&
    password !== "" &&
    String(storedPassword == null ? "" : storedPassword) === password;
  if (!valid) {
    cache.put(attemptKey, String(attempts + 1), 900);
    throw apiException_("UNAUTHORIZED", "Faculty ID or password is incorrect.");
  }
  cache.remove(attemptKey);

  const token = randomToken_();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + PEERTRACK_SESSION_HOURS_ * 3600000);
  appendRecord_("AuthSessions", {
    "SESSION ID": Utilities.getUuid(),
    "STUDENT ID": "FACULTY:" + String(recordValue_(faculty, "FACULTYID")),
    "TOKEN HASH": digestToken_(token),
    "EXPIRES AT": expiresAt,
    "CREATED AT": now
  });
  return {
    success: true,
    data: {
      accessToken: token,
      expiresAt: expiresAt.toISOString(),
      student: publicFaculty_(faculty)
    }
  };
}

function loginStudent_(request) {
  requireAuthenticationEnabled_();
  const email = normalizeEmail_(request.email);
  const password = String(request.password || "");
  const attemptKey = "login:" + digestToken_(email);
  const cache = CacheService.getScriptCache();
  const attempts = Number(cache.get(attemptKey) || 0);
  if (attempts >= 8) {
    throw apiException_("RATE_LIMITED", "Too many sign-in attempts. Try again later.");
  }

  const student = findRecord_("Students", "EMAIL", email, true);
  const valid = student &&
    String(student["ACCOUNT STATUS"]).toUpperCase() === "ACTIVE" &&
    Boolean(student["EMAIL VERIFIED AT"]) &&
    verifyPassword_(password, String(student["PASSWORD HASH"] || ""));
  if (!valid) {
    cache.put(attemptKey, String(attempts + 1), 900);
    throw apiException_("UNAUTHORIZED", "Email or password is incorrect.");
  }
  const mustChangePassword =
    student["PASSWORD CHANGE REQUIRED"] === true ||
    String(student["PASSWORD CHANGE REQUIRED"]).toLowerCase() === "true";
  if (mustChangePassword) {
    const pinExpiresAt = asDate_(student["TEMPORARY PIN EXPIRES AT"]);
    if (!pinExpiresAt || pinExpiresAt.getTime() <= Date.now()) {
      cache.put(attemptKey, String(attempts + 1), 900);
      throw apiException_(
        "PIN_EXPIRED",
        "Your temporary PIN has expired. Register again with your email and Student ID to request a new one."
      );
    }
  }
  cache.remove(attemptKey);

  const token = randomToken_();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + PEERTRACK_SESSION_HOURS_ * 3600000);
  appendRecord_("AuthSessions", {
    "SESSION ID": Utilities.getUuid(),
    "STUDENT ID": student["STUDENT ID"],
    "TOKEN HASH": digestToken_(token),
    "EXPIRES AT": expiresAt,
    "CREATED AT": now
  });
  return {
    success: true,
    data: {
      accessToken: token,
      expiresAt: expiresAt.toISOString(),
      student: publicStudent_(student),
      mustChangePassword: mustChangePassword
    }
  };
}

function changeStudentPassword_(request) {
  requireAuthenticationEnabled_();
  const session = findActiveSession_(request.accessToken);
  const currentPassword = String(request.currentPassword || "");
  const newPassword = String(request.newPassword || "");
  validatePassword_(newPassword);
  const student = findRecord_("Students", "STUDENT ID", session["STUDENT ID"], true);
  if (!student ||
      String(student["ACCOUNT STATUS"]).toUpperCase() !== "ACTIVE" ||
      !student["EMAIL VERIFIED AT"]) {
    throw apiException_("UNAUTHORIZED", "The session is no longer valid.");
  }
  const mustChangePassword =
    student["PASSWORD CHANGE REQUIRED"] === true ||
    String(student["PASSWORD CHANGE REQUIRED"]).toLowerCase() === "true";
  const currentPasswordHash = String(student["PASSWORD HASH"] || "");
  if (!mustChangePassword) {
    if (!currentPassword) {
      throw apiException_("VALIDATION", "Your current password is required.");
    }
    if (!verifyPassword_(currentPassword, currentPasswordHash)) {
      throw apiException_("VALIDATION", "Your current password is incorrect.");
    }
  }
  if (verifyPassword_(newPassword, currentPasswordHash)) {
    throw apiException_(
      "VALIDATION",
      "Choose a password different from your temporary PIN."
    );
  }
  const passwordHash = hashPassword_(newPassword);
  return withScriptLock_(function() {
    const currentStudent = findRecord_(
      "Students",
      "STUDENT ID",
      session["STUDENT ID"],
      true
    );
    if (!currentStudent ||
        String(currentStudent["ACCOUNT STATUS"]).toUpperCase() !== "ACTIVE" ||
        !currentStudent["EMAIL VERIFIED AT"]) {
      throw apiException_("UNAUTHORIZED", "The session is no longer valid.");
    }
    const currentStudentRequiresPasswordChange =
      currentStudent["PASSWORD CHANGE REQUIRED"] === true ||
      String(currentStudent["PASSWORD CHANGE REQUIRED"]).toLowerCase() === "true";
    if (currentStudentRequiresPasswordChange !== mustChangePassword) {
      throw apiException_("INVALID_REQUEST", "Your password status changed. Sign in again.");
    }
    if (String(currentStudent["PASSWORD HASH"] || "") !== currentPasswordHash) {
      throw apiException_(
        "INVALID_REQUEST",
        "Your temporary PIN was replaced. Sign in with the latest PIN."
      );
    }
    if (!mustChangePassword &&
        !verifyPassword_(currentPassword, currentPasswordHash)) {
      throw apiException_("VALIDATION", "Your current password is incorrect.");
    }
    updateRecord_("Students", currentStudent._rowNumber, {
      "PASSWORD HASH": passwordHash,
      "PASSWORD CHANGE REQUIRED": false,
      "TEMPORARY PIN EXPIRES AT": "",
      "UPDATED AT": new Date()
    });
    return { success: true, data: { student: publicStudent_(currentStudent) } };
  });
}

function logoutStudent_(accessToken) {
  const session = findActiveSession_(accessToken);
  updateRecord_("AuthSessions", session._rowNumber, { "REVOKED AT": new Date() });
  return { success: true, data: { message: "Signed out." } };
}

function getSessionStudent_(accessToken) {
  const session = findActiveSession_(accessToken);
  const sessionIdentity = String(session["STUDENT ID"] || "");
  if (sessionIdentity.indexOf("FACULTY:") === 0) {
    const facultyId = sessionIdentity.slice("FACULTY:".length);
    const faculty = findRecord_("Faculty", "FACULTYID", facultyId, true);
    if (!faculty ||
        String(recordValue_(faculty, "ROLE") || "").trim().toUpperCase() !== "ADMIN") {
      throw apiException_("UNAUTHORIZED", "The session is no longer valid.");
    }
    return publicFaculty_(faculty);
  }
  const student = findRecord_("Students", "STUDENT ID", session["STUDENT ID"], true);
  if (!student ||
      String(student["ACCOUNT STATUS"]).toUpperCase() !== "ACTIVE" ||
      !student["EMAIL VERIFIED AT"]) {
    throw apiException_("UNAUTHORIZED", "The session is no longer valid.");
  }
  if (student["PASSWORD CHANGE REQUIRED"] === true ||
      String(student["PASSWORD CHANGE REQUIRED"]).toLowerCase() === "true") {
    throw apiException_(
      "PASSWORD_CHANGE_REQUIRED",
      "Change your temporary PIN to a new password before continuing."
    );
  }
  return publicStudent_(student);
}

function requireStudentSession_(accessToken) {
  const profile = getSessionStudent_(accessToken);
  if (String(profile.studentId).indexOf("FACULTY:") === 0) {
    throw apiException_("FORBIDDEN", "Student access is required.");
  }
  return profile;
}

function findActiveSession_(accessToken) {
  requireAuthenticationEnabled_();
  if (typeof accessToken !== "string" || accessToken.length < 32) {
    throw apiException_("UNAUTHORIZED", "Sign in is required.");
  }
  const session = findRecord_("AuthSessions", "TOKEN HASH", digestToken_(accessToken), true);
  const expiresAt = session && asDate_(session["EXPIRES AT"]);
  if (!session || session["REVOKED AT"] || !expiresAt || expiresAt.getTime() <= Date.now()) {
    throw apiException_("UNAUTHORIZED", "The session is invalid or expired.");
  }
  return session;
}

function publicStudent_(student) {
  return {
    studentId: String(student["STUDENT ID"]),
    name: String(student.NAME || ""),
    email: String(student.EMAIL || ""),
    subject: String(student.COURSE || ""),
    section: String(student.SECTION || ""),
    teamCode: String(student["TEAM CODE"] || ""),
    role: String(student.ROLE || "STUDENT").toUpperCase()
  };
}

function publicFaculty_(faculty) {
  return {
    studentId: "FACULTY:" + String(recordValue_(faculty, "FACULTYID")),
    name: String(recordValue_(faculty, "FULLNAME") || ""),
    email: "",
    subject: "",
    section: "",
    teamCode: "",
    role: String(recordValue_(faculty, "ROLE") || "").toUpperCase()
  };
}

function recordValue_(record, columnName) {
  const normalizedColumn = normalizeHeader_(columnName);
  const key = Object.keys(record).find(function(name) {
    return normalizeHeader_(name) === normalizedColumn;
  });
  return key === undefined ? "" : record[key];
}

function normalizeEmail_(email) {
  return String(email || "").trim().toLowerCase();
}

function validatePassword_(password) {
  if (password.length < 8 || password.length > 128) {
    throw apiException_("VALIDATION", "Password must be between 8 and 128 characters.");
  }
}

function hashPassword_(password) {
  const salt = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    Utilities.newBlob(randomToken_()).getBytes()
  ).slice(0, 16);
  const derived = pbkdf2Sha256_(
    Utilities.newBlob(password).getBytes(),
    salt,
    PEERTRACK_PASSWORD_ITERATIONS_
  );
  return [
    "pbkdf2-sha256",
    PEERTRACK_PASSWORD_ITERATIONS_,
    Utilities.base64Encode(salt),
    Utilities.base64Encode(derived)
  ].join("$");
}

function verifyPassword_(password, encodedHash) {
  const parts = encodedHash.split("$");
  if (parts.length !== 4 ||
      parts[0] !== "pbkdf2-sha256" ||
      Number(parts[1]) !== PEERTRACK_PASSWORD_ITERATIONS_) {
    return false;
  }
  const expected = Utilities.base64Decode(parts[3]);
  const actual = pbkdf2Sha256_(
    Utilities.newBlob(password).getBytes(),
    Utilities.base64Decode(parts[2]),
    PEERTRACK_PASSWORD_ITERATIONS_
  );
  return constantTimeBytesEqual_(expected, actual);
}

function pbkdf2Sha256_(passwordBytes, saltBytes, iterations) {
  const salt = unsignedBytes_(saltBytes);
  const password = unsignedBytes_(passwordBytes);
  const hmac = createHmacSha256_(password);
  const firstBlock = new Uint8Array(salt.length + 4);
  firstBlock.set(salt);
  firstBlock[firstBlock.length - 1] = 1;
  let current = new Uint8Array(32);
  hmac(firstBlock, current);
  const result = current.slice();
  let next = new Uint8Array(32);

  for (let iteration = 1; iteration < iterations; iteration += 1) {
    hmac(current, next);
    for (let index = 0; index < result.length; index += 1) {
      result[index] ^= next[index];
    }
    const previous = current;
    current = next;
    next = previous;
  }
  return signedBytes_(result);
}

function createHmacSha256_(keyBytes) {
  let key = keyBytes;
  if (key.length > 64) key = sha256Bytes_(key);

  const innerPad = new Uint8Array(64);
  const outerPad = new Uint8Array(64);
  for (let index = 0; index < 64; index += 1) {
    const value = index < key.length ? key[index] : 0;
    innerPad[index] = value ^ 0x36;
    outerPad[index] = value ^ 0x5c;
  }

  const words = new Int32Array(64);
  const innerState = PEERTRACK_SHA256_INITIAL_.slice();
  const outerState = PEERTRACK_SHA256_INITIAL_.slice();
  sha256Compress_(innerState, innerPad, words);
  sha256Compress_(outerState, outerPad, words);

  const innerWorkState = new Int32Array(8);
  const outerWorkState = new Int32Array(8);
  const innerBlock = new Uint8Array(64);
  const outerBlock = new Uint8Array(64);
  const innerDigest = new Uint8Array(32);
  outerBlock[32] = 0x80;
  writeSha256Length_(outerBlock, 96);
  let previousInnerLength = -1;

  // Keep the 600k-round loop in JavaScript instead of crossing the Apps Script service boundary.
  return function(message, output) {
    if (message.length > 55) {
      throw new Error("HMAC input is too long for the optimized SHA-256 path.");
    }

    if (message.length !== previousInnerLength) {
      if (previousInnerLength >= 0) innerBlock[previousInnerLength] = 0;
      innerBlock[message.length] = 0x80;
      writeSha256Length_(innerBlock, 64 + message.length);
      previousInnerLength = message.length;
    }
    innerBlock.set(message);
    innerWorkState.set(innerState);
    sha256Compress_(innerWorkState, innerBlock, words);
    writeSha256State_(innerWorkState, innerDigest);

    outerBlock.set(innerDigest);
    outerWorkState.set(outerState);
    sha256Compress_(outerWorkState, outerBlock, words);
    writeSha256State_(outerWorkState, output);
  };
}

function sha256Bytes_(input) {
  const bytes = unsignedBytes_(input);
  const state = new Int32Array(PEERTRACK_SHA256_INITIAL_);
  const words = new Int32Array(64);
  const paddedLength = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLength);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  writeSha256Length_(padded.subarray(padded.length - 64), bytes.length);
  for (let offset = 0; offset < padded.length; offset += 64) {
    sha256Compress_(state, padded.subarray(offset, offset + 64), words);
  }
  const output = new Uint8Array(32);
  writeSha256State_(state, output);
  return output;
}

function sha256Compress_(state, block, words) {
  const constants = PEERTRACK_SHA256_CONSTANTS_;
  for (let index = 0; index < 16; index += 1) {
    const offset = index * 4;
    words[index] = (
      (block[offset] << 24) |
      (block[offset + 1] << 16) |
      (block[offset + 2] << 8) |
      block[offset + 3]
    );
  }
  for (let index = 16; index < 64; index += 1) {
    const x = words[index - 15];
    const y = words[index - 2];
    const s0 = ((x >>> 7) | (x << 25)) ^
      ((x >>> 18) | (x << 14)) ^
      (x >>> 3);
    const s1 = ((y >>> 17) | (y << 15)) ^
      ((y >>> 19) | (y << 13)) ^
      (y >>> 10);
    words[index] = (
      words[index - 16] + s0 + words[index - 7] + s1
    ) | 0;
  }

  let a = state[0];
  let b = state[1];
  let c = state[2];
  let d = state[3];
  let e = state[4];
  let f = state[5];
  let g = state[6];
  let h = state[7];
  for (let index = 0; index < 64; index += 1) {
    const sum1 = ((e >>> 6) | (e << 26)) ^
      ((e >>> 11) | (e << 21)) ^
      ((e >>> 25) | (e << 7));
    const choice = (e & f) ^ (~e & g);
    const temp1 = (h + sum1 + choice + constants[index] + words[index]) | 0;
    const sum0 = ((a >>> 2) | (a << 30)) ^
      ((a >>> 13) | (a << 19)) ^
      ((a >>> 22) | (a << 10));
    const majority = (a & b) ^ (a & c) ^ (b & c);
    const temp2 = (sum0 + majority) | 0;
    h = g;
    g = f;
    f = e;
    e = (d + temp1) | 0;
    d = c;
    c = b;
    b = a;
    a = (temp1 + temp2) | 0;
  }
  state[0] = (state[0] + a) | 0;
  state[1] = (state[1] + b) | 0;
  state[2] = (state[2] + c) | 0;
  state[3] = (state[3] + d) | 0;
  state[4] = (state[4] + e) | 0;
  state[5] = (state[5] + f) | 0;
  state[6] = (state[6] + g) | 0;
  state[7] = (state[7] + h) | 0;
}

function writeSha256Length_(block, byteLength) {
  const bitLength = byteLength * 8;
  const high = Math.floor(bitLength / 0x100000000);
  const low = bitLength >>> 0;
  block[56] = (high >>> 24) & 255;
  block[57] = (high >>> 16) & 255;
  block[58] = (high >>> 8) & 255;
  block[59] = high & 255;
  block[60] = (low >>> 24) & 255;
  block[61] = (low >>> 16) & 255;
  block[62] = (low >>> 8) & 255;
  block[63] = low & 255;
}

function writeSha256State_(state, output) {
  for (let index = 0; index < 8; index += 1) {
    const value = state[index];
    const offset = index * 4;
    output[offset] = (value >>> 24) & 255;
    output[offset + 1] = (value >>> 16) & 255;
    output[offset + 2] = (value >>> 8) & 255;
    output[offset + 3] = value & 255;
  }
}

function unsignedBytes_(bytes) {
  const result = new Uint8Array(bytes.length);
  for (let index = 0; index < bytes.length; index += 1) {
    result[index] = bytes[index] & 255;
  }
  return result;
}

function signedBytes_(bytes) {
  const result = new Array(bytes.length);
  for (let index = 0; index < bytes.length; index += 1) {
    result[index] = bytes[index] > 127 ? bytes[index] - 256 : bytes[index];
  }
  return result;
}

function constantTimeBytesEqual_(left, right) {
  if (!left || !right || left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= (left[index] & 255) ^ (right[index] & 255);
  }
  return difference === 0;
}

function randomToken_() {
  return Utilities.getUuid() + Utilities.getUuid();
}

function escapeHtml_(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function digestToken_(token) {
  return Utilities.base64Encode(
    Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256,
      Utilities.newBlob(String(token)).getBytes()
    )
  );
}

function asDate_(value) {
  if (value instanceof Date && !isNaN(value.getTime())) return value;
  if (!value) return null;
  const parsed = new Date(value);
  return isNaN(parsed.getTime()) ? null : parsed;
}

function requireAuthenticationEnabled_() {
  if (PropertiesService.getScriptProperties().getProperty("AUTH_ENABLED") !== "true") {
    throw apiException_(
      "CONFIGURATION",
      "Authentication is disabled until the Apps Script deployment is verified."
    );
  }
}

function testPasswordHasher() {
  assertPbkdf2Vector_(
    "password",
    "salt",
    1,
    "120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b"
  );
  assertPbkdf2Vector_(
    "password",
    "salt",
    2,
    "ae4d0c95af6b46d32d0adff928f06dd02a303f8ef3c251dfd6e2d85a95474c43"
  );
  assertPbkdf2Vector_(
    "password",
    "salt",
    4096,
    "c5e478d59288c841aa530db6845c4c8d962893a001ce4e11a4963873aa98134a"
  );
  assertPbkdf2Vector_(
    "p".repeat(128),
    "salt",
    2,
    "803060431327c347052a525f8b86dd009b5084206c49178ac324b9a8fedb2dd4"
  );
  assertPbkdf2Vector_(
    "päss🔐",
    "salt",
    2,
    "794e86770a77fda41f5c318bb8b9f75203b534b85654121d620a65e12c89d624"
  );
  return {
    algorithm: "PBKDF2-HMAC-SHA-256",
    iterationsTested: [1, 2, 4096],
    longPasswordTested: true,
    unicodePasswordTested: true,
    productionIterations: PEERTRACK_PASSWORD_ITERATIONS_,
    correctnessPassed: true,
    productionRuntimeTestRequired: true
  };
}

function testPasswordHasherProductionOnce() {
  const password = Utilities.newBlob("PeerTrack-production-vector").getBytes();
  const salt = Utilities.newBlob("PeerTrackTestSalt").getBytes();
  const startedAt = Date.now();
  const derived = pbkdf2Sha256_(
    password,
    salt,
    PEERTRACK_PASSWORD_ITERATIONS_
  );
  const elapsedMilliseconds = Date.now() - startedAt;
  const expectedHex =
    "92dc80d89f51777e8f375661684d76b01ee3cc2bc355314c2c380612a7fb8461";
  if (bytesToHex_(derived) !== expectedHex) {
    throw new Error("Production PBKDF2 test vector did not match.");
  }
  return {
    algorithm: "PBKDF2-HMAC-SHA-256",
    iterations: PEERTRACK_PASSWORD_ITERATIONS_,
    elapsedMilliseconds: elapsedMilliseconds,
    correctnessPassed: true
  };
}

function assertPbkdf2Vector_(password, salt, iterations, expectedHex) {
  const result = pbkdf2Sha256_(
    Utilities.newBlob(password).getBytes(),
    Utilities.newBlob(salt).getBytes(),
    iterations
  );
  if (bytesToHex_(result) !== expectedHex) {
    throw new Error("PBKDF2 correctness test failed at " + iterations + " iterations.");
  }
}

function bytesToHex_(bytes) {
  return bytes.map(function(value) {
    return (value & 255).toString(16).padStart(2, "0");
  }).join("");
}
