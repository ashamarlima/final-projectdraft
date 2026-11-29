import apiClient from "../../shared/api/apiClient";

//All teacher-posted events, newest first.
export const getEvents = async () => {
  const { data } = await apiClient.get("/events");

  return data.events || [];
};

//The signed-in teacher's own events, finished ones included. This is the
//activity page's management list, unlike the noticeboard feed above, which
//drops an event once its window closes.
export const getMyEvents = async () => {
  const { data } = await apiClient.get("/events/mine");

  return data.events || [];
};

//Teacher only. fields: title, description, startsAt (ISO instant), mode,
//and either meetingUrl (online) or location (on campus).
export const createEvent = async (fields) => {
  const { data } = await apiClient.post(
    "/events",
    fields
  );

  return data.event;
};

//Teacher only, and only for an event they posted: the server refuses
//somebody else's id.
export const deleteEvent = async (id) => {
  const { data } = await apiClient.delete(
    `/events/${id}`
  );

  return data;
};
