//How many PDFs the current subject holds in each grade.
//
//A student only ever sees the grade they are enrolled in, so a grade
//holding no PDFs is the usual reason their subject page looks empty.
//Reporting it here is what makes that visible from the admin side rather
//than only from the student's. Clicking a grade filters the library below
//to it.
//
//All of the state it shows is passed in: this is a view over the library
//the page has already loaded, and it fetches nothing itself.

function GradeCoverage({
    subject,
    grades,
    gradeCounts,
    gradeFilter,
    onGradeChange
}) {
    return (
        <div className="crm-card mat-coverage-card">

            <div className="flex flex-wrap items-start justify-between gap-3">

                <div>

                    <h2 className="crm-section-title">
                        {subject} coverage by grade
                    </h2>

                    <p className="crm-section-subtitle">
                        A student only sees the grade they
                        are enrolled in, so a grade holding
                        no PDFs shows them nothing.
                    </p>

                </div>


                {gradeFilter && (
                    <button
                        type="button"
                        onClick={() => onGradeChange("")}
                        className="crm-btn crm-btn-secondary crm-btn-sm"
                    >
                        Show all grades
                    </button>
                )}

            </div>


            <div className="mat-coverage-grid">

                {grades.map((grade) => {
                    const count =
                        gradeCounts.get(String(grade)) || 0;

                    const isActive =
                        gradeFilter === String(grade);

                    const isEmpty = count === 0;

                    return (
                        <button
                            key={grade}
                            type="button"
                            aria-pressed={isActive}
                            onClick={() =>
                                onGradeChange(
                                    isActive
                                        ? ""
                                        : String(grade)
                                )
                            }
                            className={`mat-coverage-tile ${
                                isActive
                                    ? "mat-coverage-tile-active"
                                    : isEmpty
                                        ? "mat-coverage-tile-empty"
                                        : "mat-coverage-tile-idle"
                            }`}
                        >

                            <span className="mat-coverage-label">
                                Grade {grade}
                            </span>

                            <span className="mat-coverage-value">
                                {count}
                            </span>

                            <span className="mat-coverage-meta">
                                {count === 1 ? "PDF" : "PDFs"}
                            </span>

                        </button>
                    );
                })}

            </div>

        </div>
    );
}

export default GradeCoverage;
