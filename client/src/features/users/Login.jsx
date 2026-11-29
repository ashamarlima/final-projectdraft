import { useRef, useState } from "react";
import { ArrowRight } from "lucide-react";

import { loginUser, registerUser } from "./userAPI";
import { readFormValues } from "../../shared/form/readFormValues";

//The credentials are read off the form when it is submitted rather than
//mirrored in state, so typing a password does not re-render the page on
//every keystroke.
//
//The page holds two forms: the ordinary sign-in, and a self-registration
//where the visitor chooses to join as a student or as a teacher. The
//server accepts only those two roles, so this choice can never open an
//admin account.
function Login({ onLogin }) {
  const formRef = useRef(null);

  const [mode, setMode] = useState("login");
  const [role, setRole] = useState("student");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const isSignup = mode === "signup";

  const switchMode = (next) => {
    setMode(next);
    setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    setError("");
    setLoading(true);

    try {
      const values = readFormValues(formRef.current);

      const data = isSignup
        ? await registerUser({
            ...values,
            role,
          })
        : await loginUser(values);

      //The token arrives in an httpOnly cookie, which JS cannot read or
      //write, so there is nothing to save here: App keeps the user this
      //call returns in memory only, and a reload re-proves the session
      //with GET /users/me.
      onLogin(data.user);

    } catch (error) {
      setError(error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-screen">

      <div className="auth-frame">

        {/* The school's own voice, on ink paper. */}
        <section className="auth-intro">

          <div className="auth-brand">
            <div className="auth-mark" aria-hidden="true">
              SE
            </div>

            <span className="auth-brand-name">
              SmartEdu
            </span>
          </div>

          <div className="auth-intro-body">

            <p className="auth-eyebrow">
              The school register
            </p>

            <h1 className="auth-headline">
              Learn better, work smarter.
            </h1>

            <p className="auth-copy">
              Classes, lesson libraries and student progress,
              all in one place.
            </p>

          </div>

          <div className="auth-intro-foot">
            <span>Students &amp; teachers</span>
            <span>SmartEdu School</span>
          </div>

        </section>


        {/* The form, on paper. */}
        <form
          ref={formRef}
          onSubmit={handleSubmit}
          className="auth-card"
        >

          <p className="auth-kicker">
            {isSignup ? "Join SmartEdu" : "Faculty & staff"}
          </p>

          <h2 className="auth-title">
            {isSignup ? "Create account" : "Sign in"}
          </h2>

          <p className="auth-subtitle">
            {isSignup
              ? "Open a student account, or a teacher one to post your courses."
              : "Use the account issued by your school, or create one."}
          </p>

          {error && (
            <div className="auth-error" role="alert">
              {error}
            </div>
          )}

          {isSignup && (
            <div className="auth-field">
              <label className="auth-label" htmlFor="signup-name">
                Full name
              </label>

              <input
                id="signup-name"
                name="name"
                type="text"
                autoComplete="name"
                defaultValue=""
                className="auth-input"
                placeholder="Nguyen Van An"
                required
              />
            </div>
          )}

          <div className="auth-field">
            <label className="auth-label" htmlFor="login-email">
              Email
            </label>

            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              defaultValue=""
              className="auth-input"
              placeholder="name@school.edu"
              required
            />
          </div>

          <div className={isSignup ? "auth-field" : "auth-field-last"}>
            <label className="auth-label" htmlFor="login-password">
              Password
            </label>

            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete={
                isSignup ? "new-password" : "current-password"
              }
              defaultValue=""
              className="auth-input"
              placeholder={
                isSignup
                  ? "At least 6 characters"
                  : "Enter your password"
              }
              minLength={isSignup ? 6 : undefined}
              required
            />
          </div>

          {isSignup && (
            <>
              <div className="auth-field">
                <span className="auth-label">
                  I am joining as
                </span>

                <div
                  className="auth-role-grid"
                  role="group"
                  aria-label="Account role"
                >
                  {[
                    {
                      id: "student",
                      label: "Student",
                      hint: "Take quizzes, keep notes and register for courses."
                    },
                    {
                      id: "teacher",
                      label: "Teacher",
                      hint: "Post courses and approve the students who join."
                    }
                  ].map((option) => {
                    const selected = role === option.id;

                    return (
                      <button
                        key={option.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setRole(option.id)}
                        className={`auth-role-option ${
                          selected
                            ? "auth-role-option-active"
                            : ""
                        }`}
                      >
                        <span className="auth-role-name">
                          {option.label}
                        </span>

                        <span className="auth-role-hint">
                          {option.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {role === "student" && (
                <div className="auth-field-last">
                  <label
                    className="auth-label"
                    htmlFor="signup-classroom"
                  >
                    Grade
                  </label>

                  <select
                    id="signup-classroom"
                    name="classroom"
                    defaultValue="12"
                    className="auth-input"
                  >
                    {["12", "11", "10", "9"].map((grade) => (
                      <option key={grade} value={grade}>
                        Grade {grade}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </>
          )}

          <button
            type="submit"
            disabled={loading}
            className="auth-submit"
          >
            {loading
              ? isSignup
                ? "Creating your account..."
                : "Signing in..."
              : isSignup
                ? "Create account"
                : "Sign in"}

            {!loading && <ArrowRight size={16} />}
          </button>

          <p className="auth-note">
            {isSignup ? (
              <>
                Already have an account?{" "}
                <button
                  type="button"
                  onClick={() => switchMode("login")}
                  className="auth-switch"
                >
                  Sign in
                </button>
              </>
            ) : (
              <>
                New to SmartEdu?{" "}
                <button
                  type="button"
                  onClick={() => switchMode("signup")}
                  className="auth-switch"
                >
                  Create a student / teacher account
                </button>
              </>
            )}
          </p>

        </form>

      </div>

    </div>
  );
}


export default Login;
