import { useEffect, useRef, useState } from "react";
import {
  Bot,
  Loader2,
  Send
} from "lucide-react";
import { askMaterialQuestion } from "./materialsAPI";
import AiMarkdown
    from "../../shared/markdown/AiMarkdown";

//A chat assistant grounded in one lesson's text.
//
//The lesson text stays on the server: this sends the question and shows the
//answer that was written from the lesson, so a student cannot read the
//stored text out of the browser.
//
//The markup is the same light chat the notes assistant uses, so it shares
//the `note-chat-*` classes rather than defining a second copy.
function LessonAIChat({ material }) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const messagesEndRef = useRef(null);

  //the question box is uncontrolled: its value is read when the form is
  //submitted, so typing does not re-render the conversation
  const inputRef = useRef(null);

  //keep the newest message in view
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: "smooth"
    });
  }, [messages, loading, error]);

  const handleSubmit = async (e) => {
    e.preventDefault();

    const question = (
      inputRef.current?.value || ""
    ).trim();

    if (!question || loading) {
      return;
    }

    //clear the box as soon as the question has been taken
    inputRef.current.value = "";

    setError("");

    setMessages((current) => [
      ...current,
      { role: "student", content: question }
    ]);

    setLoading(true);

    try {
      const answer = await askMaterialQuestion(
        material._id,
        question
      );

      setMessages((current) => [
        ...current,
        { role: "assistant", content: answer }
      ]);

    } catch (err) {
      setError(
        err.message ||
          "The AI assistant is currently unavailable"
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">

      {/* Messages */}
      <div className="note-chat-log">

        {messages.length === 0 && !loading && (
          <div className="note-chat-empty">
            <Bot
              size={38}
              className="note-panel-icon"
            />

            <p className="note-panel-text">
              Ask anything about this lesson.
            </p>

            <p className="stu-hint mt-1">
              Answers come from this lesson's own text,
              and fall back to general knowledge when the
              lesson does not cover the question.
            </p>
          </div>
        )}

        {messages.map((chatMessage, index) => (
          <div
            key={index}
            className={
              chatMessage.role === "student"
                ? "note-chat-row note-chat-row-student"
                : "note-chat-row note-chat-row-assistant"
            }
          >
            <div
              className={
                chatMessage.role === "student"
                  ? "note-chat-bubble note-chat-bubble-student"
                  : "note-chat-bubble note-chat-bubble-assistant"
              }
            >
              <AiMarkdown
                className="note-chat-text"
                text={chatMessage.content}
              />
            </div>
          </div>
        ))}

        {loading && (
          <div className="note-chat-row note-chat-row-assistant">
            <div className="note-chat-typing">
              <Loader2
                size={15}
                className="animate-spin"
              />

              <span className="text-sm">
                Reading this lesson...
              </span>
            </div>
          </div>
        )}

        {error && (
          <div className="stu-alert-error">
            <p className="text-sm">{error}</p>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <form
        onSubmit={handleSubmit}
        className="note-chat-form"
      >
        <input
          ref={inputRef}
          type="text"
          defaultValue=""
          placeholder="Ask a question about this lesson..."
          maxLength={1000}
          disabled={loading}
          required
          className="note-chat-input"
        />

        <button
          type="submit"
          disabled={loading}
          className="note-chat-send"
        >
          <Send size={16} />

          <span className="hidden sm:inline">
            Send
          </span>
        </button>
      </form>

    </div>
  );
}

export default LessonAIChat;
