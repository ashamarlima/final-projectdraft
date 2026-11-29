import {
    ChevronDown,
    ChevronUp,
    FileText,
    List,
    Pencil,
    RefreshCw,
    Trash2
} from "lucide-react";

function formatSize(bytes) {
    if (!bytes) {
        return "—";
    }

    if (bytes < 1024 * 1024) {
        return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    }

    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

//One grade + lesson of the library, rendered as its own sortable section.
//
//`materials` is that lesson's PDFs in the order the server returned them,
//which is the order students see. Reordering only ever moves items inside
//this array, so the arrows cannot reach another lesson's PDFs.
function LessonSection({
    grade,
    unit,
    lesson,
    materials,
    canManage,
    busy,
    readingId,
    onMove,
    onPreview,
    onEdit,
    onDelete,
    onReread,
    onSections
}) {
    const move = (index, direction) => {
        const target = index + direction;

        if (target < 0 || target >= materials.length) {
            return;
        }

        onMove(materials, index, direction);
    };

    return (
        <div className="mat-lesson-group">

            {/* Which grade and lesson these PDFs belong to */}
            <div className="mat-lesson-group-head">

                <div className="flex items-center gap-3">

                    <div className="mat-lesson-group-icon">
                        <FileText size={16} />
                    </div>


                    <div>

                        <h3 className="mat-lesson-group-title">
                            Grade {grade} · Unit {unit} ·
                            Lesson {lesson}
                        </h3>

                        <p className="mat-lesson-group-meta">
                            {materials.length}{" "}
                            {materials.length === 1
                                ? "PDF"
                                : "PDFs"}
                        </p>

                    </div>

                </div>


                {canManage && materials.length > 1 && (
                    <p className="text-xs text-[var(--text-h)]">
                        The arrows set the order
                        students see
                    </p>
                )}

            </div>


            <div className="overflow-x-auto">

                <table className="mat-lesson-table">

                    <thead className="border-b border-[var(--border)] bg-[var(--surface)]">

                        <tr>

                            <th className="crm-th">Order</th>
                            <th className="crm-th">Title</th>
                            <th className="crm-th">Size</th>
                            <th className="crm-th">Added</th>
                            <th className="crm-th text-right">
                                Actions
                            </th>

                        </tr>

                    </thead>


                    <tbody className="divide-y divide-[var(--border)]">

                        {materials.map((material, index) => (
                            <tr
                                key={material._id}
                                className="crm-row mat-lesson-row"
                            >

                                <td className="crm-td">

                                    <div className="flex items-center gap-1">

                                        {canManage && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    move(
                                                        index,
                                                        -1
                                                    )
                                                }
                                                disabled={
                                                    busy ||
                                                    index === 0
                                                }
                                                title="Move earlier in this lesson"
                                                aria-label="Move earlier in this lesson"
                                                className="cursor-pointer rounded-[2px] p-1 text-[var(--text-h)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--text)] disabled:cursor-not-allowed disabled:opacity-30"
                                            >
                                                <ChevronUp
                                                    size={16}
                                                />
                                            </button>
                                        )}


                                        <span className="w-5 text-center text-sm font-medium text-[var(--text)]">
                                            {index + 1}
                                        </span>


                                        {canManage && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    move(
                                                        index,
                                                        1
                                                    )
                                                }
                                                disabled={
                                                    busy ||
                                                    index ===
                                                        materials.length -
                                                            1
                                                }
                                                title="Move later in this lesson"
                                                aria-label="Move later in this lesson"
                                                className="cursor-pointer rounded-[2px] p-1 text-[var(--text-h)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--text)] disabled:cursor-not-allowed disabled:opacity-30"
                                            >
                                                <ChevronDown
                                                    size={16}
                                                />
                                            </button>
                                        )}

                                    </div>

                                </td>


                                <td className="crm-td mat-lesson-title">
                                    {material.title}


                                    {/* An image-only PDF holds no text to
                                        parse, and a photo the vision model
                                        could not read ends up the same way,
                                        so the student's AI assistant and
                                        quiz are unavailable for it. Worth
                                        flagging here rather than only where
                                        it is used. */}
                                    {material.hasText === false && (
                                        <span
                                            title="No readable text, so the AI assistant, flashcards and quiz are unavailable for this PDF. Use Read with AI to try the stored page again."
                                            className="ml-2 align-middle text-[10px] font-semibold text-[var(--warm)]"
                                        >
                                            no AI text
                                        </span>
                                    )}
                                </td>

                                <td className="crm-td text-[var(--text-soft)]">
                                    {formatSize(
                                        material.sizeBytes
                                    )}
                                </td>

                                <td className="crm-td text-[var(--text-soft)]">
                                    {new Date(
                                        material.createdAt
                                    ).toLocaleDateString()}
                                </td>


                                <td className="crm-td">

                                    <div className="flex items-center justify-end gap-2">

                                        <button
                                            type="button"
                                            onClick={() =>
                                                onPreview(
                                                    material
                                                )
                                            }
                                            className="crm-btn crm-btn-sm crm-btn-secondary"
                                        >
                                            Preview
                                        </button>


                                        {/* The AI-detected sections and
                                            questions, where an admin can
                                            rename or merge what the model
                                            got wrong. */}
                                        {canManage &&
                                            material.hasText !== false && (
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        onSections(
                                                            material
                                                        )
                                                    }
                                                    className="crm-btn crm-btn-sm crm-btn-secondary"
                                                >
                                                    <List
                                                        size={14}
                                                    />
                                                    Sections
                                                </button>
                                            )}


                                        {/* A page the AI walked away from at
                                            upload time can be read again
                                            from storage, so the lesson does
                                            not have to be uploaded afresh. */}
                                        {canManage &&
                                            material.hasText === false && (
                                                <button
                                                    type="button"
                                                    disabled={
                                                        readingId ===
                                                        material._id
                                                    }
                                                    onClick={() =>
                                                        onReread(
                                                            material
                                                        )
                                                    }
                                                    className="crm-btn crm-btn-sm bg-amber-500 text-white hover:bg-amber-600"
                                                >
                                                    <RefreshCw
                                                        size={14}
                                                        className={
                                                            readingId ===
                                                            material._id
                                                                ? "animate-spin"
                                                                : ""
                                                        }
                                                    />
                                                    {readingId ===
                                                    material._id
                                                        ? "Reading…"
                                                        : "Read with AI"}
                                                </button>
                                            )}

                                        {canManage && (
                                            <>

                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        onEdit(
                                                            material
                                                        )
                                                    }
                                                    className="crm-btn crm-btn-sm crm-btn-primary"
                                                >
                                                    <Pencil
                                                        size={14}
                                                    />
                                                    Edit
                                                </button>


                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        onDelete(
                                                            material
                                                        )
                                                    }
                                                    className="crm-btn crm-btn-sm crm-btn-danger"
                                                >
                                                    <Trash2
                                                        size={14}
                                                    />
                                                    Delete
                                                </button>

                                            </>
                                        )}

                                    </div>

                                </td>

                            </tr>
                        ))}

                    </tbody>

                </table>

            </div>

        </div>
    );
}

export default LessonSection;
