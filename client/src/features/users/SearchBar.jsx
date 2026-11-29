import { Search, X } from "lucide-react";

//The Users page toolbar: one search field and the pagination controls.
//The classroom and role dropdowns used to live here; the role filter is
//the stat cards above the table now, so the toolbar keeps the search.
//Every control is a `.crm-*` class so the whole shell shares one input
//style.
function SearchBar({
  value,
  onChange,
  onClear,
  itemperpage,
  onItemPerPageChange,
  totalUsers,
  currentPage
}) {
  const startUser =
    totalUsers === 0
      ? 0
      : (currentPage - 1) * itemperpage + 1;

  const endUser = Math.min(
    currentPage * itemperpage,
    totalUsers
  );

  return (
    <div className="crm-card mb-6 flex flex-col gap-4 p-4 md:flex-row md:items-center md:justify-between">

      {/* Search Input Area */}
      <div className="relative flex-1">

        <Search
          size={18}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
        />

        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Search by name, email, phone or status..."
          className="crm-input-sm w-full pl-10 pr-10"
        />

        {/* Conditional Rendering - Clear Button */}
        {value && (
          <button
            onClick={onClear}
            aria-label="Clear search"
            className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded-full p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <X size={16} />
          </button>
        )}

      </div>

      {/* Rows per page and info control panel */}
      <div className="flex items-center justify-between gap-4 md:justify-end">

        <span className="text-sm text-slate-500">
          Showing {startUser} to {endUser} of {totalUsers}{" "}
          users
        </span>

        <div className="flex items-center gap-2">

          <label className="text-sm text-slate-500">
            Rows
          </label>

          <select
            aria-label="Rows per page"
            className="crm-select-sm"
            value={itemperpage}
            onChange={(e) =>
              onItemPerPageChange(
                Number(e.target.value)
              )
            }
          >
            <option value={5}>5</option>
            <option value={10}>10</option>
            <option value={25}>25</option>
            <option value={50}>50</option>
          </select>

        </div>

      </div>

    </div>
  );
}

export default SearchBar;
