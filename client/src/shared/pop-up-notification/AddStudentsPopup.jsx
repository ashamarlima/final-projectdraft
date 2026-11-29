import {
  useCallback,
  useEffect,
  useRef,
  useState
} from "react";

import {
  Check,
  Loader2,
  Search,
  UserPlus,
  X
} from "lucide-react";

import { fetchClassCandidates } from "../../features/users/userAPI";

import { readFormValues } from "../form/readFormValues";

//How many students the picker shows at once. The slider offers these two
//ends, and the server clamps to the same range.
const MIN_SHOWN = 5;
const MAX_SHOWN = 10;
const DEFAULT_SHOWN = 10;

//Add students to a class, once it has a teacher.
//
//The picker is scoped to the class's own grade -- a Grade 12 class is only
//ever offered Grade 12 students -- because that rule is what makes a
//classroom's roster meaningful, and enforcing it here saves an admin from
//choosing a student the server would refuse anyway.
//
//The list is read from the server rather than filtered from a page of
//users, so the search reaches the whole grade. The "show" slider decides
//how many of those students appear at once (5 to 10).
//
//The page owns the save, because it is the one talking to the API and the
//one holding the class list. `onSubmit` returns the reason it refused, or
//"" when it worked: on success the page unmounts this dialog, so the
//message never has to be cleared by hand.

function AddStudentsPopup({
  classItem,
  saving,
  onSubmit,
  onClose
}) {
  const searchRef = useRef(null);

  const [candidates, setCandidates] = useState([]);

  //the chosen student ids, in the order they were picked
  const [selected, setSelected] = useState([]);

  //the current search term and display count, so a change to one keeps
  //the other
  const [term, setTerm] = useState("");
  const [shown, setShown] = useState(DEFAULT_SHOWN);

  const [loading, setLoading] = useState(false);

  const [error, setError] = useState("");

  const loadCandidates = useCallback(
    async (query, limit) => {
      try {
        setLoading(true);

        const data = await fetchClassCandidates(
          classItem._id,
          query,
          limit
        );

        setCandidates(data.students || []);
        setError("");
      } catch (requestError) {
        setError(requestError.message);
      } finally {
        setLoading(false);
      }
    },
    [classItem._id]
  );

  useEffect(() => {
    //defer the initial load so the effect body performs no synchronous
    //state updates (loadCandidates calls setLoading)
    const timeoutId = setTimeout(() => {
      loadCandidates("", DEFAULT_SHOWN);
    }, 0);

    return () => clearTimeout(timeoutId);
  }, [loadCandidates]);

  const handleSearch = (event) => {
    event.preventDefault();

    const { query } = readFormValues(searchRef.current);

    const nextTerm = query || "";

    setTerm(nextTerm);
    loadCandidates(nextTerm, shown);
  };

  const handleShownChange = (value) => {
    const nextShown = Number(value);

    setShown(nextShown);

    //re-read with the new count, keeping the search the admin typed
    loadCandidates(term, nextShown);
  };

  const toggleStudent = (id) => {
    setSelected((current) =>
      current.includes(id)
        ? current.filter(
            (chosen) => chosen !== id
          )
        : [...current, id]
    );
  };

  const handleSubmit = async () => {
    //a request with no students would only be refused by the server with
    //the same message, so it is caught here where the dialog can stay open
    if (selected.length === 0) {
      setError("Choose at least one student to add.");

      return;
    }

    const failure = await onSubmit(selected);

    setError(failure || "");
  };

  return (
    <div className="crm-overlay">

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Add students"
        className="crm-modal max-w-2xl"
      >

        <div className="crm-modal-head">

          <div>

            <h2 className="crm-modal-title">
              Add Students
            </h2>

            <p className="crm-page-subtitle">
              {classItem.name} · Grade {classItem.grade}.
              Only Grade {classItem.grade} students are
              shown.
            </p>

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


        <div className="space-y-5 p-6 text-left">

          {error && (
            <p
              role="alert"
              className="crm-alert crm-alert-error"
            >
              {error}
            </p>
          )}


          {/* Search within the class's grade */}
          <form
            ref={searchRef}
            onSubmit={handleSearch}
            className="flex gap-3"
          >

            <div className="relative flex-1">

              <Search
                size={18}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />

              <input
                name="query"
                type="search"
                defaultValue=""
                placeholder="Search by name, email or phone"
                aria-label="Search students"
                className="crm-input pl-10"
              />

            </div>

            <button
              type="submit"
              className="crm-btn crm-btn-secondary"
            >
              Search
            </button>

          </form>


          {/* How many students to show at once */}
          <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 p-3">

            <span className="text-sm font-medium text-slate-600">
              Show
            </span>

            <input
              type="range"
              min={MIN_SHOWN}
              max={MAX_SHOWN}
              step="1"
              value={shown}
              onChange={(event) =>
                handleShownChange(event.target.value)
              }
              aria-label="Number of students to show"
              className="h-1.5 flex-1 cursor-pointer accent-blue-600"
            />

            <span className="w-16 text-right text-sm font-semibold text-blue-600">
              {shown} students
            </span>

          </div>


          {/* Candidates */}
          {loading ? (
            <div className="crm-empty py-10">

              <Loader2
                size={40}
                className="crm-empty-icon animate-spin"
              />

              <p className="text-slate-500">
                Loading students...
              </p>

            </div>
          ) : candidates.length === 0 ? (
            <div className="crm-empty py-10">

              <UserPlus
                size={44}
                className="crm-empty-icon"
              />

              <p className="text-slate-500">
                No Grade {classItem.grade} students
                available to add.
              </p>

            </div>
          ) : (
            <ul className="max-h-80 space-y-2 overflow-y-auto pr-1">

              {candidates.map((candidate) => {
                const isSelected =
                  selected.includes(candidate._id);

                return (
                  <li
                    key={candidate._id}
                    className={`flex items-center gap-3 rounded-xl border p-3 transition-colors ${
                      isSelected
                        ? "border-blue-300 bg-blue-50/60"
                        : "border-slate-200 bg-white"
                    }`}
                  >

                    <input
                      id={`candidate-${candidate._id}`}
                      type="checkbox"
                      checked={isSelected}
                      onChange={() =>
                        toggleStudent(candidate._id)
                      }
                      className="h-4 w-4 shrink-0 cursor-pointer accent-blue-600"
                    />

                    <label
                      htmlFor={`candidate-${candidate._id}`}
                      className="flex-1 cursor-pointer"
                    >

                      <span className="block text-sm font-medium text-slate-800">
                        {candidate.name}
                      </span>

                      <span className="block text-xs text-slate-400">
                        {candidate.email}
                      </span>

                    </label>

                  </li>
                );
              })}

            </ul>
          )}


          <div className="flex gap-3 pt-2">

            <button
              type="button"
              onClick={onClose}
              className="crm-btn crm-btn-secondary flex-1"
            >
              Cancel
            </button>

            <button
              type="button"
              onClick={handleSubmit}
              disabled={saving}
              className="crm-btn crm-btn-primary flex-1"
            >
              {saving ? (
                <Loader2
                  size={18}
                  className="animate-spin"
                />
              ) : (
                <Check size={18} />
              )}

              {saving
                ? "Adding..."
                : `Add to class${
                    selected.length
                      ? ` (${selected.length})`
                      : ""
                  }`}
            </button>

          </div>

        </div>

      </div>

    </div>
  );
}

export default AddStudentsPopup;
