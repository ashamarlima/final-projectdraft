import DashboardOverview from "./DashboardOverview";

//The staff landing page is now the school noticeboard: teacher events
//first, then every teacher course (or the signed-in teacher's own
//courses). Admin and teacher share the page; only a teacher sees the
//event composer.
function AdminDashboard({ user }) {
  return <DashboardOverview user={user} />;
}

export default AdminDashboard;
