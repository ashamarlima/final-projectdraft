import { useEffect } from "react";
import {
  ExternalLink,
  Loader2,
  X
} from "lucide-react";

//Inline PDF viewer.
//
//The url is a short-lived signed link handed out by the API, which is why
//the iframe can load it directly: the browser fetches the PDF from storage
//rather than through a request we could add a header to.
function PdfViewer({
  material,
  url,
  loading,
  error,
  onClose,
  children
}) {
  //Escape closes the viewer, matching the video modal
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () =>
      window.removeEventListener(
        "keydown",
        handleKeyDown
      );
  }, [onClose]);

  return (
    <div
      className="mat-overlay"
      onClick={onClose}
    >
      <div
        className="mat-sheet"
        onClick={(event) =>
          event.stopPropagation()
        }
      >
        {/* Header */}
        <div className="mat-sheet-head">

          <div className="min-w-0">

            <p className="mat-sheet-kicker">
              Focused reading
            </p>

            <p className="mat-sheet-title">
              {material?.title}
            </p>

            <p className="mat-sheet-meta">
              {material?.subject} · Grade{" "}
              {material?.grade} · Lesson{" "}
              {material?.lesson}
            </p>

          </div>


          <div className="mat-sheet-actions">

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
              onClick={onClose}
              className="mat-close"
              aria-label="Close PDF"
            >
              <X size={22} />
            </button>

          </div>

        </div>


        {/* Body. A caller that needs the richer reader (clickable
            questions) passes it as children; otherwise this stays the plain
            inline PDF. */}
        <div className="mat-sheet-body">

          {children ? (
            children
          ) : loading ? (
            <div className="mat-state">

              <Loader2
                size={28}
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
            <iframe
              src={url}
              title={material?.title || "PDF"}
              className="mat-frame"
            />
          )}

        </div>

      </div>
    </div>
  );
}

export default PdfViewer;
