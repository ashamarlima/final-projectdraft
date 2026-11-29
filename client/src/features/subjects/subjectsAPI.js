//Subject catalogue API.
//Uses the shared Axios client, so the JWT and error messages are handled
//by interceptors (see shared/api/client.js).

import apiClient from "../../shared/api/apiClient";

//the general catalogue, sorted by name on the server. Teacher courses are
//listed by getCourseCatalogue instead, so they never appear in the
//school-wide subjects or grade editor.
export const getSubjects = async () => {
  const { data } = await apiClient.get("/subjects");

  return data.subjects || [];
};

export const getSubject = async (id) => {
  const { data } = await apiClient.get(
    `/subjects/${id}`
  );

  return data.subject;
};

//`fields` is one record: a name, and a term1/term2 of { description }.
//A mark is not part of the catalogue -- it belongs to one student, so it
//is written through the grade editor (see userAPI.js) instead.
//
//A teacher calling this posts a course of their own; an admin adds a
//general subject. The server decides the owner from the role.
export const createSubject = async (fields) => {
  const { data } = await apiClient.post(
    "/subjects",
    fields
  );

  return data.subject;
};

export const updateSubject = async (id, fields) => {
  const { data } = await apiClient.put(
    `/subjects/${id}`,
    fields
  );

  return data.subject;
};

export const deleteSubject = async (id) => {
  await apiClient.delete(`/subjects/${id}`);
};

//The signed-in teacher's own courses, including every student's
//registration and its current status.
export const getTeachingSubjects = async () => {
  const { data } = await apiClient.get(
    "/subjects/teaching"
  );

  return data.subjects || [];
};

//Every teacher's course, with the caller's own registration status.
export const getCourseCatalogue = async () => {
  const { data } = await apiClient.get(
    "/subjects/courses"
  );

  return data.courses || [];
};

//Ask to join one course. The request waits for the teacher.
export const enrollInSubject = async (id) => {
  const { data } = await apiClient.post(
    `/subjects/${id}/enroll`
  );

  return data;
};

//The course owner's answer to one registration.
export const decideEnrollment = async (
  id,
  studentId,
  status
) => {
  const { data } = await apiClient.put(
    `/subjects/${id}/enrollments/${studentId}`,
    { status }
  );

  return data;
};
