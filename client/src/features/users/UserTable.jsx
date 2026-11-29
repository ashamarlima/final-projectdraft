import { useState } from "react";

import {
  Edit,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Eye,
  GraduationCap
} from "lucide-react";

import UserDetailPopup from "../../shared/pop-up-notification/UserDetailPopup";

//The Users data table. Column widths and the pagination markup are the
//same as before; only the visual language changed, to the shared `.crm-*`
//classes. The row actions stay gated by `canGrade` / `canManage` so a
//teacher never sees a button that would answer 403.
function UserTable({
  users = [],
  currentPage,
  totalPages,
  onGrade,
  onEdit,
  onChange,
  onDelete,
  canGrade,
  canManage
}) {
  //the account whose read-only detail window is open, or null. Any row
  //gets the View action for the admin sign-in, so every account's detail
  //opens the same way it does on the class page.
  const [viewingUser, setViewingUser] = useState(null);
  return (
    <div className="crm-card overflow-hidden">

      {/* a horizontally scrollable table rather than one cut off */}
      <div className="crm-table-wrap">

        <table className="crm-table min-w-[1100px]">

          {/* Table Header */}
          <thead>
            <tr>
              <th className="crm-th">Name</th>
              <th className="crm-th">Email</th>
              <th className="crm-th">Phone</th>
              <th className="crm-th">Classroom</th>
              <th className="crm-th">Role</th>
              <th className="crm-th">Status</th>
              <th className="crm-th">Created</th>
              <th className="crm-th min-w-[260px] text-center">
                Action
              </th>
            </tr>
          </thead>

          {/* Table Body */}
          <tbody className="divide-y divide-slate-100">

            {users.map((u) => (
              <tr
                key={u._id}
                className="crm-row"
              >

                <td className="crm-td font-medium text-slate-900">
                  <div className="flex items-center gap-3">

                    {/* the account's picture, or the initial as a stand-in */}
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-xs font-bold text-slate-500">

                      {u.avatar ? (
                        <img
                          src={u.avatar}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        u.name
                          ?.charAt(0)
                          ?.toUpperCase() || "?"
                      )}

                    </div>

                    <span>{u.name}</span>

                  </div>
                </td>

                <td className="crm-td">{u.email}</td>

                <td className="crm-td">{u.phone}</td>

                <td className="crm-td">{u.classroom}</td>

                <td className="crm-td capitalize">
                  {u.role}
                </td>

                <td className="crm-td">
                  <span
                    className={`crm-badge ${
                      u.status === "active" ||
                      u.status === "Active"
                        ? "crm-badge-success"
                        : "crm-badge-danger"
                    }`}
                  >
                    {u.status}
                  </span>
                </td>

                <td className="crm-td text-slate-500">
                  {new Date(
                    u.createdAt
                  ).toLocaleDateString()}
                </td>

                {/* Action Buttons */}
                <td className="crm-td min-w-[260px] text-center">
                  <div className="flex flex-nowrap items-center justify-center gap-2">

                    {/* View Button: the account's detail window, for every
                        row on an admin's screen */}
                    {canManage && (
                      <button
                        onClick={() =>
                          setViewingUser(u)
                        }
                        className="crm-btn crm-btn-sm crm-btn-secondary"
                      >
                        <Eye size={16} />
                        View
                      </button>
                    )}

                    {/* Grade Button */}
                    {canGrade &&
                      u.role === "student" && (
                        <button
                          onClick={() => onGrade(u)}
                          className="crm-btn crm-btn-sm crm-btn-primary"
                        >
                          <GraduationCap size={16} />
                          Grade
                        </button>
                      )}

                    {/* Edit Button */}
                    {canManage && (
                      <button
                        onClick={() => onEdit(u)}
                        className="crm-btn crm-btn-sm crm-btn-secondary"
                      >
                        <Edit size={16} />
                        Edit
                      </button>
                    )}

                    {/* Delete Button */}
                    {canManage && (
                      <button
                        onClick={() =>
                          onDelete(u._id)
                        }
                        className="crm-btn crm-btn-sm crm-btn-danger"
                      >
                        <Trash2 size={16} />
                        Delete
                      </button>
                    )}

                    {/* No available actions */}
                    {!canManage &&
                      !(
                        canGrade &&
                        u.role === "student"
                      ) && (
                        <span className="text-slate-400">
                          —
                        </span>
                      )}

                  </div>
                </td>

              </tr>
            ))}

            {/* No users found */}
            {users.length === 0 && (
              <tr>
                <td
                  colSpan={8}
                  className="crm-empty text-slate-500"
                >
                  No users found
                </td>
              </tr>
            )}

          </tbody>
        </table>

      </div>

      {/* Pagination */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 bg-slate-50 px-6 py-4">

        <div className="whitespace-nowrap text-sm text-slate-500">
          Page {currentPage} of {totalPages}
        </div>

        <div className="flex flex-wrap gap-2">

          {/* Previous Button */}
          <button
            className="crm-btn crm-btn-sm crm-btn-secondary"
            disabled={
              currentPage === 1 ||
              totalPages === 0
            }
            onClick={() =>
              onChange(currentPage - 1)
            }
          >
            <ChevronLeft size={16} />
            Prev
          </button>

          {/* Page Number Buttons */}
          {[...Array(Math.max(0, totalPages))].map(
            (_, i) => {
              const page = i + 1;

              if (
                page === 1 ||
                page === totalPages ||
                (page >= currentPage - 1 &&
                  page <= currentPage + 1)
              ) {
                const isActive =
                  currentPage === page;

                return (
                  <button
                    key={page}
                    aria-current={
                      isActive ? "page" : undefined
                    }
                    className={`crm-btn crm-btn-sm ${
                      isActive
                        ? "crm-btn-primary"
                        : "crm-btn-secondary"
                    }`}
                    onClick={() =>
                      onChange(page)
                    }
                  >
                    {page}
                  </button>
                );
              }

              return null;
            }
          )}

          {/* Next Button */}
          <button
            className="crm-btn crm-btn-sm crm-btn-secondary"
            disabled={
              currentPage === totalPages ||
              totalPages === 0
            }
            onClick={() =>
              onChange(currentPage + 1)
            }
          >
            Next
            <ChevronRight size={16} />
          </button>

        </div>
      </div>

      {/* the read-only detail window of the account under View: same
          shape the class members page opens it, but without the edit
          form -- changes go through the row's Edit dialog instead. It
          renders the row, so it makes no request of its own. */}
      {viewingUser && (
        <UserDetailPopup
          user={viewingUser}
          onClose={() => setViewingUser(null)}
        />
      )}

    </div>
  );
}

export default UserTable;
