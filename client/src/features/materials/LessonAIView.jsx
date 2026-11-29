import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ExternalLink,
  FileText,
  Loader2,
  Maximize2,
  Sparkles
} from "lucide-react";
import {
  getMaterialDetail,
  getMaterialViewUrl
} from "./materialsAPI";
import LessonAIChat from "./LessonAIChat";
import LessonPdfReader from "./LessonPdfReader";
import PdfViewer from "./PdfViewer";
import Flashcards from "../notes/Flashcards";
import Quiz from "../notes/Quiz";

const TABS = [
  { id: "pdf", label: "Lesson PDF" },
  { id: "chat", label: "Ask AI" },
  { id: "flashcards", label: "Flashcards" },
  { id: "quiz", label: "Quiz" }
];

//The PDF tab: the lesson itself, drawn inline from a short-lived signed
//url, with the option to open it in the full-screen viewer.
function LessonPdf({ material }) {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  //the full-screen overlay, opened on demand. Rendering it only when asked
  //means the inline viewer stays the default reading experience.
  const [fullScreen, setFullScreen] = useState(false);

  useEffect(() => {
    //the tab can be closed while the url is still in flight
    let cancelled = false;

    getMaterialViewUrl(material._id)
      .then((result) => {
        if (cancelled) {
          return;
        }

        setUrl(result.url);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) {
          return;
        }

        setError(
          err.message || "Unable to open that PDF"
        );

        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [material._id]);

  return (
    <div className="mat-viewer-card">

      <div className="mat-viewer-head">

        <div className="mat-viewer-heading">
          <span className="mat-viewer-icon">
            <FileText size={18} />
          </span>

          <div>
            <p className="mat-viewer-kicker">
              <Sparkles size={11} />
              AI-indexed reader
            </p>

            <p className="mat-viewer-label">
              Lesson PDF
            </p>
          </div>
        </div>

        <div className="mat-viewer-actions">
          <span className="mat-viewer-hint">
            Click a highlighted question to ask
          </span>

          {url && (
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="mat-newtab"
            >
              <ExternalLink size={14} />
              New tab
            </a>
          )}

          <button
            type="button"
            onClick={() => setFullScreen(true)}
            disabled={!url}
            className="mat-btn-tab mat-btn-tab-gray disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Maximize2 size={14} />
            Full screen
          </button>

        </div>

      </div>


      <div className="mat-viewer-body">

        {loading ? (
          <div className="mat-state">

            <Loader2
              size={26}
              className="mat-state-icon"
            />

            Preparing the PDF...

          </div>

        ) : error ? (
          <div className="mat-error">

            <p className="mat-error-text">
              {error}
            </p>

          </div>

        ) : (
          <LessonPdfReader
            material={material}
            url={url}
          />
        )}

      </div>


      {fullScreen && (
        <PdfViewer
          material={material}
          url={url}
          loading={false}
          error=""
          onClose={() => setFullScreen(false)}
        >
          <LessonPdfReader
            material={material}
            url={url}
          />
        </PdfViewer>
      )}

    </div>
  );
}

//The lesson page: one lesson PDF, plus an AI assistant, flashcards and a
//quiz that are all grounded in that lesson's text.
//
//The text is read out of the PDF once at upload and kept on the server, so
//these tabs never send it to the browser: they only show what the AI wrote
//from it. A lesson whose PDF held no readable text says so, rather than
//offering tabs that could not work.
function LessonAIView() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [material, setMaterial] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("pdf");

  useEffect(() => {
    //defer so the effect body performs no synchronous state updates
    const timeoutId = setTimeout(async () => {
      setLoading(true);
      setError("");

      try {
        setMaterial(await getMaterialDetail(id));
      } catch (err) {
        setError(
          err.message || "Unable to load that lesson"
        );
      } finally {
        setLoading(false);
      }
    }, 0);

    return () => clearTimeout(timeoutId);
  }, [id]);

  if (loading) {
    return (
      <div className="note-loading-page">
        <Loader2
          size={28}
          className="stu-loading-icon"
        />

        Loading lesson...
      </div>
    );
  }

  if (error || !material) {
    return (
      <div className="note-error-page">

        <p className="note-error-page-text">
          {error || "Lesson not found"}
        </p>

        <button
          type="button"
          onClick={() => navigate(-1)}
          className="stu-btn mt-5"
        >
          Go back
        </button>

      </div>
    );
  }

  // Older API responses may omit this capability flag even when the
  // lesson has readable text. Only suppress the tools when the server
  // explicitly confirms that extraction found no text; otherwise let the
  // endpoints report any genuine missing-text error in their own panels.
  const hasText = material.hasText !== false;

  return (
    <div className="stu-page">

      <button
        type="button"
        onClick={() => navigate(-1)}
        className="stu-btn-back"
      >
        <ArrowLeft size={16} />
        Back to lessons
      </button>


      {/* Lesson header */}
      <div className="stu-card">

        <div className="stu-note-head">

          <div className="mat-lesson-icon">
            <FileText size={22} />
          </div>


          <div className="min-w-0">

            <h1 className="stu-title-xl">
              {material.title}
            </h1>

            <p className="stu-muted mt-2">
              {material.subject} · Grade {material.grade} ·
              Unit {material.unit} · Lesson{" "}
              {material.lesson}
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
            onClick={() => setActiveTab(tab.id)}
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


      {activeTab === "pdf" && (
        <LessonPdf material={material} />
      )}


      {/* The AI tabs share the lesson's text, so a scanned PDF explains
          itself once, above whichever tab is open. */}
      {activeTab !== "pdf" && !hasText && (
        <div className="mat-warn">

          <p className="mat-warn-text">
            This lesson is a scanned or image-only PDF,
            so there is no text for the AI assistant to
            read. The PDF itself still opens on the{" "}
            <button
              type="button"
              onClick={() => setActiveTab("pdf")}
              className="mat-link"
            >
              Lesson PDF
            </button>{" "}
            tab.
          </p>

          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mat-btn-tab mat-btn-tab-gray mt-3"
          >
            Retry loading text
          </button>

        </div>
      )}


      {activeTab === "chat" && hasText && (
        <LessonAIChat
          key={material._id}
          material={material}
        />
      )}

      {activeTab === "flashcards" && hasText && (
        <Flashcards
          key={material._id}
          materialId={material._id}
        />
      )}

      {activeTab === "quiz" && hasText && (
        <Quiz
          key={material._id}
          materialId={material._id}
        />
      )}

    </div>
  );
}

export default LessonAIView;
