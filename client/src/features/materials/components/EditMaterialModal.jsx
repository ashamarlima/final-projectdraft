import { useRef, useState } from "react";
import { Check, Loader2, X } from "lucide-react";

import { readFormValues } from "../../../shared/form/readFormValues";
import { MAX_LESSON, MAX_UNIT } from "../subjects";

//Rename a PDF, or move it to another grade, unit or lesson.
//
//The form is uncontrolled and prefilled from `material`, so switching to a
//different PDF remounts this component (the page gives it a key) and the
//fields take the new values.
//
//The page owns the save itself, because it is the one talking to the API and
//reloading the library. `onSubmit` returns the reason it refused, or "" when
//it worked, which is the only thing the form has to react to: the page
//unmounts this dialog on success, so the message never has to be cleared
//by hand.
//
//The refusal is shown in here rather than in the page: it is about the
//fields in front of the user.

function EditMaterialModal({
    material,
    grades,
    saving,
    onSubmit,
    onClose
}) {
    const formRef = useRef(null);

    const [error, setError] = useState("");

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
                aria-label="Edit PDF"
                className="crm-modal max-w-lg"
            >

                <div className="crm-modal-head">

                    <h2 className="crm-modal-title">
                        Edit PDF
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
                        <label className="crm-label">
                            Title
                        </label>

                        <input
                            name="title"
                            type="text"
                            defaultValue={material.title}
                            className="crm-input"
                        />
                    </div>


                    <div className="grid grid-cols-3 gap-5">

                        <div>
                            <label className="crm-label">
                                Grade
                            </label>

                            <select
                                name="grade"
                                defaultValue={material.grade}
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
                                Unit
                            </label>

                            <input
                                name="unit"
                                type="number"
                                min="1"
                                max={MAX_UNIT}
                                defaultValue={material.unit ?? 1}
                                className="crm-input"
                            />
                        </div>


                        <div>
                            <label className="crm-label">
                                Lesson
                            </label>

                            <input
                                name="lesson"
                                type="number"
                                min="1"
                                max={MAX_LESSON}
                                defaultValue={material.lesson}
                                className="crm-input"
                            />
                        </div>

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

export default EditMaterialModal;
