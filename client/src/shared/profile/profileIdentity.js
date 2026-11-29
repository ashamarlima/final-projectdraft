const ROLE_LABELS = {
    admin: "Administrator",
    teacher: "Teacher",
    student: "Student"
};

//The role as it reads on a profile, never the raw enum.
export function profileRoleLabel(role) {
    return ROLE_LABELS[role] || "Member";
}

//A stable, social-style handle without adding a database column: an email
//prefix when the account has one, otherwise the name compacted down.
export function profileHandle(user) {
    const source = String(
        user?.username ||
            user?.email?.split("@")[0] ||
            user?.name ||
            "member"
    );

    const handle = source
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, "")
        .replace(/^[._-]+|[._-]+$/g, "")
        .slice(0, 24);

    return handle || "member";
}

//"Sep 2026" when the account carries its creation date; empty otherwise,
//so callers can leave the joined line out rather than invent one.
export function profileJoined(user) {
    if (!user?.createdAt) {
        return "";
    }

    const date = new Date(user.createdAt);

    if (Number.isNaN(date.getTime())) {
        return "";
    }

    return new Intl.DateTimeFormat("en", {
        month: "short",
        year: "numeric"
    }).format(date);
}

//The place line: the student's actual classroom first, then their grade,
//then the school for an account with neither.
export function profileLocation(user) {
    if (user?.className) {
        return `Classroom ${user.className}`;
    }

    if (user?.role !== "admin" && user?.classroom) {
        return `Grade ${user.classroom}`;
    }

    return "SmartEdu School";
}
