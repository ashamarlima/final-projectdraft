//Read the current values out of a form, keyed by each field's `name`.
 
export function readFormValues(form) {
  //Nothing to read is not worth throwing over: the caller gets the same
  //empty object a form with no named fields would produce, so a submit
  //fails on the server's own "this field is required" rather than here.
  if (!form) {
    console.error("No form element provided");

    return {};
  }

  return Object.fromEntries(
    new FormData(form).entries()
  );
}

export default readFormValues;
