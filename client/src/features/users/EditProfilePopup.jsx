import { useState } from "react";

import {
    Check,
    UserRound,
    X
} from "lucide-react";

import { readFormValues } from "../../shared/form/readFormValues";

//The signed-in account's own edit dialog. It is deliberately separate from
//the admin user dialog: the only fields offered here are the personal ones
//the server's PUT /users/me accepts. Role, grade and status are not drawn,
//so a profile cannot even ask to change them.
function EditProfilePopup({
    user,
    onSave,
    onClose
}) {
    const [saving, setSaving] = useState(false);

    const [error, setError] = useState("");

    const handleSubmit = async (event) => {
        event.preventDefault();

        setSaving(true);
        setError("");

        const failure = await onSave(
            readFormValues(event.currentTarget)
        );

        setSaving(false);

        if (failure) {
            setError(failure);

            return;
        }

        onClose();
    };

    return (
        <div
            className="crm-overlay profile-edit-overlay"
            onClick={(event) => {
                if (event.target === event.currentTarget) {
                    onClose();
                }
            }}
        >

            <div
                role="dialog"
                aria-modal="true"
                aria-label="Edit profile"
                className="crm-modal profile-edit-modal"
            >

                <div className="crm-modal-head">

                    <div className="flex items-center gap-3">

                        <div className="flex h-10 w-10 items-center justify-center rounded-[2px] border border-[var(--border)] bg-[var(--accent-soft)] text-[var(--accent-ink)]">
                            <UserRound size={20} />
                        </div>

                        <div>
                            <h2 className="crm-modal-title">
                                Edit Profile
                            </h2>

                            <p className="crm-page-subtitle">
                                Update the personal details
                                on your account.
                            </p>
                        </div>

                    </div>

                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close"
                        className="crm-modal-close"
                    >
                        <X size={22} />
                    </button>

                </div>


                <form
                    onSubmit={handleSubmit}
                    className="space-y-4 p-6"
                >

                    {error && (
                        <p
                            role="alert"
                            className="crm-alert crm-alert-error"
                        >
                            {error}
                        </p>
                    )}

                    <div>
                        <label className="crm-label">
                            Name *
                        </label>

                        <input
                            name="name"
                            type="text"
                            required
                            autoComplete="name"
                            defaultValue={user?.name || ""}
                            placeholder="Your full name"
                            className="crm-input"
                        />
                    </div>

                    <div>
                        <label className="crm-label">
                            Email *
                        </label>

                        <input
                            name="email"
                            type="email"
                            required
                            autoComplete="email"
                            defaultValue={user?.email || ""}
                            placeholder="you@example.com"
                            className="crm-input"
                        />
                    </div>

                    <div>
                        <label className="crm-label">
                            Phone *
                        </label>

                        <input
                            name="phone"
                            type="tel"
                            required
                            autoComplete="tel"
                            defaultValue={user?.phone || ""}
                            placeholder="+1234567890"
                            className="crm-input"
                        />
                    </div>

                    <p className="rounded-[2px] border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-xs leading-5 text-[var(--text-soft)]">
                        Your role, grade and account status
                        are managed by the school.
                    </p>

                    <div className="flex gap-3 pt-2">

                        <button
                            type="button"
                            onClick={onClose}
                            className="crm-btn crm-btn-secondary flex-1"
                        >
                            Cancel
                        </button>

                        <button
                            type="submit"
                            disabled={saving}
                            className="crm-btn crm-btn-primary flex-1"
                        >
                            <Check size={18} />

                            {saving
                                ? "Saving..."
                                : "Save changes"}
                        </button>

                    </div>

                </form>

            </div>

        </div>
    );
}

export default EditProfilePopup;
