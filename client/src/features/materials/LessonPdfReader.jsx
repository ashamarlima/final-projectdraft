import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import {
  BookOpen,
  Loader2,
  MessageCircle,
  RefreshCw,
  Sparkles
} from "lucide-react";

import * as pdfjsLib from "pdfjs-dist";
import pdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";

import { getMaterialSections } from "./materialsAPI";
import { findQuestionRect } from "./pdfQuestionHotspots";
import SectionChatPopover from "./SectionChatPopover";
import {
  clearOpenSection,
  readOpenSection
} from "./sectionSession";

//pdf.js renders on a worker. The `?url` import is how Vite hands the worker
//file to the browser without trying to bundle it as an ES module.
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

const POLL_INTERVAL_MS = 3000;
const MAX_POLLS = 80;

//One rendered page plus its click targets.
//
//The page is drawn at the width of its container, and the text layer is
//read once. The question rectangles are computed in the parent from that
//text, then drawn over the canvas, so a hotspot lines up at every size.
function PdfPage({
  pdf,
  pageNumber,
  hotspots,
  onReady,
  registerPage,
  onHotspotClick
}) {
  const holderRef = useRef(null);
  const canvasRef = useRef(null);
  const pageRef = useRef(null);
  const itemsRef = useRef([]);
  const renderTaskRef = useRef(null);
  const renderChainRef = useRef(Promise.resolve());
  const scaleRef = useRef(0);
  const cancelledRef = useRef(false);

  const [error, setError] = useState("");

  //Renders are serialized: a resize can fire while the previous frame is
  //still being drawn, and pdf.js refuses to draw the same canvas twice. The
  //chain also makes the scale check meaningful, because each pass sees the
  //size the previous one actually used.
  const draw = useCallback(() => {
    renderChainRef.current = renderChainRef.current
      .catch(() => {})
      .then(async () => {
        const page = pageRef.current;
        const holder = holderRef.current;
        const canvas = canvasRef.current;

        if (!page || !holder || !canvas) {
          return;
        }

        const width = holder.clientWidth;

        if (!width || cancelledRef.current) {
          return;
        }

        const base = page.getViewport({ scale: 1 });

        //allow a page to grow a little on a wide screen, but never shrink
        //to something unreadable on a phone
        const scale = Math.max(
          0.4,
          Math.min(2.2, width / base.width)
        );

        if (
          Math.abs(scale - scaleRef.current) < 0.005 &&
          canvas.width > 0
        ) {
          return;
        }

        //finish with the old frame before reusing its canvas
        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();

          try {
            await renderTaskRef.current.promise;
          } catch {
            //a cancelled render is expected here
          }

          renderTaskRef.current = null;
        }

        if (cancelledRef.current) {
          return;
        }

        scaleRef.current = scale;

        const viewport = page.getViewport({ scale });

        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;

        const context = canvas.getContext("2d");

        const task = page.render({
          canvas,
          canvasContext: context,
          viewport
        });

        renderTaskRef.current = task;

        try {
          await task.promise;
        } catch (renderError) {
          if (
            renderError?.name !==
              "RenderingCancelledException" &&
            !cancelledRef.current
          ) {
            setError("Unable to draw this page");
          }

          return;
        } finally {
          if (renderTaskRef.current === task) {
            renderTaskRef.current = null;
          }
        }

        if (cancelledRef.current) {
          return;
        }

        onReady(
          pageNumber,
          viewport,
          itemsRef.current
        );
      })
      .catch((drawError) => {
        if (!cancelledRef.current) {
          console.error(
            "Unable to draw a PDF page:",
            drawError
          );

          setError("Unable to draw this page");
        }
      });

    return renderChainRef.current;
  }, [pageNumber, onReady]);

  useEffect(() => {
    let cancelled = false;

    cancelledRef.current = false;

    const setup = async () => {
      const page = await pdf.getPage(pageNumber);

      if (cancelled) {
        return;
      }

      pageRef.current = page;

      const content = await page.getTextContent();

      if (cancelled) {
        return;
      }

      itemsRef.current = content.items.filter(
        (item) =>
          typeof item.str === "string" &&
          item.str.trim()
      );

      await draw();
    };

    setup().catch((setupError) => {
      if (!cancelled) {
        console.error(
          "Unable to load a PDF page:",
          setupError
        );

        setError("Unable to load this page");
      }
    });

    return () => {
      cancelled = true;
      cancelledRef.current = true;

      renderTaskRef.current?.cancel();
    };
  }, [pdf, pageNumber, draw]);

  //re-render when the column changes width (a resize, or the rail moving)
  useEffect(() => {
    const holder = holderRef.current;

    if (!holder) {
      return;
    }

    const observer = new ResizeObserver(() => {
      draw();
    });

    observer.observe(holder);

    return () => observer.disconnect();
  }, [draw]);

  const setHolder = useCallback(
    (node) => {
      holderRef.current = node;

      registerPage(pageNumber, node);
    },
    [pageNumber, registerPage]
  );

  return (
    <div
      ref={setHolder}
      className="mat-pdf-page"
    >
      <canvas
        ref={canvasRef}
        className="mat-pdf-canvas"
      />

      <span className="mat-pdf-page-num">
        {pageNumber}
      </span>

      {hotspots.map(({ section, rect }) => (
        <button
          key={section._id}
          type="button"
          data-section-id={section._id}
          onClick={(event) =>
            onHotspotClick(
              section,
              event.currentTarget.getBoundingClientRect()
            )
          }
          title={`Ask about ${section.title}`}
          aria-label={`Ask about ${section.title}`}
          className="mat-pdf-hotspot"
          style={{
            left: `${rect.x}px`,
            top: `${rect.y}px`,
            width: `${rect.width}px`,
            height: `${rect.height}px`
          }}
        >
          <span className="mat-pdf-hotspot-dot">
            <MessageCircle size={12} />
          </span>
        </button>
      ))}

      {error && (
        <p className="mat-pdf-page-error">
          {error}
        </p>
      )}
    </div>
  );
}

//The lesson PDF, with the AI's questions clickable in place.
//
//The signed URL and the section list are fetched separately: the PDF can
//open even when the scan is still running, and the rail explains the wait
//rather than blocking the lesson.
function LessonPdfReader({ material, url }) {
  const [pdf, setPdf] = useState(null);
  const [pageCount, setPageCount] = useState(0);
  const [loadingPdf, setLoadingPdf] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadToken, setReloadToken] = useState(0);

  const [sections, setSections] = useState([]);
  const [sectionStatus, setSectionStatus] = useState(
    material.sectionsStatus || "none"
  );
  const [sectionsLoading, setSectionsLoading] =
    useState(true);
  const [sectionsError, setSectionsError] = useState("");
  const [sectionsReload, setSectionsReload] =
    useState(0);

  //the rendered page's text layer, keyed by page number
  const [pageInfo, setPageInfo] = useState({});

  const [active, setActive] = useState(null);
  const [anchor, setAnchor] = useState(null);

  const pageRefs = useRef(new Map());
  const pdfRef = useRef(null);

  useEffect(() => {
    let cancelled = false;

    const loadingTask = pdfjsLib.getDocument({
      url,
      isEvalSupported: false
    });

    loadingTask.promise
      .then((document) => {
        if (cancelled) {
          document.destroy();
          return;
        }

        pdfRef.current = document;

        setPdf(document);
        setPageCount(document.numPages);
        setLoadingPdf(false);
      })
      .catch((error) => {
        if (cancelled) {
          return;
        }

        console.error("Unable to open the lesson PDF:", error);

        setLoadError(
          "Unable to open this PDF. The link may have expired."
        );

        setLoadingPdf(false);
      });

    return () => {
      cancelled = true;

      //PDFDocumentProxy has no destroy method; its loading task owns the
      //worker and network lifecycle. Destruction is async in pdf.js 6, so
      //handle the expected rejection when cleanup races a pending load.
      void loadingTask.destroy().catch(() => {});
      pdfRef.current = null;
    };
  }, [url, reloadToken]);

  //Load the recognised sections, and keep asking while the background scan
  //is still running. The cap stops a tab left open all day polling forever.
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
        setSectionStatus(result.status);
        setSectionsError("");
        setSectionsLoading(false);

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
      } catch (error) {
        if (cancelled) {
          return;
        }

        setSectionsError(
          error.message ||
            "Unable to load this lesson's questions"
        );

        setSectionsLoading(false);
      }
    };

    load();

    return () => {
      cancelled = true;

      if (timer) {
        clearTimeout(timer);
      }
    };
  }, [material._id, sectionsReload]);

  //Reopen the question the student was last reading, if it is still there.
  //Deferred so the effect body performs no synchronous state update.
  useEffect(() => {
    if (sections.length === 0) {
      return;
    }

    const openId = readOpenSection(material._id);

    if (!openId) {
      return;
    }

    const match = sections.find(
      (section) => String(section._id) === String(openId)
    );

    if (!match) {
      return;
    }

    const timeoutId = setTimeout(() => {
      setActive(match);
      setAnchor(null);
    }, 0);

    return () => clearTimeout(timeoutId);
  }, [sections, material._id]);

  const registerPage = useCallback((pageNumber, node) => {
    if (node) {
      pageRefs.current.set(pageNumber, node);
    } else {
      pageRefs.current.delete(pageNumber);
    }
  }, []);

  const handlePageReady = useCallback(
    (pageNumber, viewport, items) => {
      setPageInfo((current) => ({
        ...current,
        [pageNumber]: { viewport, items }
      }));
    },
    []
  );

  const questions = useMemo(
    () =>
      sections.filter(
        (section) => section.kind === "question"
      ),
    [sections]
  );

  //Every question's rectangle, grouped by page. A question the model could
  //not place, or whose text is not in the page's text layer, simply has no
  //hotspot and stays reachable from the rail.
  const hotspotsByPage = useMemo(() => {
    const byPage = new Map();

    for (const section of questions) {
      const info = section.page
        ? pageInfo[section.page]
        : null;

      if (!info) {
        continue;
      }

      const rect = findQuestionRect({
        items: info.items,
        viewport: info.viewport,
        question: section.text || section.title
      });

      if (!rect) {
        continue;
      }

      const list = byPage.get(section.page) || [];

      list.push({ section, rect });

      byPage.set(section.page, list);
    }

    return byPage;
  }, [questions, pageInfo]);

  const openQuestion = (section, rect) => {
    setActive(section);
    setAnchor(rect || null);
  };

  const jumpToQuestion = (section) => {
    if (section.page) {
      pageRefs.current
        .get(section.page)
        ?.scrollIntoView({
          behavior: "smooth",
          block: "center"
        });
    }

    //prefer the actual hotspot, so the popover opens next to the printed
    //question rather than in the middle of the screen
    const button = document.querySelector(
      `[data-section-id="${section._id}"]`
    );

    if (button) {
      //instant here: the popover is placed from the button's rectangle, so
      //it must be measured after the scroll has actually landed
      button.scrollIntoView({
        behavior: "auto",
        block: "center"
      });

      openQuestion(
        section,
        button.getBoundingClientRect()
      );
    } else {
      openQuestion(section, null);
    }
  };

  const retryPdf = () => {
    setLoadingPdf(true);
    setLoadError("");
    setPdf(null);
    setPageCount(0);
    setPageInfo({});
    setReloadToken((token) => token + 1);
  };

  const retrySections = () => {
    setSectionsLoading(true);
    setSectionsError("");
    setSectionsReload((value) => value + 1);
  };

  //closing the panel is what forgets it; unmounting because the lesson tab
  //changed deliberately keeps it, so it reopens on the way back
  const closePopover = () => {
    if (active) {
      clearOpenSection(material._id, active._id);
    }

    setActive(null);
    setAnchor(null);
  };

  const hasQuestionWithoutPage = questions.some(
    (section) => !section.page
  );

  return (
    <div className="mat-reader">
      <div className="mat-reader-main">
        {loadingPdf && (
          <div className="mat-reader-state">
            <div className="mat-reader-state-card">
              <span className="mat-reader-state-icon">
                <Loader2
                  size={24}
                  className="animate-spin"
                />
              </span>

              <p className="mat-reader-state-title">
                Opening the lesson PDF
              </p>

              <p className="mat-reader-state-sub">
                Getting the pages and the AI question
                index ready.
              </p>
            </div>
          </div>
        )}

        {!loadingPdf && loadError && (
          <div className="mat-reader-state">
            <div className="mat-reader-state-card">
              <span className="mat-reader-state-icon mat-reader-state-icon-error">
                <BookOpen size={22} />
              </span>

              <p className="mat-reader-state-title">
                This PDF could not be opened
              </p>

              <p className="mat-reader-state-sub">
                {loadError}
              </p>

              <button
                type="button"
                onClick={retryPdf}
                className="mat-reader-retry"
              >
                <RefreshCw size={14} />
                Try again
              </button>
            </div>
          </div>
        )}

        {pdf && (
          <div className="mat-reader-doc">
            {Array.from(
              { length: pageCount },
              (_, index) => {
                const pageNumber = index + 1;

                return (
                  <PdfPage
                    key={pageNumber}
                    pdf={pdf}
                    pageNumber={pageNumber}
                    hotspots={
                      hotspotsByPage.get(pageNumber) || []
                    }
                    onReady={handlePageReady}
                    registerPage={registerPage}
                    onHotspotClick={openQuestion}
                  />
                );
              }
            )}
          </div>
        )}
      </div>

      <aside className="mat-reader-rail">
        <div className="mat-rail-head">
          <div className="mat-rail-head-top">
            <p className="mat-rail-eyebrow">
              <Sparkles size={12} />
              AI lesson index
            </p>

            <span className="mat-rail-count">
              {questions.length}
            </span>
          </div>

          <p className="mat-rail-title">
            Questions in this lesson
          </p>

          <p className="mat-rail-sub">
            Pick a highlighted question in the PDF,
            or choose one below.
          </p>
        </div>

        {sectionStatus === "pending" && (
          <div className="mat-rail-note">
            <Loader2
              size={14}
              className="animate-spin"
            />

            <span>
              AI is reading this PDF and marking its
              questions...
            </span>
          </div>
        )}

        {sectionStatus === "failed" && (
          <div className="mat-rail-note mat-rail-note-warn">
            The AI scan failed. An admin can re-scan this
            lesson from the library.
          </div>
        )}

        {sectionsError && (
          <div className="mat-rail-note mat-rail-note-warn">
            <span>{sectionsError}</span>

            <button
              type="button"
              onClick={retrySections}
              className="mat-rail-link"
            >
              Retry
            </button>
          </div>
        )}

        {sectionsLoading && (
          <div className="mat-rail-note">
            <Loader2
              size={14}
              className="animate-spin"
            />

            <span>Loading questions...</span>
          </div>
        )}

        <div className="mat-rail-list">
          {sections.map((section) =>
            section.kind === "question" ? (
              <button
                key={section._id}
                type="button"
                onClick={() => jumpToQuestion(section)}
                aria-current={
                  active?._id === section._id
                    ? "true"
                    : undefined
                }
                title={section.title}
                className={`mat-rail-question ${
                  active?._id === section._id
                    ? "mat-rail-question-active"
                    : ""
                }`}
              >
                <span className="mat-rail-icon">
                  <MessageCircle size={13} />
                </span>

                <span className="min-w-0 flex-1">
                  <span className="mat-rail-question-title">
                    {section.title}
                  </span>

                  {section.page && (
                    <span className="mat-rail-question-page">
                      Page {section.page}
                    </span>
                  )}
                </span>
              </button>
            ) : (
              <button
                key={section._id}
                type="button"
                onClick={() => jumpToQuestion(section)}
                aria-current={
                  active?._id === section._id
                    ? "true"
                    : undefined
                }
                title={section.title}
                className={`mat-rail-heading ${
                  active?._id === section._id
                    ? "mat-rail-question-active"
                    : ""
                }`}
              >
                <span className="mat-rail-icon">
                  <BookOpen size={13} />
                </span>

                <span className="min-w-0 flex-1">
                  {section.title}
                </span>

                {section.page && (
                  <span className="mat-rail-question-page">
                    p. {section.page}
                  </span>
                )}
              </button>
            )
          )}
        </div>

        {!sectionsLoading &&
          sectionStatus === "ready" &&
          questions.length === 0 && (
            <p className="mat-rail-empty">
              No questions were recognised in this PDF.
              You can still read it, and ask the lesson
              assistant from the Ask AI tab.
            </p>
          )}

        {!sectionsLoading &&
          material.hasText === false && (
            <p className="mat-rail-empty">
              This PDF has no readable text, so the AI
              cannot mark its questions. You can still
              read it normally.
            </p>
          )}

        {hasQuestionWithoutPage && (
          <p className="mat-rail-hint">
            Some questions could not be placed on a
            page; open them from this list.
          </p>
        )}
      </aside>

      {active && (
        <SectionChatPopover
          key={active._id}
          materialId={material._id}
          section={active}
          anchor={anchor}
          onClose={closePopover}
        />
      )}
    </div>
  );
}

export default LessonPdfReader;
