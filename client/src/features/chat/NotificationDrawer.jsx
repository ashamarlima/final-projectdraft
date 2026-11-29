import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState
} from "react";

import {
  GripHorizontal,
  X
} from "lucide-react";

//The bell's panel, as a window rather than a fixed drawer.
//
//The notification list is long enough to want more room than a dropdown
//gives it, and how much room is a matter of taste. So the panel follows
//the lesson assistant's rule (see SectionChatPopover): drag the top bar to
//move it, drag the corner to resize it, and the size and place the student
//settles on are remembered on this device. On a narrow screen there is no
//room to float a window, so it keeps the sheet shape and the plain
//scrolling body.
//
//The move is clamped to the panel's own overlay rather than the window,
//so the header stays reachable: a panel dragged off the top would have no
//handle left to drag it back with.

const STORAGE_KEY = "smartedu:notification-panel";

const MOBILE_QUERY = "(max-width: 719px)";

const MIN_WIDTH = 340;
const MIN_HEIGHT = 340;

const DEFAULT_WIDTH = 460;
const DEFAULT_HEIGHT = 620;

//the gap kept between the panel and the edge of its overlay
const EDGE = 14;

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function isNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

//The remembered window, or null when nothing usable was stored. A half
//written or hand-edited entry reads as "no memory" rather than as NaN
//positions.
function readSaved() {
  try {
    const value = JSON.parse(
      localStorage.getItem(STORAGE_KEY) || "null"
    );

    if (!value || typeof value !== "object") {
      return null;
    }

    const box = {
      left: Number(value.left),
      top: Number(value.top),
      width: Number(value.width),
      height: Number(value.height)
    };

    return Object.values(box).every(isNumber) ? box : null;
  } catch {
    return null;
  }
}

function writeSaved(box) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(box));
  } catch {
    //private mode or full storage: the window still moves, it is simply
    //not remembered for the next visit
  }
}

function NotificationDrawer({ onClose, children }) {
  const overlayRef = useRef(null);

  const boxRef = useRef(null);

  const dragRef = useRef(null);

  const [box, setBox] = useState(null);

  //"move" / "resize" while a pointer is held down, "" otherwise
  const [interacting, setInteracting] = useState("");

  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === "undefined") {
      return false;
    }

    return window.matchMedia(MOBILE_QUERY).matches;
  });

  //The overlay is the panel's whole world: positions are relative to it,
  //so a clamped panel can never be dropped over the rail or outside the
  //shell.
  const measure = useCallback(() => {
    const rect = overlayRef.current?.getBoundingClientRect();

    return {
      width: rect?.width || window.innerWidth,
      height: rect?.height || window.innerHeight
    };
  }, []);

  //Keep a box fully inside the overlay and above the minimum size. On a
  //window smaller than the minimum, the minimum shrinks rather than
  //letting the panel overflow the screen.
  const fit = useCallback(
    (next) => {
      const area = measure();

      const maxWidth = Math.max(240, area.width - EDGE * 2);
      const maxHeight = Math.max(240, area.height - EDGE * 2);

      const width = clamp(
        next.width,
        Math.min(MIN_WIDTH, maxWidth),
        maxWidth
      );

      const height = clamp(
        next.height,
        Math.min(MIN_HEIGHT, maxHeight),
        maxHeight
      );

      return {
        width,
        height,

        left: clamp(
          next.left,
          EDGE,
          Math.max(EDGE, area.width - width - EDGE)
        ),

        top: clamp(
          next.top,
          EDGE,
          Math.max(EDGE, area.height - height - EDGE)
        )
      };
    },
    [measure]
  );

  const apply = useCallback((next) => {
    boxRef.current = next;
    setBox(next);
  }, []);

  //Place the window once it can actually be measured: the remembered
  //corner when there is one, otherwise under the bell that opened it.
  //Layout effect, so the default CSS corner is never painted first.
  useLayoutEffect(() => {
    if (isMobile) {
      boxRef.current = null;
      setBox(null);

      return;
    }

    const area = measure();

    const saved = readSaved();

    apply(
      fit(
        saved || {
          left: area.width - DEFAULT_WIDTH - EDGE,
          top: EDGE,
          width: DEFAULT_WIDTH,
          height: Math.min(
            DEFAULT_HEIGHT,
            area.height - EDGE * 2
          )
        }
      )
    );
  }, [isMobile, measure, fit, apply]);

  //Cross the breakpoint, or resize the browser: keep a floating panel
  //inside the new area instead of letting it hang off an edge.
  useEffect(() => {
    const breakpoint = window.matchMedia(MOBILE_QUERY);

    const handleBreakpoint = () => {
      setIsMobile(breakpoint.matches);
    };

    const handleResize = () => {
      if (breakpoint.matches || !boxRef.current) {
        return;
      }

      apply(fit(boxRef.current));
    };

    breakpoint.addEventListener("change", handleBreakpoint);

    window.addEventListener("resize", handleResize);

    return () => {
      breakpoint.removeEventListener(
        "change",
        handleBreakpoint
      );

      window.removeEventListener("resize", handleResize);
    };
  }, [apply, fit]);

  //Escape closes the panel, wherever the focus is.
  useEffect(() => {
    const handleKey = (event) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKey);

    return () =>
      window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  //Pointer movement lives on the window, so a drag that leaves the panel
  //still tracks the pointer and still finishes cleanly.
  useEffect(() => {
    if (!interacting) {
      return undefined;
    }

    const previousUserSelect = document.body.style.userSelect;

    const previousCursor = document.body.style.cursor;

    document.body.style.userSelect = "none";

    document.body.style.cursor =
      interacting === "move" ? "grabbing" : "nwse-resize";

    const handleMove = (event) => {
      const start = dragRef.current;

      if (!start) {
        return;
      }

      const dx = event.clientX - start.startX;
      const dy = event.clientY - start.startY;

      if (start.mode === "move") {
        apply(
          fit({
            ...start.startBox,
            left: start.startBox.left + dx,
            top: start.startBox.top + dy
          })
        );

        return;
      }

      //resizing only grows away from the top-left corner, so the edge
      //being pulled can never push the panel over its own handle
      const area = measure();

      const maxWidth = Math.max(
        240,
        area.width - start.startBox.left - EDGE
      );

      const maxHeight = Math.max(
        240,
        area.height - start.startBox.top - EDGE
      );

      apply({
        ...start.startBox,

        width: clamp(
          start.startBox.width + dx,
          Math.min(MIN_WIDTH, maxWidth),
          maxWidth
        ),

        height: clamp(
          start.startBox.height + dy,
          Math.min(MIN_HEIGHT, maxHeight),
          maxHeight
        )
      });
    };

    const finishInteraction = () => {
      if (boxRef.current) {
        writeSaved(boxRef.current);
      }

      dragRef.current = null;

      setInteracting("");
    };

    window.addEventListener("pointermove", handleMove);

    window.addEventListener("pointerup", finishInteraction);

    window.addEventListener(
      "pointercancel",
      finishInteraction
    );

    return () => {
      document.body.style.userSelect = previousUserSelect;
      document.body.style.cursor = previousCursor;

      window.removeEventListener("pointermove", handleMove);

      window.removeEventListener(
        "pointerup",
        finishInteraction
      );

      window.removeEventListener(
        "pointercancel",
        finishInteraction
      );
    };
  }, [interacting, apply, fit, measure]);

  const beginMove = (event) => {
    //the close button sits in this bar, so a press on it is not a drag
    if (
      isMobile ||
      !boxRef.current ||
      event.button !== 0 ||
      event.target.closest("button")
    ) {
      return;
    }

    event.preventDefault();

    dragRef.current = {
      mode: "move",
      startX: event.clientX,
      startY: event.clientY,
      startBox: boxRef.current
    };

    setInteracting("move");
  };

  const beginResize = (event) => {
    if (isMobile || !boxRef.current || event.button !== 0) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    dragRef.current = {
      mode: "resize",
      startX: event.clientX,
      startY: event.clientY,
      startBox: boxRef.current
    };

    setInteracting("resize");
  };

  //The grip is a real button, so the window can be resized from the
  //keyboard too. Shift makes each arrow step bigger.
  const resizeWithKeyboard = (event) => {
    if (isMobile || !boxRef.current) {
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

    const next = fit({
      ...boxRef.current,
      width:
        boxRef.current.width + (change.width || 0),
      height:
        boxRef.current.height + (change.height || 0)
    });

    apply(next);
    writeSaved(next);
  };

  const floating = !isMobile && box;

  return (
    <div
      ref={overlayRef}
      className="notif-overlay"
      onMouseDown={(event) => {
        //a press on the dimmed ground closes the window; one inside it
        //does not
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Notifications"
        className={`notif-drawer ${
          floating ? "notif-drawer-floating" : ""
        } ${
          interacting ? "notif-drawer-interacting" : ""
        }`}
        style={
          floating
            ? {
                left: `${box.left}px`,
                top: `${box.top}px`,
                width: `${box.width}px`,
                height: `${box.height}px`
              }
            : undefined
        }
      >
        <div
          className="notif-drawer-bar"
          onPointerDown={beginMove}
          title={
            isMobile
              ? undefined
              : "Drag to move the notifications"
          }
        >
          {!isMobile && (
            <GripHorizontal
              size={16}
              aria-hidden="true"
              className="notif-drawer-grip"
            />
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Close notifications"
            className="notif-drawer-close"
          >
            <X size={16} />
          </button>
        </div>

        <div className="notif-drawer-body">
          {children}
        </div>

        {!isMobile && (
          <button
            type="button"
            onPointerDown={beginResize}
            onKeyDown={resizeWithKeyboard}
            aria-label="Resize notifications. Use arrow keys, or hold Shift for larger steps."
            title="Drag to resize"
            className="notif-drawer-resize"
          >
            <span className="notif-drawer-resize-grip" />
          </button>
        )}
      </div>
    </div>
  );
}

export default NotificationDrawer;
