import { useRef } from "react";
import { X, Check, User } from "lucide-react";
import { readFormValues } from "../../shared/form/readFormValues";

//The inputs are uncontrolled on purpose: their values are read once, when
//the form is submitted, so typing here never pushes an update into the
//parent that owns the user table. The modal is unmounted while closed, so
//`defaultValue` is applied fresh every time it opens, which is what
//prefills the fields when an existing user is being edited.
function UserModel({
  isOpen,
  closeModel,
  item = null,
  onSubmit,
  loading,
  status,
  classrooms = []
}) {
  const formRef = useRef(null);

  if (!isOpen) return null;

  const isEditing = Boolean(item?._id);

  const handleFormSubmit = (event) => {
    event.preventDefault();

    //The picture is a file, not a text value, so it is read separately
    //from the rest of the form and handed to the parent as a second
    //argument. It is optional: no file means "leave the picture alone".
    const avatarFile =
      formRef.current?.elements?.avatar?.files?.[0] ||
      null;

    onSubmit(
      readFormValues(formRef.current),
      avatarFile
    );
  };

  return (
    <div className="crm-overlay">

      {/* Modal Container Box */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isEditing ? "Edit user" : "Add new user"}
        className="crm-modal max-w-2xl"
      >

        {/* Header Section */}
        <div className="crm-modal-head">

          <div>
            <h2 className="crm-modal-title">
              {isEditing ? "Edit User" : "Add New User"}
            </h2>

            <p className="crm-page-subtitle">
              {isEditing
                ? "Update the account details or role."
                : "Create an account and set its role."}
            </p>
          </div>

          <button
            type="button"
            onClick={closeModel}
            aria-label="Close"
            className="crm-modal-close"
          >
            <X size={22} />
          </button>

        </div>

        {/* Form Input Section */}
        <form ref={formRef} onSubmit={handleFormSubmit} className="p-6">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">

            {/* Profile Picture */}
            <div className="md:col-span-2">
              <label className="crm-label">
                Profile Picture
              </label>

              <div className="flex items-center gap-4">

                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100">

                  {item?.avatar ? (
                    <img
                      src={item.avatar}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <User
                      size={28}
                      className="text-slate-400"
                    />
                  )}

                </div>

                <input
                  name="avatar"
                  type="file"
                  accept="image/*"
                  className="flex-1 text-sm text-slate-500 file:mr-4 file:cursor-pointer file:rounded-lg file:border-0 file:bg-slate-100 file:px-4 file:py-2 file:text-slate-700 hover:file:bg-slate-200"
                />

              </div>

              <p className="mt-2 text-xs text-slate-400">
                {isEditing
                  ? "Choose a new image to replace the current picture."
                  : "Optional. A picture can be added later too."}
              </p>
            </div>

            {/* Input Element: Name */}
            <div>
              <label className="crm-label">Name *</label>
              <input
                name="name"
                type="text"
                defaultValue={item?.name ?? ""}
                placeholder="John Doe"
                className="crm-input"
              />
            </div>

            {/* Input Element: Email */}
            <div>
              <label className="crm-label">Email *</label>
              <input
                name="email"
                type="email"
                defaultValue={item?.email ?? ""}
                placeholder="john.doe@example.com"
                className="crm-input"
              />
            </div>

            {/* Input Element: Phone */}
            <div>
              <label className="crm-label">Phone *</label>
              <input
                name="phone"
                type="tel"
                defaultValue={item?.phone ?? ""}
                placeholder="+1234567890"
                className="crm-input"
              />
            </div>

            {/* Input Element: Password */}
            <div>
              <label className="crm-label">
                Password {isEditing ? "" : "*"}
              </label>
              <input
                name="password"
                type="password"
                defaultValue=""
                placeholder={
                  isEditing
                    ? "Leave blank to keep current"
                    : "••••••••"
                }
                className="crm-input"
              />
            </div>

            {/* Selector Option: Classroom */}
            <div>
              <label className="crm-label">
                Classroom *
              </label>

              <select
                name="classroom"
                defaultValue={item?.classroom ?? "9"}
                className="crm-select"
              >
                <option value="" disabled>
                  Select classroom
                </option>

                {classrooms.map((classroom) => (
                  <option
                    key={classroom}
                    value={classroom}
                  >
                    Classroom {classroom}
                  </option>
                ))}
              </select>
            </div>

            {/* Selector Option: Role */}
            <div>
              <label className="crm-label">Role *</label>
              <select
                className="crm-select"
                name="role"
                defaultValue={item?.role ?? "student"}
              >
                {["student", "teacher", "admin"].map((role) => (
                  <option key={role} value={role}>
                    {role.charAt(0).toUpperCase() +
                      role.slice(1)}
                  </option>
                ))}
              </select>
            </div>

            {/* Selector Option: Status */}
            <div>
              <label className="crm-label">Status *</label>
              <select
                className="crm-select"
                name="status"
                defaultValue={item?.status ?? "active"}
              >
                {status.map((stat) => (
                  <option key={stat} value={stat}>
                    {stat}
                  </option>
                ))}
              </select>
            </div>

          </div>

          {/* Action Control Buttons Layout */}
          <div className="mt-8 flex gap-3">

            <button
              type="button"
              onClick={closeModel}
              className="crm-btn crm-btn-secondary flex-1"
            >
              Cancel
            </button>

            <button
              type="submit"
              className="crm-btn crm-btn-primary flex-1"
              disabled={loading}
            >
              <Check size={18} />
              {loading
                ? "Saving..."
                : isEditing
                ? "Update User"
                : "Add User"}
            </button>

          </div>

        </form>
      </div>
    </div>
  );
}

export default UserModel;
