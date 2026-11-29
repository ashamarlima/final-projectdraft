import { Loader2, Trash2 } from "lucide-react";

//Ask before removing a subject.
//
//The subject and both its term course descriptions go together, so this is
//asked about in a dialog rather than by window.confirm, which cannot say
//which subject is about to go.
//
//It holds no state: the page decides what is pending and performs the
//delete, and this only reports which of the two buttons was pressed.

function DeleteSubjectModal({
    subject,
    deleting,
    onConfirm,
    onCancel
}) {
    return (
        <div className="crm-overlay">

            <div
                role="dialog"
                aria-modal="true"
                aria-label="Delete subject"
                className="crm-modal max-w-md p-6"
            >

                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
                    <Trash2 size={22} />
                </div>

                <h2 className="crm-modal-title">
                    Delete this subject?
                </h2>

                <p className="mt-3 text-sm text-slate-500">
                    &quot;{subject.name}&quot; and both its term
                    course descriptions are removed. This
                    cannot be undone.
                </p>


                <div className="flex gap-3 pt-6">

                    <button
                        type="button"
                        onClick={onCancel}
                        className="crm-btn crm-btn-secondary flex-1"
                    >
                        Cancel
                    </button>

                    <button
                        type="button"
                        onClick={onConfirm}
                        disabled={deleting}
                        className="crm-btn crm-btn-danger flex-1"
                    >
                        {deleting ? (
                            <Loader2
                                size={18}
                                className="animate-spin"
                            />
                        ) : (
                            <Trash2 size={18} />
                        )}

                        {deleting ? "Deleting..." : "Delete"}
                    </button>

                </div>

            </div>

        </div>
    );
}

export default DeleteSubjectModal;
