import { useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Layers,
  Loader2,
  RefreshCw,
  RotateCw
} from "lucide-react";
import { generateFlashcards } from "./notesAPI";
import { getMaterialFlashcards } from "../materials/materialsAPI";

import {
  addAskedQuestions,
  collectAskedQuestions,
  createEmptyStudySession,
  readStudySession,
  resolveStudySource,
  updateStudySlice,
  writeStudySession
} from "../../shared/storage/studySessionCache";

//only used before a session exists (an unknown source), so the panel can
//render without a null check on every slice
const EMPTY_SLICE = {
  flashcards: [],
  quiz: { attempt: null, answers: {}, result: null },
  askedQuestions: []
};

//Flashcards can be built from one of the student's own notes or from a
//lesson PDF. The only difference is which endpoint supplies the cards, so
//whichever id is given decides that.
function Flashcards({ noteId, materialId }) {
  const label = materialId ? "lesson" : "note";

  const source = useMemo(
    () => resolveStudySource({ materialId, noteId }),
    [materialId, noteId]
  );

  //Switching a tab unmounts this panel, so the first render is whatever
  //this source already generated in this browser tab.
  const initialSession = useMemo(
    () =>
      source
        ? readStudySession(
            source.sourceType,
            source.sourceId
          )
        : createEmptyStudySession(),
    [source]
  );

  const initialSlice =
    initialSession.slices[
      String(initialSession.activeSlice)
    ] || EMPTY_SLICE;

  const [cards, setCards] = useState(
    initialSlice.flashcards
  );
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [activeSlice, setActiveSlice] = useState(
    initialSession.activeSlice
  );

  const [totalSlices, setTotalSlices] = useState(
    initialSession.totalSlices
  );

  const handleGenerate = async () => {
    setLoading(true);
    setError("");

    try {
      const session = source
        ? readStudySession(
            source.sourceType,
            source.sourceId
          )
        : createEmptyStudySession();

      const currentSlice =
        session.slices[String(session.activeSlice)] ||
        EMPTY_SLICE;

      //Regenerate moves to the next slice. Once the last slice is
      //reached it stays there, and the negative history keeps the new
      //cards from repeating the old ones.
      const hasCards =
        cards.length > 0 ||
        currentSlice.flashcards.length > 0;

      const requestedSlice = hasCards
        ? Math.min(
            session.activeSlice + 1,
            session.totalSlices - 1
          )
        : session.activeSlice;

      const generated = materialId
        ? await getMaterialFlashcards(
            materialId,
            {
              sliceIndex: requestedSlice,
              askedQuestions:
                collectAskedQuestions(session)
            }
          )
        : await generateFlashcards(
            noteId,
            {
              sliceIndex: requestedSlice,
              askedQuestions:
                collectAskedQuestions(session)
            }
          );

      if (generated.flashcards.length === 0) {
        setError(
          "No new flashcards left on this slice."
        );

        return;
      }

      setCards(generated.flashcards);
      setIndex(0);
      setFlipped(false);
      setActiveSlice(generated.sliceIndex);
      setTotalSlices(generated.totalSlices);

      if (source) {
        const withSlice = updateStudySlice(
          source.sourceType,
          source.sourceId,
          generated.sliceIndex,
          { flashcards: generated.flashcards }
        );

        const withAsked = addAskedQuestions(
          source.sourceType,
          source.sourceId,
          generated.sliceIndex,
          generated.flashcards.map(
            (card) => card.question
          )
        );

        const base =
          withAsked || withSlice || session;

        writeStudySession(
          source.sourceType,
          source.sourceId,
          {
            ...base,
            totalSlices: Math.max(
              base.totalSlices,
              generated.totalSlices,
              generated.sliceIndex + 1
            ),
            activeSlice: generated.sliceIndex
          }
        );
      }

    } catch (err) {
      //That slice holds nothing unasked, so move the pointer past it:
      //the next click should try fresh text rather than the same slice.
      if (err.status === 409 && source) {
        const session = readStudySession(
          source.sourceType,
          source.sourceId
        );

        const nextSlice = Math.min(
          session.activeSlice + 1,
          session.totalSlices - 1
        );

        writeStudySession(
          source.sourceType,
          source.sourceId,
          { ...session, activeSlice: nextSlice }
        );

        setActiveSlice(nextSlice);
      }

      setError(
        err.message ||
          "Unable to generate flashcards"
      );
    } finally {
      setLoading(false);
    }
  };

  const move = (step) => {
    setFlipped(false);

    setIndex((current) => {
      const next = current + step;

      if (next < 0) {
        return cards.length - 1;
      }

      if (next >= cards.length) {
        return 0;
      }

      return next;
    });
  };

  if (cards.length === 0) {
    return (
      <div className="note-panel-empty">
        <Layers
          size={42}
          className="note-panel-icon"
        />

        <p className="note-panel-text">
          Turn this {label} into flip cards for
          revision.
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
              Building flashcards...
            </>
          ) : (
            "Generate Flashcards"
          )}
        </button>
      </div>
    );
  }

  const card = cards[index];

  return (
    <div className="space-y-5">

      <div className="note-toolbar">
        <p className="note-meta">
          Card {index + 1} of {cards.length}
          {totalSlices > 1
            ? ` · Slice ${activeSlice + 1} of ${totalSlices}`
            : ""}
        </p>

        <button
          type="button"
          onClick={handleGenerate}
          disabled={loading}
          className="stu-btn-ghost"
        >
          <RefreshCw size={14} />
          Regenerate
        </button>
      </div>

      {/* Flip card: two faces held back to back inside .note-flip-inner,
          and clicking rotates the whole stack, so the answer is genuinely
          turned over rather than swapped in place. */}
      <button
        type="button"
        onClick={() => setFlipped((f) => !f)}
        className="note-flip-card"
        aria-label={flipped ? "Show the question" : "Show the answer"}
      >
        <span
          className={`note-flip-inner ${
            flipped
              ? "note-flip-inner-flipped"
              : ""
          }`}
        >

          <span className="note-flip-face note-flip-front">

            <span className="note-flip-label">
              Question
            </span>

            <span className="note-flip-text">
              {card.question}
            </span>

            <span className="note-flip-hint">
              <RotateCw size={13} />
              Click to flip
            </span>

          </span>

          <span className="note-flip-face note-flip-back">

            <span className="note-flip-label">
              Answer
            </span>

            <span className="note-flip-text">
              {card.answer}
            </span>

            {/* the little congratulations: the emoji pops in with an
                expanding halo, confetti bursts around it, all CSS-driven
                and replayed on every flip */}
            <span
              className="note-flip-celebrate"
              aria-hidden="true"
            >
              <span className="note-flip-celebrate-woo">
                🎉

                <span className="note-flip-confetti" />
              </span>
            </span>

            <span className="note-flip-hint">
              <RotateCw size={13} />
              Click to flip back
            </span>

          </span>

        </span>
      </button>

      {error && (
        <p className="note-error">
          {error}
        </p>
      )}

      {/* Navigation */}
      <div className="note-toolbar">
        <button
          type="button"
          onClick={() => move(-1)}
          className="note-nav-btn"
        >
          <ChevronLeft size={16} />
          Previous
        </button>

        <button
          type="button"
          onClick={() => move(1)}
          className="note-nav-btn"
        >
          Next
          <ChevronRight size={16} />
        </button>
      </div>

    </div>
  );
}

export default Flashcards;
