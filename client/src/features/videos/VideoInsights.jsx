import {
  useCallback,
  useEffect,
  useMemo,
  useState
} from "react";
import {
  ChevronDown,
  ChevronRight,
  Clock,
  Eye,
  Film,
  PlayCircle,
  RefreshCw,
  Search,
  Users,
  Video
} from "lucide-react";
import { getVideoInsights } from "../users/userAPI";
import { formatWatchTime } from "../../shared/format/formatWatchTime";

function formatWhen(value) {
  if (!value) {
    return "Never";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Never";
  }

  return date.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

//A YouTube video id is 11 characters; the search fallback uses a
//"search-..." pseudo id, which has no thumbnail to show.
function thumbnailFor(videoId) {
  if (
    !videoId ||
    videoId.startsWith("search-")
  ) {
    return "";
  }

  return `https://img.youtube.com/vi/${videoId}/mqdefault.jpg`;
}

//Video insight: did each student really watch what the AI suggested?
//
//This is the admin-side counterpart to the student's AI chat. The chat
//reports watch time; this page reads it back per student, so a teacher
//can spot a class that clicked but never watched.
function VideoInsights({
  classrooms = []
}) {
  const [classroom, setClassroom] = useState("");

  //what the list is narrowed and ordered by. Both are worked in memory
  //over the response the filter already delivered, so the server is not
  //asked again per keystroke.
  const [search, setSearch] = useState("");

  const [sortBy, setSortBy] = useState("time");

  const [summary, setSummary] = useState({
    totalStudents: 0,
    totalWatchSeconds: 0,
    totalVideos: 0,
    totalInteractions: 0
  });

  const [students, setStudents] = useState([]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  //the student row whose video breakdown is open, or null
  const [expandedId, setExpandedId] = useState(null);

  const loadInsights = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const data = await getVideoInsights(classroom);

      setSummary(
        data.summary || {
          totalStudents: 0,
          totalWatchSeconds: 0,
          totalVideos: 0,
          totalInteractions: 0
        }
      );

      setStudents(data.students || []);
    } catch (loadError) {
      console.error(
        "Unable to load video insights:",
        loadError
      );

      setError(
        loadError.message ||
          "Unable to load video insights"
      );
    } finally {
      setLoading(false);
    }
  }, [classroom]);

  useEffect(() => {
    //defer the initial load so the effect body performs no synchronous
    //state updates (loadInsights calls setLoading)
    const timeoutId = setTimeout(() => {
      loadInsights();
    }, 0);

    return () => clearTimeout(timeoutId);
  }, [loadInsights]);

  //the rows actually shown: the loaded students, narrowed by the search
  //(name or email) and ordered per the sort picker.
  const displayedStudents = useMemo(() => {
    const term = search.trim().toLowerCase();

    const matched = students.filter(
      (student) =>
        !term ||
        (student.name || "")
          .toLowerCase()
          .includes(term) ||
        (student.email || "")
          .toLowerCase()
          .includes(term)
    );

    //the comparison follows the picker: most videos first, then the
    //longest watch time, then alphabetically. Watch time is the default,
    //which is the order the report has always arrived in.
    const compare = {
      videos: (a, b) =>
        b.videosWatched - a.videosWatched ||
        b.totalWatchSeconds -
          a.totalWatchSeconds ||
        (a.name || "").localeCompare(b.name || ""),

      time: (a, b) =>
        b.totalWatchSeconds -
          a.totalWatchSeconds ||
        b.videosWatched - a.videosWatched ||
        (a.name || "").localeCompare(b.name || ""),

      name: (a, b) =>
        (a.name || "").localeCompare(
          b.name || ""
        )
    }[sortBy];

    return [...matched].sort(compare);
  }, [students, search, sortBy]);

  const summaryCards = [
    {
      label: "Students Watching",
      value: summary.totalStudents,
      icon: Users,
      tint: "crm-tint-green"
    },
    {
      label: "Total Watch Time",
      value: formatWatchTime(
        summary.totalWatchSeconds
      ),
      icon: Clock,
      tint: "crm-tint-blue"
    },
    {
      label: "Videos Watched",
      value: summary.totalVideos,
      icon: Film,
      tint: "crm-tint-purple"
    },
    {
      label: "Watch Events",
      value: summary.totalInteractions,
      icon: Eye,
      tint: "crm-tint-amber"
    }
  ];

  return (
    <div>

      {/* Toolbar */}
      <div className="mb-6 flex flex-wrap items-center justify-end gap-3">

        {/* Search by student */}
        <label className="relative">

          <span className="sr-only">
            Search students
          </span>

          <Search
            size={16}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />

          <input
            type="search"
            value={search}
            onChange={(event) =>
              setSearch(event.target.value)
            }
            placeholder="Search students..."
            aria-label="Search students by name or email"
            className="crm-input w-44 pl-9 sm:w-52"
          />

        </label>

        {/* Sort order */}
        <select
          aria-label="Sort students"
          value={sortBy}
          onChange={(event) =>
            setSortBy(event.target.value)
          }
          className="crm-select-sm"
        >
          <option value="time">
            Longest watch time
          </option>

          <option value="videos">
            Most videos watched
          </option>

          <option value="name">Name (A-Z)</option>
        </select>

        {/* Classroom filter */}
        <select
          aria-label="Filter by classroom"
          value={classroom}
          onChange={(event) =>
            setClassroom(event.target.value)
          }
          className="crm-select-sm"
        >
          <option value="">All classrooms</option>

          {classrooms.map((option) => (
            <option
              key={option}
              value={option}
            >
              Grade {option}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={loadInsights}
          disabled={loading}
          className="crm-btn crm-btn-secondary"
        >
          <RefreshCw
            size={18}
            className={
              loading ? "animate-spin" : ""
            }
          />

          <span>Refresh</span>
        </button>

      </div>

      {/* Summary */}
      <div className="mb-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">

        {summaryCards.map((card) => {
          const Icon = card.icon;

          return (
            <div
              key={card.label}
              className="crm-stat"
            >
              <div className="min-w-0">

                <p className="crm-stat-label">
                  {card.label}
                </p>

                <p className="crm-stat-value">
                  {card.value}
                </p>

              </div>

              <div className={`crm-stat-icon ${card.tint}`}>
                <Icon size={22} />
              </div>

            </div>
          );
        })}

      </div>

      {/* Error */}
      {error && (
        <div
          role="alert"
          className="crm-alert crm-alert-error mb-6"
        >
          {error}
        </div>
      )}

      {/* Student list */}
      <div className="crm-card overflow-hidden">

        <div className="crm-card-head">

          <div>
            <h3 className="crm-section-title">
              Watch Time by Student
            </h3>

            <p className="crm-section-subtitle">
              {displayedStudents.length === students.length
                ? "Select a student to see each video they watched"
                : `${displayedStudents.length} of ${students.length} students`}
            </p>
          </div>

        </div>

        {loading && students.length === 0 ? (
          <div className="crm-empty text-slate-500">
            Loading insights...
          </div>
        ) : students.length === 0 ? (
          <div className="crm-empty">

            <Video
              size={50}
              className="crm-empty-icon"
            />

            <p className="text-slate-700">
              No video activity yet
            </p>

            <p className="mt-2 text-sm text-slate-400">
              Watch time appears here once students open
              videos from the AI assistant.
            </p>

          </div>
        ) : displayedStudents.length === 0 ? (
          //activity exists, but whoever was typed never watched anything
          <div className="crm-empty">

            <Search
              size={44}
              className="crm-empty-icon"
            />

            <p className="text-slate-700">
              No student matches "{search.trim()}"
            </p>

          </div>
        ) : (
          <div className="divide-y divide-slate-100">

            {displayedStudents.map((student) => {
              const isOpen =
                expandedId === student.studentId;

              return (
                <div key={student.studentId}>

                  <button
                    type="button"
                    onClick={() =>
                      setExpandedId(
                        isOpen
                          ? null
                          : student.studentId
                      )
                    }
                    aria-expanded={isOpen}
                    aria-label={`View videos watched by ${student.name}`}
                    className="flex w-full cursor-pointer items-center gap-4 px-6 py-4 text-left transition-colors hover:bg-slate-50"
                  >

                    {isOpen ? (
                      <ChevronDown
                        size={18}
                        className="shrink-0 text-slate-400"
                      />
                    ) : (
                      <ChevronRight
                        size={18}
                        className="shrink-0 text-slate-400"
                      />
                    )}

                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 font-bold text-slate-500">
                      {student.name
                        ?.charAt(0)
                        ?.toUpperCase() || "?"}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {student.name}
                      </p>

                      <p className="truncate text-xs text-slate-400">
                        {student.email || "No email"}
                        {student.classroom
                          ? ` · Grade ${student.classroom}`
                          : ""}
                      </p>
                    </div>

                    <div className="hidden text-right md:block">
                      <p className="text-xs text-slate-400">
                        Videos
                      </p>

                      <p className="text-sm text-slate-700">
                        {student.videosWatched}
                      </p>
                    </div>

                    <div className="w-24 text-right">
                      <p className="text-xs text-slate-400">
                        Watched
                      </p>

                      <p className="text-sm font-semibold text-emerald-600">
                        {formatWatchTime(
                          student.totalWatchSeconds
                        )}
                      </p>
                    </div>

                    <div className="hidden w-44 text-right lg:block">
                      <p className="text-xs text-slate-400">
                        Last active
                      </p>

                      <p className="text-sm text-slate-600">
                        {formatWhen(
                          student.lastWatchedAt
                        )}
                      </p>
                    </div>

                  </button>

                  {/* Per-video breakdown */}
                  {isOpen && (
                    <div className="bg-slate-50/70 px-6 pb-5 pl-20">

                      {student.videos.length === 0 ? (
                        <p className="py-3 text-sm text-slate-400">
                          No videos recorded.
                        </p>
                      ) : (
                        <div className="space-y-3 py-3">

                          {student.videos.map((video) => {
                            const thumbnail =
                              thumbnailFor(
                                video.videoId
                              );

                            return (
                              <div
                                key={
                                  video.videoId ||
                                  video.title
                                }
                                className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-3"
                              >

                                <div className="flex aspect-video w-24 shrink-0 items-center justify-center overflow-hidden rounded bg-black">
                                  {thumbnail ? (
                                    <img
                                      src={thumbnail}
                                      alt=""
                                      loading="lazy"
                                      className="h-full w-full object-cover"
                                    />
                                  ) : (
                                    <PlayCircle
                                      size={26}
                                      className="text-red-500"
                                    />
                                  )}
                                </div>

                                <div className="min-w-0 flex-1 text-left">
                                  <p className="line-clamp-1 text-sm font-medium text-slate-900">
                                    {video.title}
                                  </p>

                                  <p className="mt-1 text-xs text-slate-400">
                                    {video.subject || "General"}
                                    {" · "}
                                    {video.xpAwarded} XP
                                  </p>
                                </div>

                                <div className="shrink-0 text-right">
                                  <p className="text-xs text-slate-400">
                                    Watched
                                  </p>

                                  <p className="text-sm font-semibold text-slate-900">
                                    {formatWatchTime(
                                      video.watchSeconds
                                    )}
                                  </p>
                                </div>

                              </div>
                            );
                          })}

                        </div>
                      )}

                    </div>
                  )}

                </div>
              );
            })}

          </div>
        )}

      </div>

    </div>
  );
}

export default VideoInsights;
