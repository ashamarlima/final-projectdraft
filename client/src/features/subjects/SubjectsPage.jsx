import {
    useCallback,
    useEffect,
    useState
} from "react";
import {
    BookMarked,
    Loader2,
    Lock,
    Pencil,
    Plus,
    RefreshCw,
    Search,
    Trash2
} from "lucide-react";

import SubjectModal from "./components/SubjectModal";
import DeleteSubjectModal from "./components/DeleteSubjectModal";

import {
    createSubject,
    deleteSubject,
    getSubjects,
    updateSubject
} from "./subjectsAPI";

//How many subjects a response returns is not controlled here: the
//catalogue is small and the whole thing is wanted at once, so the page
//loads it in one request and filters in memory.

//The subject catalogue: one row per subject, holding the course
//description for Term 1 and for Term 2.
//
//No score is entered here. A mark belongs to a student, not to the subject
//-- the subject is the same for everyone in the school -- so term scores
//are recorded per student from the grade editor on the Users page.
//
//This component owns the data and every action. The two dialogs are views
//over that state, which is why they take props rather than fetching
//anything themselves.
//
//Creating, editing and deleting are admin-only on the server, so
//canManage gates that UI rather than letting a teacher fill in a form
//that would answer 403. It defaults to false: read-only is the safe side.
function SubjectsPage({ canManage = false }) {
    const [subjects, setSubjects] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    //the search term that narrows the table. Matching happens in memory:
    //the whole catalogue is already loaded, so a request per keystroke
    //would only be slower.
    const [search, setSearch] = useState("");

    //the search matches the subject name and either term's description,
    //case-insensitively, so finding "the chemistry one about acids" works
    //from either end.
    const filtered = subjects.filter((subject) => {
        const term = search.trim().toLowerCase();

        if (!term) {
            return true;
        }

        const haystack = [
            subject.name,
            subject.term1?.description,
            subject.term2?.description
        ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();

        return haystack.includes(term);
    });

    //{ tone: "error" | "success", text } | null
    const [feedback, setFeedback] = useState(null);

    //the subject being edited, or null
    const [editing, setEditing] = useState(null);

    //true when the dialog is open for a new subject rather than an edit
    const [creating, setCreating] = useState(false);

    const [saving, setSaving] = useState(false);

    //the subject awaiting delete confirmation, or null
    const [pendingDelete, setPendingDelete] = useState(null);

    const [deleting, setDeleting] = useState(false);

    const loadSubjects = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            setSubjects(await getSubjects());
        } catch (err) {
            setError(
                err.message ||
                    "Unable to load the subjects"
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        //defer so the effect body performs no synchronous state updates
        //(loadSubjects calls setLoading)
        const timeoutId = setTimeout(() => {
            loadSubjects();
        }, 0);

        return () => clearTimeout(timeoutId);
    }, [loadSubjects]);

    const openCreate = () => {
        setFeedback(null);
        setEditing(null);
        setCreating(true);
    };

    const openEditor = (subject) => {
        setFeedback(null);
        setCreating(false);
        setEditing(subject);
    };

    const closeDialog = () => {
        setCreating(false);
        setEditing(null);
    };

    //Create or edit one subject. Returns the reason it was refused, or ""
    //when it worked, so the dialog can show the message in place.
    const handleSave = async (values) => {
        const name = String(values.name || "").trim();

        if (!name) {
            return "Subject name is required";
        }

        const fields = {
            name,
            term1: {
                description: String(
                    values.term1Description || ""
                )
            },
            term2: {
                description: String(
                    values.term2Description || ""
                )
            }
        };

        //read before the dialog closes, because closing clears it
        const isEdit = Boolean(editing);

        setSaving(true);

        try {
            if (isEdit) {
                await updateSubject(editing._id, fields);
            } else {
                await createSubject(fields);
            }

            closeDialog();

            setFeedback({
                tone: "success",

                text: isEdit
                    ? "Subject updated"
                    : "Subject added"
            });

            await loadSubjects();

            return "";
        } catch (err) {
            return (
                err.message ||
                "Unable to save that subject"
            );
        } finally {
            setSaving(false);
        }
    };

    //Deleting removes the subject and both its terms, so it is the one
    //action here that cannot be undone. The dialog below asks first; this
    //only opens it.
    const handleDelete = (subject) => {
        setFeedback(null);
        setPendingDelete(subject);
    };

    const confirmDelete = async () => {
        if (!pendingDelete) {
            return;
        }

        const subject = pendingDelete;

        setDeleting(true);

        try {
            await deleteSubject(subject._id);

            setPendingDelete(null);

            setFeedback({
                tone: "success",
                text: "Subject deleted"
            });

            await loadSubjects();
        } catch (err) {
            setPendingDelete(null);

            setFeedback({
                tone: "error",

                text:
                    err.message ||
                    "Unable to delete that subject"
            });
        } finally {
            setDeleting(false);
        }
    };

    return (
        <div className="space-y-6">

            {/* What a teacher sees in place of the actions */}
            {!canManage && (
                <div className="crm-card flex items-start gap-3 p-5 text-left">

                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                        <Lock size={18} />
                    </div>


                    <div>
                        <h2 className="crm-section-title">
                            Read-only catalogue
                        </h2>

                        <p className="crm-section-subtitle">
                            Browse each subject&apos;s terms,
                            scores and course descriptions.
                            Adding, editing and deleting are
                            limited to admins.
                        </p>
                    </div>

                </div>
            )}


            <div className="crm-card overflow-hidden">

                <div className="crm-card-head">

                    <div>

                        <h2 className="crm-section-title">
                            Subject catalogue
                        </h2>

                        <p className="crm-section-subtitle">
                            {search.trim()
                                ? `${filtered.length} of ${subjects.length} `
                                : ""}
                            {filtered.length}{" "}
                            {filtered.length === 1
                                ? "subject"
                                : "subjects"}{" "}
                            · Term 1 and Term 2 course descriptions
                        </p>

                    </div>


                    <div className="flex items-center gap-2">

                        <label className="relative">

                            <span className="sr-only">
                                Search subjects
                            </span>

                            <Search
                                size={16}
                                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                            />

                            <input
                                type="search"
                                value={search}
                                onChange={(event) =>
                                    setSearch(
                                        event.target.value
                                    )
                                }
                                placeholder="Search subjects..."
                                aria-label="Search subjects"
                                className="crm-input w-48 pl-9 sm:w-56"
                            />

                        </label>

                        <button
                            type="button"
                            onClick={loadSubjects}
                            disabled={loading}
                            className="crm-btn crm-btn-secondary"
                        >
                            <RefreshCw
                                size={18}
                                className={
                                    loading
                                        ? "animate-spin"
                                        : ""
                                }
                            />

                            <span className="hidden sm:inline">
                                Refresh
                            </span>
                        </button>


                        {canManage && (
                            <button
                                type="button"
                                onClick={openCreate}
                                className="crm-btn crm-btn-primary"
                            >
                                <Plus size={18} />

                                <span className="hidden sm:inline">
                                    Add Subject
                                </span>
                            </button>
                        )}

                    </div>

                </div>


                {feedback && (
                    <div
                        role="status"
                        className={`border-b border-slate-100 px-6 py-3 text-sm ${
                            feedback.tone === "success"
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-red-50 text-red-700"
                        }`}
                    >
                        {feedback.text}
                    </div>
                )}


                {loading ? (
                    <div className="crm-empty text-slate-500">

                        <Loader2
                            size={26}
                            className="mx-auto mb-3 animate-spin"
                        />

                        Loading the catalogue...
                    </div>

                ) : error ? (
                    <div className="p-6">

                        <p className="text-sm text-red-600">
                            {error}
                        </p>

                    </div>                ) : subjects.length === 0 ? (
                    <div className="crm-empty">

                        <BookMarked
                            size={46}
                            className="crm-empty-icon"
                        />

                        <p className="text-slate-500">
                            {canManage
                                ? "No subjects yet. Add one above."
                                : "No subjects have been added yet."}
                        </p>

                    </div>
                ) : filtered.length === 0 ? (
                    //subjects exist, but none match what was typed
                    <div className="crm-empty">

                        <Search
                            size={46}
                            className="crm-empty-icon"
                        />

                        <p className="text-slate-500">
                            {`No subject matches "${
                                search.trim()
                            }".`}
                        </p>

                    </div>
                ) : (
                    <div className="crm-table-wrap">

                        <table className="crm-table">

                            <thead>
                                <tr>
                                    <th className="crm-th">
                                        Subject
                                    </th>

                                    <th className="crm-th">
                                        Term 1
                                    </th>

                                    <th className="crm-th">
                                        Term 2
                                    </th>

                                    {canManage && (
                                        <th className="crm-th">
                                            Actions
                                        </th>
                                    )}
                                </tr>
                            </thead>


                            <tbody>

                                {filtered.map((subject) => (
                                    <tr
                                        key={subject._id}
                                        className="crm-row"
                                    >

                                        <td className="crm-td">
                                            <p className="font-semibold text-slate-800">
                                                {subject.name}
                                            </p>
                                        </td>


                                        <td className="crm-td">

                                            <p className="max-w-xs text-sm text-slate-600">
                                                {subject.term1
                                                    ?.description ||
                                                    "No description"}
                                            </p>

                                        </td>


                                        <td className="crm-td">

                                            <p className="max-w-xs text-sm text-slate-600">
                                                {subject.term2
                                                    ?.description ||
                                                    "No description"}
                                            </p>

                                        </td>


                                        {canManage && (
                                            <td className="crm-td">

                                                <div className="flex gap-2">

                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            openEditor(
                                                                subject
                                                            )
                                                        }
                                                        aria-label={`Edit ${subject.name}`}
                                                        className="crm-btn crm-btn-icon crm-btn-sm crm-btn-secondary"
                                                    >
                                                        <Pencil
                                                            size={16}
                                                        />
                                                    </button>

                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            handleDelete(
                                                                subject
                                                            )
                                                        }
                                                        aria-label={`Delete ${subject.name}`}
                                                        className="crm-btn crm-btn-icon crm-btn-sm crm-btn-danger"
                                                    >
                                                        <Trash2
                                                            size={16}
                                                        />
                                                    </button>

                                                </div>

                                            </td>
                                        )}

                                    </tr>
                                ))}

                            </tbody>

                        </table>

                    </div>
                )}

            </div>


            {/* Delete confirmation */}
            {canManage && pendingDelete && (
                <DeleteSubjectModal
                    subject={pendingDelete}
                    deleting={deleting}
                    onConfirm={confirmDelete}
                    onCancel={() => setPendingDelete(null)}
                />
            )}


            {/* Create / edit dialog, keyed by subject (or "new") so the
                prefilled form is rebuilt per record */}
            {canManage && (creating || editing) && (
                <SubjectModal
                    key={editing?._id || "new"}
                    subject={editing}
                    saving={saving}
                    onSubmit={handleSave}
                    onClose={closeDialog}
                />
            )}

        </div>
    );
}

export default SubjectsPage;
