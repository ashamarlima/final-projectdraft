//Session-scoped cache for the AI study tools.
//
//Flashcards and a quiz are generated per lesson or per note, and each
//generation is a paid model call over the whole document. Switching a tab
//in NoteView or LessonAIView unmounts the panel, so without a cache the
//student pays for the same generation again just by clicking away and back.
//
//This keeps that work for the life of the tab only. sessionStorage is the
//right lifetime: a new tab starts clean, a reload keeps what was already
//generated, and nothing outlives the session the way localStorage would.
//
//One cache entry holds one source -- a lesson PDF or one of the student's
//notes, never both -- split into slices. Each slice keeps its own
//flashcards, quiz state and the questions already asked from it, which is
//the negative history a regenerate reads so it does not repeat itself.

const CACHE_PREFIX = "study-cache";

const SOURCE_TYPES = ["material", "note"];

const DEFAULT_TOTAL_SLICES = 1;

//Defensive ceiling. The key is ours, but a malformed or older entry must
//not make the normaliser build an unbounded number of slices.
const MAX_SLICES = 200;

const isPlainObject = (value) =>
  Boolean(value) &&
  typeof value === "object" &&
  !Array.isArray(value);

const emptyQuiz = () => ({
  attempt: null,
  answers: {},
  result: null
});

const emptySlice = () => ({
  flashcards: [],
  quiz: emptyQuiz(),
  askedQuestions: []
});

//Comparison form for the negative history: case and spacing are not what
//makes two questions different, so "What is X?" and " what is   x " are
//the same question when deciding whether it has been asked already.
export function normalizeQuestion(text) {
  return String(text ?? "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(
      /^[\s"'“”‘’.,;:!?()[\]-]+|[\s"'“”‘’.,;:!?()[\]-]+$/g,
      ""
    )
    .trim();
}

export function createEmptyStudySession() {
  return {
    totalSlices: DEFAULT_TOTAL_SLICES,
    activeSlice: 0,
    slices: {
      "0": emptySlice()
    }
  };
}

//The two generators take either a lesson or a note, so resolving the pair
//is done once here rather than in every component. A material wins if
//both ids somehow arrive, because that is the source the lesson panels
//use.
export function resolveStudySource({
  materialId,
  noteId
} = {}) {
  const material =
    materialId === undefined || materialId === null
      ? ""
      : String(materialId).trim();

  if (material) {
    return {
      sourceType: "material",
      sourceId: material
    };
  }

  const note =
    noteId === undefined || noteId === null
      ? ""
      : String(noteId).trim();

  if (note) {
    return {
      sourceType: "note",
      sourceId: note
    };
  }

  return null;
}

export function studyCacheKey(sourceType, sourceId) {
  if (!SOURCE_TYPES.includes(sourceType)) {
    return null;
  }

  const id = String(sourceId ?? "").trim();

  if (!id) {
    return null;
  }

  return `${CACHE_PREFIX}:${sourceType}:${id}`;
}

function normalizeSliceIndex(value) {
  const index = Math.trunc(Number(value));

  if (!Number.isFinite(index) || index < 0) {
    return 0;
  }

  return Math.min(index, MAX_SLICES - 1);
}

function normalizeSlice(raw) {
  const quiz = isPlainObject(raw?.quiz) ? raw.quiz : {};

  const seen = new Set();

  const askedQuestions = (
    Array.isArray(raw?.askedQuestions)
      ? raw.askedQuestions
      : []
  ).reduce((kept, value) => {
    if (typeof value !== "string") {
      return kept;
    }

    const text = value.trim();
    const key = normalizeQuestion(text);

    if (!text || !key || seen.has(key)) {
      return kept;
    }

    seen.add(key);
    kept.push(text);

    return kept;
  }, []);

  return {
    flashcards: Array.isArray(raw?.flashcards)
      ? raw.flashcards
      : [],

    quiz: {
      attempt: quiz.attempt ?? null,

      answers: isPlainObject(quiz.answers)
        ? quiz.answers
        : {},

      result: quiz.result ?? null
    },

    askedQuestions
  };
}

//A stored entry is merged over the default shape, so a value written by an
//older build (or a hand-edited one) still reads as a complete session.
function normalizeSession(raw) {
  const rawSlices = isPlainObject(raw?.slices)
    ? raw.slices
    : {};

  const indexes = Object.keys(rawSlices)
    .map((key) => Number(key))
    .filter(
      (index) =>
        Number.isInteger(index) &&
        index >= 0 &&
        index < MAX_SLICES
    );

  const requested =
    Number.isInteger(raw?.totalSlices) && raw.totalSlices > 0
      ? raw.totalSlices
      : DEFAULT_TOTAL_SLICES;

  //A slice present in the stored object is kept even when the stored
  //totalSlices is behind it, so an interrupted write cannot lose one.
  const highest = indexes.length
    ? Math.max(...indexes) + 1
    : 0;

  const totalSlices = Math.min(
    Math.max(requested, highest, 1),
    MAX_SLICES
  );

  const slices = {};

  for (let index = 0; index < totalSlices; index += 1) {
    slices[String(index)] = normalizeSlice(
      rawSlices[String(index)]
    );
  }

  const activeSlice = Math.min(
    normalizeSliceIndex(raw?.activeSlice),
    totalSlices - 1
  );

  return {
    totalSlices,
    activeSlice,
    slices
  };
}

function getSessionStorage() {
  try {
    //Access itself can throw when storage is blocked by the browser, so
    //the lookup is inside the try as well.
    const store = globalThis.sessionStorage;

    return store && typeof store.getItem === "function"
      ? store
      : null;
  } catch {
    return null;
  }
}

function removeKey(store, key) {
  try {
    store.removeItem(key);

    return true;
  } catch {
    return false;
  }
}

//Read the whole session for one source. An absent, unreadable or
//malformed entry reads as a fresh session, because the cache must never
//be the reason a study panel fails to open.
export function readStudySession(sourceType, sourceId) {
  const store = getSessionStorage();
  const key = studyCacheKey(sourceType, sourceId);

  if (!store || !key) {
    return createEmptyStudySession();
  }

  let raw;

  try {
    raw = store.getItem(key);
  } catch {
    return createEmptyStudySession();
  }

  if (!raw) {
    return createEmptyStudySession();
  }

  try {
    return normalizeSession(JSON.parse(raw));
  } catch {
    //A value that is not JSON is unusable; drop it rather than failing
    //the same parse on every panel open.
    removeKey(store, key);

    return createEmptyStudySession();
  }
}

//Write the whole session back. Returns the stored (normalised) session,
//or null when storage is unavailable or full, so a caller can keep
//working with its in-memory copy either way.
export function writeStudySession(sourceType, sourceId, session) {
  const store = getSessionStorage();
  const key = studyCacheKey(sourceType, sourceId);

  if (!store || !key) {
    return null;
  }

  const normalized = normalizeSession(session);

  try {
    store.setItem(key, JSON.stringify(normalized));
  } catch {
    //quota or privacy mode: the work still exists in React state
    return null;
  }

  return normalized;
}

export function readStudySlice(sourceType, sourceId, sliceIndex = 0) {
  const session = readStudySession(sourceType, sourceId);
  const index = normalizeSliceIndex(sliceIndex);

  return session.slices[String(index)] || emptySlice();
}

//Replace one slice and grow totalSlices when the slice is new, keeping
//every other slice as it was.
export function writeStudySlice(
  sourceType,
  sourceId,
  sliceIndex,
  slice
) {
  const session = readStudySession(sourceType, sourceId);
  const index = normalizeSliceIndex(sliceIndex);

  const totalSlices = Math.min(
    Math.max(session.totalSlices, index + 1),
    MAX_SLICES
  );

  return writeStudySession(sourceType, sourceId, {
    ...session,
    totalSlices,

    slices: {
      ...session.slices,
      [String(index)]: normalizeSlice(slice)
    }
  });
}

//Merge a partial slice (flashcards and/or quiz and/or negative history)
//over the stored one. Quiz keys merge individually, so setting a result
//does not discard the attempt it belongs to.
export function updateStudySlice(
  sourceType,
  sourceId,
  sliceIndex,
  changes = {}
) {
  const session = readStudySession(sourceType, sourceId);
  const index = normalizeSliceIndex(sliceIndex);

  const current =
    session.slices[String(index)] || emptySlice();

  return writeStudySlice(
    sourceType,
    sourceId,
    index,
    {
      ...current,
      ...changes,

      quiz:
        changes.quiz === undefined
          ? current.quiz
          : {
            ...current.quiz,
            ...changes.quiz
          }
    }
  );
}

//Add questions to a slice's negative history, ignoring repeats and
//differences of case or spacing.
export function addAskedQuestions(
  sourceType,
  sourceId,
  sliceIndex,
  questions
) {
  const session = readStudySession(sourceType, sourceId);
  const index = normalizeSliceIndex(sliceIndex);

  const slice =
    session.slices[String(index)] || emptySlice();

  const askedQuestions = [...slice.askedQuestions];

  const seen = new Set(
    askedQuestions.map(normalizeQuestion)
  );

  const incoming = Array.isArray(questions)
    ? questions
    : [questions];

  for (const value of incoming) {
    const text = String(value ?? "").trim();
    const key = normalizeQuestion(text);

    if (!text || !key || seen.has(key)) {
      continue;
    }

    seen.add(key);
    askedQuestions.push(text);
  }

  return writeStudySlice(sourceType, sourceId, index, {
    ...slice,
    askedQuestions
  });
}

//Every question asked so far, across all slices, in first-seen order.
//This is what a prompt uses to avoid asking the same thing again.
export function collectAskedQuestions(session) {
  const normalized = normalizeSession(session);

  const seen = new Set();
  const questions = [];

  for (const slice of Object.values(normalized.slices)) {
    for (const value of slice.askedQuestions) {
      const key = normalizeQuestion(value);

      if (!key || seen.has(key)) {
        continue;
      }

      seen.add(key);
      questions.push(value);
    }
  }

  return questions;
}

export function clearStudySession(sourceType, sourceId) {
  const store = getSessionStorage();
  const key = studyCacheKey(sourceType, sourceId);

  if (!store || !key) {
    return false;
  }

  return removeKey(store, key);
}
