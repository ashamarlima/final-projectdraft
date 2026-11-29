//The course catalogue, and the courses the signed-in student was approved
//into.
//
//A course's lesson PDFs open on the same subject page as the catalogue's,
//but a course name is not in the catalogue: without this list the Learn
//tabs could not offer it, and the subject page could not say whose course
//it is showing.
//
//Only `approved` counts. The server scopes a student's lesson list to the
//courses they were approved into, so a tab built from a pending or denied
//registration would open a page with nothing behind it.
//
//The whole course catalogue is one request, and the dashboard, the subject
//page, the grade page and the admin grade editor all ask for it, so the
//answer is cached for the page load: one fetch serves every caller, and
//`refresh` drops the cache when an approval may have changed.

import {
    useCallback,
    useEffect,
    useMemo,
    useState
} from "react";

import { getCourseCatalogue } from "./subjectsAPI";

//shared by every hook instance on the page: the course catalogue once
//fetched, and the request still in flight
let cachedCourses = null;
let inFlight = null;

function loadCourses() {
    if (cachedCourses) {
        return Promise.resolve(cachedCourses);
    }

    if (!inFlight) {
        inFlight = getCourseCatalogue()
            .then((courses) => {
                cachedCourses = courses || [];

                return cachedCourses;
            })
            .finally(() => {
                //a failed request is not cached: the next mount tries
                //again rather than reusing the rejection
                inFlight = null;
            });
    }

    return inFlight;
}

//Every course a teacher posted, whichever student is signed in. An admin
//reads all of them (the grade editor offers them); a student reads the
//same list and filters it to their own registrations below.
export function useCourseCatalogue() {
    const [courses, setCourses] = useState(
        cachedCourses || []
    );

    const [loading, setLoading] = useState(
        !cachedCourses
    );

    const [error, setError] = useState("");

    //bumped by `refresh`, which is what makes the effect run again
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let cancelled = false;

        //defer so the effect body performs no synchronous state updates
        const timeoutId = setTimeout(() => {
            setLoading(!cachedCourses);

            loadCourses()
                .then((list) => {
                    if (cancelled) {
                        return;
                    }

                    setCourses(list);
                    setError("");
                })
                .catch((courseError) => {
                    if (cancelled) {
                        return;
                    }

                    setError(
                        courseError.message ||
                            "Unable to load your courses"
                    );
                })
                .finally(() => {
                    if (!cancelled) {
                        setLoading(false);
                    }
                });
        }, 0);

        return () => {
            cancelled = true;
            clearTimeout(timeoutId);
        };
    }, [attempt]);

    //the shared cache goes first, so the refetch really asks the server
    const refresh = useCallback(() => {
        cachedCourses = null;
        inFlight = null;

        setAttempt((current) => current + 1);
    }, []);

    return {
        courses,
        loading,
        error,
        refresh
    };
}

function useApprovedCourses() {
    const {
        courses: catalogue,
        loading,
        error,
        refresh
    } = useCourseCatalogue();

    //only an approved registration counts: a pending or denied one has no
    //lessons behind it
    const courses = useMemo(
        () =>
            catalogue.filter(
                (course) =>
                    course.myEnrollment === "approved"
            ),
        [catalogue]
    );

    const names = useMemo(
        () =>
            courses
                .map((course) => course.name)
                .filter(Boolean),
        [courses]
    );

    return {
        courses,
        allCourses: catalogue,
        names,
        loading,
        error,
        refresh
    };
}

export default useApprovedCourses;
