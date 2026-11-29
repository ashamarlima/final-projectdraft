import {
  useEffect,
  useState
} from "react";
import {
  Check,
  Loader2,
  Pencil,
  RefreshCw,
  Sparkles,
  X
} from "lucide-react";

import {
  getMaterialSections,
  mergeMaterialSections,
  renameMaterialSection,
  rescanMaterialSections
} from "../materialsAPI";

const POLL_INTERVAL_MS = 3000;
const MAX_POLLS = 80;

//Admin control over what the AI recognised in one lesson.
//
//The scan is automatic, so this is not part of the normal upload flow: it
//exists for the cases the model gets wrong (a duplicated section, a heading
//it split, a question it named badly) and for re-running the scan after a
//provider outage.
function SectionsManagerModal({
  material,
  onClose
}) {
  const [sections, setSections] = useState([]);
  const [status, setStatus] = useState(
    material.sectionsStatus || "none"
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);

  const [reloadToken, setReloadToken] = useState(0);

  const [selected, setSelected] = useState([]);
  const [editingId, setEditingId] = useState("");
  const [draftTitle, setDraftTitle] = useState("");

  const [busy, setBusy] = useState("");

  //Load the sections, and keep polling while a scan is running so the list
  //fills in without the admin closing and reopening the dialog.
  useEffect(() => {
    let cancelled = false;
    let timer = null;
    let attempts = 0;

    const load = async () => {
      try {
        const result = await getMaterialSections(
          material._id
        );

        if (cancelled) {
          return;
        }

        setSections(result.sections);
        setStatus(result.status);
        setError("");
        setLoading(false);

        if (
          result.status === "pending" &&
          attempts < MAX_POLLS
        ) {
          attempts += 1;

          timer = setTimeout(
            load,
            POLL_INTERVAL_MS
          );
        }
      } catch (err) {
        if (cancelled) {
          return;
        }

        setError(
          err.message ||
            "Unable to load this lesson's sections"
        );

        setLoading(false);
      }
    };

    load();

    return () => {
      cancelled = true;

      if (timer) {
        clearTimeout(timer);
      }
    };
  }, [material._id, reloadToken]);

  const toggleSelected = (sectionId) => {
    setSelected((current) => {
      if (current.includes(sectionId)) {
        return current.filter(
          (id) => id !== sectionId
        );
      }

      //only a pair can be merged; picking a third drops the oldest choice
      return [...current, sectionId].slice(-2);
    });
  };

  const startEditing = (section) => {
    setEditingId(section._id);
    setDraftTitle(section.title);
    setFeedback(null);
  };

  const saveTitle = async (section) => {
    const title = draftTitle.trim();

    if (!title) {
      setFeedback({
        tone: "error",
        text: "A title is required"
      });

      return;
    }

    if (title === section.title) {
      setEditingId("");
      return;
    }

    setBusy(section._id);
    setFeedback(null);

    try {
      const updated =
        await renameMaterialSection(
          material._id,
          section._id,
          title
        );

      setSections((current) =>
        current.map((item) =>
          item._id === updated._id
            ? { ...item, ...updated }
            : item
        )
      );

      setEditingId("");
      setFeedback({
        tone: "success",
        text: "Title updated"
      });
    } catch (err) {
      setFeedback({
        tone: "error",
        text:
          err.message ||
          "Unable to rename that section"
      });
    } finally {
      setBusy("");
    }
  };

  const mergeSelected = async () => {
    if (selected.length !== 2) {
      return;
    }

    const target = sections.find(
      (section) => section._id === selected[0]
    );

    const source = sections.find(
      (section) => section._id === selected[1]
    );

    if (!target || !source) {
      return;
    }

    setBusy("merge");
    setFeedback(null);

    try {
      const merged = await mergeMaterialSections(
        material._id,
        source._id,
        target._id
      );

      setSections(merged);
      setSelected([]);
      setFeedback({
        tone: "success",
        text: `Merged "${source.title}" into "${target.title}"`
      });
    } catch (err) {
      setFeedback({
        tone: "error",
        text:
          err.message ||
          "Unable to merge those sections"
      });
    } finally {
      setBusy("");
    }
  };

  const rescan = async () => {
    setBusy("rescan");
    setFeedback(null);

    try {
      await rescanMaterialSections(material._id);

      setStatus("pending");
      setReloadToken((token) => token + 1);

      setFeedback({
        tone: "success",
        text: "Scanning this lesson again. The list will refresh when it finishes."
      });
    } catch (err) {
      setFeedback({
        tone: "error",
        text:
          err.message ||
          "Unable to scan that lesson"
      });
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="crm-overlay">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Lesson sections"
        className="crm-modal mat-sections-modal"
      >
        <div className="crm-modal-head mat-sections-head">
          <div className="flex min-w-0 items-center gap-3">
            <span className="mat-sections-head-icon">
              <Sparkles size={19} />
            </span>

            <div className="min-w-0">
              <p className="mat-sections-kicker">
                AI lesson index
              </p>

              <h2 className="crm-modal-title">
                Sections & questions
              </h2>

              <p className="crm-section-subtitle truncate">
                {material.title}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="crm-modal-close"
          >
            <X size={22} />
          </button>
        </div>

        <div className="mat-sections-body">
          {feedback && (
            <p
              role="status"
              className={`crm-alert ${
                feedback.tone === "success"
                  ? "crm-alert-success"
                  : "crm-alert-error"
              }`}
            >
              {feedback.text}
            </p>
          )}

          {error && (
            <p
              role="alert"
              className="crm-alert crm-alert-error"
            >
              {error}
            </p>
          )}

          <div className="mat-sections-toolbar">
            <p className="text-sm text-[var(--text-soft)]">
              <span className="mat-sections-count">
                {sections.length}{" "}
                {sections.length === 1
                  ? "item"
                  : "items"}{" "}
                recognised
              </span>

              {status === "pending"
                ? " · scanning"
                : ""}
            </p>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={rescan}
                disabled={busy !== ""}
                className="crm-btn crm-btn-sm crm-btn-secondary"
              >
                <RefreshCw
                  size={14}
                  className={
                    busy === "rescan"
                      ? "animate-spin"
                      : ""
                  }
                />

                {busy === "rescan"
                  ? "Scanning..."
                  : "Re-scan with AI"}
              </button>

              <button
                type="button"
                onClick={mergeSelected}
                disabled={
                  selected.length !== 2 ||
                  busy !== ""
                }
                className="crm-btn crm-btn-sm crm-btn-primary"
              >
                {busy === "merge" ? (
                  <Loader2
                    size={14}
                    className="animate-spin"
                  />
                ) : (
                  <Check size={14} />
                )}

                {busy === "merge"
                  ? "Merging..."
                  : "Merge selected"}
              </button>
            </div>
          </div>

          {selected.length === 2 && (
            <p className="text-xs text-[var(--text-soft)]">
              Merging folds the second selected item
              into the first. Its text is combined and
              the second item is removed.
            </p>
          )}

          {status === "pending" && (
            <div className="mat-sections-note">
              <Loader2
                size={15}
                className="animate-spin"
              />

              The AI is reading this PDF. The list
              refreshes automatically.
            </div>
          )}

          {status === "failed" && (
            <p className="crm-alert crm-alert-error">
              The last scan failed. The previous items
              are still shown; re-scan when the AI is
              available.
            </p>
          )}

          <div className="mat-sections-list">
            {loading ? (
              <div className="flex items-center justify-center gap-2 p-8 text-sm text-[var(--text-soft)]">
                <Loader2
                  size={18}
                  className="animate-spin"
                />
                Loading sections...
              </div>
            ) : sections.length === 0 ? (
              <p className="mat-sections-empty">
                No sections or questions have been
                recognised in this lesson yet.
              </p>
            ) : (
              sections.map((section) => {
                const isEditing =
                  editingId === section._id;

                const checked = selected.includes(
                  section._id
                );

                return (
                  <div
                    key={section._id}
                    className={`mat-sections-row ${
                      checked
                        ? "mat-sections-row-selected"
                        : ""
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        toggleSelected(section._id)
                      }
                      aria-label={`Select ${section.title}`}
                      className="mt-1 h-4 w-4 rounded border-[var(--border-strong)]"
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`mat-sections-kind ${
                            section.kind === "question"
                              ? "mat-sections-kind-question"
                              : "mat-sections-kind-section"
                          }`}
                        >
                          {section.kind}
                        </span>

                        {section.page && (
                          <span className="mat-sections-page">
                            Page {section.page}
                          </span>
                        )}
                      </div>

                      {isEditing ? (
                        <input
                          type="text"
                          value={draftTitle}
                          onChange={(event) =>
                            setDraftTitle(
                              event.target.value
                            )
                          }
                          maxLength={200}
                          autoFocus
                          className="crm-input mt-2"
                        />
                      ) : (
                        <p className="mat-sections-title">
                          {section.title}
                        </p>
                      )}

                      {section.text && (
                        <p className="mat-sections-text">
                          {section.text}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {isEditing ? (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              saveTitle(section)
                            }
                            disabled={busy !== ""}
                            aria-label="Save title"
                            className="crm-btn crm-btn-sm crm-btn-primary"
                          >
                            {busy === section._id ? (
                              <Loader2
                                size={14}
                                className="animate-spin"
                              />
                            ) : (
                              <Check size={14} />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setEditingId("")
                            }
                            aria-label="Cancel rename"
                            className="crm-btn crm-btn-sm crm-btn-secondary"
                          >
                            <X size={14} />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            startEditing(section)
                          }
                          aria-label={`Rename ${section.title}`}
                          className="crm-btn crm-btn-sm crm-btn-secondary"
                        >
                          <Pencil size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="mat-sections-footer">
            <button
              type="button"
              onClick={onClose}
              className="crm-btn crm-btn-secondary"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default SectionsManagerModal;
