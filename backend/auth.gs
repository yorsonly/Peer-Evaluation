const PEERTRACK_PASSWORD_ITERATIONS_ = 600000;
const PEERTRACK_SESSION_HOURS_ = 8;
const PEERTRACK_VERIFICATION_MINUTES_ = 30;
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
  const password = String(request.password || "");
  const domain = String(
    PropertiesService.getScriptProperties().getProperty("CITU_EMAIL_DOMAIN") || ""
  ).trim().toLowerCase();

  if (!domain) {
    throw apiException_("CONFIGURATION", "CITU_EMAIL_DOMAIN is not configured.");
  }
  if (!email.endsWith("@" + domain)) {
    throw apiException_("VALIDATION", "Use your official CIT-U email address.");
  }
  validatePassword_(password);

  const cache = CacheService.getScriptCache();
  const registrationKey = "register:" + digestToken_(email);
  const registrationAttempts = Number(cache.get(registrationKey) || 0);
  if (registrationAttempts >= 4) {
    throw apiException_("RATE_LIMITED", "Too many registration attempts. Try again later.");
  }
  cache.put(registrationKey, String(registrationAttempts + 1), 3600);

  const rosterStudent = findRecord_("Students", "EMAIL", email, true);
  if (!rosterStudent || !rosterStudent["STUDENT ID"] ||
      String(rosterStudent["ACCOUNT STATUS"]).toUpperCase() === "ACTIVE") {
    return {
      success: true,
      data: { message: "If eligible, check your CIT-U email for a verification link." }
    };
  }
  const previousVerification = asDate_(rosterStudent["VERIFY SENT AT"]);
  if (previousVerification && Date.now() - previousVerification.getTime() < 60000) {
    throw apiException_("RATE_LIMITED", "Wait before requesting another verification email.");
  }

  const passwordHash = hashPassword_(password);
  const token = randomToken_();
  const registration = withScriptLock_(function() {
    const student = findRecord_("Students", "EMAIL", email, true);
    if (!student || !student["STUDENT ID"]) return null;
    const status = String(student["ACCOUNT STATUS"] || "").toUpperCase();
    if (status === "ACTIVE") {
      return null;
    }
    const lastSent = asDate_(student["VERIFY SENT AT"]);
    if (lastSent && Date.now() - lastSent.getTime() < 60000) {
      throw apiException_("RATE_LIMITED", "Wait before requesting another verification email.");
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + PEERTRACK_VERIFICATION_MINUTES_ * 60000);
    updateRecord_("Students", student._rowNumber, {
      "PASSWORD HASH": passwordHash,
      "ACCOUNT STATUS": "PENDING",
      ROLE: student.ROLE || "STUDENT",
      "VERIFY TOKEN HASH": digestToken_(token),
      "VERIFY EXPIRES AT": expiresAt,
      "VERIFY SENT AT": now,
      "CREATED AT": student["CREATED AT"] || now,
      "UPDATED AT": now
    });

    return { email: email, token: token };
  });
  if (!registration) {
    return {
      success: true,
      data: { message: "If eligible, check your CIT-U email for a verification link." }
    };
  }
  const appUrl = ScriptApp.getService().getUrl();
  if (!appUrl) {
    throw apiException_("CONFIGURATION", "Deploy the Apps Script web app before registration.");
  }
  sendVerificationEmail_(registration.email, appUrl, registration.token);
  return {
    success: true,
    data: { message: "Check your CIT-U email for a verification link." }
  };
}

function sendVerificationEmail_(recipient, appUrl, token) {
  const verificationUrl =
    appUrl + "?action=auth.verify&token=" + encodeURIComponent(token);
  const maskedRecipient = maskEmailAddress_(recipient);
  Logger.log(JSON.stringify({
    event: "verification_email_submission_started",
    service: "MailApp",
    recipient: maskedRecipient
  }));
  try {
    MailApp.sendEmail({
      to: recipient,
      subject: "Verify your PeerTrack account",
      body: "Verify your PeerTrack account: " + verificationUrl,
      htmlBody: '<p>Verify your PeerTrack account:</p><p><a href="' +
        verificationUrl +
        '">Verify email</a></p><p>This link expires in 30 minutes.</p>'
    });
  } catch (error) {
    Logger.log(JSON.stringify({
      event: "verification_email_submission_failed",
      service: "MailApp",
      recipient: maskedRecipient,
      error: safeEmailServiceError_(error)
    }));
    throw apiException_(
      "EMAIL_SEND_FAILED",
      "Registration is pending, but Apps Script could not submit the verification email. Check the Apps Script execution log."
    );
  }
  Logger.log(JSON.stringify({
    event: "verification_email_submission_accepted",
    service: "MailApp",
    recipient: maskedRecipient,
    deliveryConfirmed: false
  }));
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
      student: publicStudent_(student)
    }
  };
}

function logoutStudent_(accessToken) {
  const session = findActiveSession_(accessToken);
  updateRecord_("AuthSessions", session._rowNumber, { "REVOKED AT": new Date() });
  return { success: true, data: { message: "Signed out." } };
}

function getSessionStudent_(accessToken) {
  const session = findActiveSession_(accessToken);
  const student = findRecord_("Students", "STUDENT ID", session["STUDENT ID"], true);
  if (!student ||
      String(student["ACCOUNT STATUS"]).toUpperCase() !== "ACTIVE" ||
      !student["EMAIL VERIFIED AT"]) {
    throw apiException_("UNAUTHORIZED", "The session is no longer valid.");
  }
  return publicStudent_(student);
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
