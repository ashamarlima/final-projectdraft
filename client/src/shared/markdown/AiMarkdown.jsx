import { useMemo } from "react";

//Render the assistant's answer as formatted text.
//
//The model writes plain markdown: **bold**, *italics*, `code`, "- " bullet
//lines, numbered steps and the occasional ## heading. This turns exactly
//that subset into React elements.
//
//No markdown library and no dangerouslySetInnerHTML: the parse is a few
//regular expressions over the text and every node is constructed by hand,
//so a model that prints something unexpected cannot inject markup. It
//degrades quietly too -- a stray asterisk is text, not an error.
//
//The theme lives in the caller: the className given here is passed
//straight through (each chat styles `ai-text` or `note-chat-text`), and
//the nested classes -- md-para, md-head, md-list, md-item, md-bullet,
//md-number, md-code -- are themed per chat in ai.css and notes.css.

//Turn one run of inline markdown into nodes: **bold**, *italics* and
//`code`. An unmatched marker stays literal text.
function inlineNodes(text, keyBase) {
  const nodes = [];

  const pattern =
    /\*\*([^*]+)\*\*|\*([^*]+)\*|`([^`]+)`/g;

  let last = 0;
  let key = 0;

  let match;

  while ((match = pattern.exec(text))) {
    if (match.index > last) {
      nodes.push(text.slice(last, match.index));
    }

    key += 1;

    if (match[1] !== undefined) {
      nodes.push(
        <strong key={`b-${keyBase}-${key}`}>
          {match[1]}
        </strong>
      );
    } else if (match[2] !== undefined) {
      nodes.push(
        <em key={`i-${keyBase}-${key}`}>
          {match[2]}
        </em>
      );
    } else {
      nodes.push(
        <code
          key={`c-${keyBase}-${key}`}
          className="md-code"
        >
          {match[3]}
        </code>
      );
    }

    last = pattern.lastIndex;
  }

  if (last < text.length) {
    nodes.push(text.slice(last));
  }

  return nodes;
}

//tip of a bullet row: a dot for unordered lists, the step number for
//ordered ones
function itemMarker(list, index, keyBase) {
  if (list.ordered) {
    return (
      <span
        key={`n-${keyBase}-${index}`}
        aria-hidden="true"
        className="md-number"
      >
        {index + 1}.
      </span>
    );
  }

  return (
    <span
      key={`d-${keyBase}-${index}`}
      aria-hidden="true"
      className="md-bullet"
    />
  );
}

//flush one pending list into blocks
function closeList(blocks, list, keyBase) {
  if (!list || list.items.length === 0) {
    return;
  }

  const id = blocks.length;

  blocks.push(
    <ul
      key={`l-${keyBase}-${id}`}
      className={`md-list ${
        list.ordered
          ? "md-list-ordered"
          : ""
      }`}
    >
      {list.items.map((item, index) => (
        <li
          key={`li-${keyBase}-${id}-${index}`}
          className="md-item"
        >
          {itemMarker(list, index, keyBase)}

          <span>
            {inlineNodes(
              item,
              `${keyBase}-${id}-${index}`
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

//flush one pending paragraph into blocks. A paragraph is any run of
//non-blank, non-bullet, non-heading lines, joined back with spaces.
function closeParagraph(blocks, paragraph, keyBase) {
  if (paragraph.length === 0) {
    return;
  }

  const id = blocks.length;

  blocks.push(
    <p
      key={`p-${keyBase}-${id}`}
      className="md-para"
    >
      {inlineNodes(
        paragraph.join(" "),
        `${keyBase}-p-${id}`
      )}
    </p>
  );

  paragraph.length = 0;
}

//A state machine over the lines: a blank line closes whatever is open, a
//heading is its own block, either kind of marker starts a list that
//consecutive markers keep growing, and everything else accumulates into a
//paragraph.
function parseBlocks(text) {
  const blocks = [];

  const paragraph = [];
  let list = null;

  const closeAll = () => {
    closeList(blocks, list, "");
    closeParagraph(blocks, paragraph, "");

    list = null;
  };

  for (const line of String(text ?? "").split(
    /\r?\n/
  )) {
    if (line.trim() === "") {
      closeAll();

      continue;
    }

    const heading =
      /^(#{1,4})\s+(.*)$/.exec(line);

    const bullet = /^\s*[-*•]\s+(.*)$/.exec(
      line
    );

    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(
      line
    );

    if (heading) {
      closeAll();

      blocks.push(
        <p
          key={`h-${blocks.length}`}
          className="md-head"
        >
          {inlineNodes(
            heading[2],
            `h-${blocks.length}`
          )}
        </p>
      );

    } else if (bullet || numbered) {
      closeParagraph(blocks, paragraph, "");

      const isOrdered = Boolean(numbered);

      //a switch between the two kinds ends the old list
      if (list && list.ordered !== isOrdered) {
        closeList(blocks, list, "");
        list = null;
      }

      if (!list) {
        list = { ordered: isOrdered, items: [] };
      }

      list.items.push(
        (bullet || numbered)[1]
      );

    } else {
      //a plain line ends any open list: the sentence below the steps
      //must not become the last step
      if (list) {
        closeList(blocks, list, "");
        list = null;
      }

      paragraph.push(line.trim());
    }
  }

  closeAll();

  return blocks;
}

function AiMarkdown({ text, className = "" }) {
  //the parse depends only on the text, so a message never re-renders its
  //nodes just because the chat around it changed
  const content = useMemo(
    () => parseBlocks(text),
    [text]
  );

  return (
    <div className={className}>
      {content}
    </div>
  );
}

export default AiMarkdown;
