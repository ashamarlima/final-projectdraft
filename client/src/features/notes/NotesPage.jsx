import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import {
    AnimatePresence,
    motion,
    MotionConfig
} from "framer-motion";

import {
    ArrowRight,
    BookText,
    FileText,
    Loader2,
    RefreshCw,
    Search,
    Sparkles,
    Trash2,
    Upload,
    X
} from "lucide-react";

import { getNotes, uploadNote, deleteNote  } from "./notesAPI";
import { readFormValues } from "../../shared/form/readFormValues";
import fixMojibake from "../../shared/text/fixMojibake";

import {
    blurRise,
    noteSpring,
    staggerContainer,
    useTactile
} from "../../shared/motion/variants";

import {
    SkeletonRow
} from "../../shared/motion/Skeletons";

//Route page for /notes
//
//The upload still sends one title plus one file, and the AI reads
//imagery (or PDFs) server-side; animations here stay honest to that:
//the button morphs idle -> reading -> success as that one request moves,
//and the new note row slides in once the server has answered.
function NotesPage() {
  const navigate = useNavigate();

  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  const fileInputRef = useRef(null);

  //the upload form is uncontrolled: the title is read when it is
  //submitted, so typing it does not re-render the notes list below
  const formRef = useRef(null);

  //The file the student has chosen, kept in state so the zone can show a
  //chip for it (name and size) and the drop handler can hand it over; the
  //hidden native input stays the click-to-browse route.
  const [pendingFile, setPendingFile] = useState(null);

  //true while a dragged file hovers over the drop zone
  const [dragging, setDragging] = useState(false);

  //drives the refresh icon's spin while the list is being re-fetched
  const [refreshing, setRefreshing] = useState(false);

  //the button's third face: idle -> uploading -> a brief success, reset
  //by a timer so the next upload starts clean
  const [uploadState, setUploadState] = useState("idle");

  //the expandable search: open state and the query text the list filters
  //on (title or preview, matched on the repaired text)
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState("");

  const loadNotes = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      setNotes(await getNotes());
    } catch (err) {
      setError(
        err.message || "Unable to load your notes"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const handleRefresh = async () => {
    setRefreshing(true);

    await loadNotes();

    setRefreshing(false);
  };

  useEffect(() => {
    //defer the initial load so the effect body performs no
    //synchronous state updates (loadNotes calls setLoading)
    const timeoutId = setTimeout(() => {
      loadNotes();
    }, 0);

    return () => clearTimeout(timeoutId);
  }, [loadNotes]);

  const handleUpload = async (e) => {
    e.preventDefault();

    if (!pendingFile) {
      setError(
        "Please choose a PDF, image or text file to upload"
      );

      return;
    }

    setUploading(true);
    setUploadState("uploading");
    setError("");

    try {
      const { title } = readFormValues(formRef.current);

      const note = await uploadNote(pendingFile, title || "");

      //newest first, matching the server ordering
      setNotes((current) => [note, ...current]);

      //clears both the title and the chosen file
      formRef.current?.reset();
      setPendingFile(null);

      //the success face shows until the next action (or 2.2s), then
      //morphs back to idle
      setUploading(false);
      setUploadState("success");

      setTimeout(() => {
        setUploadState("idle");
      }, 2200);

    } catch (err) {
      setError(
        err.message || "Unable to upload that file"
      );

      setUploading(false);
      setUploadState("idle");
    }
  };

  //the dashed zone: click opens the native picker, a dropped file takes
  //over the chip, and hovering the zone tints the border
  const openPicker = () => {
    if (!uploading) {
      fileInputRef.current?.click();
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();

    setDragging(true);
  };

  const handleDrop = (e) => {
    e.preventDefault();

    setDragging(false);

    if (uploading) {
      return;
    }

    const dropped = e.dataTransfer?.files?.[0];

    if (dropped) {
      setPendingFile(dropped);

      setError("");
    }
  };

  const clearPendingFile = () => {
    setPendingFile(null);

    //so picking the same file again re-fires the change event
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  //the list the search shows. Matching runs on the repaired text, so a
  //note uploaded with a corrupted name is still findable by what its
  //title is supposed to say.
  const repaired = notes.map((note) => ({
    ...note,
    fixedTitle: fixMojibake(note.title),
    fixedPreview: fixMojibake(note.preview)
  }));

  const query = search.trim().toLowerCase();

  const visible = query
    ? repaired.filter(
        (note) =>
          note.fixedTitle
            .toLowerCase()
            .includes(query) ||
          note.fixedPreview
            .toLowerCase()
            .includes(query)
      )
    : repaired;

  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        className="stu-page"
        variants={staggerContainer()}
        initial="hidden"
        animate="show"
      >

        {/* ---- hero: the bento widget --------------------------------- */}
        <motion.div variants={blurRise(0)}>
          <div className="relative overflow-hidden rounded-[3px] border border-[var(--border-strong)] bg-[var(--ink)] p-8 text-[var(--ink-contrast)]">

            <div className="relative">
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#c9a9a2]">
                Study notes
              </p>

              <h1 className="mt-3 font-[family-name:var(--heading)] text-3xl font-medium tracking-[-0.03em] sm:text-4xl">
                Study Notes
              </h1>

              <p className="mt-2 text-sm font-medium text-[#bdb3a3]">
                Upload notes, then revise with the AI
                assistant.
              </p>

              <div className="mt-5 flex items-center justify-between gap-4 rounded-[2px] border border-white/20 bg-transparent p-4">
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className="note-pill-dot"
                    aria-hidden="true"
                  />

                  <p className="truncate text-lg font-bold leading-snug">
                    {loading
                      ? "Reading your library..."
                      : notes.length === 0
                        ? "Your first note starts your library"
                        : `${notes.length} note${notes.length === 1 ? "" : "s"} ready to revise`}
                  </p>
                </div>

                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[2px] border border-white/25 bg-transparent">
                  {loading ? (
                    <Sparkles size={20} />
                  ) : (
                    <BookText size={20} />
                  )}
                </span>
              </div>
            </div>

          </div>
        </motion.div>

        {/* ---- upload: the bento card ---------------------------------- */}
        <motion.div variants={blurRise(0.08)}>
          <div className="rounded-[3px] border border-[var(--border)] bg-[var(--surface)] p-6">

            <div className="flex items-center gap-3">
              <div className="mv-icon-tile">
                <Upload size={18} />
              </div>

              <h2 className="stu-card-title">
                Upload a note
              </h2>
            </div>

            <p className="stu-page-subtitle">
              PDF, a photo of your notes, or plain text,
              up to 10MB. Images are read by the AI
              assistant, so upload one you can read
              clearly.
            </p>

            <form
              ref={formRef}
              onSubmit={handleUpload}
              className="mt-5 grid gap-4 md:grid-cols-2"
            >
              <input
                name="title"
                type="text"
                defaultValue=""
                placeholder="Note title (optional)"
                className="note-input focus-visible:focus-ring md:self-stretch"
              />

              {/* the native input is kept for its picker and its accept
                  list, but stays off-screen under the styled zone */}
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,.pdf,text/plain,.txt,image/*,.png,.jpg,.jpeg,.webp,.avif,.heic,.heif,.gif,.tif,.tiff,.bmp"
                className="hidden"
                onChange={(e) =>
                  setPendingFile(
                    e.target.files?.[0] || null
                  )
                }
              />

              <button
                type="button"
                onClick={openPicker}
                onDragOver={handleDragOver}
                onDragLeave={() => setDragging(false)}
                onDrop={handleDrop}
                className={`note-dropzone ${
                  dragging
                    ? "note-dropzone-active"
                    : ""
                } focus-visible:focus-ring`}
                aria-label="Choose a file to upload"
              >
                {/* the arrow answers hover and drag alike */}
                <motion.span
                  animate={{ y: dragging ? -3 : 0 }}
                  transition={noteSpring}
                  className="mv-icon-tile"
                >
                  <Upload size={20} />
                </motion.span>

                <AnimatePresence mode="wait">
                  {pendingFile ? (
                    /* the frosted file chip, sprung in over the hint */
                    <motion.span
                      key="chip"
                      initial={{ scale: 0.9, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.9, opacity: 0 }}
                      transition={noteSpring}
                      className="flex min-w-0 flex-1 items-center gap-3 rounded-[2px] border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2"
                    >
                      <FileText
                        size={18}
                        className="shrink-0 text-[var(--accent)]"
                      />

                      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--text)]">
                        {pendingFile.name}
                      </span>

                      <span className="shrink-0 rounded-full bg-[var(--surface)] px-2 py-0.5 text-xs font-semibold text-[var(--text-soft)] shadow-sm">
                        {(pendingFile.size / 1024).toFixed(
                          0
                        )}{" "}
                        KB
                      </span>

                      {/* the morphing clear button */}
                      <span
                        role="button"
                        tabIndex={0}
                        aria-label="Clear the chosen file"
                        onClick={(event) => {
                          event.stopPropagation();

                          clearPendingFile();
                        }}
                        onKeyDown={(event) => {
                          if (
                            event.key === "Enter" ||
                            event.key === " "
                          ) {
                            event.stopPropagation();

                            clearPendingFile();
                          }
                        }}
                        className="shrink-0 cursor-pointer rounded-full p-1.5 text-[var(--text-h)] transition-all duration-200 hover:rotate-90 hover:bg-[var(--surface-2)] hover:text-[var(--text-soft)]"
                      >
                        <X size={14} />
                      </span>
                    </motion.span>
                  ) : (
                    <motion.span
                      key="hint"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 text-sm text-[var(--text-soft)]"
                    >
                      <span className="font-medium text-[var(--accent-ink)]">
                        Drag a file here
                      </span>

                      <span>or click to browse</span>
                    </motion.span>
                  )}
                </AnimatePresence>
              </button>

              {/* the glow button: idle, reading, success — one shape that
                  morphs as the single upload request moves through it */}
              <motion.button
                type="submit"
                disabled={uploading}
                whileHover={
                  uploading ? undefined : {
                    scale: 1.01,
                    y: -1,
                    transition: noteSpring
                  }
                }
                whileTap={
                  uploading ? undefined : { scale: 0.98 }
                }
                className={`note-submit-btn w-full focus-visible:focus-ring md:col-span-2 ${
                  uploadState === "success"
                    ? "note-submit-success"
                    : ""
                }`}
              >
                <AnimatePresence mode="wait" initial={false}>
                  {uploadState === "uploading" ? (
                    <motion.span
                      key="busy"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={noteSpring}
                      className="flex items-center gap-2"
                    >
                      <Loader2
                        size={16}
                        className="animate-spin"
                      />

                      <span
                        className="mv-ai-shimmer inline-block h-2 w-16 rounded-full opacity-90"
                      />
                      AI Reading Note...
                    </motion.span>
                  ) : uploadState === "success" ? (
                    <motion.span
                      key="done"
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{
                        opacity: 1,
                        scale: 1,

                        boxShadow: [
                          "0 0 0 0 rgb(255 255 255 / 0.5)",
                          "0 0 0 10px rgb(255 255 255 / 0)"
                        ]
                      }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      transition={noteSpring}
                      className="flex items-center gap-2"
                    >
                      {/* the drawn checkmark */}
                      <motion.svg
                        viewBox="0 0 24 24"
                        fill="none"
                        className="h-4 w-4"
                      >
                        <motion.path
                          d="M4 12.5l5 5L20 6.5"
                          stroke="currentColor"
                          strokeWidth={3}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          initial={{ pathLength: 0 }}
                          animate={{ pathLength: 1 }}
                          transition={{
                            duration: 0.35,
                            ease: "easeOut"
                          }}
                        />
                      </motion.svg>
                      Ready to Revise!
                    </motion.span>
                  ) : (
                    <motion.span
                      key="idle"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={noteSpring}
                      className="flex items-center gap-2"
                    >
                      <Upload size={16} />
                      Upload & Analyze
                    </motion.span>
                  )}
                </AnimatePresence>
              </motion.button>
            </form>

            {error && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className="stu-alert-error mt-4"
              >
                {error}
              </motion.div>
            )}

          </div>
        </motion.div>

        {/* ---- notes list ------------------------------------------------ */}
        <motion.div variants={blurRise(0.16)}>
          <div className="stu-list-card">

            <div className="note-list-head">

              <div className="flex items-center gap-3">
                <h2 className="stu-card-title">
                  My notes
                </h2>

                <span className="mv-pill mv-pill-blue">
                  {query
                    ? `${visible.length}/${notes.length}`
                    : notes.length}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {/* the Jitter search reveal: the field springs out from
                    the magnifier, and the list relayouts as it filters */}
                <AnimatePresence>
                  {searchOpen && (
                    <motion.input
                      key="search"
                      type="text"
                      value={search}
                      onChange={(e) =>
                        setSearch(e.target.value)
                      }
                      placeholder="Filter notes..."
                      autoFocus
                      initial={{ width: 0, opacity: 0 }}
                      animate={{ width: 176, opacity: 1 }}
                      exit={{ width: 0, opacity: 0 }}
                      transition={noteSpring}
                      className="note-input px-3 py-1.5 text-sm"
                    />
                  )}
                </AnimatePresence>

                <button
                  type="button"
                  onClick={() => {
                    setSearchOpen((open) => !open);

                    //closing clears the filter, so the list comes back
                    //whole
                    setSearch("");
                  }}
                  aria-label={
                    searchOpen
                      ? "Close the note filter"
                      : "Filter your notes"
                  }
                  className="mv-btn-ghost px-3"
                >
                  <Search size={14} />
                </button>

                <button
                  type="button"
                  onClick={handleRefresh}
                  disabled={loading}
                  className="mv-btn-ghost"
                >
                  {/* the icon springs a full turn on each refresh */}
                  <motion.span
                    animate={{
                      rotate: refreshing ? 360 : 0
                    }}
                    transition={noteSpring}
                    className="inline-flex"
                  >
                    <RefreshCw size={14} />
                  </motion.span>
                  Refresh
                </button>
              </div>

            </div>

            {/* skeleton rows shaped like note rows: the list keeps its
                height when the data lands */}
            {loading ? (
              <ul>
                {[1, 2, 3].map(index => (
                  <SkeletonRow key={index} />
                ))}
              </ul>

            ) : visible.length === 0 && query ? (
              <div className="note-empty">

                <Search
                  size={46}
                  className="note-empty-icon"
                />

                <p className="note-empty-text">
                  No notes match your search.
                </p>

              </div>

            ) : visible.length === 0 ? (
              <div className="note-empty">

                <FileText
                  size={46}
                  className="note-empty-icon"
                />

                <p className="note-empty-text">
                  No notes yet. Upload one to get started!
                </p>

              </div>

            ) : (
              <ul className="stu-list">
                {/* popLayout keeps the surviving rows in place while a
                    deleted (or filtered) one collapses out of the flow;
                    layout lets the survivors glide as the list changes */}
                <AnimatePresence mode="popLayout">
                  {visible.map((note, index) => (
                    <NoteRow
                      key={note._id}
                      note={note}
                      index={index}
                      onOpen={() =>
                        navigate(`/notes/${note._id}`)
                      }
                      onDelete={async () => {
                        await deleteNote(note._id);
                        await loadNotes();
                      }}
                    />
                  ))}
                </AnimatePresence>
              </ul>
            )}

          </div>
        </motion.div>

      </motion.div>
    </MotionConfig>
  );
}

//one note row: blur-rise entry, wave-staggered by index; on hover the
//row lifts and its pale icon badge morphs into the blue gradient tile
function NoteRow({
  note,
  index,
  onOpen,
  onDelete
}) {
  const tactile = useTactile();

  //note arrives pre-repaired: the page fixes the title and preview for
  //display (see fixMojibake) before this row renders

  return (
    <motion.li
      layout
      variants={blurRise(0.05 + index * 0.04)}
      {...tactile}
      exit={{
        opacity: 0,
        x: -20,
        height: 0,
        paddingTop: 0,
        paddingBottom: 0,
        transition: { duration: 0.2 }
      }}
      className="note-row group cursor-pointer"
      onClick={onOpen}
    >
      {/* the badge: pale tile at rest, gradient glow on hover */}
      <div className="note-row-icon mv-icon-tile">
        <BookText size={18} />
      </div>

      <div className="min-w-0 flex-1">

        <p className="stu-list-title truncate">
          {note.fixedTitle}
        </p>

        <p className="stu-preview truncate">
          {note.fixedPreview}
        </p>

        <p className="stu-hint mt-1">
          {note.characters} characters
          {" · "}
          {new Date(
            note.createdAt
          ).toLocaleDateString()}
        </p>

      </div>

      <div className="flex shrink-0 items-center gap-2">
        <motion.button
          type="button"
          onClick={event => {
            event.stopPropagation();

            onOpen();
          }}
          whileTap={{ scale: 0.94 }}
          className="note-open-btn focus-visible:focus-ring"
        >
          Open
          {/* the Jitter arrow: zero width at rest, springs open on row
              hover so the label never jumps */}
          <ArrowRight
            size={14}
            className="w-0 overflow-hidden opacity-0 transition-all duration-200 group-hover:w-4 group-hover:opacity-100"
          />
        </motion.button>

        <motion.button
          type="button"
          onClick={event => {
            event.stopPropagation();

            if (
              window.confirm(
                "Are you sure you want to delete this note?"
              )
            ) {
              onDelete();
            }
          }}
          whileTap={{ scale: 0.94 }}
          className="note-delete-btn focus-visible:focus-ring"
        >
          {/* the trash tips over on hover, a small "this removes things" */}
          <Trash2
            size={14}
            className="note-trash"
          />
          Delete
        </motion.button>
      </div>
    </motion.li>
  );
}

export default NotesPage;
