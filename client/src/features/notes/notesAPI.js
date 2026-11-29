//Notes study assistant API.
//Uses the shared Axios client (see apiClient.js) for auth and error
//handling.

import apiClient from "../../shared/api/apiClient";

//list the logged-in student's notes
export const getNotes = async () => {
  const { data } = await apiClient.get("/notes");

  return data.notes || [];
};

//single note, used by the /notes/:id page
export const getNote = async (id) => {
  const { data } = await apiClient.get(
    `/notes/${id}`
  );

  return data.note;
};

//upload a PDF or text file
export const uploadNote = async (file, title = "") => {
  const formData = new FormData();

  formData.append("file", file);

  if (title.trim()) {
    formData.append("title", title.trim());
  }

  //no explicit Content-Type: Axios lets the browser set the
  //multipart boundary
  const { data } = await apiClient.post(
    "/notes/upload",
    formData
  );

  return data.note;
};

//generate a bullet-point summary
export const generateSummary = async (noteId) => {
  const { data } = await apiClient.post(
    "/notes-ai/summary",
    { noteId }
  );

  return data.summary;
};

//ask a question, optionally grounded in a note
export const askQuestion = async (
  question,
  noteId
) => {
  const { data } = await apiClient.post(
    "/notes-ai/ask",
    {
      question,
      ...(noteId ? { noteId } : {})
    }
  );

  return data.answer;
};

//generate flashcards from one slice of a note: [{ question, answer }],
//with the slice the server actually used and the source's slice count
export const generateFlashcards = async (
  noteId,
  { sliceIndex = 0, askedQuestions = [] } = {}
) => {
  const { data } = await apiClient.post(
    "/notes-ai/flashcards",
    {
      noteId,
      sliceIndex,
      ...(askedQuestions.length
        ? { askedQuestions }
        : {})
    }
  );

  return {
    flashcards: data.flashcards || [],
    sliceIndex: data.sliceIndex ?? 0,
    totalSlices: data.totalSlices ?? 1
  };
};

//quiz generation and grading live in ../quizzes/quizzesAPI, because the
//server stores and marks each attempt so that it can award XP
//(the quiz generator takes the same sliceIndex / askedQuestions options)

export const deleteNote = async (noteId) => {
  const { data } = await apiClient.delete(
    `/notes/${noteId}`
  );

  return data;
};
