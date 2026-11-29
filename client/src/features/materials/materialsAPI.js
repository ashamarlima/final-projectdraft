//Lesson PDF materials API.
//Uses the shared Axios client, so the JWT and error messages are handled
//by interceptors (see shared/api/apiClient.js).

import apiClient from "../../shared/api/apiClient";

//list materials. A student is scoped to their own grade by the server, so
//only a subject (and optionally a grade/unit/lesson) needs to be sent.
//
//`course` names one teacher course instead of a subject: the server then
//answers with that course's uploads only, so a school library PDF for a
//subject with the same name never joins the list.
export const getMaterials = async ({
  subject,
  course,
  grade,
  unit,
  lesson
} = {}) => {
  const params = {
    ...(subject ? { subject } : {}),
    ...(course ? { course } : {}),
    ...(grade ? { grade } : {}),
    ...(unit ? { unit } : {}),
    ...(lesson ? { lesson } : {})
  };

  const { data } = await apiClient.get("/materials", {
    params
  });

  return data.materials || [];
};

//upload a PDF for a lesson (admin only). The subject, grade and unit
//decide which student subject page the PDF shows up on.
export const uploadMaterial = async ({
  file,
  subject,
  grade,
  unit,
  lesson,
  title
}) => {
  const formData = new FormData();

  formData.append("file", file);
  formData.append("subject", subject);
  formData.append("grade", grade);
  formData.append("unit", String(unit));
  formData.append("lesson", String(lesson));

  if (title && title.trim()) {
    formData.append("title", title.trim());
  }

  //no explicit Content-Type: Axios lets the browser set the
  //multipart boundary
  const { data } = await apiClient.post(
    "/materials",
    formData
  );

  return data.material;
};

//metadata update (admin only). Replacing the file itself is a delete and
//re-upload.
export const updateMaterial = async (id, fields) => {
  const { data } = await apiClient.put(
    `/materials/${id}`,
    fields
  );

  return data.material;
};

//set the "PDF 1, PDF 2" order inside one lesson (admin only). The whole
//lesson is sent, so the stored order stays a clean sequence. A lesson is
//identified by subject + grade + unit + lesson, so the unit travels here
//too.
export const reorderMaterials = async ({
  subject,
  grade,
  unit,
  lesson,
  order
}) => {
  const { data } = await apiClient.put(
    "/materials/reorder",
    { subject, grade, unit, lesson, order }
  );

  return data.materials || [];
};

//removes the record and its stored object (admin only)
export const deleteMaterial = async (id) => {
  await apiClient.delete(`/materials/${id}`);
};

//a short-lived url the browser can open directly, so the signed link is
//never persisted
export const getMaterialViewUrl = async (id) => {
  const { data } = await apiClient.get(
    `/materials/${id}/view`
  );

  return data;
};

//one lesson's metadata, so the lesson page can be deep-linked or refreshed
//without loading the whole subject library
export const getMaterialDetail = async (id) => {
  const { data } = await apiClient.get(
    `/materials/${id}`
  );

  return data.material;
};

//Read one lesson again for the AI assistant (admin only). Used when nothing
//was read at upload time -- "no AI text" in the library -- so the lesson
//does not have to be uploaded again to get its assistant back.
export const rereadMaterialText = async (id) => {
  const { data } = await apiClient.post(
    `/materials/${id}/read`
  );

  return data.material;
};

//The AI-recognised parts of a lesson: its teaching sections and the
//questions printed in it. Fetching this is also what starts a scan for a
//PDF uploaded before the feature existed.
export const getMaterialSections = async (id) => {
  const { data } = await apiClient.get(
    `/materials/${id}/sections`
  );

  return {
    sections: data.sections || [],
    status: data.status || "none",
    sectionsExtractedAt:
      data.sectionsExtractedAt || null
  };
};

//ask about one clicked question/section. The conversation lives in the
//student's sessionStorage, so only the question travels here.
export const askSectionQuestion = async (
  id,
  sectionId,
  question
) => {
  const { data } = await apiClient.post(
    `/materials/${id}/sections/${sectionId}/ask`,
    { question }
  );

  return data.answer;
};

//admin: rename one recognised section or question
export const renameMaterialSection = async (
  id,
  sectionId,
  title
) => {
  const { data } = await apiClient.put(
    `/materials/${id}/sections/${sectionId}`,
    { title }
  );

  return data.section;
};

//admin: fold the source section into the target; the returned list is the
//new full set
export const mergeMaterialSections = async (
  id,
  sectionId,
  into
) => {
  const { data } = await apiClient.post(
    `/materials/${id}/sections/${sectionId}/merge`,
    { into }
  );

  return data.sections || [];
};

//admin: scan the lesson again, replacing its sections when the scan
//succeeds
export const rescanMaterialSections = async (id) => {
  const { data } = await apiClient.post(
    `/materials/${id}/sections/rescan`
  );

  return data;
};

//The lesson AI assistant. Every call is scoped on the server to a lesson
//the student is allowed to see, and answers from that lesson's text, which
//stays on the server.
export const getMaterialSummary = async (id) => {
  const { data } = await apiClient.post(
    `/materials/${id}/summary`
  );

  return data.summary;
};

export const askMaterialQuestion = async (
  id,
  question
) => {
  const { data } = await apiClient.post(
    `/materials/${id}/ask`,
    { question }
  );

  return data.answer;
};

//flashcards from one slice of a lesson, with the slice the server used
//and the source's slice count, so the panel can cache and advance
export const getMaterialFlashcards = async (
  id,
  { sliceIndex = 0, askedQuestions = [] } = {}
) => {
  const { data } = await apiClient.post(
    `/materials/${id}/flashcards`,
    {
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
