import {
    useRef,
    useState
} from "react";

import {
    CalendarDays,
    Camera,
    Check,
    ImagePlus,
    Mail,
    MapPin,
    Maximize2,
    Pencil,
    Phone,
    Trash2,
    User,
    X
} from "lucide-react";

import {
    removeMyAvatar,
    updateMyProfile,
    uploadMyAvatar,
    uploadMyCover
} from "./userAPI";

import EditProfilePopup from "./EditProfilePopup";

import {
    profileHandle,
    profileJoined,
    profileLocation
} from "../../shared/profile/profileIdentity";

//The cover-photo profile header shared by the admin, teacher and student
//pages. It follows the reference layout: a wide cover, a circular portrait
//riding over its lower edge, the name with a verified check, the handle,
//a short bio, location and join date, then the account's counts. The
//portrait upload lives here because every role changes its own picture the
//same way; the page only receives the fresh account through
//`onAfterChange`.
function ProfileHero({
    user,
    staff,
    subline,
    stats = [],
    actions = null,
    message = null,
    onAfterChange
}) {
    const avatarInputRef = useRef(null);

    const coverInputRef = useRef(null);

    const [coverSaving, setCoverSaving] =
        useState(false);

    const [coverError, setCoverError] =
        useState("");

    //the posted background, opened full size from the cover's View
    const [viewingCover, setViewingCover] =
        useState(false);

    const [avatarSaving, setAvatarSaving] =
        useState(false);

    const [avatarError, setAvatarError] =
        useState("");

    const [editingProfile, setEditingProfile] =
        useState(false);

    const [profileNotice, setProfileNotice] =
        useState("");

    const handle = profileHandle(user);

    const joined = profileJoined(user);

    const location = profileLocation(user);

    const openAvatarInput = () => {
        avatarInputRef.current?.click();
    };

    const openCoverInput = () => {
        coverInputRef.current?.click();
    };

    //the background is owned by the account: the cover's Post button
    //uploads a replacement and the fresh account is handed back to the
    //shell, exactly like the picture above
    const handleCoverChange = async (event) => {
        const file = event.target.files?.[0];

        //clear the input so choosing the same file again still fires
        event.target.value = "";

        if (!file) {
            return;
        }

        setCoverSaving(true);
        setCoverError("");

        try {
            const data = await uploadMyCover(file);

            onAfterChange?.(data.user);
        } catch (error) {
            setCoverError(error.message);
        } finally {
            setCoverSaving(false);
        }
    };

    const handleAvatarChange = async (event) => {
        const file = event.target.files?.[0];

        //clear the input so choosing the same file again still fires
        event.target.value = "";

        if (!file) {
            return;
        }

        setAvatarSaving(true);
        setAvatarError("");

        try {
            const data = await uploadMyAvatar(file);

            //the server answers with the updated account, which is also
            //who the shell shows
            onAfterChange?.(data.user);
        } catch (error) {
            setAvatarError(error.message);
        } finally {
            setAvatarSaving(false);
        }
    };

    const handleAvatarRemove = async () => {
        setAvatarSaving(true);
        setAvatarError("");

        try {
            const data = await removeMyAvatar();

            onAfterChange?.(data.user);
        } catch (error) {
            setAvatarError(error.message);
        } finally {
            setAvatarSaving(false);
        }
    };

    //the self-service write: the dialog sends only name, email and phone,
    //and the fresh account is merged into the one the shell holds so the
    //student's loaded class name is not lost in the response
    const handleProfileSave = async (values) => {
        try {
            const data = await updateMyProfile(values);

            if (!data.user) {
                return "The server did not return the updated profile.";
            }

            onAfterChange?.({
                ...user,
                ...data.user
            });

            setProfileNotice("Profile updated.");

            return "";
        } catch (error) {
            return (
                error.message ||
                "Unable to update your profile"
            );
        }
    };

    return (
        <>

        <div className="profile-banner">

            {/* the cover: the account's own posted background when it has
                one, otherwise the theme's plain band. Hovering (or focusing)
                the band offers View, which opens the background full size,
                and Post, which uploads a replacement. */}
            <div
                className={`profile-banner-cover ${
                    staff
                        ? "profile-banner-cover-staff"
                        : ""
                }`}
            >
                {user?.cover && (
                    <img
                        src={user.cover}
                        alt=""
                        className="profile-banner-cover-img"
                    />
                )}

                <div className="profile-banner-cover-actions">

                    <button
                        type="button"
                        onClick={() => setViewingCover(true)}
                        className="profile-cover-btn"
                    >
                        <Maximize2 size={13} />
                        View
                    </button>

                    <button
                        type="button"
                        onClick={openCoverInput}
                        disabled={coverSaving}
                        className="profile-cover-btn"
                    >
                        <ImagePlus size={13} />
                        {coverSaving ? "Posting..." : "Post"}
                    </button>

                </div>

                <input
                    ref={coverInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleCoverChange}
                    className="hidden"
                />
            </div>


            <div className="profile-banner-body">

                {/* portrait and the page's own actions share the row that
                    crosses the cover's lower edge */}
                <div className="profile-banner-top">

                    <div className="profile-banner-portrait">

                        <div className="profile-banner-img-wrap">

                            {user?.avatar ? (
                                <img
                                    src={user.avatar}
                                    alt={
                                        user?.name ||
                                        "Profile picture"
                                    }
                                    className="profile-banner-portrait-img"
                                />
                            ) : (
                                <div className="flex h-full w-full items-center justify-center">
                                    <User size={42} />
                                </div>
                            )}

                        </div>

                        <button
                            type="button"
                            onClick={openAvatarInput}
                            disabled={avatarSaving}
                            aria-label="Change profile picture"
                            className="profile-banner-camera"
                        >
                            <Camera size={14} />
                        </button>

                        <input
                            ref={avatarInputRef}
                            type="file"
                            accept="image/*"
                            onChange={handleAvatarChange}
                            className="hidden"
                        />

                    </div>


                    <div className="profile-banner-actions">

                        {actions}

                        <button
                            type="button"
                            onClick={() => {
                                setProfileNotice("");
                                setEditingProfile(true);
                            }}
                            className="profile-banner-btn-outline"
                        >
                            <Pencil size={14} />
                            Edit profile
                        </button>

                        <button
                            type="button"
                            onClick={openAvatarInput}
                            disabled={avatarSaving}
                            className="profile-banner-btn-outline"
                        >
                            {avatarSaving
                                ? "Saving..."
                                : "Change photo"}
                        </button>

                        {user?.avatar && (
                            <button
                                type="button"
                                onClick={handleAvatarRemove}
                                disabled={avatarSaving}
                                className="profile-banner-link-danger"
                            >
                                <Trash2 size={12} />
                                Remove
                            </button>
                        )}

                    </div>

                </div>


                <div className="profile-banner-info">

                    <div className="profile-banner-name-row">

                        <h2 className="profile-banner-name">
                            {user?.name || "Member"}
                        </h2>

                        

                    </div>

                    <p className="profile-banner-handle">
                        @{handle}
                    </p>

                    {subline && (
                        <p className="profile-banner-bio">
                            {subline}
                        </p>
                    )}


                    <div className="profile-banner-meta">

                        <span>
                            <MapPin size={14} />
                            {location}
                        </span>

                        {joined && (
                            <span>
                                <CalendarDays size={14} />
                                Joined {joined}
                            </span>
                        )}

                        {user?.email && (
                            <span className="min-w-0">
                                <Mail size={14} />

                                <span className="truncate">
                                    {user.email}
                                </span>
                            </span>
                        )}

                        {user?.phone && (
                            <span>
                                <Phone size={14} />
                                {user.phone}
                            </span>
                        )}

                    </div>


                    {stats.length > 0 && (
                        <div className="profile-banner-counts">

                            {stats.map((stat) => (
                                <span key={stat.label}>
                                    <strong>
                                        {stat.value}
                                    </strong>{" "}
                                    {stat.label}
                                </span>
                            ))}

                        </div>
                    )}


                    {avatarError && (
                        <p
                            role="alert"
                            className="profile-banner-message profile-banner-message-error"
                        >
                            {avatarError}
                        </p>
                    )}

                    {coverError && (
                        <p
                            role="alert"
                            className="profile-banner-message profile-banner-message-error"
                        >
                            {coverError}
                        </p>
                    )}

                    {message && (
                        <p
                            className={`profile-banner-message ${
                                message.isError
                                    ? "profile-banner-message-error"
                                    : "profile-banner-message-ok"
                            }`}
                        >
                            {message.text}
                        </p>
                    )}

                    {profileNotice && (
                        <p
                            role="status"
                            className="profile-banner-message profile-banner-message-ok"
                        >
                            {profileNotice}
                        </p>
                    )}

                </div>

            </div>

        </div>


        {viewingCover && (
            <div
                className="profile-cover-viewer"
                onClick={(event) => {
                    if (event.target === event.currentTarget) {
                        setViewingCover(false);
                    }
                }}
            >

                <button
                    type="button"
                    onClick={() => setViewingCover(false)}
                    aria-label="Close background"
                    className="profile-cover-viewer-close"
                >
                    <X size={18} />
                </button>

                {user?.cover ? (
                    <img
                        src={user.cover}
                        alt={`${
                            user?.name || "Your"
                        } background`}
                    />
                ) : (
                    <p className="profile-cover-viewer-empty">
                        No background posted yet. Use Post on
                        the cover to add one.
                    </p>
                )}

            </div>
        )}


        {editingProfile && (
            <EditProfilePopup
                user={user}
                onSave={handleProfileSave}
                onClose={() =>
                    setEditingProfile(false)
                }
            />
        )}

        </>
    );
}

export default ProfileHero;
