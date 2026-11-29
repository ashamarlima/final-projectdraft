import apiClient from "../../shared/api/apiClient";

//The student's own study history: notes, graded quizzes and watched
//videos, newest first. The server reads it back from the records those
//actions already wrote.
export const getMyActivity = async () => {
  const { data } = await apiClient.get("/activity");

  return data.activities || [];
};
