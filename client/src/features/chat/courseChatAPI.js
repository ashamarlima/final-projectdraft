import apiClient from "../../shared/api/apiClient";

//Read one course room. The server proves the caller owns the course or is
//an approved student before it returns any message.
export const fetchCourseMessages = async (
  courseId = ""
) => {
  const { data } = await apiClient.get(
    "/course-chat",
    { params: courseId ? { courseId } : {} }
  );

  return data;
};

export const sendCourseMessage = async (
  courseId,
  content
) => {
  const { data } = await apiClient.post(
    "/course-chat",
    { courseId, content }
  );

  return data.message;
};
