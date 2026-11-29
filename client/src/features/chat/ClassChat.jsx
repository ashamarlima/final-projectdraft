import {
    ArrowLeft,
    BookOpen,
    Search,
    Send,
    Users
} from "lucide-react";

import {
    useCallback,
    useEffect,
    useRef,
    useState
} from "react";

import {
    fetchClassMessages,
    fetchClasses,
    fetchMyClasses,
    sendClassMessage
} from "../users/userAPI";

import {
    fetchCourseMessages,
    sendCourseMessage
} from "./courseChatAPI";

import {
    getCourseCatalogue,
    getTeachingSubjects
} from "../subjects/subjectsAPI";

//how often the OPEN room is refetched, and how often the inbox rows
//refresh while the list is being read (a lighter cadence, since a list
//of rooms is a glance, not a conversation)
const ROOM_POLL_MS = 3000;
const INBOX_POLL_MS = 10000;

//the last-read marker of one room, per account, kept on this device:
//unread = messages that arrived after it. The server holds no read
//state, so the badge resets if the browser storage is cleared -- which
//is the same trade a real messenger makes when you log out.
const lastReadKey = (userId, roomId) =>
    `chat-read-${userId}-${roomId}`;

//when a room was last open: an ISO string or null (never opened)
const readMarker = (userId, roomId) =>
    localStorage.getItem(lastReadKey(userId, roomId));

const markRoomRead = (userId, roomId) => {
    localStorage.setItem(
        lastReadKey(userId, roomId),
        new Date().toISOString()
    );
};

//"4 minutes ago" / "Yesterday" / "9:40 AM" / "Mon 12" -- the little
//timestamps a messenger list shows beside each row
function formatChatTime(isoString) {
    const date = new Date(isoString);

    if (Number.isNaN(date.getTime())) {
        return "";
    }

    const now = new Date();

    const seconds = (now - date) / 1000;

    if (seconds < 60) {
        return "Just now";
    }

    if (seconds < 3600) {
        const minutes = Math.floor(seconds / 60);

        return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
    }

    const sameDay =
        date.toDateString() === now.toDateString();

    if (sameDay) {
        return date.toLocaleTimeString([], {
            hour: "numeric",
            minute: "2-digit"
        });
    }

    const yesterday = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() - 1
    );

    if (date.toDateString() === yesterday.toDateString()) {
        return "Yesterday";
    }

    return date.toLocaleDateString([], {
        month: "short",
        day: "numeric"
    });
}

//a pastel bubble per member, hashed off the name so the same person is
//always the same colour in every class -- the screenshot's pastel
//avatar circles, filled with the member's initial or photo
const avatarBase = (name) => {
    let hash = 0;

    for (const character of String(name || "")) {
        hash = (hash + character.charCodeAt(0)) % 360;
    }

    return `hsl(${hash} 70% 90%)`;
};

//Course rooms come from the same Subject rows the teaching page uses.
//A teacher sees every course they own; a student sees only courses where
//their enrollment was approved. The room shape matches a class room
//closely enough that the inbox, polling and message log are shared.
async function loadCourseRooms(user) {
    if (user?.role === "teacher") {
        const courses = await getTeachingSubjects();

        return courses.map((course) => ({
            _id: course._id,
            name: course.name,
            kind: "course",
            teacher:
                course.teacher &&
                typeof course.teacher === "object"
                    ? course.teacher
                    : user,
            students: (course.enrollments || [])
                .filter(
                    (enrollment) =>
                        enrollment.status === "approved" &&
                        enrollment.student
                )
                .map((enrollment) => enrollment.student)
        }));
    }

    const courses = await getCourseCatalogue();

    return courses
        .filter(
            (course) =>
                user?.role === "admin" ||
                course.myEnrollment === "approved"
        )
        .map((course) => ({
            _id: course._id,
            name: course.name,
            kind: "course",
            teacher: course.teacher || null,
            students: []
        }));
}

//Chat has two room families: one room per assigned class (one per Class
//document, e.g. '12A3') and one room per teacher course. The page opens
//on the INBOX -- one row per chat, showing the roster's faces, each
//room's last message, how long ago it arrived, how many messages are
//unread -- and tapping a row opens that room.
//
//The room list is role-dependent: a teacher or student belongs to the
//classes on their roster, or to their own/approved teacher courses. An
//admin may enter any class. The server refuses a room the account is not
//a member of, so the list can never offer one; every open re-proves
//membership again inside the chat read.
function ClassChat({ user, mode = "class" }) {
    const isCourse = mode === "course";
    //list view (the inbox) vs an open room
    const [rooms, setRooms] = useState([]);

    const [roomsLoading, setRoomsLoading] =
        useState(true);

    const [error, setError] = useState("");

    //teacher-only name search over the rooms in this family
    const [search, setSearch] = useState("");

    const openRoomIdRef = useRef(null);

    const [openRoomId, setOpenRoomId] =
        useState(null);

    //the open room's own header object
    const [openRoom, setOpenRoom] = useState(null);

    const [messages, setMessages] = useState([]);

    const [loading, setLoading] = useState(false);

    const [sending, setSending] = useState(false);

    //last message of each room, roomId -> message, and unread count
    //roomId -> count. Both rebuilt from the same per-room reads.
    const [lastMessages, setLastMessages] =
        useState({});

    const [unread, setUnread] = useState({});

    //the message box is uncontrolled: its value is read when the form
    //is submitted, so typing does not re-render the whole chat
    const inputRef = useRef(null);

    const messagesEndRef = useRef(null);

    //the identity fields the effects and callbacks care about, hoisted
    //so dependency arrays can name plain values rather than optional
    //chains into a prop the compiler reads as the whole object
    const userId = user?._id;

    const isAdmin = user?.role === "admin";

    //the roster of every chat this account may enter. An admin has no
    //roster and reads the whole school's list; everyone else reads the
    //classes that list them.
    useEffect(() => {
        let cancelled = false;

        //roomsLoading starts true and only ever turns false below, so
        //there is no synchronous reset here for the hooks rule to reject
        const roomList = isCourse
            ? loadCourseRooms(user)
            : isAdmin
                ? fetchClasses().then(
                    (body) => body.data || []
                )
                : fetchMyClasses();

        roomList
            .then((data) => {
                if (cancelled) return;

                setRooms(data);

                setError("");
            })
            .catch((roomsError) => {
                console.error(
                    "Room list error:",
                    roomsError
                );

                if (!cancelled) {
                    setError(
                        isCourse
                            ? "Could not load your course chats"
                            : "Could not load your assigned classes"
                    );
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setRoomsLoading(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [userId, isAdmin, isCourse, user]);

    //Read ONE room's recent messages, and fold the result into the
    //inbox's own state: the newest message becomes the row's preview,
    //and everything newer than the read marker becomes its unread
    //count. Called for a row refresh while the list is open, and by the
    //poller while a room is open (the poller then also advances the
    //read marker, because the conversation is visibly being read).
    const readRoom = useCallback(
        async (room, isTheOpenRoom) => {
            try {
                const data = isCourse
                    ? await fetchCourseMessages(room._id)
                    : await fetchClassMessages(room._id);

                if (data.room) {
                    const roomMessages =
                        data.messages || [];

                    const newest =
                        roomMessages[
                            roomMessages.length - 1
                        ];

                    setLastMessages((current) => ({
                        ...current,
                        [room._id]: newest
                    }));

                    if (isTheOpenRoom) {
                        setMessages(roomMessages);

                        markRoomRead(
                            userId,
                            room._id
                        );

                        setUnread((current) => ({
                            ...current,
                            [room._id]: 0
                        }));

                        setLoading(false);
                    } else {
                        //A room opened before (or never opened yet) counts
                        //its unread from the marker, or from the epoch when
                        //there is none: messages that arrived before the
                        //first visit are still unreads -- which is the
                        //point of a badge.
                        const marker =
                            readMarker(
                                userId,
                                room._id
                            ) ||
                            new Date(0).toISOString();

                        const unreadCount =
                            roomMessages.filter(
                                (message) =>
                                    new Date(
                                        message.createdAt
                                    ) > new Date(marker) &&
                                    message.sender?._id !==
                                        userId
                            ).length;

                        setUnread((current) => ({
                            ...current,
                            [room._id]: unreadCount
                        }));
                    }
                }
            } catch (roomError) {
                console.error(
                    "Room read error:",
                    roomError
                );

                if (isTheOpenRoom) {
                    setError(
                        "The class chat is currently unavailable"
                    );
                }
            }
        },
        [userId, isCourse]
    );

    //refresh every row while the inbox is open, and refresh again a
    //little while the inbox stays open, so a just-arrived message
    //moves its row without leaving the screen
    useEffect(() => {
        if (rooms.length === 0 || openRoomId) {
            return;
        }

        let cancelled = false;

        rooms.forEach((room) => readRoom(room, false));

        const intervalId = setInterval(() => {
            rooms.forEach((room) => {
                if (!cancelled) {
                    readRoom(room, false);
                }
            });
        }, INBOX_POLL_MS);

        return () => {
            cancelled = true;

            clearInterval(intervalId);
        };
    }, [
        rooms,
        openRoomId,
        readRoom
    ]);

    //poll the OPEN room only, and re-run when the selection changes so
    //switching rooms is a fresh read rather than a merged one (openChat
    //and backToInbox already reset the log, so there is no reset here).
    //While a room is open its messages are being seen, so each poll also
    //moves the read marker and clears the row's badge.
    useEffect(() => {
        openRoomIdRef.current = openRoomId;

        if (!openRoomId) {
            return;
        }

        const poll = async () => {
            const room = rooms.find(
                (candidate) =>
                    String(candidate._id) ===
                    String(openRoomIdRef.current)
            );

            if (room) {
                await readRoom(room, true);
            }
        };

        poll();

        const intervalId = setInterval(
            poll,
            ROOM_POLL_MS
        );

        return () => {
            clearInterval(intervalId);
        };
    }, [
        openRoomId,
        rooms,
        readRoom
    ]);

    //scroll to the newest message of the open room
    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({
            behavior: "smooth"
        });
    }, [messages]);

    const handleSubmit = async (e) => {
        e.preventDefault();

        const currentMessage =
            (inputRef.current?.value || "").trim();

        if (
            !currentMessage ||
            sending ||
            !openRoomId
        ) {
            return;
        }

        //clear the box as soon as the text has been taken
        inputRef.current.value = "";

        setSending(true);

        setError("");

        try {
            const saved = isCourse
                ? await sendCourseMessage(
                    openRoomId,
                    currentMessage
                )
                : await sendClassMessage(
                    openRoomId,
                    currentMessage
                );

            if (saved) {
                setMessages(
                    (currentMessages) => [
                        ...currentMessages,
                        saved
                    ]
                );

                markRoomRead(
                    user?._id,
                    openRoomId
                );

                setUnread((current) => ({
                    ...current,
                    [openRoomId]: 0
                }));

                setLastMessages((current) => ({
                    ...current,
                    [openRoomId]: saved
                }));
            }
        } catch (sendError) {
            console.error(
                "Class chat send error:",
                sendError
            );

            setError(
                sendError.message ||
                "Could not send your message"
            );
        } finally {
            setSending(false);
        }
    };

    //open one room from the inbox; the read marker is refreshed by the
    //poller on arrival, so nothing special happens here
    const openChat = (room) => {
        setOpenRoom(room);

        setOpenRoomId(String(room._id));

        setMessages([]);

        setLoading(true);

        setError("");
    };

    //back to the inbox: the same rows, with the visit reflected in the
    //unread counts
    const backToInbox = () => {
        setOpenRoomId(null);

        setOpenRoom(null);

        setMessages([]);
    };

    //the overlapping avatar cluster a row shows: up to three roster
    //members' portraits or initials
    const memberFaces = (room) => {
        const members = [
            ...(room.teachers || []),
            ...(room.students || [])
        ];

        return members.slice(0, 3);
    };

    //only the teacher's search narrows the rows; polling still covers
    //every room so unread counts stay honest
    const query = search.trim().toLowerCase();

    const visibleRooms = query
        ? rooms.filter((room) =>
            String(room.name || "")
                .toLowerCase()
                .includes(query)
        )
        : rooms;

    //the inbox one row per room. The loading row shows while the roster
    //is being read, so an empty click never lands
    if (roomsLoading) {
        return (
            <section className="chat-inbox">
                <div className="chat-inbox-loading">
                    {isCourse
                        ? "Loading your course chats…"
                        : "Loading your class chats…"}
                </div>
            </section>
        );
    }

    //no rooms means no chat anywhere: say so rather than showing an
    //empty log that reads like the room is broken. An admin is on no
    //roster by design, so their copy differs from a rostered account's.
    if (rooms.length === 0) {
        return (
            <section className="chat-inbox">

                <div className="chat-inbox-empty">

                    {isCourse ? (
                        <BookOpen
                            size={40}
                            className="chat-inbox-empty-icon"
                        />
                    ) : (
                        <Users
                            size={40}
                            className="chat-inbox-empty-icon"
                        />
                    )}

                    <p className="chat-inbox-empty-text">
                        {isCourse
                            ? user?.role === "teacher"
                                ? "You have not posted a course yet."
                                : "No approved course chat is open to you yet."
                            : user?.role === "admin"
                                ? "No classes have been created yet."
                                : "You have not been assigned to a class yet."}
                    </p>

                    <p className="chat-inbox-empty-hint">
                        {isCourse
                            ? user?.role === "teacher"
                                ? "Post a course from My Activity and its chat opens here."
                                : "Once a teacher approves your course registration, its chat opens here."
                            : user?.role === "admin"
                                ? "Create a class and its chat opens here."
                                : "When a teacher adds you to a class roster, its chat opens here."}
                    </p>

                </div>

            </section>
        );
    }

    //THE OPEN ROOM: full-height log, back arrow, live pill...
    if (openRoomId) {
        return (
            <section className="chat-page">

                <div className="chat-head">

                    <button
                        type="button"
                        onClick={backToInbox}
                        aria-label="Back to the chat list"
                        className="chat-back"
                    >
                        <ArrowLeft size={18} />
                    </button>

                    <div className="chat-head-brand">

                        <div className="chat-head-icon">
                            {isCourse ? (
                                <BookOpen size={20} />
                            ) : (
                                <Users size={20} />
                            )}
                        </div>

                        <div>
                            <h2 className="chat-head-title">
                                {openRoom?.name ||
                                    (isCourse
                                        ? "Course chat"
                                        : "Class chat")}
                            </h2>

                            <p className="chat-head-sub">
                                {openRoom?.grade
                                    ? `Grade ${openRoom.grade}`
                                    : isCourse
                                        ? openRoom?.teacher?.name
                                            ? `Teacher: ${openRoom.teacher.name}`
                                            : "Course room"
                                        : "Class room"}
                            </p>
                        </div>

                    </div>

                    <span className="chat-live-pill">
                        <span className="chat-live-dot" />
                        Live
                    </span>

                </div>

                <div className="chat-log">

                    {loading && (
                        <div className="chat-loading">
                            {isCourse
                                ? "Loading this course's chat…"
                                : "Loading this class's chat…"}
                        </div>
                    )}

                    {!loading &&
                        messages.length === 0 && (
                            <div className="chat-empty">

                                <Users
                                    size={40}
                                    className="chat-empty-icon"
                                />

                                <p className="chat-empty-text">
                                    {isCourse
                                        ? "No messages in this course yet."
                                        : "No messages in this class yet."}
                                </p>

                                <p className="chat-empty-hint">
                                    {isCourse
                                        ? "Say hello to your course."
                                        : "Say hello to your classmates."}
                                </p>

                            </div>
                        )}

                    {messages.map((chatMessage) => {
                        const own =
                            chatMessage.sender?._id ===
                            user?._id;

                        return (
                            <div
                                key={chatMessage._id}
                                className={
                                    own
                                        ? "chat-row chat-row-own"
                                        : "chat-row chat-row-other"
                                }
                            >

                                <div
                                    className={
                                        own
                                            ? "chat-avatar chat-avatar-own"
                                            : "chat-avatar chat-avatar-other"
                                    }
                                >

                                    {chatMessage.sender
                                        ?.avatar ? (
                                            <img
                                                src={
                                                    chatMessage.sender.avatar
                                                }
                                                alt=""
                                                className="h-full w-full object-cover"
                                            />
                                        ) : (
                                            chatMessage.sender
                                                ?.name
                                                ?.charAt(0)
                                                ?.toUpperCase() ||
                                            "?"
                                        )}

                                </div>

                                <div className="chat-column">

                                    <p
                                        className={
                                            own
                                                ? "chat-sender chat-sender-own"
                                                : "chat-sender chat-sender-other"
                                        }
                                    >
                                        {own
                                            ? "You"
                                            : chatMessage.sender
                                                ?.name ||
                                            "Unknown"}{" "}

                                        {!own &&
                                            chatMessage.sender
                                                ?.role ===
                                                "teacher" && (
                                                <span className="chat-role-tag">
                                                    Teacher
                                                </span>
                                            )}
                                    </p>

                                    <div
                                        className={
                                            own
                                                ? "chat-bubble chat-bubble-own"
                                                : "chat-bubble chat-bubble-other"
                                        }
                                    >
                                        <p className="chat-text">
                                            {
                                                chatMessage.content
                                            }
                                        </p>

                                        <span className="chat-time">
                                            {new Date(
                                                chatMessage.createdAt
                                            ).toLocaleTimeString([], {
                                                hour: "2-digit",
                                                minute: "2-digit"
                                            })}
                                        </span>

                                    </div>

                                </div>

                            </div>
                        );
                    })}

                    <div ref={messagesEndRef} />

                </div>

                {error && (
                    <div className="chat-error">
                        {error}
                    </div>
                )}

                <form
                    onSubmit={handleSubmit}
                    className="chat-input-row"
                >
                    <input
                        ref={inputRef}
                        type="text"
                        defaultValue=""
                        placeholder={
                            isCourse
                                ? "Message this course..."
                                : "Message this class..."
                        }
                        maxLength={1000}
                        disabled={sending}
                        required
                        className="chat-input"
                    />

                    <button
                        type="submit"
                        disabled={sending}
                        className="chat-send"
                    >
                        <Send size={18} />

                        <span className="hidden sm:inline">
                            Send
                        </span>
                    </button>
                </form>

            </section>
        );
    }

    //THE INBOX: one row per room
    return (
        <section className="chat-inbox">

            <div className="chat-inbox-head">

                <div>
                    <h2 className="chat-inbox-title">
                        {isCourse
                            ? "Course chats"
                            : "Class chats"}
                    </h2>

                    <p className="chat-inbox-sub">
                        {isCourse
                            ? user?.role === "teacher"
                                ? "Your courses and their conversations"
                                : "Courses you are approved to join"
                            : user?.role === "admin"
                                ? "Every class in the school"
                                : "Your assigned classes"}
                    </p>
                </div>

                {user?.role === "teacher" && (
                    <label className="chat-search">
                        <Search size={15} />
                        <input
                            type="search"
                            value={search}
                            onChange={(event) =>
                                setSearch(
                                    event.target.value
                                )
                            }
                            aria-label={
                                isCourse
                                    ? "Search your courses"
                                    : "Search your classes"
                            }
                            placeholder={
                                isCourse
                                    ? "Search courses"
                                    : "Search classes"
                            }
                        />
                    </label>
                )}

            </div>

            {error && (
                <div className="chat-inbox-error">
                    {error}
                </div>
            )}

            {query &&
                visibleRooms.length === 0 && (
                    <p className="chat-inbox-sub">
                        No {isCourse ? "courses" : "classes"} match
                        “{search}”.
                    </p>
                )}

            <div className="chat-inbox-list">

                {visibleRooms.map((room) => {
                    const preview =
                        lastMessages[room._id];

                    const unreadCount =
                        unread[room._id] || 0;

                    return (
                        <button
                            key={room._id}
                            type="button"
                            onClick={() =>
                                openChat(room)
                            }
                            className="chat-room-row"
                        >

                            {/* the roster faces, overlapping like the
                                screenshot's clusters */}
                            <div className="chat-face-stack">

                                {memberFaces(room).map(
                                    (member, index) => (
                                        <div
                                            key={
                                                member._id ||
                                                index
                                            }
                                            className="chat-face"
                                            style={{
                                                zIndex:
                                                    memberFaces(
                                                        room
                                                    ).length -
                                                    index,
                                                backgroundColor:
                                                    avatarBase(
                                                        member.name
                                                    )
                                            }}
                                        >

                                            {member.avatar ? (
                                                <img
                                                    src={
                                                        member.avatar
                                                    }
                                                    alt=""
                                                    className="h-full w-full object-cover"
                                                />
                                            ) : (
                                                member.name
                                                    ?.charAt(0)
                                                    ?.toUpperCase() ||
                                                "?"
                                            )}

                                        </div>
                                    )
                                )}

                                {memberFaces(room).length ===
                                    0 && (
                                        <div className="chat-face chat-face-solo">
                                            <Users size={16} />
                                        </div>
                                    )}

                            </div>

                            <div className="chat-room-body">

                                <div className="chat-room-top">
                                    <p className="chat-room-name">
                                        {room.name}
                                    </p>

                                    {preview && (
                                        <span className="chat-room-time">
                                            {
                                                formatChatTime(
                                                    preview.createdAt
                                                )
                                            }
                                        </span>
                                    )}
                                </div>

                                <div className="chat-room-bottom">
                                    <p className="chat-room-preview">
                                        {preview
                                            ? `${
                                                preview.sender
                                                    ?._id ===
                                                    user?._id
                                                    ? "You"
                                                    : preview.sender
                                                        ?.name ||
                                                "Someone"
                                            }: ${preview.content}`
                                            : "No messages yet — say hello."}
                                    </p>

                                    {unreadCount > 0 && (
                                        <span className="chat-room-badge">
                                            {unreadCount}
                                        </span>
                                    )}
                                </div>

                            </div>

                        </button>
                    );
                })}

            </div>

        </section>
    );
}

export default ClassChat;
