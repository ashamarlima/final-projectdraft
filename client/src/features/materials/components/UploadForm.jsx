import { useRef } from "react";
import { Loader2, Upload } from "lucide-react";

import { readFormValues } from "../../../shared/form/readFormValues";
import { MAX_LESSON, MAX_UNIT } from "../subjects";

//The upload panel: which library a file joins, and the file itself.
//
//The form is uncontrolled, like every other form in this app: the fields
//are read once, through readFormValues, at the moment it is submitted, so
//typing does not re-render the PDF list beside it. The refs that make that
//work live here, which is why this component owns the clearing of its own
//inputs.
//
//The submit handler belongs to the page, because it is the one that knows
//the open subject, talks to the API and owns the validation messages.
//It returns true only when the upload succeeded, and that is what tells
//this form it may clear itself.

function UploadForm({
    subject,
    grades,
    uploading,
    feedback,
    onSubmit
}) {
    const formRef = useRef(null);
    const fileInputRef = useRef(null);
    const titleInputRef = useRef(null);

    const handleSubmit = async (event) => {
        event.preventDefault();

        const file =
            fileInputRef.current?.files?.[0] || null;

        const uploaded = await onSubmit({
            file,

            //every field arrives as a string; the page converts the
            //numbers and rejects the unusable ones
            ...readFormValues(formRef.current)
        });

        if (!uploaded) {
            return;
        }

        //Clear the title and the chosen file, but keep the grade, unit and
        //lesson, so a run of uploads into one lesson is not reset.
        if (titleInputRef.current) {
            titleInputRef.current.value = "";
        }

        if (fileInputRef.current) {
            fileInputRef.current.value = "";
        }
    };

    return (
        <div className="crm-card mat-upload-card">

            <div className="crm-card-head mat-upload-head">

                <div className="flex items-center gap-3">

                    <div className="mat-upload-icon">
                        <Upload size={20} />
                    </div>

                    <div>

                        <h2 className="crm-section-title">
                            Upload a {subject} lesson PDF
                        </h2>

                        <p className="crm-section-subtitle">
                            {subject} · PDF or image, up to 25MB
                        </p>

                    </div>

                </div>

            </div>


            <form
                ref={formRef}
                onSubmit={handleSubmit}
                className="grid grid-cols-1 gap-5 p-6 text-left md:grid-cols-2 xl:grid-cols-5"
            >

                <div>
                    <label className="crm-label">
                        Title
                    </label>

                    <input
                        ref={titleInputRef}
                        name="title"
                        type="text"
                        defaultValue=""
                        placeholder="Defaults to the file name"
                        className="crm-input"
                    />
                </div>


                <div>
                    <label className="crm-label">
                        Grade *
                    </label>

                    <select
                        name="grade"
                        defaultValue="9"
                        className="crm-select"
                    >
                        {grades.map((grade) => (
                            <option key={grade} value={grade}>
                                Grade {grade}
                            </option>
                        ))}
                    </select>
                </div>


                <div>
                    <label className="crm-label">
                        Unit *
                    </label>

                    <input
                        name="unit"
                        type="number"
                        min="1"
                        max={MAX_UNIT}
                        defaultValue="1"
                        className="crm-input"
                    />
                </div>


                <div>
                    <label className="crm-label">
                        Lesson *
                    </label>

                    <input
                        name="lesson"
                        type="number"
                        min="1"
                        max={MAX_LESSON}
                        defaultValue="1"
                        className="crm-input"
                    />
                </div>


                <div>
                    <label className="crm-label">
                        PDF or image file *
                    </label>

                    {/* An image is turned into a PDF by the server, so the
                        picker offers both. image/* covers the formats a
                        phone or a scanner produces; the extensions are
                        there for the ones a system may not have a
                        registered type for (HEIC). */}
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept="application/pdf,.pdf,image/*,.png,.jpg,.jpeg,.webp,.avif,.heic,.heif,.gif,.tif,.tiff,.bmp"
                        className="mat-upload-file"
                    />
                </div>


                <div className="flex flex-wrap items-center gap-4 md:col-span-2 xl:col-span-5">

                    <button
                        type="submit"
                        disabled={uploading}
                        className="crm-btn crm-btn-primary"
                    >
                        {uploading ? (
                            <>
                                <Loader2
                                    size={18}
                                    className="animate-spin"
                                />
                                Uploading...
                            </>
                        ) : (
                            <>
                                <Upload size={18} />
                                Upload file
                            </>
                        )}
                    </button>


                    {feedback && (
                        <p
                            className={`text-sm ${
                                feedback.tone === "success"
                                    ? "text-emerald-600"
                                    : "text-red-600"
                            }`}
                        >
                            {feedback.text}
                        </p>
                    )}

                </div>

            </form>

        </div>
    );
}

export default UploadForm;
