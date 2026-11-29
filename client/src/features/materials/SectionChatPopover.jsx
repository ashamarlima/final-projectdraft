import {
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { createPortal } from "react-dom";
import {
  Bot,
  Check,
  GripHorizontal,
  Loader2,
  Maximize2,
  Minimize2,
  Send,
  Sparkles,
  X
} from "lucide-react";

import AiMarkdown from "../../shared/markdown/AiMarkdown";
import { askSectionQuestion } from "./materialsAPI";
import { getQuestionChoices } from "./questionChoices";

import {
  readSectionChat,
  readSectionPanelSize,
  writeOpenSection,
  writeSectionChat,
  writeSectionPanelSize
} from "./sectionSession";

//The panel opened by clicking a recognised question.
//
//It is deliberately a popover rather than another tab: the student keeps
//the question they clicked in view, and the conversation sits beside it. On
//a narrow screen there is no room beside anything, so the same panel becomes
//a bottom sheet.
//
//On desktop it is a workspace rather than a tooltip: drag the header to move
//it, drag the corner to resize it, or use the maximise control. The chosen
//size is remembered for the rest of the browser session, so the next
//question opens at the size the student already made comfortable.
//
//The transcript is sessionStorage-only (see sectionSession.js). The server
//answers each question independently; it never stores the conversation.

const MIN_PANEL_WIDTH = 380;
const MIN_PANEL_HEIGHT = 420;
const DEFAULT_PANEL_WIDTH = 560;
const DEFAULT_PANEL_HEIGHT = 660;
const VIEWPORT_MARGIN = 12;

const QUICK_PROMPTS = [
  "Explain this in simpler terms",
  "Give me an example",
  "Walk me through the steps"
];

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

//Keep a panel fully on screen after a drag, resize, maximise or window
//resize. The minimum is allowed to shrink on a very small desktop window so
//the panel can never become larger than the viewport.
function fitPanel(box) {
  if (typeof window === "undefined") {
    return box;
  }

  const maxWidth = Math.max(
    280,
    window.innerWidth - VIEWPORT_MARGIN * 2
  );

  const maxHeight = Math.max(
    280,
    window.innerHeight - VIEWPORT_MARGIN * 2
  );

  const width = clamp(
    box.width,
    Math.min(MIN_PANEL_WIDTH, maxWidth),
    maxWidth
  );

  const height = clamp(
    box.height,
    Math.min(MIN_PANEL_HEIGHT, maxHeight),
    maxHeight
  );

  return {
    mobile: false,
    width,
    height,
    left: clamp(
      box.left,
      VIEWPORT_MARGIN,
      Math.max(
        VIEWPORT_MARGIN,
        window.innerWidth - width - VIEWPORT_MARGIN
      )
    ),
    top: clamp(
      box.top,
      VIEWPORT_MARGIN,
      Math.max(
        VIEWPORT_MARGIN,
        window.innerHeight - height - VIEWPORT_MARGIN
      )
    )
  };
}

//Place the panel beside the clicked question when there is room, otherwise
//over the page near it. The first version was 380px wide; this starts at a
//comfortable reading width and can grow from there.
function panelPosition(anchor) {
  if (typeof window === "undefined") {
    return null;
  }

  if (
    window.matchMedia("(max-width: 720px)").matches
  ) {
    return { mobile: true };
  }

  const saved = readSectionPanelSize();

  const maxWidth = window.innerWidth - VIEWPORT_MARGIN * 2;
  const maxHeight = window.innerHeight - VIEWPORT_MARGIN * 2;

  const width = clamp(
    saved?.width || DEFAULT_PANEL_WIDTH,
    Math.min(MIN_PANEL_WIDTH, maxWidth),
    maxWidth
  );

  const height = clamp(
    saved?.height || DEFAULT_PANEL_HEIGHT,
    Math.min(MIN_PANEL_HEIGHT, maxHeight),
    maxHeight
  );

  let left = anchor
    ? anchor.right + 16
    : (window.innerWidth - width) / 2;

  if (
    left + width >
    window.innerWidth - VIEWPORT_MARGIN
  ) {
    left = anchor
      ? anchor.left - width - 16
      : VIEWPORT_MARGIN;
  }

  const top = anchor
    ? anchor.top - 8
    : (window.innerHeight - height) / 2;

  return fitPanel({
    left,
    top,
    width,
    height,
    mobile: false
  });
}

function SectionChatPopover({
  materialId,
  section,
  anchor,
  onClose
}) {
  //the position is fixed once, from the button that opened it, so the
  //panel does not chase the page while the student scrolls the chat.
  //Dragging and resizing then adjust this local box.
  const [box, setBox] = useState(() =>
    panelPosition(anchor)
  );

  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === "undefined") {
      return false;
    }

    return window.matchMedia(
      "(max-width: 720px)"
    ).matches;
  });

  const [maximized, setMaximized] = useState(false);
  const [interacting, setInteracting] = useState("");

  const [messages, setMessages] = useState(() =>
    readSectionChat(materialId, section._id)
  );

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selectedChoice, setSelectedChoice] =
    useState("");

  const choices = useMemo(
    () => getQuestionChoices(section),
    [section]
  );

  const selectedOption =
    choices.find(
      (choice) => choice.label === selectedChoice
    ) || null;

  const boxRef = useRef(box);
  const interactionRef = useRef(null);
  const restoreBoxRef = useRef(null);
  const inputRef = useRef(null);
  const logRef = useRef(null);

  //remember which question is open, so switching to another lesson tab and
  //back reopens it. The key is cleared by the reader when the student closes
  //the panel, not here: unmounting because a tab changed must not forget it.
  useEffect(() => {
    writeOpenSection(materialId, section._id);
  }, [materialId, section._id]);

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

  //keep the newest message in view
  useEffect(() => {
    logRef.current?.scrollTo({
      top: logRef.current.scrollHeight,
      behavior: "smooth"
    });
  }, [messages, loading, error]);

  //opening a question is usually followed by typing a question about it.
  //On mobile this would pop the keyboard over the sheet, so it waits for a
  //tap instead.
  useEffect(() => {
    if (isMobile) {
      return undefined;
    }

    const timeoutId = setTimeout(() => {
      inputRef.current?.focus();
    }, 120);

    return () => clearTimeout(timeoutId);
  }, [isMobile]);

  //Cross the desktop/mobile breakpoint while the panel is open: rebuild the
  //desktop box if there is room again, and keep a desktop panel inside the
  //viewport when the window changes size.
  useEffect(() => {
    const breakpoint = window.matchMedia(
      "(max-width: 720px)"
    );

    const handleBreakpoint = () => {
      setIsMobile(breakpoint.matches);

      if (!breakpoint.matches) {
        const next = panelPosition(anchor);

        boxRef.current = next;
        setBox(next);
        setMaximized(false);
      }
    };

    const handleResize = () => {
      if (breakpoint.matches) {
        return;
      }

      const current = boxRef.current;

      if (!current || current.mobile) {
        return;
      }

      const next = fitPanel(current);

      boxRef.current = next;
      setBox(next);
    };

    breakpoint.addEventListener(
      "change",
      handleBreakpoint
    );

    window.addEventListener("resize", handleResize);

    return () => {
      breakpoint.removeEventListener(
        "change",
        handleBreakpoint
      );

      window.removeEventListener(
        "resize",
        handleResize
      );
    };
  }, [anchor]);

  //Pointer movement lives on the window, not the handle, so a drag that
  //leaves the panel still tracks the pointer and still finishes cleanly.
  useEffect(() => {
    if (!interacting) {
      return undefined;
    }

    const previousUserSelect =
      document.body.style.userSelect;
    const previousCursor = document.body.style.cursor;

    document.body.style.userSelect = "none";
    document.body.style.cursor =
      interacting === "move" ? "grabbing" : "nwse-resize";

    const handlePointerMove = (event) => {
      const start = interactionRef.current;

      if (!start) {
        return;
      }

      const dx = event.clientX - start.startX;
      const dy = event.clientY - start.startY;
      const startBox = start.startBox;

      let next;

      if (start.mode === "move") {
        next = fitPanel({
          ...startBox,
          left: startBox.left + dx,
          top: startBox.top + dy
        });
      } else {
        const maxWidth = Math.max(
          280,
          window.innerWidth -
            startBox.left -
            VIEWPORT_MARGIN
        );

        const maxHeight = Math.max(
          280,
          window.innerHeight -
            startBox.top -
            VIEWPORT_MARGIN
        );

        next = {
          ...startBox,
          width: clamp(
            startBox.width + dx,
            Math.min(MIN_PANEL_WIDTH, maxWidth),
            maxWidth
          ),
          height: clamp(
            startBox.height + dy,
            Math.min(MIN_PANEL_HEIGHT, maxHeight),
            maxHeight
          )
        };
      }

      boxRef.current = next;
      setBox(next);
    };

    const finishInteraction = () => {
      const current = boxRef.current;

      if (current && !current.mobile) {
        writeSectionPanelSize({
          width: current.width,
          height: current.height
        });
      }

      interactionRef.current = null;
      setInteracting("");
    };

    window.addEventListener(
      "pointermove",
      handlePointerMove
    );

    window.addEventListener(
      "pointerup",
      finishInteraction
    );

    window.addEventListener(
      "pointercancel",
      finishInteraction
    );

    return () => {
      document.body.style.userSelect =
        previousUserSelect;
      document.body.style.cursor = previousCursor;

      window.removeEventListener(
        "pointermove",
        handlePointerMove
      );

      window.removeEventListener(
        "pointerup",
        finishInteraction
      );

      window.removeEventListener(
        "pointercancel",
        finishInteraction
      );
    };
  }, [interacting]);

  const beginMove = (event) => {
    if (
      isMobile ||
      maximized ||
      event.button !== 0 ||
      event.target.closest(
        "button, summary, input, textarea, a"
      )
    ) {
      return;
    }

    event.preventDefault();

    interactionRef.current = {
      mode: "move",
      startX: event.clientX,
      startY: event.clientY,
      startBox: boxRef.current
    };

    setInteracting("move");
  };

  const beginResize = (event) => {
    if (
      isMobile ||
      maximized ||
      event.button !== 0
    ) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    interactionRef.current = {
      mode: "resize",
      startX: event.clientX,
      startY: event.clientY,
      startBox: boxRef.current
    };

    setInteracting("resize");
  };

  //The resize grip is a real button, so the panel can be made larger from
  //the keyboard too. Shift makes each arrow step bigger.
  const resizeWithKeyboard = (event) => {
    if (
      isMobile ||
      maximized ||
      !boxRef.current
    ) {
      return;
    }

    const step = event.shiftKey ? 48 : 16;

    const changes = {
      ArrowLeft: { width: -step },
      ArrowRight: { width: step },
      ArrowUp: { height: -step },
      ArrowDown: { height: step }
    };

    const change = changes[event.key];

    if (!change) {
      return;
    }

    event.preventDefault();

    const current = boxRef.current;

    const maxWidth = Math.max(
      280,
      window.innerWidth -
        current.left -
        VIEWPORT_MARGIN
    );

    const maxHeight = Math.max(
      280,
      window.innerHeight -
        current.top -
        VIEWPORT_MARGIN
    );

    const next = {
      ...current,
      width: clamp(
        current.width + (change.width || 0),
        Math.min(MIN_PANEL_WIDTH, maxWidth),
        maxWidth
      ),
      height: clamp(
        current.height + (change.height || 0),
        Math.min(MIN_PANEL_HEIGHT, maxHeight),
        maxHeight
      )
    };

    boxRef.current = next;
    setBox(next);

    writeSectionPanelSize({
      width: next.width,
      height: next.height
    });
  };

  const toggleMaximized = () => {
    if (isMobile) {
      return;
    }

    if (maximized) {
      const restored = fitPanel(
        restoreBoxRef.current ||
          panelPosition(anchor)
      );

      boxRef.current = restored;
      setBox(restored);
      setMaximized(false);

      return;
    }

    restoreBoxRef.current = boxRef.current;

    const expanded = fitPanel({
      left: VIEWPORT_MARGIN,
      top: VIEWPORT_MARGIN,
      width:
        window.innerWidth - VIEWPORT_MARGIN * 2,
      height:
        window.innerHeight - VIEWPORT_MARGIN * 2
    });

    boxRef.current = expanded;
    setBox(expanded);
    setMaximized(true);
  };

  const sendQuestion = async (rawQuestion) => {
    const question = rawQuestion.trim();

    if (!question || loading) {
      return;
    }

    if (inputRef.current) {
      inputRef.current.value = "";
    }

    const withQuestion = [
      ...messages,
      { role: "student", text: question }
    ];

    setMessages(withQuestion);
    writeSectionChat(
      materialId,
      section._id,
      withQuestion
    );

    setError("");
    setLoading(true);

    try {
      const answer = await askSectionQuestion(
        materialId,
        section._id,
        question
      );

      const withAnswer = [
        ...withQuestion,
        { role: "assistant", text: answer }
      ];

      setMessages(withAnswer);
      writeSectionChat(
        materialId,
        section._id,
        withAnswer
      );
    } catch (err) {
      setError(
        err.message ||
          "The AI assistant is currently unavailable"
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();

    sendQuestion(inputRef.current?.value || "");
  };

  //The student's answer is the question when they use the chooser. Sending
  //the letter and the printed text means the AI can mark the choice against
  //the lesson instead of guessing which option was selected.
  const submitChoice = () => {
    if (!selectedOption || loading) {
      return;
    }

    const chosen = selectedOption;

    setSelectedChoice("");

    sendQuestion(
      `I chose ${chosen.label}: ${chosen.text}.\n\n` +
        "Is that correct? Explain why."
    );
  };

  const handleInputKeyDown = (event) => {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  };

  if (!box) {
    return null;
  }

  const panelStyle = isMobile
    ? undefined
    : {
        left: `${box.left}px`,
        top: `${box.top}px`,
        width: `${box.width}px`,
        height: `${box.height}px`
      };

  const content = (
    <>
      <div
        className="mat-pop-backdrop"
        onClick={onClose}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Ask about ${section.title}`}
        className={`mat-pop ${
          isMobile ? "mat-pop-mobile" : ""
        } ${
          maximized ? "mat-pop-maximized" : ""
        } ${
          interacting
            ? "mat-pop-interacting"
            : ""
        }`}
        style={panelStyle}
      >
        <div
          className="mat-pop-glow"
          aria-hidden="true"
        />

        {!isMobile && (
          <div
            className="mat-pop-grab"
            aria-hidden="true"
          >
            <GripHorizontal size={18} />
          </div>
        )}

        <div
          className="mat-pop-head"
          onPointerDown={beginMove}
          title={
            isMobile || maximized
              ? undefined
              : "Drag to move the assistant"
          }
        >
          <div className="mat-pop-identity">
            <div className="mat-pop-avatar">
              <Bot size={20} />

              <span
                className="mat-pop-avatar-ping"
                aria-hidden="true"
              />
            </div>

            <div className="min-w-0">
              <div className="mat-pop-meta">
                <span className="mat-pop-kind">
                  {section.kind === "question"
                    ? "Question"
                    : "Section"}
                </span>

                {section.page && (
                  <span className="mat-pop-page">
                    Page {section.page}
                  </span>
                )}
              </div>

              <h3 className="mat-pop-title">
                {section.title}
              </h3>

              <p className="mat-pop-sub">
                <Sparkles size={11} />
                AI lesson assistant
              </p>
            </div>
          </div>

          <div className="mat-pop-controls">
            {!isMobile && (
              <button
                type="button"
                onClick={toggleMaximized}
                aria-label={
                  maximized
                    ? "Restore assistant size"
                    : "Maximise assistant"
                }
                title={
                  maximized
                    ? "Restore size"
                    : "Maximise"
                }
                className="mat-pop-icon-btn"
              >
                {maximized ? (
                  <Minimize2 size={16} />
                ) : (
                  <Maximize2 size={16} />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close question assistant"
              className="mat-pop-icon-btn mat-pop-close"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {section.text && (
          <div className="mat-pop-source">
            <p className="mat-pop-source-label">
              Question context
            </p>

            <p>{section.text}</p>
          </div>
        )}

        {choices.length >= 2 && (
          <div className="mat-pop-choices">
            <div className="mat-pop-choices-head">
              <p className="mat-pop-choices-title">
                <Check size={13} />
                Choose an answer
              </p>

              <span className="mat-pop-choices-hint">
                Pick one to ask the AI
              </span>
            </div>

            <div
              role="group"
              aria-label="Answer choices"
              className="mat-pop-choice-grid"
            >
              {choices.map((choice) => {
                const isSelected =
                  selectedChoice === choice.label;

                return (
                  <button
                    key={`${choice.label}-${choice.text}`}
                    type="button"
                    onClick={() =>
                      setSelectedChoice(choice.label)
                    }
                    aria-pressed={isSelected}
                    disabled={loading}
                    className={`mat-pop-choice ${
                      isSelected
                        ? "mat-pop-choice-selected"
                        : ""
                    }`}
                  >
                    <span className="mat-pop-choice-letter">
                      {choice.label}
                    </span>

                    <span className="mat-pop-choice-text">
                      {choice.text}
                    </span>

                    <span
                      className="mat-pop-choice-check"
                      aria-hidden="true"
                    >
                      <Check size={13} />
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={submitChoice}
              disabled={!selectedOption || loading}
              className="mat-pop-choice-submit"
            >
              {loading ? (
                <Loader2
                  size={14}
                  className="animate-spin"
                />
              ) : (
                <Send size={14} />
              )}

              {loading
                ? "Asking the AI..."
                : selectedOption
                  ? `Ask AI about ${selectedOption.label}`
                  : "Select an answer"}
            </button>
          </div>
        )}

        <div
          ref={logRef}
          className="mat-pop-log"
          aria-live="polite"
        >
          {messages.length === 0 && !loading && (
            <div className="mat-pop-empty">
              <div className="mat-pop-empty-icon">
                <Sparkles size={24} />
              </div>

              <p className="mat-pop-empty-title">
                Let&apos;s unpack this{" "}
                {section.kind === "question"
                  ? "question"
                  : "section"}
              </p>

              <p className="mat-pop-empty-text">
                {choices.length >= 2
                  ? "Pick an answer above, or ask your own follow-up. The answer will connect this part of the PDF to the rest of the lesson."
                  : "Ask a follow-up and the answer will connect this part of the PDF to the rest of the lesson."}
              </p>

              <div className="mat-pop-prompts">
                {QUICK_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => sendQuestion(prompt)}
                    disabled={loading}
                    className="mat-pop-prompt"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((message, index) => (
            <div
              key={index}
              className={
                message.role === "student"
                  ? "mat-pop-row mat-pop-row-student"
                  : "mat-pop-row mat-pop-row-assistant"
              }
            >
              {message.role === "assistant" && (
                <span className="mat-pop-mini-avatar">
                  <Bot size={14} />
                </span>
              )}

              <div
                className={
                  message.role === "student"
                    ? "mat-pop-bubble mat-pop-bubble-student"
                    : "mat-pop-bubble mat-pop-bubble-assistant"
                }
              >
                {message.role === "assistant" ? (
                  <AiMarkdown
                    className="mat-pop-answer"
                    text={message.text}
                  />
                ) : (
                  message.text
                )}
              </div>
            </div>
          ))}

          {loading && (
            <div className="mat-pop-row mat-pop-row-assistant">
              <span className="mat-pop-mini-avatar">
                <Bot size={14} />
              </span>

              <div className="mat-pop-typing">
                <Loader2
                  size={15}
                  className="animate-spin"
                />

                <span>Thinking about this question...</span>
              </div>
            </div>
          )}

          {error && (
            <p
              role="alert"
              className="mat-pop-error"
            >
              {error}
            </p>
          )}
        </div>

        <div className="mat-pop-composer">
          <form
            onSubmit={handleSubmit}
            className="mat-pop-form"
          >
            <textarea
              ref={inputRef}
              rows={1}
              placeholder="Ask a follow-up about this question..."
              maxLength={1000}
              autoComplete="off"
              disabled={loading}
              required
              onKeyDown={handleInputKeyDown}
              className="mat-pop-input"
            />

            <button
              type="submit"
              disabled={loading}
              aria-label="Send question"
              className="mat-pop-send"
            >
              <Send size={16} />
            </button>
          </form>

          <div className="mat-pop-composer-meta">
            <span>
              Enter to send · Shift + Enter for a new
              line
            </span>

            <span className="hidden sm:inline">
              AI can make mistakes
            </span>
          </div>
        </div>

        {!isMobile && (
          <button
            type="button"
            onPointerDown={beginResize}
            onKeyDown={resizeWithKeyboard}
            aria-label="Resize assistant. Use arrow keys, or hold Shift for larger steps."
            title="Drag to resize"
            className="mat-pop-resize"
          >
            <span className="mat-pop-resize-grip" />
          </button>
        )}
      </div>
    </>
  );

  if (typeof document === "undefined") {
    return content;
  }

  return createPortal(content, document.body);
}

export default SectionChatPopover;
