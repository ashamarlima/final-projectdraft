import { useRef } from "react";
import { X, Check } from "lucide-react";
import { readFormValues } from "../../shared/form/readFormValues";
import { termsFor } from "../../shared/grades/grades";

const TERM_FIELDS = [
  { key: "term1", label: "Term 1" },
  { key: "term2", label: "Term 2" }
];

function GradeModel({
  isOpen,
  closeModel,
  student,
  courses = [],
  onSubmit,
  loading
}) {
  const formRef = useRef(null);

  if (!isOpen || !student) return null;

  const handleFormSubmit = (event) => {
    event.preventDefault();

    onSubmit(readFormValues(formRef.current));
  };

  return (
    <div className="grd-overlay">

      {/* Modal Container */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Grade student"
        className="grd-modal max-w-xl"
      >

        {/* Header */}
        <div className="grd-modal-head">

          <div>
            <h2 className="grd-modal-title">
              Grade Student
            </h2>

            <p className="grd-modal-subtitle">
              {student.name} — Classroom {student.classroom}
            </p>
          </div>

          <button
            type="button"
            onClick={closeModel}
            aria-label="Close"
            className="grd-modal-close"
          >
            <X size={22} />
          </button>

        </div>

        {/* Two term marks per course, so a course a teacher posts is
            gradeable without this dialog changing. */}
        <form ref={formRef} onSubmit={handleFormSubmit} className="grd-modal-body">
          {courses.length === 0 ? (
            <p className="grd-hint">
              No courses have been posted yet. A teacher's
              course appears here once it is posted, and you
              can then grade this student in it.
            </p>
          ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">

            {courses.map((course) => {
              const marks = termsFor(student, course);

              return (
                <div key={course}>

                  <p className="grd-label">
                    {course}
                  </p>

                  <div className="grid grid-cols-2 gap-3">

                    {TERM_FIELDS.map(({ key, label }) => (
                      <div key={key}>

                        <label className="text-xs font-medium text-[var(--text-h)]">
                          {label}
                        </label>

                        <input
                          name={`${key}:${course}`}
                          aria-label={`${course} ${label}`}
                          type="number"
                          min="0"
                          max="100"
                          defaultValue={marks[key] ?? ""}
                          placeholder="Not graded"
                          className="grd-input"
                        />

                      </div>
                    ))}

                  </div>

                </div>
              );
            })}

          </div>
          )}

          <p className="mt-4 text-xs text-[var(--text-soft)]">
            Leave a term empty to clear that mark. A term
            contributes its value as XP, so only an
            improvement earns more.
          </p>

          {/* Buttons */}
          <div className="mt-8 flex gap-3">

            <button
              type="button"
              onClick={closeModel}
              className="grd-btn grd-btn-secondary flex-1"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={loading}
              className="grd-btn grd-btn-primary flex-1"
            >
              <Check size={18} />

              {loading ? "Saving..." : "Save Grades"}
            </button>

          </div>
        </form>

      </div>
    </div>
  );
}

export default GradeModel;