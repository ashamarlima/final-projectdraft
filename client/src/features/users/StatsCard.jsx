//A single summary figure for the Users page.
//
//The cards double as filters: when `onClick` is given the card renders as
//a button and the active filter is marked with the oxblood rule, not a
//coloured gradient. Every card shares one ink treatment; the label, not a
//rainbow icon, is what distinguishes it.
function StatsCard({
  title,
  number,
  description,
  IconComponent,
  onClick = null,
  selected = false
}) {
  const className = `crm-stat ${
    onClick ? "crm-stat-button" : ""
  } ${selected ? "crm-stat-selected" : ""}`;

  const body = (
    <>
      <div className="min-w-0">
        <p className="crm-stat-label">{title}</p>
        <p className="crm-stat-value">{number}</p>
        <p className="crm-stat-desc">{description}</p>
      </div>

      <div className="crm-stat-icon">
        <IconComponent size={18} />
      </div>
    </>
  );

  if (!onClick) {
    return <div className={className}>{body}</div>;
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={className}
    >
      {body}
    </button>
  );
}

export default StatsCard;
