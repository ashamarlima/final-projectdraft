import { useRef, useState } from "react";
import { Check, Loader2, X } from "lucide-react";

import { readFormValues } from "../../../shared/form/readFormValues";

//Create a subject, or edit one, with a mark and a course description for
//each of its two terms.
//
//No score is asked for here: a mark belongs to one student, so grades are
//recorded per student from the grade editor on the Users page rather than
//on the subject.
//
//The form is uncontrolled and prefilled from `subject`, so switching to a
//different subject remounts this component (the page gives it a key) and
//the fields take the new values. For a create, `subject` is null and the
//fields start empty.
//
//The page owns the save itself, because it is the one talking to the API
//and reloading the list. `onSubmit` returns the reason it refused, or ""
//when it worked, and the page unmounts this dialog on success -- so the
//message never has to be cleared by hand.

function SubjectModal({
    subject,
    saving,
    onSubmit,
    onClose
}) {
    const formRef = useRef(null);

    const [error, setError] = useState("");

    const isEdit = Boolean(subject);

    const term1 = subject?.term1 || {};
    const term2 = subject?.term2 || {};

    const handleSubmit = async (event) => {
        event.preventDefault();

        const failure = await onSubmit(
            readFormValues(formRef.current)
        );

        setError(failure || "");
    };

    return (
        <div className="crm-overlay">

            <div
                role="dialog"
                aria-modal="true"
                aria-label={
                    isEdit ? "Edit subject" : "Add subject"
                }
                className="crm-modal max-w-2xl"
            >

                <div className="crm-modal-head">

                    <h2 className="crm-modal-title">
                        {isEdit
                            ? "Edit subject"
                            : "Add subject"}
                    </h2>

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
                    className="space-y-6 p-6 text-left"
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
                        <label className="crm-label">
                            Subject name
                        </label>

                        <input
                            name="name"
                            type="text"
                            defaultValue={subject?.name || ""}
                            placeholder="e.g. Mathematics"
                            className="crm-input"
                        />
                    </div>


                    {/* Term 1 */}
                    <div>
                        <label className="crm-label">
                            Term 1 course description
                        </label>

                        <textarea
                            name="term1Description"
                            rows="3"
                            defaultValue={
                                term1.description || ""
                            }
                            placeholder="What Term 1 covers"
                            className="crm-input"
                        />
                    </div>


                    {/* Term 2 */}
                    <div>
                        <label className="crm-label">
                            Term 2 course description
                        </label>

                        <textarea
                            name="term2Description"
                            rows="3"
                            defaultValue={
                                term2.description || ""
                            }
                            placeholder="What Term 2 covers"
                            className="crm-input"
                        />
                    </div>


                    <p className="crm-section-subtitle">
                        The catalogue holds what each term
                        covers, not a mark: a score describes
                        one student, so grades are recorded per
                        student from the grade editor on the
                        Users page.
                    </p>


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

                            {saving
                                ? "Saving..."
                                : isEdit
                                  ? "Save changes"
                                  : "Add subject"}
                        </button>

                    </div>

                </form>

            </div>

        </div>
    );
}

export default SubjectModal;
