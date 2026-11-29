//Reading a student's marks.
//
//A student's grades are a list of { subject, term1, term2 }, one entry per
//subject the school created in the catalogue (see the server's
//userModels.js), so nothing here names a subject. The mark is per term
//because the school grades twice a year, and a term that has not been
//marked is null rather than 0 -- which is what keeps "not graded" from
//reading as a zero. Every page that shows a mark goes through these, which
//is what keeps the grade editor, the dashboards and the subject pages
//agreeing on what "the student's grade" is.

//The stored grade list, always an array.
export function gradeList(student) {
  return Array.isArray(student?.grades)
    ? student.grades
    : [];
}

//A term is marked when it holds a number. Anything else (null, a cleared
//field) reads as "not marked".
const asMark = (value) =>
  typeof value === "number" ? value : null;

//The two term marks for one subject, each a number or null.
export function termsFor(student, subject) {
  const entry = gradeList(student).find(
    (item) => item.subject === subject
  );

  return {
    term1: asMark(entry?.term1),
    term2: asMark(entry?.term2)
  };
}

//A subject's score: the mean of its marked terms, or null when neither is
//marked (which the callers draw as "Not graded" rather than as a zero).
export function subjectScore(student, subject) {
  const { term1, term2 } = termsFor(student, subject);

  const marks = [term1, term2].filter(
    (mark) => mark !== null
  );

  if (marks.length === 0) {
    return null;
  }

  return (
    marks.reduce((total, mark) => total + mark, 0) /
    marks.length
  );
}

//The subjects the student actually has a mark for, each as
//{ subject, term1, term2, score }, in their stored order. A subject with no
//marked term is left out.
export function gradedSubjects(student) {
  return gradeList(student)
    .map((entry) => {
      const term1 = asMark(entry?.term1);
      const term2 = asMark(entry?.term2);

      const marks = [term1, term2].filter(
        (mark) => mark !== null
      );

      return {
        subject: entry?.subject,
        term1,
        term2,

        score:
          marks.length === 0
            ? null
            : marks.reduce(
                (total, mark) => total + mark,
                0
              ) / marks.length
      };
    })
    .filter((entry) => entry.score !== null);
}

//The mean of the subjects that have a mark, or null when nothing is marked.
//A subject counts once however many of its terms were marked, so a subject
//graded twice does not weigh more than one graded once.
export function gradeAverage(student) {
  const graded = gradedSubjects(student);

  if (graded.length === 0) {
    return null;
  }

  return (
    graded.reduce(
      (total, entry) => total + entry.score,
      0
    ) / graded.length
  );
}
