import { useState } from "react";
import {
  ArrowLeft,
  FileText,
  Loader2,
  Sparkles
} from "lucide-react";
import { generateSummary } from "./notesAPI";
import NoteAIChat from "./NoteAIChat";
import Flashcards from "./Flashcards";
import Quiz from "./Quiz";

const TABS = [
  { id: "summary", label: "Summary" },
  { id: "chat", label: "Chat" },
  { id: "flashcards", label: "Flashcards" },
  { id: "quiz", label: "Quiz" }
];

//Summary tab: generated on demand, kept local to the view
function NoteSummary({ noteId }) {
  const [summary, setSummary] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleGenerate = async () => {
    setLoading(true);
    setError("");

    try {
      setSummary(await generateSummary(noteId));
    } catch (err) {
      setError(
        err.message ||
          "Unable to generate a summary"
      );
    } finally {
      setLoading(false);
    }
  };

  if (!summary) {
    return (
      <div className="note-panel-empty">
        <Sparkles
          size={42}
          className="note-panel-icon"
        />

        <p className="note-panel-text">
          Get a short, revision-ready summary of
          this note.
        </p>

        {error && (
          <p className="note-panel-error">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={handleGenerate}
          disabled={loading}
          className="note-submit-btn mt-5"
        >
          {loading ? (
            <>
              <Loader2
                size={16}
                className="animate-spin"
              />
              Summarising...
            </>
          ) : (
            "Generate Summary"
          )}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">

      <div className="stu-card">
        <p className="note-summary">
          {summary}
        </p>
      </div>

      <button
        type="button"
        onClick={handleGenerate}
        disabled={loading}
        className="stu-btn-ghost"
      >
        {loading && (
          <Loader2
            size={14}
            className="animate-spin"
          />
        )}
        Regenerate summary
      </button>

      {error && (
        <p className="note-error">
          {error}
        </p>
      )}

    </div>
  );
}

function NoteView({ note, onBack }) {
  const [activeTab, setActiveTab] =
    useState("summary");

  return (
    <div className="stu-page">

      <button
        type="button"
        onClick={onBack}
        className="stu-btn-back"
      >
        <ArrowLeft size={16} />
        Back to notes
      </button>

      {/* Note header */}
      <div className="stu-card">
        <div className="stu-note-head">

          <div className="stu-icon-tile">
            <FileText size={22} />
          </div>

          <div className="min-w-0">
            <h1 className="stu-title-xl">
              {note.title}
            </h1>

            <p className="stu-preview-lg">
              {note.preview}
            </p>

            <p className="stu-hint mt-2">
              {note.characters} characters of
              extracted text
            </p>
          </div>

        </div>
      </div>

      {/* Tabs */}
      <div className="note-tabs">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() =>
              setActiveTab(tab.id)
            }
            className={`note-tab ${
              activeTab === tab.id
                ? "note-tab-active"
                : "note-tab-idle"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Active tab. Each is keyed by note id so switching notes
          resets any generated content. */}
      {activeTab === "summary" && (
        <NoteSummary
          key={note._id}
          noteId={note._id}
        />
      )}

      {activeTab === "chat" && (
        <NoteAIChat key={note._id} note={note} />
      )}

      {activeTab === "flashcards" && (
        <Flashcards
          key={note._id}
          noteId={note._id}
        />
      )}

      {activeTab === "quiz" && (
        <Quiz key={note._id} noteId={note._id} />
      )}

    </div>
  );
}

export default NoteView;
