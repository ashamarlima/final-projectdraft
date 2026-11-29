import { useId, useState } from "react";

import { Loader2, Megaphone } from "lucide-react";

import { createEvent } from "./eventsAPI";

const EMPTY_EVENT = {
  title: "",
  description: "",
  startsAt: "",
  endsAt: "",
  mode: "offline",
  meetingUrl: "",
  location: ""
};

//The event form, shared by the noticeboard's side panel and the teacher's
//activity page: one set of fields, validated once by the server, and the
//new post handed back so whichever page owns the list can show it.
//
//The ids come from useId, because ids have to be unique per document and
//both surfaces can be mounted in the same session.
function EventComposer({ onPosted }) {
  const formId = useId();

  const [draft, setDraft] = useState(EMPTY_EVENT);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");

  //Each mode has exactly one address, so switching drops the other one
  //rather than letting a stale value travel with the post.
  const updateDraft = (event) => {
    const { name, value } = event.target;

    setDraft((current) => ({
      ...current,
      [name]: value,
      ...(name === "mode"
        ? value === "online"
          ? { location: "" }
          : { meetingUrl: "" }
        : {})
    }));
  };

  const postEvent = async (event) => {
    event.preventDefault();

    setSaving(true);
    setFormError("");
    setNotice("");

    try {
      //the input collects local time; the API stores one instant
      const created = await createEvent({
        ...draft,
        startsAt: draft.startsAt
          ? new Date(draft.startsAt).toISOString()
          : "",
        endsAt: draft.endsAt
          ? new Date(draft.endsAt).toISOString()
          : ""
      });

      setDraft(EMPTY_EVENT);
      setNotice("Event posted to the noticeboard.");

      onPosted?.(created);
    } catch (saveError) {
      setFormError(
        saveError.message ||
          "Unable to post that event"
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="dashboard-composer">

      <div className="dashboard-composer-head">
        <Megaphone size={18} />
        <div>
          <h2 className="dashboard-section-title">
            Post an event
          </h2>
          <p className="dashboard-section-sub">
            Publish a detail students can act on.
          </p>
        </div>
      </div>

      {formError && (
        <p
          role="alert"
          className="crm-alert crm-alert-error"
        >
          {formError}
        </p>
      )}

      {notice && (
        <p
          role="status"
          className="crm-alert crm-alert-success"
        >
          {notice}
        </p>
      )}

      <form
        onSubmit={postEvent}
        className="dashboard-event-form"
      >

        <div className="dashboard-form-field">
          <label
            htmlFor={`${formId}-title`}
            className="crm-label"
          >
            Event title
          </label>
          <input
            id={`${formId}-title`}
            name="title"
            type="text"
            value={draft.title}
            onChange={updateDraft}
            placeholder="e.g. Grade 12 revision evening"
            className="crm-input"
            maxLength={160}
            required
          />
        </div>

        <div className="dashboard-form-field">
          <label
            htmlFor={`${formId}-description`}
            className="crm-label"
          >
            Description
          </label>
          <textarea
            id={`${formId}-description`}
            name="description"
            rows="4"
            value={draft.description}
            onChange={updateDraft}
            placeholder="What the event covers and who it is for"
            className="crm-input"
            maxLength={2000}
            required
          />
        </div>

        <div className="dashboard-form-grid">

          <div className="dashboard-form-field">
            <label
              htmlFor={`${formId}-starts`}
              className="crm-label"
            >
              From
            </label>
            <input
              id={`${formId}-starts`}
              name="startsAt"
              type="datetime-local"
              value={draft.startsAt}
              onChange={updateDraft}
              className="crm-input"
              required
            />
          </div>

          <div className="dashboard-form-field">
            <label
              htmlFor={`${formId}-ends`}
              className="crm-label"
            >
              Until
            </label>
            <input
              id={`${formId}-ends`}
              name="endsAt"
              type="datetime-local"
              value={draft.endsAt}
              min={draft.startsAt || undefined}
              onChange={updateDraft}
              className="crm-input"
              required
            />
          </div>

        </div>

        <p className="dashboard-field-note">
          The event is on the board from the moment
          you post it until the &quot;Until&quot; time,
          then it disappears on its own.
        </p>

        <div className="dashboard-form-field">
          <label
            htmlFor={`${formId}-mode`}
            className="crm-label"
          >
            Attendance
          </label>
          <select
            id={`${formId}-mode`}
            name="mode"
            value={draft.mode}
            onChange={updateDraft}
            className="crm-select"
          >
            <option value="offline">
              On campus
            </option>
            <option value="online">
              Online
            </option>
          </select>
        </div>

        {draft.mode === "online" ? (
          <div className="dashboard-form-field">
            <label
              htmlFor={`${formId}-url`}
              className="crm-label"
            >
              Online meeting URL
            </label>
            <input
              id={`${formId}-url`}
              name="meetingUrl"
              type="url"
              value={draft.meetingUrl}
              onChange={updateDraft}
              placeholder="https://..."
              className="crm-input"
              required
            />
            <p className="dashboard-field-note">
              Students will open this link from the event card.
            </p>
          </div>
        ) : (
          <div className="dashboard-form-field">
            <label
              htmlFor={`${formId}-location`}
              className="crm-label"
            >
              Location
            </label>
            <input
              id={`${formId}-location`}
              name="location"
              type="text"
              value={draft.location}
              onChange={updateDraft}
              placeholder="e.g. Science lab 2"
              className="crm-input"
              maxLength={200}
              required
            />
            <p className="dashboard-field-note">
              Where students should go on campus.
            </p>
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="crm-btn crm-btn-primary"
        >
          {saving ? (
            <Loader2
              size={16}
              className="animate-spin"
            />
          ) : (
            <Megaphone size={16} />
          )}
          {saving ? "Posting..." : "Post event"}
        </button>

      </form>

    </section>
  );
}

export default EventComposer;
