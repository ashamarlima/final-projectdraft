const fs = require("fs");
const path = require("path");

const { expect, test } = require("@playwright/test");

const outputDir = path.join(
  __dirname,
  "..",
  "docs",
  "screenshots",
  "login"
);

const runStamp = new Date()
  .toISOString()
  .replace(/[-:.TZ]/g, "")
  .slice(0, 14);

const password = "E2ePass123!";
const student = {
  name: "E2E Student",
  email: `e2e.student.${runStamp}@example.com`
};
const teacher = {
  name: "E2E Teacher",
  email: `e2e.teacher.${runStamp}@example.com`
};

const records = [];

let shotNumber = 0;

function slug(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

fs.mkdirSync(outputDir, {
  recursive: true
});

for (const entry of fs.readdirSync(outputDir)) {
  if (/\.(png|md|json)$/i.test(entry)) {
    fs.rmSync(path.join(outputDir, entry), {
      force: true
    });
  }
}

async function capture(page, feature, state, caption) {
  shotNumber += 1;

  const file = `${String(shotNumber).padStart(2, "0")}-${slug(
    feature
  )}-${slug(state)}.png`;

  await page.waitForTimeout(300);

  await page.screenshot({
    path: path.join(outputDir, file),
    fullPage: true,
    animations: "disabled",
    caret: "hide"
  });

  records.push({
    number: shotNumber,
    feature,
    state,
    caption,
    file
  });

  console.log(`[capture] ${file} :: ${caption}`);
}

async function delayApi(page, pattern, delayMs) {
  const handler = async (route) => {
    await new Promise((resolve) => setTimeout(resolve, delayMs));

    try {
      await route.continue();
    } catch {
      // The test may have navigated away while the delay was running.
    }
  };

  await page.route(pattern, handler);

  return async () => {
    await page.unroute(pattern, handler).catch(() => {});
  };
}

async function openLogin(page) {
  await page.goto("/", {
    waitUntil: "domcontentloaded"
  });

  await expect(
    page.getByRole("heading", {
      name: "Sign in",
      exact: true
    })
  ).toBeVisible();
}

async function switchToSignup(page) {
  await page
    .getByRole("button", {
      name: /Create a student \/ teacher account/
    })
    .click();

  await expect(
    page.getByRole("heading", {
      name: "Create account",
      exact: true
    })
  ).toBeVisible();
}

async function chooseRole(page, role) {
  await page
    .getByRole("button", {
      name: new RegExp(`^${role}\\b`)
    })
    .click();
}

async function fillSignup(page, account) {
  await page.getByLabel("Full name").fill(account.name);
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Password").fill(password);
}

async function fillLogin(page, email, loginPassword) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(loginPassword);
}

async function expectStudentShell(page) {
  await expect(page.locator(".stu-shell")).toBeVisible({
    timeout: 30_000
  });
}

async function expectStaffShell(page) {
  await expect(page.locator(".crm-shell")).toBeVisible({
    timeout: 30_000
  });
}

async function logout(page) {
  await page
    .getByRole("button", {
      name: "Log out",
      exact: true
    })
    .click();

  await expect(
    page.getByRole("heading", {
      name: "Sign in",
      exact: true
    })
  ).toBeVisible();
}

async function tourStudentShell(page) {
  const pages = [
    ["Learn", "Learn history"],
    ["Courses", "Courses"],
    ["Chat", "Class Chat"],
    ["Leaderboard", "Leaderboard"],
    ["Achievements", "Achievements"],
    ["My Grades", "My Grades"],
    ["Quizzes", "Quizzes"],
    ["Profile", "Profile"]
  ];

  for (const [railLabel, pageTitle] of pages) {
    await page
      .getByRole("link", {
        name: railLabel,
        exact: true
      })
      .click();

    await page.waitForTimeout(900);

    await capture(
      page,
      "student-shell-tour",
      `${railLabel} page`,
      `Signed-in student shell after selecting ${railLabel}: the ${pageTitle} page is open, demonstrating the role-specific student navigation and page rendering.`
    );
  }
}

async function tourTeacherShell(page) {
  const pages = [
    ["Dashboard", "Dashboard"],
    ["Users", "Video Insights"],
    ["Classes", "Course Management"],
    ["My Activity", "Events"],
    ["Chat", "Chat"],
    ["Profile", "Profile"]
  ];

  for (const [railLabel, pageTitle] of pages) {
    await page
      .getByRole("button", {
        name: railLabel,
        exact: true
      })
      .click();

    await page.waitForTimeout(900);

    await capture(
      page,
      "teacher-shell-tour",
      `${railLabel} page`,
      `Signed-in teacher shell after selecting ${railLabel}: the ${pageTitle} workspace is open, showing the role-filtered staff navigation and implemented teacher page.`
    );
  }
}

function writeArtifacts() {
  const manifest = {
    generatedAt: new Date().toISOString(),
    baseUrl: process.env.E2E_BASE_URL || "http://localhost:5173",
    browserChannel: process.env.E2E_CHANNEL || "msedge",
    testAccounts: {
      student: student.email,
      teacher: teacher.email,
      note: "E2E accounts were created during the capture run and use a unique email per run."
    },
    screenshots: records
  };

  fs.writeFileSync(
    path.join(outputDir, "manifest.json"),
    `${JSON.stringify(manifest, null, 2)}\n`
  );

  const groups = new Map();

  for (const record of records) {
    if (!groups.has(record.feature)) {
      groups.set(record.feature, []);
    }

    groups.get(record.feature).push(record);
  }

  const lines = [
    "# Login Feature Screenshot Captions",
    "",
    `Generated: ${manifest.generatedAt}`,
    "",
    `Base URL: ${manifest.baseUrl}`,
    `Browser: ${manifest.browserChannel}`,
    "",
    "The captures follow the implemented login flow: each asynchronous action has a before, during, and after state where practical. The \"during\" images were held open by delaying the corresponding API response in Playwright, not by modifying the application.",
    "",
    "> Test accounts were created in the configured development database with unique emails for this run. No account passwords are included in the manifest or captions.",
    ""
  ];

  for (const [feature, featureRecords] of groups) {
    lines.push(`## ${feature}`, "");

    for (const record of featureRecords) {
      lines.push(
        `### ${record.number}. ${record.state}`,
        "",
        `![${record.state}](./${record.file})`,
        "",
        `*${record.caption}*`,
        ""
      );
    }
  }

  fs.writeFileSync(
    path.join(outputDir, "captions.md"),
    `${lines.join("\n")}\n`
  );
}

test.afterAll(() => {
  writeArtifacts();
});

test.describe.configure({
  mode: "serial"
});

test("captures login, registration, status states and role navigation", async ({
  page
}) => {
  test.setTimeout(240_000);

  await page.goto("/", {
    waitUntil: "domcontentloaded"
  });

  await expect(
    page.getByRole("heading", {
      name: "Sign in",
      exact: true
    })
  ).toBeVisible();

  await capture(
    page,
    "login-screen",
    "before sign-in",
    "Initial authentication screen: SmartEdu branding and sign-in form are rendered before any credential is submitted. The form offers email and password fields and a switch to create a student or teacher account."
  );

  await page.setViewportSize({
    width: 390,
    height: 844
  });

  await capture(
    page,
    "login-screen",
    "mobile responsive layout",
    "The same sign-in screen at a mobile viewport: the ink introduction panel is hidden and the form becomes a single-column card, demonstrating the responsive authentication layout."
  );

  await page.setViewportSize({
    width: 1440,
    height: 1000
  });

  await switchToSignup(page);

  await capture(
    page,
    "sign-up",
    "student role selected",
    "After selecting the create-account action: the registration form appears with the Student role selected and the Grade selector visible. Full name, email, and password are required."
  );

  await chooseRole(page, "Teacher");

  await expect(page.getByLabel("Grade")).toHaveCount(0);

  await capture(
    page,
    "sign-up",
    "teacher role selected",
    "During registration role selection: the Teacher option is selected, its supporting hint is shown, and the student-only Grade field is removed from the form."
  );

  await chooseRole(page, "Student");
  await fillSignup(page, student);

  await capture(
    page,
    "student-registration",
    "before submit",
    "Before submitting student registration: the completed form shows the student's name, email, student role, grade, and a masked password."
  );

  const releaseStudentRegister = await delayApi(
    page,
    "**/api/v1/users/register",
    2200
  );

  await page.locator(".auth-submit").click();

  await expect(page.locator(".auth-submit")).toBeDisabled();
  await expect(page.locator(".auth-submit")).toContainText(
    "Creating your account..."
  );

  await capture(
    page,
    "student-registration",
    "during submit",
    "During registration: the submit button is disabled and reads \"Creating your account...\" while the API request is in flight, preventing duplicate submissions."
  );

  await expectStudentShell(page);

  await releaseStudentRegister();

  await capture(
    page,
    "student-registration",
    "after registration",
    "After successful registration: the API creates the account, sets the httpOnly session cookie, returns the user, and the React app routes directly into the student shell."
  );

  await logout(page);

  await capture(
    page,
    "logout",
    "after student logout",
    "After logging out from the student shell: the server clears the httpOnly cookie, the app drops the in-memory user, and the public sign-in screen is shown again."
  );

  await switchToSignup(page);
  await fillSignup(page, student);

  await capture(
    page,
    "duplicate-email",
    "before duplicate registration",
    "Before attempting registration with an existing email: the same student details are entered again to exercise the server-side unique-email check."
  );

  const releaseDuplicate = await delayApi(
    page,
    "**/api/v1/users/register",
    1800
  );

  await page.locator(".auth-submit").click();

  await expect(page.locator(".auth-submit")).toBeDisabled();

  await capture(
    page,
    "duplicate-email",
    "during duplicate registration",
    "During the duplicate-email request: the form is locked in its loading state while the server checks for an existing account."
  );

  await expect(page.getByRole("alert")).toContainText(
    "An account with that email already exists"
  );

  await releaseDuplicate();

  await capture(
    page,
    "duplicate-email",
    "after duplicate rejection",
    "After the duplicate-email request: the server's deliberate 409 message is surfaced in the authentication alert, and the form remains available for correction."
  );

  await page
    .getByRole("button", {
      name: "Sign in",
      exact: true
    })
    .click();

  await expect(
    page.getByRole("heading", {
      name: "Sign in",
      exact: true
    })
  ).toBeVisible();

  await fillLogin(page, student.email, "WrongPassword999!");

  await capture(
    page,
    "invalid-credentials",
    "before invalid sign-in",
    "Before an invalid sign-in attempt: the registered student email is paired with an incorrect password to test the generic authentication failure path."
  );

  const releaseInvalidLogin = await delayApi(
    page,
    "**/api/v1/users/login",
    1800
  );

  await page.locator(".auth-submit").click();

  await expect(page.locator(".auth-submit")).toBeDisabled();
  await expect(page.locator(".auth-submit")).toContainText(
    "Signing in..."
  );

  await capture(
    page,
    "invalid-credentials",
    "during invalid sign-in",
    "During sign-in: the submit control is disabled and shows \"Signing in...\" while the server compares the supplied password with the stored bcrypt hash."
  );

  await expect(page.getByRole("alert")).toContainText(
    "Invalid email or password"
  );

  await releaseInvalidLogin();

  await capture(
    page,
    "invalid-credentials",
    "after invalid sign-in",
    "After the failed sign-in: the server's generic \"Invalid email or password\" alert is displayed. The message does not reveal whether the email or password was wrong."
  );

  await page.getByLabel("Password").fill(password);

  await capture(
    page,
    "valid-sign-in",
    "before valid sign-in",
    "Before valid sign-in: the same student email is paired with the correct password so the successful authentication path can be captured."
  );

  const releaseLogin = await delayApi(
    page,
    "**/api/v1/users/login",
    1800
  );

  await page.locator(".auth-submit").click();

  await expect(page.locator(".auth-submit")).toBeDisabled();
  await expect(page.locator(".auth-submit")).toContainText(
    "Signing in..."
  );

  await capture(
    page,
    "valid-sign-in",
    "during valid sign-in",
    "During valid sign-in: the form is waiting on the login request while the loading label and disabled state prevent duplicate submissions."
  );

  await expectStudentShell(page);

  await releaseLogin();

  await capture(
    page,
    "valid-sign-in",
    "after valid sign-in",
    "After valid sign-in: the server returns the authenticated user, the app stores it in memory only, and the student shell replaces the public authentication screen."
  );

  const cookies = await page.context().cookies();
  const sessionCookie = cookies.find(
    (cookie) => cookie.name === "token"
  );
  const javascriptCookie = await page.evaluate(
    () => document.cookie
  );

  expect(sessionCookie).toBeTruthy();
  expect(sessionCookie.httpOnly).toBe(true);
  expect(javascriptCookie).not.toContain("token=");

  fs.writeFileSync(
    path.join(outputDir, "security-evidence.json"),
    `${JSON.stringify(
      {
        checkedAt: new Date().toISOString(),
        cookie: {
          name: sessionCookie.name,
          httpOnly: sessionCookie.httpOnly,
          secure: sessionCookie.secure,
          sameSite: sessionCookie.sameSite,
          path: sessionCookie.path
        },
        documentCookieContainsSessionToken: javascriptCookie.includes(
          "token="
        ),
        conclusion:
          "The session token is present in an httpOnly cookie and is not readable through document.cookie."
      },
      null,
      2
    )}\n`
  );

  const releaseSessionCheck = await delayApi(
    page,
    "**/api/v1/users/me",
    2200
  );

  await page.reload({
    waitUntil: "domcontentloaded"
  });

  await expect(
    page.getByText("Opening the register", {
      exact: true
    })
  ).toBeVisible();

  await capture(
    page,
    "session-restore",
    "during page reload",
    "During a page reload with a valid session cookie: the app shows the \"Opening the register\" screen while GET /api/v1/users/me revalidates the httpOnly session, avoiding a flash of the login form."
  );

  await expectStudentShell(page);

  await releaseSessionCheck();

  await capture(
    page,
    "session-restore",
    "after session revalidation",
    "After session revalidation: the server confirms the existing session and the student shell is restored without re-entering credentials."
  );

  await tourStudentShell(page);

  await logout(page);
});

test("captures teacher registration and teacher workspace navigation", async ({
  page
}) => {
  test.setTimeout(240_000);

  await openLogin(page);
  await switchToSignup(page);
  await chooseRole(page, "Teacher");
  await fillSignup(page, teacher);

  await expect(page.getByLabel("Grade")).toHaveCount(0);

  await capture(
    page,
    "teacher-registration",
    "before submit",
    "Before teacher registration: the Teacher role is selected, the student-only Grade selector is absent, and the required name, email, and password fields are filled."
  );

  const releaseTeacherRegister = await delayApi(
    page,
    "**/api/v1/users/register",
    2200
  );

  await page.locator(".auth-submit").click();

  await expect(page.locator(".auth-submit")).toBeDisabled();
  await expect(page.locator(".auth-submit")).toContainText(
    "Creating your account..."
  );

  await capture(
    page,
    "teacher-registration",
    "during submit",
    "During teacher registration: the account-creation request is in flight, the submit button is disabled, and the loading label is shown."
  );

  await expectStaffShell(page);

  await releaseTeacherRegister();

  await capture(
    page,
    "teacher-registration",
    "after registration",
    "After teacher registration: the new teacher is signed in automatically and the management shell renders the teacher's role-filtered workspace instead of the student shell."
  );

  await tourTeacherShell(page);

  await logout(page);

  await capture(
    page,
    "logout",
    "after teacher logout",
    "After teacher logout: the session cookie is cleared and the app returns to the public sign-in screen, confirming the shared logout path works for the staff shell."
  );
});
