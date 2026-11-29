import { useRef, useState } from "react";
import { Check, Loader2, UserRound, X } from "lucide-react";

import { readFormValues } from "../form/readFormValues";

//Reassign a class: rename it, move it to another grade, or hand it to a
//new team of teachers.
//
//Reassignment is the reason this exists. A class used to be fixed to the
//teacher chosen when it was created, so changing that meant deleting the
//record and rebuilding it -- losing the student list with it.
//
//The name and grade fields are uncontrolled and prefilled from
//`classItem` (see readFormValues.js), so opening this on another class
//remounts it and the fields take the new values. The teacher team is its
//own state, because a class may carry several co-teachers and a checkbox
//list reads better than a multi-select.
//
//The page owns the save, because it is the one talking to the API and
//reloading the class list. `onSubmit` returns the reason it refused, or
//"" when it worked: on success the page unmounts this dialog, so the
//message never has to be cleared by hand.

function EditClassPopup({
  classItem,
  grades,
  teachers,
  saving,
  onSubmit,
  onClose
}) {
  const formRef = useRef(null);

  const [error, setError] = useState("");

  //the teachers currently ticked, seeded from the class (a single
  //legacy teacher reads the same way) so the dialog opens showing the
  //team it already has
  const [picked, setPicked] = useState(() => {
    const current = Array.isArray(classItem?.teachers)
      ? classItem.teachers
      : classItem?.teacher
        ? [classItem.teacher]
        : [];

    return new Set(
      current
        .map(
          (teacher) =>
            String(teacher?._id ?? teacher)
        )
        .filter(Boolean)
    );
  });

  const toggleTeacher = (id) => {
    setPicked((current) => {
      const next = new Set(current);

      next.has(id) ? next.delete(id) : next.add(id);

      return next;
    });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    const values = readFormValues(formRef.current);

    //the browser drops a field it does not submit, so a missing value is
    //refused here rather than sent on as a request the server would reject
    //with no explanation
    if (!values.name?.trim()) {
      setError("Please give the class a name.");

      return;
    }

    if (picked.size === 0) {
      setError("Please choose at least one teacher for this class.");

      return;
    }

    const failure = await onSubmit({
      name: values.name.trim(),
      grade: values.grade,
      teachers: [...picked]
    });

    setError(failure || "");
  };

  return (
    <div className="crm-overlay">

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Edit class"
        className="crm-modal max-w-lg"
      >

        <div className="crm-modal-head">

          <div>

            <h2 className="crm-modal-title">
              Edit Class
            </h2>              <p className="crm-page-subtitle">
                Change the grade or the team of
                teachers. The student list is kept.
              </p>

          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="crm-modal-close"
          >
            <X size={22} />
          </button>

        </div>


        <form
          ref={formRef}
          onSubmit={handleSubmit}
          className="space-y-5 p-6 text-left"
        >

          {error && (
            <p
              role="alert"
              className="crm-alert crm-alert-error"
            >
              {error}
            </p>
          )}


          <div>
            <label
              htmlFor="class-name"
              className="crm-label"
            >
              Class Name *
            </label>

            <input
              id="class-name"
              name="name"
              type="text"
              defaultValue={classItem?.name ?? ""}
              placeholder="Example: Class 9A"
              className="crm-input"
            />
          </div>


          <div>
            <label
              htmlFor="class-grade"
              className="crm-label"
            >
              Grade (Classroom) *
            </label>

            <select
              id="class-grade"
              name="grade"
              defaultValue={
                classItem?.grade ?? grades[0]
              }
              className="crm-select"
            >
              {grades.map((grade) => (
                <option
                  key={grade}
                  value={grade}
                >
                  Grade {grade}
                </option>
              ))}
            </select>
          </div>


          <div>
            <label className="crm-label">
              Teachers *
            </label>

            <p className="crm-label mb-2 text-slate-400">
              Everyone ticked co-teaches the class.
            </p>

            {teachers.length === 0 ? (
              <p className="crm-label flex items-center gap-2 text-slate-400">
                <UserRound size={14} />

                No teachers have been added yet.
              </p>
            ) : (
              <div
                role="group"
                aria-label="Teachers assigned to this class"
                className="max-h-40 space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-2"
              >
                {teachers.map((teacher) => {
                  const id = String(teacher._id);

                  return (
                    <label
                      key={id}
                      className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-sm text-slate-700 transition-colors hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        checked={picked.has(id)}
                        onChange={() =>
                          toggleTeacher(id)
                        }
                        className="h-4 w-4 accent-blue-600"
                      />

                      <span>
                        {teacher.name}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>


          <div className="flex gap-3 pt-2">

            <button
              type="button"
              onClick={onClose}
              className="crm-btn crm-btn-secondary flex-1"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={saving}
              className="crm-btn crm-btn-primary flex-1"
            >
              {saving ? (
                <Loader2
                  size={18}
                  className="animate-spin"
                />
              ) : (
                <Check size={18} />
              )}

              {saving ? "Saving..." : "Save changes"}
            </button>

          </div>

        </form>

      </div>

    </div>
  );
}

export default EditClassPopup;
