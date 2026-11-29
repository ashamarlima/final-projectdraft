import { FileText } from "lucide-react";

function formatSize(bytes) {
    if (!bytes) {
        return "";
    }

    if (bytes < 1024 * 1024) {
        return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    }

    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

//Every lesson of one unit, each with the PDFs stored against it.
//
//`lessons` is one unit's lessons as the API returned them, which is the
//order an admin arranged, so the "PDF 1 / PDF 2" numbering below is the
//numbering students are meant to read. A lesson only appears here because
//it holds at least one PDF.
function UnitLessonPdfs({ lessons, onOpen }) {
    return (
        <div className="mat-unit-lessons">

            {lessons.map(({ lesson, pdfs }) => (
                <div key={lesson}>

                    <p className="mat-lesson-label">
                        Lesson {lesson}
                    </p>


                    <div className="mat-pdf-list">

                        {pdfs.map((pdf, index) => (
                            <button
                                key={pdf._id}
                                type="button"
                                onClick={() =>
                                    onOpen(pdf)
                                }
                                className="mat-pdf-btn"
                            >

                                <span className="mat-pdf-icon">
                                    <FileText
                                        size={15}
                                    />
                                </span>


                                <span className="mat-pdf-body">

                                    <span className="mat-pdf-tag">
                                        PDF {index + 1}

                                        {/* a lesson PDF can come from the
                                            school library or from a
                                            teacher's course; the tag says
                                            which, so a course that shares a
                                            name with a catalogue subject
                                            does not read as one pile */}
                                        {pdf.course && (
                                            <span className="mat-pdf-tag-course">
                                                Course
                                            </span>
                                        )}
                                    </span>

                                    <span className="mat-pdf-title">
                                        {pdf.title}
                                    </span>


                                    {formatSize(
                                        pdf.sizeBytes
                                    ) && (
                                        <span className="mat-pdf-size">
                                            {formatSize(
                                                pdf.sizeBytes
                                            )}
                                        </span>
                                    )}

                                </span>


                                {/* Opening a PDF now leads to the lesson's
                                    page, where the AI assistant, flashcards
                                    and quiz for it live. */}
                                <span className="mat-pdf-ai">
                                    AI
                                </span>

                            </button>
                        ))}

                    </div>

                </div>
            ))}

        </div>
    );
}

export default UnitLessonPdfs;
