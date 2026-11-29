import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useState
} from "react";
import {
  GraduationCap,
  Presentation,
  Shield,
  UserCheck,
  UserX,
  Users
} from "lucide-react";

import GradeModel from "./GradeModel";
import SearchBar from "./SearchBar";
import StatsCard from "./StatsCard";
import UserModel from "./UserModel";
import UserTable from "./UserTable";

import {
  useCourseCatalogue
} from "../subjects/useApprovedCourses";

import {
  addUser,
  deleteUser,
  getStats,
  getUsers,
  searchUsers,
  updateGrades,
  updateUser,
  uploadUserAvatar
} from "./userAPI";

//the two states a user account can be in
const STATUS_OPTIONS = ["active", "inactive"];

//The Users page of the admin/teacher shell: the list, its search and
//filters, the pagination, and the create/edit/grade dialogs.
//
//The reference data that other pages need too (classrooms, roles) is
//fetched by the shell and passed in, so this page issues no request of its
//own for it.
//
//`ref` exposes the single action the shell's header button needs. That
//button lives outside this page, which is the only reason this page cannot
//own its dialogs entirely.
function UserManagementPage({
  ref,
  classrooms = [],
  canGrade = false,
  canManage = false,
  onUsersChanged
}) {
  const [users, setUsers] = useState([]);
  const [totalUsers, setTotalUsers] = useState(0);

  const [stats, setStats] = useState({
    active: 0,
    inactive: 0
  });

  const [searchTerm, setSearchTerm] = useState("");

  const [isModalOpen, setIsModalOpen] = useState(false);

  //the user being edited, or null when a new one is being added. The field
  //values live in the modal's own form until it is submitted.
  const [editingItem, setEditingItem] = useState(null);

  const [loading, setLoading] = useState(false);

  const [currentPage, setCurrentPage] = useState(1);
  const [itemPerPage, setItemPerPage] = useState(5);
  const [totalPages, setTotalPages] = useState(0);

  const [selectedRole, setSelectedRole] = useState("");

  //the status the stat cards narrowed the table to, or "" for every
  //account. Total, Active and Inactive sit above the table as clickable
  //sections, so the filter lives where the numbers are shown.
  const [selectedStatus, setSelectedStatus] = useState("");

  //the stat sections double as filters: one click narrows the table, a
  //second click on the same card clears it, and Total returns every
  //account regardless of status or role
  const clearFilters = () => {
    setSelectedStatus("");
    setSelectedRole("");
    setCurrentPage(1);
  };

  const toggleStatusFilter = (status) => {
    setSelectedStatus((current) =>
      current === status ? "" : status
    );

    setCurrentPage(1);
  };

  const toggleRoleFilter = (role) => {
    setSelectedRole((current) =>
      current === role ? "" : role
    );

    setCurrentPage(1);
  };

  //grading
  const [isGradeModalOpen, setIsGradeModalOpen] = useState(false);
  const [gradingStudent, setGradingStudent] = useState(null);
  const [gradeLoading, setGradeLoading] = useState(false);

  //the courses teachers posted, which is what the grade dialog offers and
  //what a grade is written against
  const { courses } = useCourseCatalogue();

  const courseNames = useMemo(
    () =>
      courses
        .map((course) => course.name)
        .filter(Boolean),
    [courses]
  );

  const fetchStats = useCallback(async () => {
    try {
      const data = await getStats();

      setStats(data);
    } catch (error) {
      console.error("Error fetching stats:", error);
    }
  }, []);

  const fetchUsers = useCallback(async () => {
    try {
      const data = await getUsers(
        currentPage,
        itemPerPage,
        "",
        selectedRole,
        selectedStatus
      );

      setUsers(data.users || []);
      setTotalUsers(data.totalUsers || 0);
      setTotalPages(data.totalPages || 0);

      await fetchStats();
    } catch (error) {
      console.error("Error fetching users:", error);
    }
  }, [
    currentPage,
    itemPerPage,
    selectedRole,
    selectedStatus,
    fetchStats
  ]);

  const handleSearch = useCallback(async () => {
    try {
      const data = await searchUsers(
        searchTerm,
        currentPage,
        itemPerPage,
        "",
        selectedRole,
        selectedStatus
      );

      setUsers(data.users || []);
      setTotalUsers(data.totalUsers || 0);
      setTotalPages(data.totalPages || 0);
    } catch (error) {
      console.error("Error searching users:", error);
    }
  }, [
    searchTerm,
    currentPage,
    itemPerPage,
    selectedRole,
    selectedStatus
  ]);

  //Refetch on every filter or page change, debounced so typing in the
  //search box does not fire a request per keystroke.
  useEffect(() => {
    const delayDebounceFn = setTimeout(() => {
      if (searchTerm.trim()) {
        handleSearch();
      } else {
        fetchUsers();
      }
    }, 1000);

    return () => clearTimeout(delayDebounceFn);
  }, [searchTerm, fetchUsers, handleSearch]);

  //create or update user. `values` is read off the modal's form when it is
  //submitted, so nothing is collected while the user types. `avatarFile`
  //is the optional picture chosen in the same form.
  const handleSubmit = async (values, avatarFile) => {
    //the file input contributes a fake path string under 'avatar', which
    //the server does not want; the picture itself is sent separately
    const userValues = { ...values };

    delete userValues.avatar;

    if (
      !userValues.name ||
      !userValues.email ||
      !userValues.phone ||
      (!editingItem && !userValues.password)
    ) {
      return alert("Please fill in all required fields");
    }

    setLoading(true);

    try {
      let userId = editingItem?._id;

      if (editingItem) {
        await updateUser(
          editingItem._id,
          userValues
        );
      } else {
        //the created account carries its id, which is what the picture
        //is attached to
        const created = await addUser(userValues);

        userId = created.user?._id;
      }

      if (avatarFile && userId) {
        await uploadUserAvatar(userId, avatarFile);
      }

      await fetchUsers();

      //a user may have been a teacher, so the class page's list is stale
      await onUsersChanged?.();

      closeModel();
    } catch (error) {
      console.error("Error saving user:", error);

      alert(error.message || "Failed to save user");
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id) => {
    const confirmed = window.confirm(
      "Are you sure you want to delete this user?"
    );

    if (!confirmed) {
      return;
    }

    try {
      await deleteUser(id);
      await fetchUsers();

      //a deleted teacher has to leave the class page's list
      await onUsersChanged?.();
    } catch (error) {
      console.error("Error deleting user:", error);

      alert(error.message || "Failed to delete user");
    }
  };

  //open user modal. The modal prefills itself from `editingItem`, so no
  //field values are copied up into this component.
  const openModel = (item = null) => {
    setEditingItem(item || null);
    setIsModalOpen(true);
  };

  const closeModel = () => {
    setIsModalOpen(false);
    setEditingItem(null);
  };

  useImperativeHandle(ref, () => ({
    openCreate: () => openModel()
  }));

  //open grade modal. The modal prefills itself from `gradingStudent`.
  const openGradeModel = (student) => {
    if (!student || student.role !== "student") {
      return;
    }

    setGradingStudent(student);
    setIsGradeModalOpen(true);
  };

  const closeGradeModel = () => {
    setIsGradeModalOpen(false);
    setGradingStudent(null);
  };

  //save student grades. `values` are the raw field strings from the grade
  //form, read when it is submitted.
  const handleGradeSubmit = async (values) => {
    if (!gradingStudent) {
      return alert("No student was selected");
    }

    if (courseNames.length === 0) {
      return alert(
        "No courses have been posted yet. A teacher's course appears here once it is posted."
      );
    }

    //an empty field clears that mark, which the server wants as null
    const gradeOf = (value) =>
      value === "" || value === undefined
        ? null
        : Number(value);

    //The dialog names its fields `term1:<course>` / `term2:<course>`, so
    //the course is everything after the first colon. That gives one entry
    //per course holding both term marks, which is the shape the server
    //reads.
    const gradePayload = {};

    for (const [field, value] of Object.entries(values)) {
      const separator = field.indexOf(":");

      if (separator === -1) {
        continue;
      }

      const term = field.slice(0, separator);
      const subject = field.slice(separator + 1);

      gradePayload[subject] = {
        ...(gradePayload[subject] || {}),
        [term]: gradeOf(value)
      };
    }

    if (Object.keys(gradePayload).length === 0) {
      return alert("Please provide at least one grade");
    }

    const invalidGrade = Object.values(gradePayload).some(
      (marks) =>
        Object.values(marks).some(
          (grade) =>
            grade !== null &&
            (Number.isNaN(grade) || grade < 0 || grade > 100)
        )
    );

    if (invalidGrade) {
      return alert("Every grade must be between 0 and 100");
    }

    setGradeLoading(true);

    try {
      await updateGrades(gradingStudent._id, gradePayload);

      await fetchUsers();
      closeGradeModel();
    } catch (error) {
      console.error("Error updating grades:", error);

      alert(error.message || "Failed to update grades");
    } finally {
      setGradeLoading(false);
    }
  };

  return (
    <>
      {/* A teacher's page is deliberately narrower than the school-wide
          admin one: the server returns only students on the rosters of
          classes assigned to this teacher. */}
      {!canManage && (
        <div className="crm-card mb-6 flex items-start gap-3 p-5 text-left">

          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[2px] border border-[var(--border)] bg-[var(--accent-soft)] text-[var(--accent-ink)]">
            <GraduationCap size={18} />
          </div>

          <div>
            <h2 className="crm-section-title">
              Students in your classes
            </h2>

            <p className="crm-section-subtitle">
              Only students on the rosters of classes assigned to you
              appear here. Another class&apos;s students are not shown.
            </p>
          </div>

        </div>
      )}

      {/* Stats: each section is the filter it names. Total shows every
          account (and clears the others); role cards come from the same
          counts the server answers with. */}
      <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-3 xl:grid-cols-6">

        <StatsCard
          title="Total Users"
          number={totalUsers}
          description="All registered users"
          IconComponent={Users}
          iconColor="crm-tint-blue"
          onClick={clearFilters}
          selected={!selectedStatus && !selectedRole}
        />

        <StatsCard
          title="Active Users"
          number={stats.active || 0}
          description="Currently active"
          IconComponent={UserCheck}
          iconColor="crm-tint-green"
          onClick={() => toggleStatusFilter("active")}
          selected={selectedStatus === "active"}
        />

        <StatsCard
          title="Inactive Users"
          number={stats.inactive || 0}
          description="Currently inactive"
          IconComponent={UserX}
          iconColor="crm-tint-red"
          onClick={() => toggleStatusFilter("inactive")}
          selected={selectedStatus === "inactive"}
        />

        <StatsCard
          title="Students"
          number={stats.students || 0}
          description="Student role accounts"
          IconComponent={GraduationCap}
          iconColor="crm-tint-purple"
          onClick={() => toggleRoleFilter("student")}
          selected={selectedRole === "student"}
        />

        {canManage && (
          <>
            <StatsCard
              title="Teachers"
              number={stats.teachers || 0}
              description="Teacher accounts"
              IconComponent={Presentation}
              iconColor="crm-tint-amber"
              onClick={() => toggleRoleFilter("teacher")}
              selected={selectedRole === "teacher"}
            />

            <StatsCard
              title="Admins"
              number={stats.admins || 0}
              description="Admin accounts"
              IconComponent={Shield}
              iconColor="crm-tint-indigo"
              onClick={() => toggleRoleFilter("admin")}
              selected={selectedRole === "admin"}
            />
          </>
        )}

      </div>

      {/* Search */}
      <SearchBar
        value={searchTerm}
        onChange={(value) => {
          setSearchTerm(value);
          setCurrentPage(1);
        }}
        onClear={() => {
          setSearchTerm("");
          setCurrentPage(1);
        }}
        itemperpage={itemPerPage}
        onItemPerPageChange={(value) => {
          setItemPerPage(value);
          setCurrentPage(1);
        }}
        totalUsers={totalUsers}
        currentPage={currentPage}
      />

      {/* User Table */}
      <UserTable
        users={users}
        onGrade={openGradeModel}
        onEdit={openModel}
        onDelete={handleDelete}
        currentPage={currentPage}
        onChange={setCurrentPage}
        totalPages={totalPages}
        canGrade={canGrade}
        canManage={canManage}
      />

      {/* User Modal */}
      <UserModel
        key={editingItem?._id || "new-user"}
        isOpen={isModalOpen}
        closeModel={closeModel}
        item={editingItem}
        onSubmit={handleSubmit}
        loading={loading}
        status={STATUS_OPTIONS}
        classrooms={classrooms}
      />

      {/* Grade Modal */}
      <GradeModel
        key={gradingStudent?._id || "no-student"}
        isOpen={isGradeModalOpen}
        closeModel={closeGradeModel}
        student={gradingStudent}
        courses={courseNames}
        onSubmit={handleGradeSubmit}
        loading={gradeLoading}
      />
    </>
  );
}

export default UserManagementPage;
