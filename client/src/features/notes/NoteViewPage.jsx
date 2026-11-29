import { useCallback, useEffect, useState } from "react";
import {
  useNavigate,
  useParams
} from "react-router-dom";
import { Loader2 } from "lucide-react";
import { getNote } from "./notesAPI";
import NoteView from "./NoteView";

//Route page for /notes/:id
function NoteViewPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [note, setNote] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadNote = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      setNote(await getNote(id));
    } catch (err) {
      setError(
        err.message || "Unable to load that note"
      );
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    //defer so the effect body performs no synchronous state updates
    const timeoutId = setTimeout(() => {
      loadNote();
    }, 0);

    return () => clearTimeout(timeoutId);
  }, [loadNote]);

  if (loading) {
    return (
      <div className="note-loading-page">
        <Loader2
          size={28}
          className="stu-loading-icon"
        />

        Loading note...
      </div>
    );
  }

  if (error || !note) {
    return (
      <div className="note-error-page">
        <p className="note-error-page-text">
          {error || "Note not found"}
        </p>

        <button
          type="button"
          onClick={() => navigate("/notes")}
          className="stu-btn mt-5"
        >
          Back to notes
        </button>
      </div>
    );
  }

  return (
    <NoteView
      note={note}
      onBack={() => navigate("/notes")}
    />
  );
}

export default NoteViewPage;
