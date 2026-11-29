import { Loader2, Trash2 } from "lucide-react";

//Ask before deleting a PDF.
//
//This is the one action on the page that cannot be undone -- the stored
//object goes with the record -- so it is asked about in a dialog rather
//than by window.confirm, which cannot say which file is about to go.
//
//It holds no state: the page decides what is pending and performs the
//delete, and this only reports which of the two buttons was pressed.

function DeleteMaterialModal({
    material,
    deleting,
    onConfirm,
    onCancel
}) {
    return (
        <div className="crm-overlay">

            <div
                role="dialog"
                aria-modal="true"
                aria-label="Delete PDF"
                className="crm-modal max-w-md p-6"
            >

                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-[var(--danger)]">
                    <Trash2 size={22} />
                </div>

                <h2 className="crm-modal-title">
                    Delete this PDF?
                </h2>

                <p className="mt-3 text-sm text-[var(--text-soft)]">
                    "{material.title}" and the stored file are
                    removed. This cannot be undone.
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

export default DeleteMaterialModal;
