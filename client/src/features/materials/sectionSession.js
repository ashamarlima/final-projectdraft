//Per-question chat conversations, kept in sessionStorage.
//
//A lesson's click targets are shared by everyone, but a conversation about
//one question belongs to the student in front of the browser. Keeping it in
//sessionStorage means it survives switching tabs or opening the full-screen
//viewer, and disappears when the tab closes -- no server-side transcript is
//created.

const CHAT_PREFIX = "smartedu:section-chat";
const OPEN_PREFIX = "smartedu:open-section";
const PANEL_SIZE_KEY = "smartedu:section-panel-size";
const MAX_MESSAGES = 40;

function storage() {
  try {
    return window.sessionStorage;
  } catch {
    //private mode or a storage-blocking setting: the chat still works for
    //this mount, it simply is not remembered
    return null;
  }
}

function chatKey(materialId, sectionId) {
  return `${CHAT_PREFIX}:${materialId}:${sectionId}`;
}

function validMessages(value) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter(
      (message) =>
        message &&
        (message.role === "student" ||
          message.role === "assistant") &&
        typeof message.text === "string"
    )
    .map((message) => ({
      role: message.role,
      text: message.text
    }))
    .slice(-MAX_MESSAGES);
}

export function readSectionChat(materialId, sectionId) {
  const store = storage();

  if (!store) {
    return [];
  }

  try {
    return validMessages(
      JSON.parse(
        store.getItem(chatKey(materialId, sectionId)) ||
          "[]"
      )
    );
  } catch {
    return [];
  }
}

export function writeSectionChat(
  materialId,
  sectionId,
  messages
) {
  const store = storage();

  if (!store) {
    return;
  }

  try {
    store.setItem(
      chatKey(materialId, sectionId),
      JSON.stringify(
        validMessages(messages)
      )
    );
  } catch {
    //quota/full storage: nothing to do, the conversation is still on screen
  }
}

export function readOpenSection(materialId) {
  const store = storage();

  if (!store) {
    return "";
  }

  try {
    return (
      store.getItem(
        `${OPEN_PREFIX}:${materialId}`
      ) || ""
    );
  } catch {
    return "";
  }
}

export function writeOpenSection(materialId, sectionId) {
  const store = storage();

  if (!store) {
    return;
  }

  try {
    store.setItem(
      `${OPEN_PREFIX}:${materialId}`,
      sectionId
    );
  } catch {
    //see above
  }
}

//The assistant panel's last user-chosen size. Stored separately from the
//open question so changing question, or switching lesson tabs, keeps the
//reader's workspace the way the student arranged it.
export function readSectionPanelSize() {
  const store = storage();

  if (!store) {
    return null;
  }

  try {
    const value = JSON.parse(
      store.getItem(PANEL_SIZE_KEY) || "null"
    );

    if (
      !value ||
      typeof value.width !== "number" ||
      typeof value.height !== "number" ||
      value.width <= 0 ||
      value.height <= 0
    ) {
      return null;
    }

    return {
      width: Math.round(value.width),
      height: Math.round(value.height)
    };
  } catch {
    return null;
  }
}

export function writeSectionPanelSize({ width, height }) {
  const store = storage();

  if (!store) {
    return;
  }

  try {
    store.setItem(
      PANEL_SIZE_KEY,
      JSON.stringify({
        width: Math.round(width),
        height: Math.round(height)
      })
    );
  } catch {
    //see above
  }
}

export function clearOpenSection(materialId, sectionId) {
  const store = storage();

  if (!store) {
    return;
  }

  try {
    const key = `${OPEN_PREFIX}:${materialId}`;

    if (store.getItem(key) === sectionId) {
      store.removeItem(key);
    }
  } catch {
    //see above
  }
}
