//Load the subject catalogue once, for the pages that list subjects.
//
//The catalogue is the source of truth for which subjects exist, so the
//lesson library's tabs, the grade editor's fields, the student sidebar and
//the Learn page all read it from here instead of carrying their own list.
//An admin adding a subject is then all it takes for it to appear in every
//one of them.

import {
    useCallback,
    useEffect,
    useMemo,
    useState
} from "react";

import { getSubjects } from "./subjectsAPI";

function useSubjects() {
    const [subjects, setSubjects] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const load = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            setSubjects(await getSubjects());
        } catch (err) {
            setError(
                err.message ||
                    "Unable to load the subjects"
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        //defer so the effect body performs no synchronous state updates
        //(load calls setLoading)
        const timeoutId = setTimeout(() => {
            load();
        }, 0);

        return () => clearTimeout(timeoutId);
    }, [load]);

    //the names alone, which is what most callers want: the library and the
    //grade editor deal in names, and a subject's terms are only read by the
    //page that shows one
    const names = useMemo(
        () => subjects.map((subject) => subject.name),
        [subjects]
    );

    return {
        subjects,
        names,
        loading,
        error,
        reload: load
    };
}

export default useSubjects;
