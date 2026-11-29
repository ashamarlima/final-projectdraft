import { useMemo, useState } from "react";
import {
    Check,
    Clock,
    Loader2,
    Search,
    UserRound,
    UserX,
    Users,
    X
} from "lucide-react";

import MemberCard from "../../../shared/pop-up-notification/MemberCard";

//One course's roster, in the same window as a class's members: a wide
//dialog with the section's people as profile cards, one search over both
//sections and a name sort.
//
//The difference is what the window is for. A class fills up because an
//admin picks people, so its cards can be removed and students added. A
//course fills up from registrations, so this window answers them: a
//waiting card carries Accept and Deny, an enrolled card can be taken back
//off, and a denied card can be let in again.
//
//The teacher is read-only here -- the course belongs to them, and the
//server would refuse a change anyway -- so their card has no corner button.
//`canAnswer` is false for a viewer who may read the roster but not answer
//it (an admin is not the course's teacher, and the server only lets the
//owner decide).
//a section heading: tinted icon, name and its own count
function SectionHead({ icon: Icon, tint, title, count, children }) {
    return (
        <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
                <div
                    className={`flex h-8 w-8 items-center justify-center rounded-lg ${tint}`}
                >
                    <Icon size={16} />
                </div>

                <h3 className="text-sm font-bold text-slate-900">
                    {title}

                    <span className="ml-1.5 font-medium text-slate-400">
                        ({count})
                    </span>
                </h3>
            </div>

            {children}
        </div>
    );
}

function CourseRosterPopup({
    course,
    deciding,
    onDecide,
    onShowDetail,
    onClose,
    canAnswer = true
}) {
    //the search term filters every section in memory, and the sort orders
    //each by name -- the same controls as the class window
    const [term, setTerm] = useState("");

    //A–Z is the default, matching how the class rosters are read
    const [order, setOrder] = useState("az");

    const enrollments = useMemo(
        () =>
            Array.isArray(course.enrollments)
                ? course.enrollments
                : [],
        [course]
    );

    const counts = useMemo(
        () =>
            enrollments.reduce(
                (totals, enrollment) => {
                    const status =
                        enrollment.status || "pending";

                    totals[status] =
                        (totals[status] || 0) + 1;

                    return totals;
                },
                {
                    approved: 0,
                    pending: 0,
                    denied: 0
                }
            ),
        [enrollments]
    );

    //the teacher who owns the course: the card has nothing to change, so
    //it is drawn only when the list carries a populated teacher
    const teacher =
        course.teacher && typeof course.teacher === "object"
            ? course.teacher
            : null;

    const byName = (first, second) => {
        const a = (first.name || "").toLowerCase();
        const b = (second.name || "").toLowerCase();

        return order === "az"
            ? a.localeCompare(b)
            : b.localeCompare(a);
    };

    const matches = (student) => {
        const query = term.trim().toLowerCase();

        if (!query) {
            return true;
        }

        return [student?.name, student?.email, student?.phone]
            .filter(Boolean)
            .some((value) =>
                String(value).toLowerCase().includes(query)
            );
    };

    //The rows of one status, searched and sorted. The student rides along
    //on the enrollment because the answer actions need the row itself.
    const rowsFor = (status) =>
        enrollments
            .filter(
                (enrollment) =>
                    (enrollment.status || "pending") ===
                        status && matches(enrollment.student)
            )
            .sort((first, second) =>
                byName(first.student, second.student)
            );

    const approvedRows = rowsFor("approved");
    const pendingRows = rowsFor("pending");
    const deniedRows = rowsFor("denied");

    const isBusy = (enrollment) =>
        deciding ===
        `${course._id}:${
            enrollment.student?._id || enrollment.student
        }`;

    //taking an enrolled student back off the course: the same answer the
    //old row window asked for, now asked from the card's corner button
    const removeFromCourse = (enrollment) => {
        if (
            !window.confirm(
                `Remove ${
                    enrollment.student?.name ||
                    "this student"
                } from ${course.name}?`
            )
        ) {
            return;
        }

        onDecide(enrollment, "denied");
    };

    //the answer buttons inside a card: one tick to let a student in, one
    //cross to keep them out
    const answerButtons = (enrollment, { accept, deny }) => (
        <>
            {accept && (
                <button
                    type="button"
                    onClick={() =>
                        onDecide(enrollment, "approved")
                    }
                    disabled={isBusy(enrollment)}
                    className="crm-btn crm-btn-sm crm-btn-success"
                >
                    {isBusy(enrollment) ? (
                        <Loader2
                            size={14}
                            className="animate-spin"
                        />
                    ) : (
                        <Check size={14} />
                    )}

                    Accept
                </button>
            )}

            {deny && (
                <button
                    type="button"
                    onClick={() => {
                        if (
                            !window.confirm(
                                `Remove ${
                                    enrollment.student?.name ||
                                    "this student"
                                } from ${course.name}?`
                            )
                        ) {
                            return;
                        }

                        onDecide(enrollment, "denied");
                    }}
                    disabled={isBusy(enrollment)}
                    className="crm-btn crm-btn-sm crm-btn-danger"
                >
                    {isBusy(enrollment) ? (
                        <Loader2
                            size={14}
                            className="animate-spin"
                        />
                    ) : (
                        <UserX size={14} />
                    )}

                    Deny
                </button>
            )}
        </>
    );

    return (
        <div className="crm-overlay crm-overlay-wide">

            <div
                role="dialog"
                aria-modal="true"
                aria-label={`${course.name} roster`}
                className="crm-modal crm-modal-wide"
            >

                <div className="crm-modal-head crm-modal-wide-head">

                    <div>

                        <h2 className="crm-modal-title">
                            {course.name}
                        </h2>

                        <p className="crm-page-subtitle">
                            Course ·{" "}
                            {counts.approved}{" "}
                            {counts.approved === 1
                                ? "student"
                                : "students"}{" "}
                            · {counts.pending} waiting
                            {counts.denied > 0
                                ? ` · ${counts.denied} denied`
                                : ""}
                        </p>

                    </div>

                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close"
                        className="crm-modal-close"
                    >
                        <X size={22} />
                    </button>

                </div>


                <div className="crm-modal-body space-y-6 text-left">

                    {/* search + sort, shared by every section */}
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">

                        <div className="relative w-full sm:flex-1">
                            <Search
                                size={18}
                                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                            />

                            <input
                                type="search"
                                value={term}
                                onChange={(event) =>
                                    setTerm(
                                        event.target.value
                                    )
                                }
                                placeholder="Search by name or email"
                                aria-label="Search members"
                                className="crm-input pl-10"
                            />
                        </div>

                        <select
                            value={order}
                            onChange={(event) =>
                                setOrder(
                                    event.target.value
                                )
                            }
                            aria-label="Sort members"
                            className="crm-select w-full sm:w-40"
                        >
                            <option value="az">
                                Name A–Z
                            </option>

                            <option value="za">
                                Name Z–A
                            </option>
                        </select>

                    </div>


                    {/* the teacher who owns the course */}
                    <section>

                        <SectionHead
                            icon={UserRound}
                            tint="bg-blue-50 text-blue-600"
                            title="Teacher"
                            count={teacher ? 1 : 0}
                        />

                        {!teacher ? (
                            <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-400">
                                This course has no teacher on
                                record.
                            </div>
                        ) : (
                            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                                <MemberCard
                                    key={teacher._id}
                                    user={teacher}
                                    role="teacher"
                                    canRemove={false}
                                    busy={false}
                                    hideDetails={false}
                                    onShowDetail={() =>
                                        onShowDetail({
                                            ...teacher,
                                            role: "teacher"
                                        })
                                    }
                                />
                            </div>
                        )}

                    </section>


                    {/* the students the teacher approved */}
                    <section>

                        <SectionHead
                            icon={Users}
                            tint="bg-violet-50 text-violet-600"
                            title="Students"
                            count={counts.approved}
                        />

                        {approvedRows.length === 0 ? (
                            <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-400">
                                {term
                                    ? "No one matches the search."
                                    : "No student on this course yet."}
                            </div>
                        ) : (
                            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                                {approvedRows.map(
                                    (enrollment) => (
                                        <MemberCard
                                            key={
                                                enrollment
                                                    .student
                                                    ?._id
                                            }
                                            user={
                                                enrollment.student
                                            }
                                            role="student"
                                            canRemove={canAnswer}
                                            busy={isBusy(
                                                enrollment
                                            )}
                                            hideDetails={false}
                                            onRemove={() =>
                                                removeFromCourse(
                                                    enrollment
                                                )
                                            }
                                            onShowDetail={() =>
                                                onShowDetail({
                                                    ...enrollment.student,
                                                    role: "student"
                                                })
                                            }
                                        />
                                    )
                                )}
                            </div>
                        )}

                    </section>


                    {/* the registrations still waiting on an answer; the
                        only section whose cards carry actions of their
                        own */}
                    <section>

                        <SectionHead
                            icon={Clock}
                            tint="bg-amber-50 text-amber-600"
                            title="Waiting requests"
                            count={counts.pending}
                        />

                        {pendingRows.length === 0 ? (
                            <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-400">
                                {term
                                    ? "No one matches the search."
                                    : "No one is waiting to join this course."}
                            </div>
                        ) : (
                            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                                {pendingRows.map((enrollment) => (
                                    <MemberCard
                                        key={
                                            enrollment.student?._id
                                        }
                                        user={enrollment.student}
                                        role="student"
                                        canRemove={false}
                                        busy={isBusy(enrollment)}
                                        hideDetails={false}
                                        footer={
                                            canAnswer
                                                ? answerButtons(
                                                      enrollment,
                                                      {
                                                          accept: true,
                                                          deny: true
                                                      }
                                                  )
                                                : null
                                        }
                                        onShowDetail={() =>
                                            onShowDetail({
                                                ...enrollment.student,
                                                role: "student"
                                            })
                                        }
                                    />
                                ))}
                            </div>
                        )}

                    </section>


                    {/* the ones turned away, kept in view so the owner can
                        change their mind without the student having to
                        register again */}
                    {counts.denied > 0 &&
                        (!term.trim() ||
                            deniedRows.length > 0) && (
                        <section>

                            <SectionHead
                                icon={UserX}
                                tint="bg-slate-100 text-slate-500"
                                title="Denied"
                                count={counts.denied}
                            />

                            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                                {deniedRows.map((enrollment) => (
                                    <MemberCard
                                        key={
                                            enrollment.student?._id
                                        }
                                        user={enrollment.student}
                                        role="student"
                                        canRemove={false}
                                        busy={isBusy(enrollment)}
                                        hideDetails={false}
                                        footer={
                                            canAnswer
                                                ? answerButtons(
                                                      enrollment,
                                                      {
                                                          accept: true
                                                      }
                                                  )
                                                : null
                                        }
                                        onShowDetail={() =>
                                            onShowDetail({
                                                ...enrollment.student,
                                                role: "student"
                                            })
                                        }
                                    />
                                ))}
                            </div>

                        </section>
                    )}

                </div>

            </div>

        </div>
    );
}

export default CourseRosterPopup;
