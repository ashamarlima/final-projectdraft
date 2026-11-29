import {
    useEffect,
    useRef,
    useState
} from "react";

import {
    CalendarDays,
    Check,
    Mail,
    MapPin,
    Pencil,
    Phone,
    School,
    User,
    X
} from "lucide-react";
import { getAchievementStatsFor } from "../../features/student/achievementsAPI";
import { achievementsFor } from "../../features/student/achievements";
import BadgeTile from "../../features/student/BadgeTile";


import { readFormValues } from "../form/readFormValues";

import {
    profileHandle,
    profileJoined,
    profileLocation,
    profileRoleLabel
} from "../profile/profileIdentity";

 //The grades the server's classroom enum allows, low to high. The server
 //validates against the same list (see userModels.js), so this only decides
 //what the dropdown offers when the viewer is editing.
const GRADE_OPTIONS = ["9", "10", "11", "12"];

 //The member detail dialog, using the same cover/portrait/identity layout
 //as the profile pages. It opens from a class roster, the teacher hover
 //list and the Users table, and only reads the account data those callers
 //already hold.
 //
 //`canEdit` is true only for an admin. An Edit profile button then swaps the
 //details for the same name, email, phone and grade fields the Users page
 //edits, written through the opener's `onEditUser` and refreshed there.
 function UserDetailPopup({
     user,
     canEdit = false,
     classrooms = GRADE_OPTIONS,
     onEditUser = null,
     extraFacts = [],
     onClose
 }) {
     const formRef = useRef(null);

     const [editing, setEditing] = useState(false);

     const [saving, setSaving] = useState(false);

     const [error, setError] = useState("");

     const [saved, setSaved] = useState("");

     //the viewed member badges, fetched for the Achievements section
     const [memberBadges, setMemberBadges] = useState(null);

     useEffect(() => {
         if (!user?._id) {
             return undefined;
         }

         let cancelled = false;

         const timeoutId = setTimeout(async () => {
             try {
                 const stats = await getAchievementStatsFor(user._id);

                 if (!cancelled) {
                     setMemberBadges(achievementsFor(stats));
                 }
             } catch {
                 if (!cancelled) {
                     setMemberBadges([]);
                 }
             }
         }, 0);

         return () => {
             cancelled = true;
             clearTimeout(timeoutId);
         };
     }, [user?._id]);


      if (!user) {
          return null;
      }

      //Search results can open this popup before the full profile request
      //returns; their class summaries may omit the profile-only fields.
      const memberClasses = Array.isArray(user.classes)
          ? user.classes
          : [];
 
      const isTeacher = user.role === "teacher";


     const roleLabel = profileRoleLabel(user.role);

     const handle = profileHandle(user);

     const joined = profileJoined(user);

     const location = profileLocation(user);

     // Show all details for any user (including classmates)
     const facts = [
         {
             label: "Role",
             value: roleLabel
         },
         {
             label: "Grade",
             value: user.classroom || "—"
         },
         ...extraFacts
     ];

     //The opener owns the write; this reads the form once, on submit, and
     //shows only what it is told back.
     const handleEditSubmit = async (event) => {
         event.preventDefault();

         if (!onEditUser) {
             return;
         }

         const values = readFormValues(formRef.current);

         setSaving(true);
         setError("");
         setSaved("");

         const failure = await onEditUser(
             user._id,
             values
         );

         setSaving(false);

         if (failure) {
             setError(failure);

             return;
         }

         setEditing(false);
         setSaved(
             `${values.name || user.name} saved.`
         );
     };

     return (
         <div
             className="crm-overlay profile-detail-overlay"
             onClick={(event) => {
                 if (event.target === event.currentTarget) {
                     onClose();
                 }
             }}
         >
             <div
                 role="dialog"
                 aria-modal="true"
                 aria-label={`${user.name} details`}
                 className="crm-modal profile-detail-modal"
             >
                 <div
                     className={`profile-detail-cover $ {
                         isTeacher
                             ? "profile-detail-cover-staff"
                             : ""
                     }`}
                 >
                     {/* the member's own posted background, clipped inside
                         the band so it can never spill over the window */}
                     {user.cover && (
                         <img
                             src={user.cover}
                             alt=""
                             className="profile-detail-cover-img"
                         />
                     )}

                     <button
                         type="button"
                         onClick={onClose}
                         aria-label="Close"
                         className="profile-detail-close"
                     >
                         <X size={18} />
                     </button>

                 </div>

                 <div className="profile-detail-body">

                     <div className="profile-detail-top">

                         <div className="profile-detail-avatar">

                             {user.avatar ? (
                                 <img
                                     src={user.avatar}
                                     alt={
                                         user.name ||
                                         "Member"
                                     }
                                     className="h-full w-full object-cover"
                                 />
                             ) : (
                                 <div className="flex h-full w-full items-center justify-center">
                                     <User size={38} />
                                 </div>
                             )}

                         </div>

                         {canEdit &&
                             onEditUser &&
                             !editing && (
                                 <button
                                     type="button"
                                     onClick={() => {
                                         setEditing(
                                             true
                                         );
                                         setError("");
                                         setSaved("");
                                     }}
                                     className="crm-btn crm-btn-secondary crm-btn-sm"
                                 >
                                     <Pencil size={13} />
                                     Edit profile
                                 </button>
                             )}

                     </div>

                     <div className="profile-detail-info">

                         <div className="profile-detail-name-row">

                             <h2 className="profile-detail-name">
                                 {user.name ||
                                     "Unnamed account"}
                             </h2>

                         </div>

                         <p className="profile-detail-handle">
                             @{handle}
                         </p>

                         <p className="profile-detail-role">
                             {roleLabel}
                             {user.classroom && user.role !== "admin"
                                 ? ` · Grade ${user.classroom}`
                                 : ""}
                         </p>

                     </div>

                     {editing ? (
                         <form
                             ref={formRef}
                             onSubmit={handleEditSubmit}
                             className="profile-detail-form"
                         >

                             <p className="crm-label">
                                 Edit profile
                             </p>

                             {error && (
                                 <p
                                     role="alert"
                                     className="crm-alert crm-alert-error"
                                 >
                                     {error}
                                 </p>
                             )}

                             <input
                                 name="name"
                                 type="text"
                                 defaultValue={user.name || ""}
                                 placeholder="Name"
                                 aria-label="Name"
                                 className="crm-input"
                             />

                             <input
                                 name="email"
                                 type="email"
                                 defaultValue={
                                     user.email || ""
                                 }
                                 placeholder="Email"
                                 aria-label="Email"
                                 className="crm-input"
                             />

                             <input
                                 name="phone"
                                 type="tel"
                                 defaultValue={
                                     user.phone || ""
                                 }
                                 placeholder="Phone"
                                 aria-label="Phone"
                                 className="crm-input"
                             />

                             <select
                                 name="classroom"
                                 defaultValue={
                                     user.classroom || "9"
                                 }
                                 aria-label="Grade"
                                 className="crm-select"
                             >
                                 {classrooms.map(
                                     (classroom) => (
                                         <option
                                             key={classroom}
                                             value={classroom}
                                         >
                                             Grade {classroom}
                                         </option>
                                     )
                                 )}
                             </select>

                             <div class="flex gap-2 pt-1">

                                 <button
                                     type="button"
                                     onClick={() => {
                                         setEditing(false);
                                         setError("");
                                     }}
                                     className="crm-btn crm-btn-secondary flex-1"
                                 >
                                     Cancel
                                 </button>

                                 <button
                                     type="submit"
                                     disabled={saving}
                                     className="crm-btn crm-btn-primary flex-1"
                                 >
                                     <Check size={16} />
                                     {saving
                                         ? "Saving..."
                                         : "Save changes"}
                                 </button>

                             </div>

                         </form>
                     ) : (<>
                         <div className="profile-detail-meta">

                             {/* all details are public for any user */}

                             <span>
                                 <School size={14} />
                                 {isTeacher
                                     ? "Teaches"
                                     : "Grade"}{" "}
                                 {user.classroom || "—"}
                             </span>

                             <span className="min-w-0">
                                 <Mail size={14} />
                                 <span className="truncate">
                                     {user.email}
                                 </span>
                             </span>

                             <span>
                                 <Phone size={14} />
                                 {user.phone}
                             </span>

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

                         </div>

                          {/* the fact strip: role and grade always, plus
                              whatever the opener adds (XP, level, rank on
                              the leaderboard) */}
                          <div className="profile-detail-facts">

                              {facts.map((fact) => (
                                  <span key={fact.label}>
                                      {fact.label}{" "}
                                      <strong>
                                          {fact.value}
                                      </strong>
                                  </span>
                              ))}

                          </div>

                          {/* the profile hero stats: level, xp, classes */}
                          <div className="profile-detail-stats">
                              <span>
                                  <strong>{user.level ?? 1}</strong> Level
                              </span>
                              <span>
                                  <strong>{(user.xp ?? 0).toLocaleString()}</strong> XP
                              </span>
                               <span>
                                   <strong>{memberClasses.length}</strong> Classes
                               </span>
                           </div>
 
                           {/* My Classes, like the profile page section */}
                           {Array.isArray(user.classes) && (
                               <section className="profile-detail-section">
                                   <div className="profile-detail-section-head">
                                       <h3 className="profile-detail-section-title">My Classes</h3>
                                       <span className="profile-class-count">
                                           {memberClasses.length}{" "}
                                           {memberClasses.length === 1 ? "class" : "classes"}
                                       </span>
                                   </div>
 
                                   {memberClasses.length === 0 ? (
                                       <p className="profile-detail-empty">Not assigned to any class yet.</p>
                                   ) : (
                                       <div className="profile-class-grid">
                                           {memberClasses.map((myClass, index) => {
                                               const teachers = Array.isArray(myClass.teachers)
                                                   ? myClass.teachers.join(", ")
                                                   : "Class details loading…";
                                               const studentCount = Number.isFinite(Number(myClass.studentCount))
                                                   ? ` · ${myClass.studentCount} students`
                                                   : "";

                                               return (
                                                   <div key={myClass._id || myClass.id || `${myClass.name}-${index}`} className="profile-class-card">
                                                       <div className="profile-class-icon"><School size={18} /></div>
                                                       <div className="min-w-0">
                                                           <p className="profile-class-name">{myClass.name}</p>
                                                           <p className="profile-class-meta">Grade {myClass.grade}{studentCount}</p>
                                                           <p className="profile-class-meta">{teachers || "No teacher assigned"}</p>
                                                       </div>
                                                   </div>
                                               );
                                           })}
                                       </div>
                                   )}
                               </section>
                           )}

                          {/* Achievements, like the profile page tab */}
                          {memberBadges && memberBadges.length > 0 && (
                              <section className="profile-detail-section">
                                  <div className="profile-detail-section-head">
                                      <h3 className="profile-detail-section-title">Achievements</h3>
                                      <span className="profile-class-count">
                                          {memberBadges.filter((badge) => badge.unlocked).length} of {memberBadges.length} unlocked
                                      </span>
                                  </div>
                                  <div className="pach-grid">
                                      {memberBadges.map((badge) => (
                                          <div key={badge.id} className={`pach-cell ${badge.unlocked ? "" : "pach-cell-locked"}`} title={badge.requirement}>
                                              <BadgeTile achievement={badge} size="sm" />
                                              <p className="pach-name">{badge.title}</p>
                                          </div>
                                      ))}
                                  </div>
                              </section>
                          )}

                         {saved && (
                             <p
                                 role="status"
                                 className="profile-detail-saved"
                             >
                                 {saved}
                             </p>

                         )}
                     </>)}

                 </div>

             </div>
         </div>
     );
 }

 export default UserDetailPopup;
