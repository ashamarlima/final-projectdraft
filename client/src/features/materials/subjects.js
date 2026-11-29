//The lesson library's structural limits.
//
//The subjects themselves used to be listed here (English / Math / Natural
//Sciences) along with mappings to the names the student pages and the grade
//columns used, because the three disagreed. They no longer do: the subject
//catalogue is the single identity, used by the library, the grade editor and
//the student pages alike, so there is no list or mapping to keep in step.
//Pages read it through useSubjects().
//
//What is left are the bounds of a unit and a lesson, which are a property of
//the library's structure rather than of a subject.

//A unit and a lesson are each a whole number from 1 up to these values.
//They have to match MAX_UNIT and MAX_LESSON in the server's materials
//controller, which is where the rule is actually enforced; these drive the
//form's min/max and the messages shown before a request is ever sent.
export const MAX_UNIT = 99;
export const MAX_LESSON = 99;
