//User, auth, class, AI and video-interaction API.
//Uses the shared Axios client, so the JWT and error messages are
//handled by interceptors (see apiClient.js).

import apiClient from "../../shared/api/apiClient";

//build the optional classroom/role filter params
const filterParams = (classroom, role) => ({
  ...(classroom ? { classroom } : {}),
  ...(role ? { role } : {})
});

//users
//`status` narrows the list to one account state, which is how the
//dashboard's stat cards filter the table (Total / Active / Inactive).
export const getUsers = async (
  page = 1,
  limit = 5,
  classroom = "",
  role = "",
  status = ""
) => {
  const { data } = await apiClient.get("/users", {
    params: {
      page,
      limit,
      ...filterParams(classroom, role),
      ...(status ? { status } : {})
    }
  });

  return data;
};

export const searchUsers = async (
  term = "",
  page = 1,
  limit = 5,
  classroom = "",
  role = "",
  status = ""
) => {
  const { data } = await apiClient.get(
    `/users/search/${encodeURIComponent(term)}`,
    {
      params: {
        page,
        limit,
        ...filterParams(classroom, role),
        ...(status ? { status } : {})
      }
    }
  );

  return data;
};

export const getStats = async () => {
  const { data } = await apiClient.get(
    "/users/status"
  );

  return data;
};

export const getFilterOptions = async () => {
  const { data } = await apiClient.get(
    "/users/filter/options"
  );

  return data;
};

//every teacher, for class assignment
export const getTeachers = async () => {
  const { data } = await apiClient.get(
    "/users/teachers"
  );

  return data;
};

//students ranked by XP within the requester's grade level
export const getLeaderboard = async () => {
  const { data } = await apiClient.get(
    "/users/leaderboard"
  );

  return data.leaderboard || [];
};

//create / update / delete users
export const addUser = async (userData) => {
  const { data } = await apiClient.post(
    "/users",
    userData
  );

  return data;
};

export const updateUser = async (id, userData) => {
  const { data } = await apiClient.put(
    `/users/${id}`,
    userData
  );

  return data;
};

export const deleteUser = async (id) => {
  const { data } = await apiClient.delete(
    `/users/${id}`
  );

  return data;
};

//A poster's profile, opened from a dashboard card: name, role, contact and
//the events and courses a teacher has posted. Any signed-in account may
//read it, unlike getUserById which is admin/teacher only.
export const getPublicProfile = async (id) => {
  const { data } = await apiClient.get(
    `/users/${id}/profile`
  );

  return data.profile;
};

//the signed-in account's own name, email and phone. The server deliberately
//accepts no other fields, so this cannot change a role or grade.
export const updateMyProfile = async (profileData) => {
  const { data } = await apiClient.put(
    "/users/me",
    profileData
  );

  return data;
};

//profile picture
export const uploadMyAvatar = async (file) => {
  const formData = new FormData();

  formData.append("avatar", file);

  //no explicit Content-Type: Axios lets the browser set the
  //multipart boundary
  const { data } = await apiClient.put(
    "/users/me/avatar",
    formData
  );

  return data;
};

//the background of the signed-in user's own profile
export const uploadMyCover = async (file) => {
  const formData = new FormData();

  formData.append("cover", file);

  const { data } = await apiClient.put(
    "/users/me/cover",
    formData
  );

  return data;
};

//clear the signed-in user's background
export const removeMyCover = async () => {
  const formData = new FormData();

  formData.append("remove", "true");

  const { data } = await apiClient.put(
    "/users/me/cover",
    formData
  );

  return data;
};

//clear the signed-in user's picture
export const removeMyAvatar = async () => {
  const formData = new FormData();

  formData.append("remove", "true");

  const { data } = await apiClient.put(
    "/users/me/avatar",
    formData
  );

  return data;
};

//an admin sets the picture for any account
export const uploadUserAvatar = async (id, file) => {
  const formData = new FormData();

  formData.append("avatar", file);

  const { data } = await apiClient.put(
    `/users/${id}/avatar`,
    formData
  );

  return data;
};

//Set a student's marks (admin and teacher). `grades` is a map of the
//catalogue's subject names to that subject's two term marks, which is the
//shape the grade editor builds:
//
//    { "Mathematics": { "term1": 80, "term2": 90 } }
//
//A blank term clears that mark rather than storing a zero.
export const updateGrades = async (id, grades) => {
  const { data } = await apiClient.put(
    `/users/${id}/grades`,
    grades
  );

  return data;
};

//Marked test papers: the pictures behind a term's mark. A student reads
//their own set; staff read one student's, for the grade editor.
export const getMyGradePapers = async () => {
  const { data } = await apiClient.get(
    "/users/me/grades/papers"
  );

  return data.papers || [];
};

export const getGradePapers = async (id) => {
  const { data } = await apiClient.get(
    `/users/${id}/grades/papers`
  );

  return data.papers || [];
};

//Attach one photographed paper to a subject's term. The file is shrunk on
//the server before it is stored, so the browser sends the photo as it is.
export const uploadGradePaper = async (
  id,
  { subject, term, file }
) => {
  const formData = new FormData();

  formData.append("paper", file);
  formData.append("subject", subject);
  formData.append("term", term);

  const { data } = await apiClient.post(
    `/users/${id}/grades/papers`,
    formData
  );

  return data.paper;
};

export const removeGradePaper = async (id, paperId) => {
  await apiClient.delete(
    `/users/${id}/grades/papers/${paperId}`
  );
};

//The teacher grading workspace: the students this teacher is responsible
//for, each with the classes and approved courses that brought them in.
//`classes` and `courses` at the top are the filter choices.
export const getGradingStudents = async () => {
  const { data } = await apiClient.get(
    "/users/grading/students"
  );

  return data;
};

//Read one photographed paper with the AI. The reply holds a question-by-
//question breakdown and the suggested mark; nothing is saved until the
//teacher submits the grade.
export const analyzeGradePaper = async (
  id,
  { subject, term, file }
) => {
  const formData = new FormData();

  formData.append("paper", file);
  formData.append("subject", subject);
  formData.append("term", term);

  const { data } = await apiClient.post(
    `/users/${id}/grades/analyze`,
    formData
  );

  return data;
};

//classes
export const createClass = async (classData) => {
  const { data } = await apiClient.post(
    "/users/classes",
    classData
  );

  return data;
};

export const fetchClasses = async () => {
  const { data } = await apiClient.get(
    "/users/classes"
  );

  return data;
};

//rename a class, move it to another grade, or hand it to a different
//teacher. Admin-only on the server; the class keeps its students.
export const updateClass = async (id, classData) => {
  const { data } = await apiClient.put(
    `/users/classes/${id}`,
    classData
  );

  return data;
};

export const removeClass = async (id) => {
  const { data } = await apiClient.delete(
    `/users/classes/${id}`
  );

  return data;
};

//the students who can still be added to a class: same grade, not already
//on the roster. `query` narrows the list by name, email or phone, and
//`limit` is how many to show at once (5-10).
export const fetchClassCandidates = async (
  classId,
  query = "",
  limit = 10
) => {
  const { data } = await apiClient.get(
    `/users/classes/${classId}/students`,
    { params: { limit, ...(query ? { query } : {}) } }
  );

  return data;
};

//add students to a class, by id
export const addStudentsToClass = async (
  classId,
  students
) => {
  const { data } = await apiClient.put(
    `/users/classes/${classId}/students`,
    { students }
  );

  return data;
};

//pull students off a class roster, by id
export const removeStudentsFromClass = async (
  classId,
  studentIds
) => {
  const { data } = await apiClient.delete(
    `/users/classes/${classId}/students`,
    { data: { studentIds } }
  );

  return data;
};

//auth
//
//Self-registration: the server accepts a student or teacher role (never
//admin) and signs the new account in on the same response.
export const registerUser = async (account) => {
  const { data } = await apiClient.post(
    "/users/register",
    account
  );

  return data;
};

export const loginUser = async (credentials) => {
  const { data } = await apiClient.post(
    "/users/login",
    credentials
  );

  return data;
};

//ends the session server-side: the login cookie is httpOnly, so only
//the server can clear it
export const logoutUser = async () => {
  const { data } = await apiClient.post(
    "/users/logout"
  );

  return data;
};

export const getCurrentUser = async () => {
  const { data } = await apiClient.get("/users/me");

  return data;
};

//move the signed-in student to another grade. The server writes only the
//classroom, so nothing else about the account can be changed from here.
export const updateMyClassroom = async (classroom) => {
  const { data } = await apiClient.put(
    "/users/me/classroom",
    { classroom }
  );

  return data;
};

//every class that lists the signed-in student on its roster: the profile
//page shows them as the assigned classrooms, and clicking one opens the
//same read-only members window ClassManagement uses. A teacher gets the
//classes they co-teach.
export const fetchMyClasses = async () => {
  const { data } = await apiClient.get(
    "/users/me/classes"
  );

  return data.classes || [];
};

//student AI chat
export const sendStudentAIMessage = async (message) => {
  const { data } = await apiClient.post(
    "/ai/student-chat",
    { message }
  );

  return data;
};

//video interactions
export const trackVideoInteraction = async (
  interactionData
) => {
  const { data } = await apiClient.post(
    "/video-interactions",
    interactionData
  );

  return data;
};

export const updateVideoDuration = async (
  interactionId,
  durationSeconds
) => {
  const { data } = await apiClient.put(
    `/video-interactions/${interactionId}/duration`,
    { durationSeconds }
  );

  return data;
};

//admin and teacher: how long each student actually watched the videos
//the AI recommended, optionally scoped to one classroom
export const getVideoInsights = async (
  classroom = ""
) => {
  const { data } = await apiClient.get(
    "/video-interactions/insights",
    {
      params: classroom ? { classroom } : {}
    }
  );

  return data;
};

//classroom group chat. The room is a Class document (one per roster,
//e.g. "12A3"), and the server only opens rooms the signed-in account is
//already on the roster of, so `classId` selects among the rooms
//fetchMyClasses returns rather than granting access to a new one.
export const fetchClassMessages = async (classId = "") => {
  const { data } = await apiClient.get(
    "/class-chat",
    { params: classId ? { classId } : {} }
  );

  return data;
};

export const sendClassMessage = async (classId, content) => {
  const { data } = await apiClient.post(
    "/class-chat",
    { classId, content }
  );

  return data.message;
};

//the online-class meetings Gemini extracted from every class chat on
//your rosters, soonest first; the rooms the results cover come back in
//`rooms`. `classId` narrows to one room, one of your own.
export const fetchClassNotifications = async (
  classId = ""
) => {
  const { data } = await apiClient.get(
    "/notifications",
    { params: classId ? { classId } : {} }
  );

  return data;
};
