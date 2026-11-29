import { useNavigate } from "react-router-dom";

import DashboardOverview from "../dashboard/DashboardOverview";

//A student sees the same noticeboard as staff: teacher events and the
//teacher courses open to them. The course button hands over to the full
//Browse Courses page, where registration is explained in detail.
function DashboardPage({ student }) {
  const navigate = useNavigate();

  return (
    <DashboardOverview
      user={student}
      onBrowseCourses={() => navigate("/courses")}
    />
  );
}

export default DashboardPage;
