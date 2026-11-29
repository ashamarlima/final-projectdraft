//Turn a number of seconds into a short, human-readable duration such as
//"2h 05m", "7m 30s" or "45s".
//
//Shared by the admin dashboard and the video insight page, so the two
//cannot report the same watch time two different ways.
export function formatWatchTime(totalSeconds) {
  const seconds = Math.max(
    0,
    Math.round(Number(totalSeconds) || 0)
  );

  if (seconds === 0) {
    return "0s";
  }

  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remaining = seconds % 60;

  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, "0")}m`;
  }

  if (minutes > 0) {
    return `${minutes}m ${String(remaining).padStart(2, "0")}s`;
  }

  return `${remaining}s`;
}

export default formatWatchTime;
