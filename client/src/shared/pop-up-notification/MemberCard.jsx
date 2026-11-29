import { Check, Loader2, User, UserRound, X } from "lucide-react";

//One member card, in the shape of a small profile card: portrait on top,
//the name with a verified badge, the role as a muted subline, and a row of
//small stat chips (grade, email) like the design. Clicking it opens the
//profile-style detail window, and when the viewer may manage that section
//a remove button sits in the corner.
//
//`hideDetails` marks the window opened by a student: a classmate's email
//and grade are not theirs to read, so a student member shows its role only
//(the server has already stripped that data from the response).
//
//`footer` is an optional row of actions below the card (a course's accept
//and deny answers), so a section that answers registrations keeps the same
//card as one that only lists its people.
function MemberCard({
    user,
    role,
    canRemove,
    busy,
    hideDetails,
    onRemove,
    onShowDetail,
    footer
}) {
    const isTeacher = role === "teacher";

    return (
        <div
            className="group relative rounded-2xl border border-slate-200 bg-white p-3 shadow-sm transition-colors hover:border-blue-300"
        >

            {canRemove && (
                <button
                    type="button"
                    onClick={onRemove}
                    disabled={busy}
                    aria-label={`Remove ${user.name}`}
                    className="crm-btn-icon absolute right-2 top-2 z-10 rounded-full bg-white/80 text-slate-300 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
                >
                    {busy ? (
                        <Loader2
                            size={14}
                            className="animate-spin"
                        />
                    ) : (
                        <X size={15} />
                    )}
                </button>
            )}

            <button
                type="button"
                onClick={onShowDetail}
                aria-label={`Open details for ${user.name}`}
                className="w-full cursor-pointer text-center"
            >

                {/* portrait */}
                <div
                    className="aspect-[5/6] w-full overflow-hidden rounded-xl bg-gradient-to-b from-blue-50 to-blue-100"
                >

                    {user.avatar ? (
                        <img
                            src={
                                user.avatar
                            }
                            alt={
                                user.name ||
                                "Member"
                            }
                            className="h-full w-full object-cover"
                        />
                    ) : (
                        <div
                            className="flex h-full w-full items-center justify-center text-blue-300"
                        >
                            <User
                                size={44}
                            />
                        </div>
                    )}

                </div>

                {/* name + verified dot */}
                <div
                    className="mt-2.5 flex items-center justify-center gap-1.5"
                >
                    <p
                        className="truncate text-sm font-bold text-slate-900"
                    >
                        {user.name ||
                            "Unnamed account"}
                    </p>

                    <span
                        aria-hidden="true"
                        className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-green-500 text-white"
                    >
                        <Check
                            size={10}
                            strokeWidth={
                                3.5
                            }
                        />
                    </span>
                </div>

                {/* role as the muted subline */}
                <p
                    className="mt-0.5 text-xs text-slate-500"
                >
                    {isTeacher
                        ? "Teacher"
                        : "Student"}
                </p>

                {/* the small stat chips; a student's own details are
                    hidden from a student viewer */}
                <div
                    className="mt-2 flex items-center justify-center gap-1.5"
                >
                    {isTeacher || !hideDetails ? (
                        <>
                            <span
                                className="flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-600"
                            >
                                <UserRound
                                    size={11}
                                />

                                {isTeacher
                                    ? "Teaches"
                                    : "Grade"}{" "}
                                {user.classroom ||
                                    "—"}
                            </span>

                            <span
                                className="flex min-w-0 items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-600"
                            >
                                <span
                                    className="truncate"
                                >
                                    {user.email ||
                                        "No email"}
                                </span>
                            </span>
                        </>
                    ) : (
                        <span
                            className="flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-600"
                        >
                            Details hidden
                        </span>
                    )}
                </div>

            </button>

            {footer && (
                <div
                    className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5 border-t border-slate-100 pt-2.5"
                >
                    {footer}
                </div>
            )}

        </div>
    );
}

export default MemberCard;
