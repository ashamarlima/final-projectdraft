import { useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Loader2,
  X
} from "lucide-react";

import { readFormValues } from "../form/readFormValues";

//The warning a student sees before changing their own grade.
//
//A class is not just a label: the lessons on Learn, the quizzes and the
//students a student is ranked against all key off `classroom` on the
//server, so the change is worth a confirmation rather than a silent save.
//That is the whole job of this dialog -- say what is about to happen, let
//them pick the grade, and let them back out.
//
//The form is uncontrolled (see readFormValues.js) and prefilled with the
//current grade, so the fields take the new values whenever the page
//remounts this on a different student.
//
//The page owns the save, because it is the one talking to the API and the
//shell holding the signed-in user. `onSubmit` returns the reason it
//refused, or "" when it worked: on success the page unmounts this dialog,
//so the message never has to be cleared by hand.

function ChangeClassPopup({
  currentClassroom,
  grades,
  saving,
  onSubmit,
  onClose
}) {
  const formRef = useRef(null);

  const [error, setError] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();

    const { classroom } = readFormValues(
      formRef.current
    );

    //A control the browser does not submit is simply absent, so an empty
    //value is the same as no choice -- both are refused here rather than
    //sent on as a request the server would reject with no explanation.
    if (!classroom) {
      setError("Choose the class you want to move to.");

      return;
    }

    if (String(classroom) === String(currentClassroom)) {
      setError(
        `You are already in Class ${currentClassroom}.`
      );

      return;
    }

    const failure = await onSubmit(classroom);

    setError(failure || "");
  };

  return (
    <div className="pop-overlay">

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Change class"
        className="pop-dialog"
      >

        <div className="pop-head">

          <div className="pop-head-main">

            <div className="pop-icon-warn">

              <AlertTriangle size={20} />

            </div>

            <div>

              <h2 className="pop-title">
                Change your class?
              </h2>

              <p className="pop-subtitle">
                You are about to switch from
                Class {currentClassroom || "unassigned"}.
              </p>

            </div>

          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="pop-close"
          >
            <X size={20} />
          </button>

        </div>


        <form
          ref={formRef}
          onSubmit={handleSubmit}
          className="pop-body"
        >

          <p className="pop-warn">
            Your lessons, quizzes and leaderboard
            follow your class, so they change with
            it. Make sure this is the grade you are
            enrolled in.
          </p>

          {error && (
            <p
              role="alert"
              className="pop-error"
            >
              {error}
            </p>
          )}


          <div>
            <label
              htmlFor="classroom"
              className="pop-label"
            >
              Switch to
            </label>

            <select
              id="classroom"
              name="classroom"
              defaultValue={
                currentClassroom || ""
              }
              className="pop-select"
            >
              {!currentClassroom && (
                <option value="">
                  Select a class
                </option>
              )}

              {grades.map((grade) => (
                <option
                  key={grade}
                  value={grade}
                >
                  Class {grade}
                </option>
              ))}
            </select>
          </div>


          <div className="pop-actions">

            <button
              type="button"
              onClick={onClose}
              className="pop-btn pop-btn-cancel"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={saving}
              className="pop-btn pop-btn-confirm"
            >
              {saving ? (
                <Loader2
                  size={18}
                  className="animate-spin"
                />
              ) : (
                <Check size={18} />
              )}

              {saving ? "Switching..." : "Confirm change"}
            </button>

          </div>

        </form>

      </div>

    </div>
  );
}

export default ChangeClassPopup;
